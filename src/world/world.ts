/**
 * world/world.ts — 海岛世界：把地形、海水、楼群、激活制、扶梯连廊、玩家行走环境拼成一个整体。
 *
 * 一个世界 = 一个共享的 Rapier 世界（PhysicsWorld）+ 一座岛（地形/海/城）+ 若干"实景建筑"（Activation 管理）。
 * 没有读图、没有关卡切换：玩家出生在岛上，走到哪都是同一个场景；选关沙盘降级为"地图 / 快速旅行"。
 * 本文件还实现 WalkEnv —— 玩家脚下的一切（地形、楼板、扶梯斜面、电梯轿厢、墙柱门护栏、海水边界）都从这里查询。
 */
import * as THREE from 'three';
import { CONFIG, type TierCfg } from '../config.js';
import type { Building, BuildingEnv, BuildingHooks } from '../building.js';
import type { Fx } from '../dust.js';
import type { MaterialKit } from '../materials.js';
import type { PhysicsWorld } from '../physics.js';
import type { Wall, WalkEnv } from '../player.js';
import { Escalator } from '../escalator.js';
import { EscalatorView } from '../escalator-view.js';
import { Activation } from './activation.js';
import { buildCityPlan, type CityPlan } from './cityplan.js';
import { heightAt, isWalkable } from './island.js';
import { Scenery } from './scenery.js';
import { Terrain } from './terrain.js';
import { Water } from './water.js';

export interface WorldDeps { scene: THREE.Scene; fx: Fx; tier: TierCfg; hooks: BuildingHooks; physics: PhysicsWorld; mats: MaterialKit }
export interface Destination { id: string; name: string; x: number; z: number }

/** 空中连廊（扶梯演示）：一座 3.8m 高的平台，两部扶梯（一上一下）连到地面，平台三面有护栏 */
const DECK = { x0: 97, x1: 123, z0: -10, z1: 7.4, y: 3.8, mouthX0: 103.3, mouthX1: 107.0 };

function boxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
  return g;
}

export class IslandWorld {
  readonly plan: CityPlan = buildCityPlan();
  readonly terrain: Terrain; readonly water: Water; readonly scenery: Scenery; readonly activation: Activation;
  readonly destinations: Destination[] = [];
  private escalators: { esc: Escalator; view: EscalatorView }[] = [];
  private extra = new THREE.Group();
  private owned: { dispose(): void }[] = [];
  private evacReason: string | null = null;
  private wallsScratch: Wall[] = [];

  constructor(private d: WorldDeps) {
    this.terrain = new Terrain(d.tier);
    this.water = new Water();
    this.scenery = new Scenery(this.plan, d.tier);
    d.scene.add(this.terrain.group, this.water.mesh, this.scenery.group, this.extra);
    const env: BuildingEnv = { scene: d.scene, fx: d.fx, tier: d.tier, hooks: d.hooks, physics: d.physics, mats: d.mats };
    this.activation = new Activation(env, this.plan, this.scenery);
    this.buildSkybridge();
    this.buildDestinations();
  }

  /* ───────────────────────── 扶梯连廊 ───────────────────────── */
  private buildSkybridge(): void {
    const S = CONFIG.escalator, M = this.d.mats;
    const mk = (x0: number, up: boolean) => {
      const esc = new Escalator({ x0, z0: 14, y0: 0, dx: 0, dz: -1, run: S.run, rise: S.rise, width: S.width, speed: S.speed, up });
      const view = new EscalatorView(esc, M); this.extra.add(view.group); this.escalators.push({ esc, view });
    };
    mk(104, true); mk(106.2, false);
    const deckG = boxGeo(DECK.x1 - DECK.x0, 0.4, DECK.z1 - DECK.z0); this.owned.push(deckG);
    const deck = new THREE.Mesh(deckG, M.concrete); deck.position.set((DECK.x0 + DECK.x1) / 2, DECK.y - 0.2, (DECK.z0 + DECK.z1) / 2); deck.castShadow = deck.receiveShadow = true; this.extra.add(deck);
    const pg = new THREE.CylinderGeometry(0.35, 0.4, DECK.y, 10); this.owned.push(pg);
    for (const [x, z] of [[99, -8], [121, -8], [99, 5.5], [121, 5.5], [110, -8], [110, 5.5]] as const) { const p = new THREE.Mesh(pg, M.concrete); p.position.set(x, DECK.y / 2, z); p.castShadow = true; this.extra.add(p); }
    const rail = (x0: number, x1: number, z0: number, z1: number) => {
      const g = new THREE.BoxGeometry(Math.max(0.08, x1 - x0), 1.1, Math.max(0.08, z1 - z0)); this.owned.push(g);
      const m = new THREE.Mesh(g, M.glassWindow); m.position.set((x0 + x1) / 2, DECK.y + 0.55, (z0 + z1) / 2); this.extra.add(m);
    };
    rail(DECK.x0, DECK.x0, DECK.z0, DECK.z1); rail(DECK.x1, DECK.x1, DECK.z0, DECK.z1); rail(DECK.x0, DECK.x1, DECK.z0, DECK.z0);
    rail(DECK.x0, DECK.mouthX0, DECK.z1, DECK.z1); rail(DECK.mouthX1, DECK.x1, DECK.z1, DECK.z1);
  }
  private deckWalls(feetY: number, x: number, z: number, out: Wall[]): void {
    if (feetY < DECK.y - 0.8 || x < DECK.x0 - 2 || x > DECK.x1 + 2 || z < DECK.z0 - 2 || z > DECK.z1 + 2) return;
    const t = 0.12;
    out.push({ minX: DECK.x0 - t, maxX: DECK.x0 + t, minZ: DECK.z0, maxZ: DECK.z1 }, { minX: DECK.x1 - t, maxX: DECK.x1 + t, minZ: DECK.z0, maxZ: DECK.z1 },
      { minX: DECK.x0, maxX: DECK.x1, minZ: DECK.z0 - t, maxZ: DECK.z0 + t },
      { minX: DECK.x0, maxX: DECK.mouthX0, minZ: DECK.z1 - t, maxZ: DECK.z1 + t }, { minX: DECK.mouthX1, maxX: DECK.x1, minZ: DECK.z1 - t, maxZ: DECK.z1 + t });
  }

  /* ───────────────────────── 地图 / 快速旅行 ───────────────────────── */
  private buildDestinations(): void {
    const D = this.destinations, sp = this.plan.spawn;
    D.push({ id: 'spawn', name: '老城广场（出生点）', x: sp.x, z: sp.z });
    for (const l of this.plan.lots) if (l.archetype) D.push({ id: l.id, name: `任务 · ${l.name}`, x: l.x, z: l.z + l.d / 2 + 16 });
    D.push({ id: 'deck', name: '空中连廊（扶梯）', x: 104, z: 18 });
    const mall = this.plan.lots.find(l => l.zone === 'mall'); if (mall) D.push({ id: 'mall', name: '海港购物中心（景观）', x: mall.x, z: mall.z + mall.d / 2 + 16 });
    const port = this.plan.lots.find(l => l.zone === 'port'); if (port) D.push({ id: 'port', name: '港口堆场', x: port.x, z: port.z + 40 });
    let bz = 180; while (bz < 420 && heightAt(0, bz) > 0.6) bz += 4;
    D.push({ id: 'beach', name: '南岸沙滩', x: 0, z: bz - 6 });
    D.push({ id: 'hill', name: '北岸山丘', x: 0, z: -470 });
  }
  sampleHeight(x: number, z: number): number { return heightAt(x, z); }

  /* ───────────────────────── WalkEnv ───────────────────────── */
  readonly walk: WalkEnv = {
    walls: (x, z, feetY, out) => {
      for (const b of this.activation.all()) b.walls(x, z, feetY, out);
      for (const { esc } of this.escalators) for (const r of esc.rails()) if (x > r.minX - 3 && x < r.maxX + 3 && z > r.minZ - 3 && z < r.maxZ + 3) out.push(r);
      if (x > 100 && x < 111 && z > 6 && z < 15) out.push({ minX: 104.5, maxX: 105.7, minZ: DECK.z1, maxZ: 14.2 });   // 两部扶梯之间的隔断，防止挤进缝里掉下去
      this.deckWalls(feetY, x, z, out);
    },
    groundY: (x, z, feetY) => {
      let g = heightAt(x, z);
      const step = CONFIG.player.step;
      for (const b of this.activation.all()) g = Math.max(g, b.groundY(x, z, feetY));
      for (const { esc } of this.escalators) { const s = esc.surfaceY(x, z); if (s > g && s <= feetY + step) g = s; }
      if (x >= DECK.x0 && x <= DECK.x1 && z >= DECK.z0 && z <= DECK.z1 && DECK.y <= feetY + step) g = Math.max(g, DECK.y);
      return g;
    },
    conveyor: (x, z, feetY, out) => {
      for (const { esc } of this.escalators) { const s = esc.surfaceY(x, z); if (s > -Infinity && Math.abs(feetY - s) < 0.5) esc.conveyor(x, z, out); }
    },
    ride: (x, z, feetY) => {
      for (const b of this.activation.all()) { const r = b.rideY(x, z, feetY); if (r !== null) return r; }
      return null;
    },
    passable: (x, z) => isWalkable(x, z),
  };

  /* ───────────────────────── 每帧 ───────────────────────── */
  /** 流式加载/LOD：地形补建、海面跟随、楼群的 proxy↔dormant 切换 */
  update(px: number, pz: number, camX: number, camZ: number, mood: number): void {
    this.terrain.update(px, pz);
    this.water.update(camX, camZ, mood);
    this.activation.update(px, pz);
  }
  /** 开局把周围一次性建好（加载界面里调用） */
  prewarm(px: number, pz: number): void { this.terrain.prewarm(px, pz); this.activation.update(px, pz, true); }

  /** 固定步长：激活楼的 求解器 → 共享 Rapier 步进；所有非废墟楼的电梯；扶梯踏步 */
  stepSim(dt: number, px: number, py: number, pz: number): { solver: number; physics: number } {
    let solver = 0, physics = 0;
    let anyActive = false;
    for (const b of this.activation.all()) {
      if (b.mode !== 'ruin' && Math.hypot(b.lot.x - px, b.lot.z - pz) < 200) b.stepElevator(dt, px, py, pz);
      if (b.mode === 'active') { solver += b.preStep(dt).solver; anyActive = true; }
    }
    if (anyActive) { this.d.physics.step(); physics = this.d.physics.stepMs; }
    for (const { esc } of this.escalators) esc.update(dt);
    return { solver, physics };
  }
  syncVisuals(dt: number): void {
    for (const b of this.activation.all()) b.syncVisuals(dt);
    for (const { view } of this.escalators) view.update();
  }

  active(): Building | null { return this.activation.active(); }
  /** 玩家身在某栋楼的电梯/楼层范围内时返回那栋（呼梯、乘梯用） */
  buildingAt(x: number, z: number, m = 3): Building | null {
    for (const b of this.activation.all()) if (b.mode !== 'ruin' && b.contains(x, z, m)) return b;
    return null;
  }

  /* ───────────────────────── 撤离 ───────────────────────── */
  requestEvac(reason: string): void { this.evacReason = reason; }
  /** 楼塌了而玩家还在楼里 / 轿厢随楼坠落时，返回撤离原因（main 据此把玩家传送到安全点） */
  evacuateCheck(px: number, pz: number): string | null {
    if (this.evacReason) { const r = this.evacReason; this.evacReason = null; return r; }
    const a = this.active();
    if (a && a.failed && a.contains(px, pz, 4)) return '楼体坍塌，已把你撤离到安全区';
    return null;
  }
  safeSpot(x: number, z: number): { x: number; y: number; z: number } {
    let sx = x, sz = z;
    for (let it = 0; it < 4; it++) for (const b of this.activation.all()) {
      const f = b.layout.footprint, m = CONFIG.tools.safeMargin + 3;
      if (sx > f.minX - m && sx < f.maxX + m && sz > f.minZ - m && sz < f.maxZ + m) {
        const dl = sx - (f.minX - m), dr = f.maxX + m - sx, dt = sz - (f.minZ - m), db = f.maxZ + m - sz, mn = Math.min(dl, dr, dt, db);
        if (mn === db) sz = f.maxZ + m + 0.5; else if (mn === dl) sx = f.minX - m - 0.5; else if (mn === dr) sx = f.maxX + m + 0.5; else sz = f.minZ - m - 0.5;
      }
    }
    return { x: sx, y: Math.max(0, heightAt(sx, sz)), z: sz };
  }

  setTier(t: TierCfg): void { this.terrain.setTier(t); for (const b of this.activation.all()) b.setTier(t); }

  dispose(): void {
    this.activation.dispose(); this.terrain.dispose(); this.water.dispose(); this.scenery.dispose();
    this.escalators.forEach(e => e.view.dispose()); this.owned.forEach(o => o.dispose());
    this.d.scene.remove(this.terrain.group, this.water.mesh, this.scenery.group, this.extra);
  }
}
