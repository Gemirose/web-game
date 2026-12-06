/**
 * building.ts — 一栋"实景建筑"的全部内容（v2：三态）
 *
 *   dormant（休眠）：完整的外观 + 室内（楼板/核心筒/电梯/窗玻璃/灯带…）+ 电梯逻辑，可走进去、乘电梯；
 *                    没有结构求解器、没有 Rapier 刚体 —— 便宜，可以同时存在多栋。
 *   active（激活）  ：在休眠基础上挂上 StructureSolver + RigidBridge（共享的物理世界）；可锤、可布雷、可坍塌。
 *                    整个世界同一时刻只允许 maxActive 栋（默认 1）跑完整结构求解。
 *   ruin（废墟）    ：任务完成后，把所有节点的"最终位姿"固化在 InstancedMesh 里，拆掉求解器与物理 → 零持续成本，
 *                    玩家继续走远，废墟依旧留在原地。
 *
 * 渲染同步的核心（同原型）：每个节点有固定的 (组, 槽位)。
 *   还在结构上：矩阵=平移；转入刚体：矩阵=刚体位姿 × (节点初始位置 − 块质心)；粉碎：缩放为 0 并喷尘。
 * 求解器/桥接层的状态是唯一真相，这里只是"翻译成画面"。
 */
import * as THREE from 'three';
import { BuildingGraph, Kind, NState, StructureSolver, calibrate, makeConfig, type StructEvent } from './structure-solver.js';
import { DEFAULT_BRIDGE, RigidBridge, type Chunk } from './rigid-bridge.js';
import { CONFIG, type ArchName, type TierCfg } from './config.js';
import { MAT, buildLayout, type FacadeInfo, type Layout } from './layout.js';
import { Elevator, type ElevatorHealth } from './elevator.js';
import { ElevatorView, type CabinPose } from './elevator-view.js';
import type { Fx } from './dust.js';
import type { MaterialKit } from './materials.js';
import type { PhysicsWorld } from './physics.js';
import type { Wall } from './player.js';
import { dashTexture, labelTexture } from './textures.js';

type FailEvent = Extract<StructEvent, { t: 'fail' }>;

export interface BuildingHooks {
  onBlast(x: number, y: number, z: number): void;
  onImpact(x: number, y: number, z: number, strength: number): void;
  onFail(ev: FailEvent): void;
  onToast(msg: string): void;
  onCabinDetached(): void;                                   // 电梯随结构块脱离（玩家若在轿厢里要撤离）
  onCabinCrash(speed: number, x: number, y: number, z: number): void;
}
export interface BuildingEnv { scene: THREE.Scene; fx: Fx; tier: TierCfg; hooks: BuildingHooks; physics: PhysicsWorld; mats: MaterialKit }
export interface LotRef { id: string; x: number; z: number; archetype: ArchName; name: string }
export type BuildingMode = 'dormant' | 'active' | 'ruin';
export interface Pick { node: number; point: THREE.Vector3; normal: THREE.Vector3; dist: number }
export interface SimTimes { solver: number; physics: number }

interface Group { kind: Kind; mat: number; mesh: THREE.InstancedMesh; nodes: number[]; normal: THREE.Material; xray: THREE.Material; dynColor: boolean }
interface Charge { pos: THREE.Vector3; delay: number; fireAt: number; fired: boolean; obj: THREE.Group; led: THREE.Mesh }

/** 盒子几何，UV 按"米"烘焙：贴图在任意尺寸的面上密度一致，实例矩阵不需要缩放 */
function boxGeo(w: number, h: number, d: number, texM = 1): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, (uv.getX(i) * dims[f][0]) / texM, (uv.getY(i) * dims[f][1]) / texM); }
  uv.needsUpdate = true;
  return g;
}
const XR = ['#2fd0d8', '#e8c96a', '#ff6a3d'].map(c => new THREE.Color(c));
function utilColor(u: number, out: THREE.Color): void {
  const t = Math.max(0, Math.min(1, (u - 0.3) / 0.8));
  if (t < 0.5) out.copy(XR[0]).lerp(XR[1], t * 2); else out.copy(XR[1]).lerp(XR[2], (t - 0.5) * 2);
}
function disposeTree(o: THREE.Object3D): void {
  o.traverse(n => { const m = n as THREE.Mesh; if (m.geometry && !(n as THREE.Sprite).isSprite) m.geometry.dispose(); const mat = m.material as THREE.Material | undefined; if (mat) mat.dispose(); });
}
const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const IDQ = new THREE.Quaternion();

export class Building {
  readonly layout: Layout;
  readonly graph: BuildingGraph;
  readonly elevator: Elevator;
  readonly root = new THREE.Group();
  mode: BuildingMode = 'dormant';
  solver: StructureSolver | null = null;
  bridge: RigidBridge | null = null;
  simTime = 0; lastEventTime = -99; failed = false;
  times: SimTimes = { solver: 0, physics: 0 };

  private cfgSolver: ReturnType<typeof makeConfig>;
  private view: ElevatorView;
  private groups: Group[] = [];
  private nodeGroup: Int16Array; private nodeSlot: Int32Array;
  private hidden: Uint8Array; private tint: Float32Array; private dirty: Uint8Array;
  private columns: number[] = [];                        // Column + Core：透视着色/超载颤抖用
  private facadeByColumn = new Map<number, FacadeInfo[]>();
  private lightsBySlab = new Map<number, number[]>();
  private charges: Charge[] = []; private chargesArmed = false;
  private labelCache = new Map<string, THREE.CanvasTexture>();
  private ribbon = new THREE.Group();
  private owned: { dispose(): void }[] = [];
  private dustScale = 1; private dmgLoss: number;
  private floorAlive: boolean[]; private aliveT = 0;
  private health: ElevatorHealth;
  private riding = false;
  private cabinChunk = -1; private cabinY0 = 0; private cabinGone = false; private cabinAnchor = -1;
  private goneCause: 'damage' | 'crush' | 'debris' = 'debris';
  private poseP = new THREE.Vector3(); private poseQ = new THREE.Quaternion(); private pose: CabinPose = { pos: this.poseP, quat: this.poseQ };

  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v3 = new THREE.Vector3(); private v3b = new THREE.Vector3();
  private col = new THREE.Color();
  private xray = false; private hover = -1; private colorT = 0; private time = 0; private trickleT = 0;
  private sleepDone = new Set<number>(); private prevSpeed = new Map<number, number>(); private lastImpact = new Map<number, number>();
  private awake = 0;
  private shaking = new Set<number>(); private shakeTmp = new Set<number>();

  constructor(private env: BuildingEnv, readonly lot: LotRef) {
    const L = this.layout = buildLayout(lot.archetype, { x: lot.x, z: lot.z });
    this.graph = new BuildingGraph(L.specs, L.stories);
    this.cfgSolver = makeConfig(CONFIG.solver.designSF, { rStable: CONFIG.solver.rStable, uWarn: CONFIG.solver.uWarn, uCreep: CONFIG.solver.uCreep, crushHold: CONFIG.solver.crushHold });
    this.dmgLoss = this.cfgSolver.damageCapLoss;
    calibrate(this.graph, this.cfgSolver);               // 必须在"开局受损"之前：完好状态下 supportRatio≈1
    for (const i of L.preDamaged) this.graph.hp[i] *= CONFIG.building.preDamagedHp;
    this.dustScale = env.tier.dust / CONFIG.tiers.mid.dust;

    for (const f of L.facade) for (const c of [f.colA, f.colB]) { const a = this.facadeByColumn.get(c); if (a) a.push(f); else this.facadeByColumn.set(c, [f]); }
    for (const [s, l] of L.slabLights) { const a = this.lightsBySlab.get(s); if (a) a.push(l); else this.lightsBySlab.set(s, [l]); }
    const g = this.graph, n = g.n;
    for (let i = 0; i < n; i++) if (g.kind[i] === Kind.Column || g.kind[i] === Kind.Core) this.columns.push(i);

    /* ---- 渲染：按 (种类, 材质, 尺寸) 分组 InstancedMesh ---- */
    this.nodeGroup = new Int16Array(n).fill(-1); this.nodeSlot = new Int32Array(n);
    this.hidden = new Uint8Array(n); this.tint = new Float32Array(n);
    const byKey = new Map<string, number[]>();
    for (let i = 0; i < n; i++) {
      const key = `${g.kind[i]}:${L.matOf[i]}:${Math.round(g.half[3 * i] * 100)}:${Math.round(g.half[3 * i + 1] * 100)}:${Math.round(g.half[3 * i + 2] * 100)}`;
      (byKey.get(key) ?? byKey.set(key, []).get(key)!).push(i);
      this.tint[i] = 0.9 + ((i * 2654435761) % 1000) / 1000 * 0.18;
    }
    for (const nodes of byKey.values()) {
      const i0 = nodes[0], kind = g.kind[i0] as Kind, mat = L.matOf[i0];
      const geo = boxGeo(g.half[3 * i0] * 2, g.half[3 * i0 + 1] * 2, g.half[3 * i0 + 2] * 2);
      const pair = env.mats.pair(mat, L.style);
      const mesh = new THREE.InstancedMesh(geo, pair.normal, nodes.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; mesh.castShadow = mat !== MAT.LIGHT && mat !== MAT.GLASS; mesh.receiveShadow = mat !== MAT.LIGHT;
      const gi = this.groups.length;
      nodes.forEach((i, slot) => {
        this.nodeGroup[i] = gi; this.nodeSlot[i] = slot;
        mesh.setMatrixAt(slot, this.m4.makeTranslation(g.pos[3 * i], g.pos[3 * i + 1], g.pos[3 * i + 2]));
        mesh.setColorAt(slot, this.col.setRGB(this.tint[i], this.tint[i], this.tint[i]));
      });
      this.groups.push({ kind, mat, mesh, nodes, normal: pair.normal, xray: pair.xray, dynColor: pair.dynColor });
      this.owned.push(geo); this.root.add(mesh);
    }
    this.dirty = new Uint8Array(this.groups.length);

    /* ---- 电梯：逻辑 + 画面 ---- */
    const E = L.elevator;
    this.elevator = new Elevator(E.floorY, 0);
    this.elevator.ev.onCrash = sp => this.env.hooks.onCabinCrash(sp, E.cx, this.elevator.y, E.cz);
    this.view = new ElevatorView(E, env.mats);
    this.floorAlive = new Array(E.floors).fill(true);
    this.root.add(this.view.group);
    const gg = this.graph;
    this.health = {
      get machineOk() { return gg.state[E.machineNode] <= NState.Overloaded; },
      shaftOk: (f: number) => { const a = E.anchor[f]; return gg.state[a] <= NState.Overloaded && gg.state[a + 1] <= NState.Overloaded && gg.state[a + 2] <= NState.Overloaded; },
    };

    /* ---- 安全线（激活后显示）：离楼体投影 safeMargin 米的金色虚线框 ---- */
    const m = CONFIG.tools.safeMargin, f = L.footprint, x0 = f.minX - m, x1 = f.maxX + m, z0 = f.minZ - m, z1 = f.maxZ + m, dash = dashTexture();
    this.owned.push(dash);
    const rib = (cx: number, cz: number, len: number, rot: number) => {
      const t = dash.clone(); t.needsUpdate = true; t.repeat.set(len / 1.6, 1);
      const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.85, depthWrite: false }); this.owned.push(mat, t);
      const geo = new THREE.PlaneGeometry(len, 0.22); this.owned.push(geo);
      const r = new THREE.Mesh(geo, mat); r.rotation.set(-Math.PI / 2, 0, rot); r.position.set(cx, 0.16, cz); this.ribbon.add(r);
    };
    rib((x0 + x1) / 2, z0, x1 - x0, 0); rib((x0 + x1) / 2, z1, x1 - x0, 0); rib(x0, (z0 + z1) / 2, z1 - z0, Math.PI / 2); rib(x1, (z0 + z1) / 2, z1 - z0, Math.PI / 2);
    this.ribbon.visible = false; this.root.add(this.ribbon);

    env.scene.add(this.root);
    this.updateColors(true);
    this.refreshAlive(); this.view.update(this.elevator, null);
  }

  /* ───────────────────────── 模式切换 ───────────────────────── */
  /** 休眠 → 激活：挂上求解器与刚体桥接（静态碰撞体此时才创建），显示安全线 */
  activate(): void {
    if (this.mode !== 'dormant') return;
    const solver = this.solver = new StructureSolver(this.graph, this.cfgSolver);
    const bridge = this.bridge = new RigidBridge(this.env.physics.world, solver, { ...DEFAULT_BRIDGE, ...CONFIG.bridge, maxActiveBodies: this.env.tier.activeBodies });
    bridge.onDebris = n => this.dissolveNode(n);
    bridge.onChunk = (c, p) => this.onChunk(c, p);
    this.env.physics.attach(bridge);
    this.mode = 'active'; this.ribbon.visible = true; this.failed = false;
  }

  /** 激活 → 废墟：固化最终位姿，拆掉求解器与物理，视觉保留 */
  finish(): void {
    if (this.mode !== 'active' || !this.bridge) return;
    this.bridge.forEachChunkAll((c, pos, rot) => this.writeChunk(c, pos, rot));
    for (let gi = 0; gi < this.groups.length; gi++) this.groups[gi].mesh.instanceMatrix.needsUpdate = true;
    this.env.physics.detach(this.bridge); this.bridge.dispose();
    this.bridge = null; this.solver = null;
    for (const c of this.charges) { this.root.remove(c.obj); disposeTree(c.obj); }
    this.charges = []; this.chargesArmed = false;
    this.ribbon.visible = false; this.hover = -1;
    if (this.xray) this.setXray(false);
    this.mode = 'ruin';
  }

  setTier(t: TierCfg): void {
    this.env.tier = t; this.dustScale = t.dust / CONFIG.tiers.mid.dust;
    if (this.bridge) this.bridge.cfg.maxActiveBodies = t.activeBodies;
  }

  /* ───────────────────────── 拾取 ───────────────────────── */
  pick(o: THREE.Vector3, d: THREE.Vector3, maxDist: number): Pick | null {
    if (this.mode !== 'active') return null;
    const g = this.graph;
    let best = -1, bt = maxDist, bAxis = 0, bSign = 1;
    const oa = [o.x, o.y, o.z], da = [d.x, d.y, d.z];
    for (let i = 0; i < g.n; i++) {
      if (g.state[i] > NState.Overloaded || this.hidden[i]) continue;
      let t0 = 0, t1 = bt, axis = -1, sign = 1, miss = false;
      for (let a = 0; a < 3; a++) {
        const c = g.pos[3 * i + a], h = g.half[3 * i + a], lo = c - h, hi = c + h;
        if (Math.abs(da[a]) < 1e-9) { if (oa[a] < lo || oa[a] > hi) { miss = true; break; } continue; }
        const inv = 1 / da[a]; let ta = (lo - oa[a]) * inv, tb = (hi - oa[a]) * inv;
        if (ta > tb) { const s = ta; ta = tb; tb = s; }
        if (ta > t0) { t0 = ta; axis = a; sign = da[a] > 0 ? -1 : 1; }
        if (tb < t1) t1 = tb;
        if (t1 < t0) { miss = true; break; }
      }
      if (miss || axis < 0 || t0 >= bt) continue;
      bt = t0; best = i; bAxis = axis; bSign = sign;
    }
    if (best < 0) return null;
    const normal = new THREE.Vector3(); normal.setComponent(bAxis, bSign);
    return { node: best, point: o.clone().addScaledVector(d, bt), normal, dist: bt };
  }
  setHover(node: number): void { this.hover = node; }

  /* ───────────────────────── 工具 ───────────────────────── */
  hammer(p: Pick): void {
    if (!this.solver) return;
    this.solver.applyDamage(p.node, CONFIG.tools.hammerDamage);
    const { x, y, z } = p.point, glass = this.layout.matOf[p.node] === MAT.GLASS;
    this.env.fx.dust.emit(x, y, z, Math.round(7 * this.dustScale), { speed: 1.4, size: 1.0, life: 2.6, spread: 0.2 });
    this.env.fx.bits.emit(x, y, z, Math.round(5 * this.dustScale), 4, 0.1, glass);
    this.env.hooks.onImpact(x, y, z, 0.5);
  }

  placeCharge(p: Pick, delay: number): 'ok' | 'full' | 'armed' {
    if (this.chargesArmed) return 'armed';
    if (this.charges.length >= CONFIG.tools.maxCharges) return 'full';
    const obj = new THREE.Group();
    const body = new THREE.Mesh(boxGeo(0.34, 0.2, 0.12, 0.3), new THREE.MeshStandardMaterial({ color: '#2a373e', roughness: 0.6 }));
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: '#f4c968' })); led.position.set(0.11, 0.06, 0.075);
    const stripe = new THREE.Mesh(boxGeo(0.34, 0.03, 0.125, 0.3), new THREE.MeshBasicMaterial({ color: '#d9a640' })); stripe.position.y = -0.05;
    const key = delay.toFixed(1); let lt = this.labelCache.get(key);
    if (!lt) { lt = labelTexture(delay === 0 ? '0' : key + 's'); this.labelCache.set(key, lt); }
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: lt, transparent: true, depthWrite: false, fog: false })); label.scale.set(0.5, 0.25, 1); label.position.set(0, 0.28, 0.1);
    obj.add(body, led, stripe, label);
    obj.position.copy(p.point).addScaledVector(p.normal, 0.07);
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.normal);
    this.root.add(obj);
    this.charges.push({ pos: obj.position.clone(), delay, fireAt: 0, fired: false, obj, led });
    return 'ok';
  }
  get chargeCount(): number { return this.charges.length; }
  get armed(): boolean { return this.chargesArmed; }
  get pendingCharges(): number { return this.charges.filter(c => !c.fired).length; }

  detonate(): number {
    if (this.chargesArmed) return -1;
    const live = this.charges.filter(c => !c.fired);
    if (live.length === 0) return 0;
    this.chargesArmed = true;
    for (const c of live) c.fireAt = this.simTime + c.delay;
    return live.length;
  }

  private tickCharges(): void {
    if (!this.chargesArmed || !this.solver) return;
    const T = CONFIG.tools, fx = this.env.fx;
    for (const c of this.charges) {
      if (c.fired || this.simTime < c.fireAt) continue;
      c.fired = true; c.obj.visible = false;
      const { x, y, z } = c.pos;
      this.solver.applyBlast(x, y, z, T.chargeRadius, T.chargeEnergy);
      const s = this.dustScale;
      fx.flash.fire(x, y, z, 7);
      fx.dust.emit(x, y, z, Math.round(46 * s), { speed: 5.5, up: 0.4, size: 2.8, growth: 1.8, life: 5.5, spread: 0.8 });
      fx.bits.emit(x, y, z, Math.round(16 * s), 9, 0.2);
      this.env.hooks.onBlast(x, y, z); this.lastEventTime = this.simTime;
    }
    if (this.charges.every(c => c.fired)) {
      this.chargesArmed = false;
      for (const c of this.charges) { this.root.remove(c.obj); disposeTree(c.obj); }
      this.charges = [];
    }
  }

  /* ───────────────────────── 模拟步 ───────────────────────── */
  /** 激活态：定时雷 → 求解器 → 事件分发（转刚体）。Rapier 步进由 PhysicsWorld 统一做一次 */
  preStep(dt: number): SimTimes {
    this.simTime += dt;
    if (this.mode !== 'active' || !this.solver) { this.times.solver = 0; return this.times; }
    this.tickCharges();
    const t0 = performance.now();
    this.solver.update(dt);
    for (const ev of this.solver.drain()) this.handleEvent(ev);
    this.times.solver = performance.now() - t0;
    return this.times;
  }

  /** 电梯：休眠/激活都要跑（玩家可以乘电梯），废墟不跑。px,py,pz 用于门光幕 */
  stepElevator(dt: number, px: number, py: number, pz: number): void {
    if (this.mode === 'ruin') return;
    const E = this.layout.elevator;
    const blocked = Math.abs(px - E.cx) < 0.8 && Math.abs(pz - E.frontZ) < 1.2 && Math.abs(py - this.elevator.y) < 1.3;
    this.elevator.update(dt, this.health, blocked);
  }

  private handleEvent(ev: StructEvent): void {
    if (!this.bridge) return;
    if (ev.t === 'gone') { this.goneCause = ev.cause; this.bridge.onSolverEvent(ev); this.goneCause = 'debris'; this.afterGone(ev.node); this.lastEventTime = this.simTime; }
    else if (ev.t === 'fail') { this.failed = true; this.bridge.onSolverEvent(ev); this.env.hooks.onFail(ev); this.lastEventTime = this.simTime; }
  }

  private afterGone(node: number): void {
    const g = this.graph, s = this.solver!;
    const fl = this.facadeByColumn.get(node);
    if (fl) for (const f of fl) {
      if (g.state[f.node] > NState.Overloaded) continue;
      if (g.state[f.colA] >= NState.Detached && g.state[f.colB] >= NState.Detached) s.destroyNode(f.node, 'damage');   // 墙/玻璃两端的柱都没了 → 它也掉
    }
    const ls = this.lightsBySlab.get(node);
    if (ls) for (const l of ls) if (g.state[l] <= NState.Overloaded) s.destroyNode(l, 'damage');                          // 楼板没了 → 吊在下面的灯带也掉
  }

  /** 新刚体块诞生：若电梯轿厢所在层的井壁在这个块里 → 轿厢跟着这个块走 */
  private onChunk(c: Chunk, parent: Chunk | null): void {
    const el = this.elevator, E = this.layout.elevator;
    if (el.status === 'wrecked') return;
    if (parent === null) {
      if (el.status === 'detached') return;
      const st = Math.max(0, Math.min(E.floors - 1, Math.floor((el.y + 1) / this.layout.storyH)));
      if (c.nodes.includes(E.anchor[st])) {
        this.cabinChunk = c.id; this.cabinY0 = el.y; this.cabinAnchor = E.anchor[st];
        el.setStatus('detached'); this.env.hooks.onCabinDetached();
      }
    } else if (this.cabinChunk === parent.id && c.nodes.includes(this.cabinAnchor)) this.cabinChunk = c.id;
  }

  /* ───────────────────────── 渲染同步 ───────────────────────── */
  private writeChunk(c: Chunk, pos: { x: number; y: number; z: number }, rot: { x: number; y: number; z: number; w: number }): void {
    const g = this.graph;
    this.q.set(rot.x, rot.y, rot.z, rot.w);
    for (const i of c.nodes) {
      if (this.hidden[i]) continue;
      this.v3.set(g.pos[3 * i] - c.com0.x, g.pos[3 * i + 1] - c.com0.y, g.pos[3 * i + 2] - c.com0.z).applyQuaternion(this.q).add(this.v3b.set(pos.x, pos.y, pos.z));
      const gi = this.nodeGroup[i];
      this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], this.m4.compose(this.v3, this.q, ONE)); this.dirty[gi] = 1;
    }
  }

  syncVisuals(dt: number): void {
    this.time += dt;
    const g = this.graph;
    this.dirty.fill(0);
    let awake = 0;

    if (this.bridge) {
      this.bridge.forEachChunk((c, pos, rot, sleeping) => {
        if (sleeping) { if (this.sleepDone.has(c.id)) return; this.sleepDone.add(c.id); } else { this.sleepDone.delete(c.id); awake++; }
        this.writeChunk(c, pos, rot);
        if (!sleeping) this.detectImpact(c, pos, rot);
      });
    }
    this.awake = awake;

    /* 超载的承重构件：颤抖 + 渗尘（不说数字，让玩家"看到"结构在受力） */
    this.trickleT -= dt;
    const emit = this.trickleT <= 0; if (emit) this.trickleT = 0.14;
    const now = this.shakeTmp; now.clear();
    if (this.mode === 'active') for (const i of this.columns) {
      if (g.state[i] !== NState.Overloaded || g.block[i] >= 0 || this.hidden[i]) continue;
      now.add(i);
      const a = 0.006 + 0.02 * g.overload[i], gi = this.nodeGroup[i];
      this.v3.set(g.pos[3 * i] + (Math.random() - 0.5) * a, g.pos[3 * i + 1], g.pos[3 * i + 2] + (Math.random() - 0.5) * a);
      this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], this.m4.compose(this.v3, IDQ, ONE)); this.dirty[gi] = 1;
      if (emit) { const hy = g.half[3 * i + 1]; this.env.fx.dust.emit(g.pos[3 * i], g.pos[3 * i + 1] + (Math.random() < 0.5 ? hy : -hy), g.pos[3 * i + 2], Math.max(1, Math.round(2 * this.dustScale)), { speed: 0.7, size: 0.9, life: 2.4, spread: 0.5 }); }
    }
    for (const i of this.shaking) if (!now.has(i) && !this.hidden[i] && g.block[i] < 0 && g.state[i] <= NState.Overloaded) {
      const gi = this.nodeGroup[i]; this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], this.m4.makeTranslation(g.pos[3 * i], g.pos[3 * i + 1], g.pos[3 * i + 2])); this.dirty[gi] = 1;
    }
    this.shakeTmp = this.shaking; this.shaking = now;

    const blink = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.time * (this.chargesArmed ? 14 : 2.4)));
    for (const c of this.charges) (c.led.material as THREE.MeshBasicMaterial).color.set('#f4c968').multiplyScalar(blink);

    this.colorT -= dt;
    if (this.colorT <= 0) { if (this.mode === 'active' || this.xray) this.updateColors(false); this.colorT = this.xray ? 0.05 : 0.083; }

    /* 电梯画面：存活楼层(0.25s 刷新) + 轿厢位姿（脱离时跟随刚体块） */
    this.aliveT -= dt; if (this.aliveT <= 0) { this.aliveT = 0.25; this.refreshAlive(); }
    let pose: CabinPose | null = null;
    if (this.elevator.status === 'detached') {
      const c = this.bridge?.getChunk(this.cabinChunk);
      if (c) {
        const E = this.layout.elevator, p = c.body.translation(), r = c.body.rotation();
        this.poseQ.set(r.x, r.y, r.z, r.w);
        this.poseP.set(E.cx - c.com0.x, this.cabinY0 - c.com0.y, E.cz - c.com0.z).applyQuaternion(this.poseQ).add(this.v3b.set(p.x, p.y, p.z));
        pose = this.pose;
      } else if (!this.cabinGone && this.mode === 'active') { this.cabinGone = true; this.view.hideCabin(); }   // 块被溶解成尘：轿厢一起碎了
    }
    if (!this.cabinGone) this.view.update(this.elevator, pose);

    for (let gi = 0; gi < this.groups.length; gi++) if (this.dirty[gi]) this.groups[gi].mesh.instanceMatrix.needsUpdate = true;
  }

  private refreshAlive(): void {
    const E = this.layout.elevator, g = this.graph;
    for (let f = 0; f < E.floors; f++) { const a = E.anchor[f]; this.floorAlive[f] = g.state[a + 3] <= NState.Overloaded && g.state[a + 4] <= NState.Overloaded && g.state[a] <= NState.Overloaded; }
    this.view.setFloorAlive(this.floorAlive);
  }

  private dissolveNode(i: number): void {
    if (this.hidden[i]) return;
    this.hidden[i] = 1;
    const gi = this.nodeGroup[i];
    this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], ZERO_M); this.dirty[gi] = 1;
    const g = this.graph, kind = g.kind[i] as Kind, mat = this.layout.matOf[i], fx = this.env.fx, s = this.dustScale;
    const x = g.pos[3 * i], y = g.pos[3 * i + 1], z = g.pos[3 * i + 2], big = this.goneCause === 'crush' ? 1.5 : 1;
    if (mat === MAT.GLASS) { fx.bits.emit(x, y, z, Math.round(7 * s) + 1, 6, 0.09, true); fx.dust.emit(x, y, z, Math.max(1, Math.round(2 * s)), { speed: 1.8, size: 1.3, life: 3 }); return; }
    if (mat === MAT.LIGHT) { fx.bits.emit(x, y, z, 1, 3, 0.07); return; }
    const base = kind === Kind.Slab ? 20 : (kind === Kind.Column || kind === Kind.Core) ? 16 : 7;
    fx.dust.emit(x, y, z, Math.round(base * big * s), { speed: kind === Kind.Slab ? 3.6 : 2.6, size: kind === Kind.Slab ? 3.2 : 2.2, life: 4.8, spread: 0.9 });
    if (kind !== Kind.Facade) fx.bits.emit(x, y, z, Math.round(4 * s), 5, 0.16);
  }

  /** 刚体块急剧减速 = 撞击：喷尘、溅碎块、抖相机；大块落地再加一圈地面冲击波 */
  private detectImpact(c: Chunk, pos: { x: number; y: number; z: number }, rot: { x: number; y: number; z: number; w: number }): void {
    const v = c.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
    const prev = this.prevSpeed.get(c.id) ?? sp; this.prevSpeed.set(c.id, sp);
    const dv = prev - sp;
    if (dv < 3.5 || c.mass < 6000) return;
    const last = this.lastImpact.get(c.id) ?? -9;
    if (this.time - last < 0.25) return;
    this.lastImpact.set(c.id, this.time);
    const g = this.graph, i = c.nodes[Math.floor(Math.random() * c.nodes.length)], fx = this.env.fx, S = this.dustScale;
    this.q.set(rot.x, rot.y, rot.z, rot.w);
    this.v3.set(g.pos[3 * i] - c.com0.x, g.pos[3 * i + 1] - c.com0.y, g.pos[3 * i + 2] - c.com0.z).applyQuaternion(this.q);
    const x = pos.x + this.v3.x, y = Math.max(0.3, pos.y + this.v3.y), z = pos.z + this.v3.z;
    const s = Math.min(1, dv / 14) * Math.min(1, Math.pow(c.mass / 2e5, 0.25));
    fx.dust.emit(x, y, z, Math.round((8 + 26 * s) * S), { speed: 3 + 5 * s, size: 2.4 + 1.6 * s, life: 5, spread: 1.5 });
    fx.bits.emit(x, y, z, Math.round(6 * s * S) + 1, 4 + 6 * s, 0.16);
    if (CONFIG.look.dustWave && s > 0.55 && y < 6) fx.dust.emitRing(x, 0.2, z, 2 + 6 * s, Math.round((14 + 30 * s) * S), 40 + 30 * s, 5 + 3 * s, 8);   // 落地冲击波
    this.env.hooks.onImpact(x, y, z, s); this.lastEventTime = this.simTime;
    if (this.prevSpeed.size > 1500) { this.prevSpeed.clear(); this.lastImpact.clear(); }
  }

  private nodeColor(i: number, out: THREE.Color): void {
    const g = this.graph, t = this.tint[i];
    if (this.xray && (g.kind[i] === Kind.Column || g.kind[i] === Kind.Core)) {
      if (g.state[i] > NState.Overloaded) { out.setRGB(0.16, 0.2, 0.24); return; }
      utilColor(g.load[i] / Math.max(1, g.cap0[i] * (1 - this.dmgLoss * g.damage(i))), out);
      if (g.state[i] === NState.Overloaded) out.multiplyScalar(1.2 + 0.3 * Math.sin(this.time * 12));
      return;
    }
    const d = g.damage(i), k = t * (1 - 0.62 * d);
    out.setRGB(k * (1 + 0.04 * d), k * (1 - 0.03 * d), k * (1 - 0.1 * d));
    if (g.state[i] === NState.Overloaded) { const p = 0.5 + 0.5 * Math.sin(this.time * 9); out.r *= 1 + 0.35 * p; out.g *= 1 + 0.18 * p; }
    if (i === this.hover && !this.xray) { out.multiplyScalar(1.45); out.r += 0.18; out.g += 0.12; }
  }
  private updateColors(all: boolean): void {
    for (let gi = 0; gi < this.groups.length; gi++) {
      const G = this.groups[gi];
      if (!G.dynColor || (this.mode === 'ruin' && !all)) continue;
      if (this.xray && G.kind !== Kind.Column && G.kind !== Kind.Core && !all) continue;
      for (let s = 0; s < G.nodes.length; s++) { this.nodeColor(G.nodes[s], this.col); G.mesh.setColorAt(s, this.col); }
      if (G.mesh.instanceColor) G.mesh.instanceColor.needsUpdate = true;
    }
  }
  setXray(on: boolean): void {
    this.xray = on;
    for (const G of this.groups) { G.mesh.material = on ? G.xray : G.normal; G.mesh.castShadow = !on && G.mat !== MAT.LIGHT && G.mat !== MAT.GLASS; }
    this.updateColors(true);
  }

  /* ───────────────────────── 行走：楼板 / 障碍 / 电梯 ───────────────────────── */
  private inFootprint(x: number, z: number, m: number): boolean {
    const f = this.layout.footprint; return x >= f.minX - m && x <= f.maxX + m && z >= f.minZ - m && z <= f.maxZ + m;
  }
  /** 楼板（取不高于脚+台阶的最高一层有板处）。无则 -Infinity，由世界回落到地形 */
  groundY(x: number, z: number, feetY: number): number {
    if (this.mode === 'ruin' || !this.inFootprint(x, z, 0)) return -Infinity;
    const L = this.layout, g = this.graph, step = CONFIG.player.step;
    for (let k = L.stories - 1; k >= 1; k--) {
      const y = k * L.storyH; if (y > feetY + step) continue;
      for (const id of L.slabsByStory[k - 1]) {
        if (g.state[id] > NState.Overloaded) continue;
        if (Math.abs(x - g.pos[3 * id]) <= g.half[3 * id] && Math.abs(z - g.pos[3 * id + 2]) <= g.half[3 * id + 2]) return y;
      }
    }
    return -Infinity;
  }
  walls(x: number, z: number, feetY: number, out: Wall[]): void {
    if (this.mode === 'ruin' || !this.inFootprint(x, z, 1.2)) return;
    const L = this.layout, g = this.graph, s = Math.max(0, Math.min(L.stories - 1, Math.round(feetY / L.storyH)));
    for (const b of L.blockersByStory[s]) for (const n of b.nodes) if (g.state[n] <= NState.Overloaded) { out.push(b); break; }
    this.elevatorWalls(s, out);
  }
  private elevatorWalls(s: number, out: Wall[]): void {
    const el = this.elevator, E = this.layout.elevator, C = CONFIG.elevator, dw = C.doorW / 2;
    const intact = el.status === 'ok' || el.status === 'jammed';
    const atFloor = intact && Math.abs(el.y - E.floorY[s]) < 0.06;
    const o = atFloor ? dw * el.door : 0;
    const leaves = (zc: number) => {
      if (o < dw - 0.01) { out.push({ minX: E.cx - dw, maxX: E.cx - o, minZ: zc - 0.05, maxZ: zc + 0.05 }); out.push({ minX: E.cx + o, maxX: E.cx + dw, minZ: zc - 0.05, maxZ: zc + 0.05 }); }
    };
    if (this.floorAlive[s]) leaves(E.frontZ);                                    // 层门
    if (intact && (this.riding || atFloor)) {                                    // 轿厢三面壁 + 轿门
      const hw = C.cabinHW, hd = C.cabinHD;
      out.push({ minX: E.cx - hw - 0.04, maxX: E.cx - hw + 0.04, minZ: E.cz - hd, maxZ: E.cz + hd });
      out.push({ minX: E.cx + hw - 0.04, maxX: E.cx + hw + 0.04, minZ: E.cz - hd, maxZ: E.cz + hd });
      out.push({ minX: E.cx - hw, maxX: E.cx + hw, minZ: E.cz - hd - 0.04, maxZ: E.cz - hd + 0.04 });
      leaves(E.cz + hd);
    }
  }
  /** 玩家在轿厢里 → 轿厢地板高度 */
  rideY(x: number, z: number, feetY: number): number | null {
    const el = this.elevator, E = this.layout.elevator, C = CONFIG.elevator;
    const intact = el.status === 'ok' || el.status === 'jammed';
    if (this.mode !== 'ruin' && intact && Math.abs(x - E.cx) < C.cabinHW - 0.02 && Math.abs(z - E.cz) < C.cabinHD - 0.02 && Math.abs(feetY - el.y) < 0.5) { this.riding = true; return el.y; }
    this.riding = false; return null;
  }
  /** 玩家身在哪一层（按脚下高度取整） */
  playerFloor(y: number): number { return Math.max(0, Math.min(this.layout.stories - 1, Math.round(y / this.layout.storyH))); }
  /** 呼梯按钮：玩家在该层且离按钮 < 2.4m 时返回楼层，否则 -1（朝向检查在 interact.ts） */
  nearHallPanel(px: number, py: number, pz: number): number {
    if (this.mode === 'ruin') return -1;
    const E = this.layout.elevator, f = this.playerFloor(py);
    if (Math.abs(py - E.floorY[f]) > 0.7 || !this.floorAlive[f]) return -1;
    const dx = px - E.panel.x, dz = pz - E.panel.z;
    return dx * dx + dz * dz <= 2.4 * 2.4 ? f : -1;
  }
  get panelPos(): { x: number; y: number; z: number } { const E = this.layout.elevator; return { x: E.panel.x, y: E.floorY[0] + 1.2, z: E.panel.z }; }
  get isRiding(): boolean { return this.riding; }
  contains(x: number, z: number, m = 0): boolean { return this.inFootprint(x, z, m); }

  /* ───────────────────────── 查询 ───────────────────────── */
  isSafe(x: number, z: number): boolean { return !this.inFootprint(x, z, CONFIG.tools.safeMargin); }
  isActive(): boolean { return this.awake > 0 || this.pendingCharges > 0 || this.simTime - this.lastEventTime < 0.6; }
  stats(): { bodies: number; awake: number; charges: number } { return { bodies: this.bridge?.activeBodies ?? 0, awake: this.awake, charges: this.charges.length }; }

  dispose(): void {
    if (this.bridge) { this.env.physics.detach(this.bridge); this.bridge.dispose(); this.bridge = null; }
    this.env.scene.remove(this.root);
    for (const G of this.groups) G.mesh.dispose();
    for (const c of this.charges) disposeTree(c.obj);
    this.view.dispose();
    this.owned.forEach(d => d.dispose());
    this.labelCache.forEach(t => t.dispose());
  }
}
