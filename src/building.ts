/**
 * building.ts — 一栋楼的全部"活"内容：
 *   layout(纯数据) → BuildingGraph → 校准 → StructureSolver → Rapier 世界 + RigidBridge
 *   同时生成 Three 的 InstancedMesh（按节点类型/尺寸分组，一组一次 draw call）。
 *
 * 渲染同步的核心：每个节点有固定的 (组, 槽位)。
 *   · 还连在结构上的节点：矩阵 = 平移（初始位置），不动；
 *   · 被求解器判为失稳并转入刚体的节点：每帧矩阵 = 刚体位姿 × (节点初始位置 − 块质心)；
 *   · 粉碎/溶解的节点：矩阵缩放为 0，并在原地喷尘。
 * 求解器/桥接层的状态是唯一真相，这里只是"翻译成画面"。
 */
import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { BuildingGraph, Kind, NState, StructureSolver, calibrate, makeConfig, type StructEvent } from './structure-solver.js';
import { DEFAULT_BRIDGE, RigidBridge, type Chunk } from './rigid-bridge.js';
import { CONFIG, type TierCfg } from './config.js';
import { buildLayout, MAT, type Blocker, type FacadeInfo, type Layout } from './layout.js';
import type { Fx } from './dust.js';
import { brickTexture, concreteTexture, labelTexture } from './textures.js';

type FailEvent = Extract<StructEvent, { t: 'fail' }>;

export interface BuildingHooks {
  onBlast(x: number, y: number, z: number): void;
  onImpact(x: number, y: number, z: number, strength: number): void;
  onFail(ev: FailEvent): void;
  onToast(msg: string): void;
}
export interface Pick { node: number; point: THREE.Vector3; normal: THREE.Vector3; dist: number }
export interface SimTimes { solver: number; physics: number }

interface Group { kind: Kind; mesh: THREE.InstancedMesh; nodes: number[]; normal: THREE.Material; xray: THREE.Material }
interface Charge { pos: THREE.Vector3; delay: number; fireAt: number; fired: boolean; obj: THREE.Group; led: THREE.Mesh }

/** 盒子几何，UV 按"米"烘焙：贴图在任意尺寸的面上密度一致，实例矩阵不需要缩放 */
function boxGeo(w: number, h: number, d: number, texM = 1): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];   // +x −x +y −y +z −z
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v; uv.setXY(i, (uv.getX(i) * dims[f][0]) / texM, (uv.getY(i) * dims[f][1]) / texM);
  }
  uv.needsUpdate = true;
  return g;
}

const XR = ['#2fd0d8', '#e8c96a', '#ff6a3d'].map(c => new THREE.Color(c));
function utilColor(u: number, out: THREE.Color): void {
  const t = Math.max(0, Math.min(1, (u - 0.3) / 0.8));
  if (t < 0.5) out.copy(XR[0]).lerp(XR[1], t * 2); else out.copy(XR[1]).lerp(XR[2], (t - 0.5) * 2);
}

/** 释放一个对象树的几何与材质；Sprite 的几何是 three 内部共享的，不能释放 */
function disposeTree(o: THREE.Object3D): void {
  o.traverse(n => {
    const m = n as THREE.Mesh;
    if (m.geometry && !(n as THREE.Sprite).isSprite) m.geometry.dispose();
    const mat = m.material as THREE.Material | undefined;
    if (mat) mat.dispose();
  });
}

const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const IDQ = new THREE.Quaternion();

export class Building {
  readonly layout: Layout;
  readonly graph: BuildingGraph;
  readonly solver: StructureSolver;
  readonly world: RAPIER.World;
  readonly bridge: RigidBridge;
  readonly root = new THREE.Group();
  simTime = 0;
  lastEventTime = -99;
  times: SimTimes = { solver: 0, physics: 0 };

  private groups: Group[] = [];
  private nodeGroup: Int16Array; private nodeSlot: Int32Array;
  private hidden: Uint8Array; private tint: Float32Array;
  private dirty: Uint8Array;
  private columns: number[] = [];
  private facadeByColumn = new Map<number, FacadeInfo[]>();
  private charges: Charge[] = []; private chargesArmed = false;
  private labelCache = new Map<string, THREE.CanvasTexture>();
  private textures: THREE.Texture[] = [];
  private disposables: { dispose(): void }[] = [];
  private blockerCache: Blocker[] = [];
  private goneCause: 'damage' | 'crush' | 'debris' = 'debris';
  private dustScale = 1;
  private dmgLoss: number;

  // 每帧临时对象（避免 GC）
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v3 = new THREE.Vector3(); private v3b = new THREE.Vector3();
  private col = new THREE.Color();
  // 渲染态
  private xray = false; private hover = -1; private colorT = 0; private time = 0; private trickleT = 0;
  private sleepDone = new Set<number>(); private prevSpeed = new Map<number, number>(); private lastImpact = new Map<number, number>();
  private awake = 0;
  private shaking = new Set<number>(); private shakeTmp = new Set<number>();

  constructor(private scene: THREE.Scene, private fx: Fx, tier: TierCfg, private hooks: BuildingHooks) {
    /* ---- 数据与求解器 ---- */
    this.layout = buildLayout();
    const L = this.layout;
    this.graph = new BuildingGraph(L.specs, L.stories);
    const cfg = makeConfig(CONFIG.solver.designSF, {
      rStable: CONFIG.solver.rStable, uWarn: CONFIG.solver.uWarn, uCreep: CONFIG.solver.uCreep, crushHold: CONFIG.solver.crushHold,
    });
    this.dmgLoss = cfg.damageCapLoss;
    calibrate(this.graph, cfg);                                       // 必须在"开局受损"之前：完好状态下 supportRatio≈1
    for (const i of L.preDamaged) this.graph.hp[i] *= CONFIG.building.preDamagedHp;
    this.solver = new StructureSolver(this.graph, cfg);

    /* ---- Rapier ---- */
    this.world = new RAPIER.World({ x: 0, y: CONFIG.sim.gravity, z: 0 });
    this.world.timestep = CONFIG.sim.dt;
    const ip = this.world.integrationParameters as unknown as Record<string, number>;
    if ('numSolverIterations' in ip) ip.numSolverIterations = CONFIG.sim.solverIterations;
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(320, 1, 330).setTranslation(0, -1, -115).setFriction(0.9));   // 地面，上表面 y=0

    this.bridge = new RigidBridge(this.world, this.solver, { ...DEFAULT_BRIDGE, ...CONFIG.bridge, maxActiveBodies: tier.activeBodies });
    this.bridge.onDebris = n => this.dissolveNode(n);
    this.dustScale = tier.dust / CONFIG.tiers.mid.dust;

    for (const f of L.facade) for (const c of [f.colA, f.colB]) {
      const a = this.facadeByColumn.get(c); if (a) a.push(f); else this.facadeByColumn.set(c, [f]);
    }
    for (let i = 0; i < this.graph.n; i++) if (this.graph.kind[i] === Kind.Column) this.columns.push(i);

    /* ---- 渲染：按 (种类, 尺寸) 分组 InstancedMesh ---- */
    const g = this.graph, n = g.n;
    this.nodeGroup = new Int16Array(n).fill(-1); this.nodeSlot = new Int32Array(n);
    this.hidden = new Uint8Array(n); this.tint = new Float32Array(n);
    const concrete = concreteTexture(256), brick = brickTexture(256);
    this.textures.push(concrete, brick);
    const matConcrete = new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.92, metalness: 0 });
    const matBrick = new THREE.MeshStandardMaterial({ map: brick, roughness: 0.95, metalness: 0 });
    const matGlass = new THREE.MeshStandardMaterial({ color: '#7fb2c4', roughness: 0.18, metalness: 0.45, transparent: true, opacity: 0.55 });
    const matMetal = new THREE.MeshStandardMaterial({ color: '#5d6d75', roughness: 0.45, metalness: 0.7 });
    const matLight = new THREE.MeshBasicMaterial({ color: '#ffe9b8' });
    const matByMat: THREE.Material[] = [matConcrete, matBrick, matGlass, matMetal, matLight];
    const xrayCol = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const xraySlab = new THREE.MeshBasicMaterial({ color: '#3a93a8', wireframe: true, transparent: true, opacity: 0.2, depthWrite: false });
    const xrayWall = new THREE.MeshBasicMaterial({ color: '#c9a45e', wireframe: true, transparent: true, opacity: 0.1, depthWrite: false });
    this.disposables.push(matConcrete, matBrick, matGlass, matMetal, matLight, xrayCol, xraySlab, xrayWall);

    const byKey = new Map<string, number[]>();
    for (let i = 0; i < n; i++) {
      const key = `${g.kind[i]}:${L.matOf[i]}:${Math.round(g.half[3 * i] * 100)}:${Math.round(g.half[3 * i + 1] * 100)}:${Math.round(g.half[3 * i + 2] * 100)}`;
      (byKey.get(key) ?? byKey.set(key, []).get(key)!).push(i);
      this.tint[i] = 0.9 + ((i * 2654435761) % 1000) / 1000 * 0.18;     // 每个节点固定的深浅差，看起来不"复制粘贴"
    }
    for (const nodes of byKey.values()) {
      const i0 = nodes[0], kind = g.kind[i0] as Kind;
      const geo = boxGeo(g.half[3 * i0] * 2, g.half[3 * i0 + 1] * 2, g.half[3 * i0 + 2] * 2);
      const normal = matByMat[L.matOf[i0]] ?? matConcrete;
      const xray = kind === Kind.Column || kind === Kind.Core ? xrayCol : kind === Kind.Facade || kind === Kind.Fixture ? xrayWall : xraySlab;
      const mesh = new THREE.InstancedMesh(geo, normal, nodes.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
      const gi = this.groups.length;
      nodes.forEach((i, slot) => {
        this.nodeGroup[i] = gi; this.nodeSlot[i] = slot;
        mesh.setMatrixAt(slot, this.m4.makeTranslation(g.pos[3 * i], g.pos[3 * i + 1], g.pos[3 * i + 2]));
        mesh.setColorAt(slot, this.col.setRGB(this.tint[i], this.tint[i], this.tint[i]));
      });
      this.groups.push({ kind, mesh, nodes, normal, xray });
      this.disposables.push(geo);
      this.root.add(mesh);
    }
    this.dirty = new Uint8Array(this.groups.length);
    scene.add(this.root);
    this.updateColors(true);
  }

  /* ───────────────────────── 画质 ───────────────────────── */
  setTier(t: TierCfg): void {
    this.bridge.cfg.maxActiveBodies = t.activeBodies;
    this.dustScale = t.dust / CONFIG.tiers.mid.dust;
  }

  /* ───────────────────────── 拾取（射线 vs 仍在结构上的节点 AABB） ───────────────────────── */
  pick(o: THREE.Vector3, d: THREE.Vector3, maxDist: number): Pick | null {
    const g = this.graph;
    let best = -1, bt = maxDist, bAxis = 0, bSign = 1;
    const oa = [o.x, o.y, o.z], da = [d.x, d.y, d.z];
    for (let i = 0; i < g.n; i++) {
      if (g.state[i] > NState.Overloaded || this.hidden[i]) continue;
      let t0 = 0, t1 = bt, axis = -1, sign = 1, miss = false;
      for (let a = 0; a < 3; a++) {
        const c = g.pos[3 * i + a], h = g.half[3 * i + a], lo = c - h, hi = c + h;
        if (Math.abs(da[a]) < 1e-9) { if (oa[a] < lo || oa[a] > hi) { miss = true; break; } continue; }
        const inv = 1 / da[a];
        let ta = (lo - oa[a]) * inv, tb = (hi - oa[a]) * inv;
        if (ta > tb) { const s = ta; ta = tb; tb = s; }
        if (ta > t0) { t0 = ta; axis = a; sign = da[a] > 0 ? -1 : 1; }
        if (tb < t1) t1 = tb;
        if (t1 < t0) { miss = true; break; }
      }
      if (miss || axis < 0 || t0 >= bt) continue;                    // axis<0：射线起点在盒内，忽略
      bt = t0; best = i; bAxis = axis; bSign = sign;
    }
    if (best < 0) return null;
    const normal = new THREE.Vector3(); normal.setComponent(bAxis, bSign);
    return { node: best, point: o.clone().addScaledVector(d, bt), normal, dist: bt };
  }

  setHover(node: number): void { this.hover = node; }

  /* ───────────────────────── 工具 ───────────────────────── */
  /** 破拆锤：对命中的静态节点施加单点冲击 */
  hammer(p: Pick): void {
    this.solver.applyDamage(p.node, CONFIG.tools.hammerDamage);
    const { x, y, z } = p.point;
    this.fx.dust.emit(x, y, z, Math.round(7 * this.dustScale), { speed: 1.4, size: 1.0, life: 2.6, spread: 0.2 });
    this.fx.bits.emit(x, y, z, Math.round(5 * this.dustScale), 4, 0.1);
    this.hooks.onImpact(x, y, z, 0.5);
  }

  /** 布雷：在命中点贴一枚带延时的装药。返回 ok / full / armed */
  placeCharge(p: Pick, delay: number): 'ok' | 'full' | 'armed' {
    if (this.chargesArmed) return 'armed';
    if (this.charges.length >= CONFIG.tools.maxCharges) return 'full';
    const obj = new THREE.Group();
    const body = new THREE.Mesh(boxGeo(0.34, 0.2, 0.12, 0.3), new THREE.MeshStandardMaterial({ color: '#2a373e', roughness: 0.6 }));
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: '#f4c968' }));
    led.position.set(0.11, 0.06, 0.075);
    const stripe = new THREE.Mesh(boxGeo(0.34, 0.03, 0.125, 0.3), new THREE.MeshBasicMaterial({ color: '#d9a640' }));
    stripe.position.y = -0.05;
    const key = delay.toFixed(1);
    let lt = this.labelCache.get(key);
    if (!lt) { lt = labelTexture(delay === 0 ? '0' : key + 's'); this.labelCache.set(key, lt); }
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: lt, transparent: true, depthWrite: false, fog: false }));
    label.scale.set(0.5, 0.25, 1); label.position.set(0, 0.28, 0.1);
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

  /** 引爆：按各自延时排期（差速起爆）。返回排期的雷数；-1 表示已在序列中 */
  detonate(): number {
    if (this.chargesArmed) return -1;
    const live = this.charges.filter(c => !c.fired);
    if (live.length === 0) return 0;
    this.chargesArmed = true;
    for (const c of live) c.fireAt = this.simTime + c.delay;
    return live.length;
  }

  private tickCharges(): void {
    if (!this.chargesArmed) return;
    const T = CONFIG.tools;
    for (const c of this.charges) {
      if (c.fired || this.simTime < c.fireAt) continue;
      c.fired = true; c.obj.visible = false;
      const { x, y, z } = c.pos;
      this.solver.applyBlast(x, y, z, T.chargeRadius, T.chargeEnergy);
      const s = this.dustScale;
      this.fx.flash.fire(x, y, z, 7);
      this.fx.dust.emit(x, y, z, Math.round(46 * s), { speed: 5.5, up: 0.4, size: 2.8, growth: 1.8, life: 5.5, spread: 0.8 });
      this.fx.bits.emit(x, y, z, Math.round(16 * s), 9, 0.2);
      this.hooks.onBlast(x, y, z);
      this.lastEventTime = this.simTime;
    }
    if (this.charges.every(c => c.fired)) {
      this.chargesArmed = false;
      for (const c of this.charges) { this.root.remove(c.obj); disposeTree(c.obj); }
      this.charges = [];
    }
  }

  /* ───────────────────────── 模拟步（固定步长） ───────────────────────── */
  /** 顺序：定时雷 → 求解器 → 事件分发（转刚体） → Rapier 步进（含接触力事件回灌） */
  stepSim(dt: number): SimTimes {
    this.simTime += dt;
    this.tickCharges();
    const t0 = performance.now();
    this.solver.update(dt);
    for (const ev of this.solver.drain()) this.handleEvent(ev);
    const t1 = performance.now();
    this.bridge.step();
    const t2 = performance.now();
    this.times.solver = t1 - t0; this.times.physics = t2 - t1;
    return this.times;
  }

  private handleEvent(ev: StructEvent): void {
    if (ev.t === 'gone') {
      this.goneCause = ev.cause;
      this.bridge.onSolverEvent(ev);                                  // 拆静态碰撞体 + onDebris → dissolveNode
      this.goneCause = 'debris';
      this.afterGone(ev.node);
      this.lastEventTime = this.simTime;
    } else if (ev.t === 'fail') {
      this.bridge.onSolverEvent(ev);                                  // detachBlock + 建动态刚体 + 初速度
      this.hooks.onFail(ev);
      this.lastEventTime = this.simTime;
    }
    // 'stress'：透视与抖动直接读 graph 状态，不需要事件
  }

  /** 墙板两端的柱都没了 → 墙板也掉（视觉上不留悬空的砖墙） */
  private afterGone(node: number): void {
    const list = this.facadeByColumn.get(node);
    if (!list) return;
    const g = this.graph;
    for (const f of list) {
      if (g.state[f.node] > NState.Overloaded) continue;
      if (g.state[f.colA] >= NState.Detached && g.state[f.colB] >= NState.Detached) this.solver.destroyNode(f.node, 'damage');
    }
  }

  /** 节点永久消失（压溃/粉碎/溶解）：隐藏实例 + 原地喷尘 */
  private dissolveNode(i: number): void {
    if (this.hidden[i]) return;
    this.hidden[i] = 1;
    const gi = this.nodeGroup[i];
    this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], ZERO_M); this.dirty[gi] = 1;
    const g = this.graph, kind = g.kind[i] as Kind;
    const big = this.goneCause === 'crush' ? 1.5 : 1;
    const base = kind === Kind.Slab ? 20 : kind === Kind.Column ? 16 : 7;
    const x = g.pos[3 * i], y = g.pos[3 * i + 1], z = g.pos[3 * i + 2];
    this.fx.dust.emit(x, y, z, Math.round(base * big * this.dustScale), { speed: kind === Kind.Slab ? 3.6 : 2.6, size: kind === Kind.Slab ? 3.2 : 2.2, life: 4.8, spread: 0.9 });
    if (kind !== Kind.Facade) this.fx.bits.emit(x, y, z, Math.round(4 * this.dustScale), 5, 0.16);
  }

  /* ───────────────────────── 每帧渲染同步 ───────────────────────── */
  syncVisuals(dt: number): void {
    this.time += dt;
    const g = this.graph;
    this.dirty.fill(0);
    let awake = 0;

    // 1) 刚体块 → 实例矩阵
    this.bridge.forEachChunk((c, pos, rot, sleeping) => {
      if (sleeping) { if (this.sleepDone.has(c.id)) return; this.sleepDone.add(c.id); }
      else { this.sleepDone.delete(c.id); awake++; }
      this.q.set(rot.x, rot.y, rot.z, rot.w);
      for (const i of c.nodes) {
        if (this.hidden[i]) continue;
        this.v3.set(g.pos[3 * i] - c.com0.x, g.pos[3 * i + 1] - c.com0.y, g.pos[3 * i + 2] - c.com0.z)
          .applyQuaternion(this.q).add(this.v3b.set(pos.x, pos.y, pos.z));
        const gi = this.nodeGroup[i];
        this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], this.m4.compose(this.v3, this.q, ONE)); this.dirty[gi] = 1;
      }
      if (!sleeping) this.detectImpact(c, pos, rot);
    });
    this.awake = awake;

    // 2) 超载的柱：颤抖 + 渗尘（不说数字，让玩家"看到、听到"结构在受力）
    this.trickleT -= dt;
    const emitTrickle = this.trickleT <= 0; if (emitTrickle) this.trickleT = 0.14;
    const now = this.shakeTmp; now.clear();
    for (const i of this.columns) {
      if (g.state[i] !== NState.Overloaded || g.block[i] >= 0 || this.hidden[i]) continue;
      now.add(i);
      const a = 0.006 + 0.02 * g.overload[i], gi = this.nodeGroup[i];
      this.v3.set(g.pos[3 * i] + (Math.random() - 0.5) * a, g.pos[3 * i + 1], g.pos[3 * i + 2] + (Math.random() - 0.5) * a);
      this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], this.m4.compose(this.v3, IDQ, ONE)); this.dirty[gi] = 1;
      if (emitTrickle) {
        const hy = g.half[3 * i + 1];
        this.fx.dust.emit(g.pos[3 * i], g.pos[3 * i + 1] + (Math.random() < 0.5 ? hy : -hy), g.pos[3 * i + 2], Math.max(1, Math.round(2 * this.dustScale)), { speed: 0.7, size: 0.9, life: 2.4, spread: 0.5 });
      }
    }
    for (const i of this.shaking) if (!now.has(i) && !this.hidden[i] && g.block[i] < 0 && g.state[i] <= NState.Overloaded) {   // 不再超载：回到原位
      const gi = this.nodeGroup[i];
      this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], this.m4.makeTranslation(g.pos[3 * i], g.pos[3 * i + 1], g.pos[3 * i + 2])); this.dirty[gi] = 1;
    }
    this.shakeTmp = this.shaking; this.shaking = now;

    // 3) 装药指示灯闪烁（已引爆序列时加速）
    const rate = this.chargesArmed ? 14 : 2.4;
    const blink = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.time * rate));
    for (const c of this.charges) (c.led.material as THREE.MeshBasicMaterial).color.set('#f4c968').multiplyScalar(blink);

    // 4) 颜色（损伤/超载/透视/悬停）：12Hz，透视时 20Hz
    this.colorT -= dt;
    if (this.colorT <= 0) { this.updateColors(false); this.colorT = this.xray ? 0.05 : 0.083; }

    for (let gi = 0; gi < this.groups.length; gi++) if (this.dirty[gi]) this.groups[gi].mesh.instanceMatrix.needsUpdate = true;
  }

  /** 刚体块急剧减速 = 撞击：在块上随机一点喷尘、溅碎块、抖相机 */
  private detectImpact(c: Chunk, pos: { x: number; y: number; z: number }, rot: { x: number; y: number; z: number; w: number }): void {
    const v = c.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
    const prev = this.prevSpeed.get(c.id) ?? sp; this.prevSpeed.set(c.id, sp);
    const dv = prev - sp;
    if (dv < 3.5 || c.mass < 6000) return;
    const last = this.lastImpact.get(c.id) ?? -9;
    if (this.time - last < 0.25) return;
    this.lastImpact.set(c.id, this.time);
    const g = this.graph, i = c.nodes[Math.floor(Math.random() * c.nodes.length)];
    this.q.set(rot.x, rot.y, rot.z, rot.w);
    const com = c.com0;
    this.v3.set(g.pos[3 * i] - com.x, g.pos[3 * i + 1] - com.y, g.pos[3 * i + 2] - com.z).applyQuaternion(this.q);
    const x = pos.x + this.v3.x, y = Math.max(0.3, pos.y + this.v3.y), z = pos.z + this.v3.z;
    const s = Math.min(1, dv / 14) * Math.min(1, Math.pow(c.mass / 2e5, 0.25));
    this.fx.dust.emit(x, y, z, Math.round((8 + 26 * s) * this.dustScale), { speed: 3 + 5 * s, size: 2.4 + 1.6 * s, life: 5, spread: 1.5 });
    this.fx.bits.emit(x, y, z, Math.round(6 * s * this.dustScale) + 1, 4 + 6 * s, 0.16);
    this.hooks.onImpact(x, y, z, s);
    this.lastEventTime = this.simTime;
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
    out.setRGB(k * (1 + 0.04 * d), k * (1 - 0.03 * d), k * (1 - 0.1 * d));      // 受损 → 变暗、偏暖褐
    if (g.state[i] === NState.Overloaded) { const p = 0.5 + 0.5 * Math.sin(this.time * 9); out.r *= 1 + 0.35 * p; out.g *= 1 + 0.18 * p; }
    if (i === this.hover && !this.xray) { out.multiplyScalar(1.45); out.r += 0.18; out.g += 0.12; }
  }

  private updateColors(all: boolean): void {
    for (let gi = 0; gi < this.groups.length; gi++) {
      const G = this.groups[gi];
      if (this.xray && G.kind !== Kind.Column && G.kind !== Kind.Core && !all) continue;
      for (let s = 0; s < G.nodes.length; s++) { this.nodeColor(G.nodes[s], this.col); G.mesh.setColorAt(s, this.col); }
      if (G.mesh.instanceColor) G.mesh.instanceColor.needsUpdate = true;
    }
  }

  setXray(on: boolean): void {
    this.xray = on;
    for (const G of this.groups) { G.mesh.material = on ? G.xray : G.normal; G.mesh.castShadow = !on; G.mesh.receiveShadow = !on; }
    this.updateColors(true);
  }

  /* ───────────────────────── 查询 ───────────────────────── */
  /** 玩家脚下楼层的存活障碍（柱/墙/核心筒）；feetY 决定取哪一层 */
  aliveBlockers(feetY: number): Blocker[] {
    const g = this.graph, out = this.blockerCache; out.length = 0;
    const L = this.layout;
    const story = Math.max(0, Math.min(L.stories - 1, Math.floor((feetY + CONFIG.player.step) / L.storyH)));
    for (const b of L.blockersByStory[story]) { for (const n of b.nodes) if (g.state[n] <= NState.Overloaded) { out.push(b); break; } }
    return out;
  }
  /** 第 s 层顶部楼板是否还有存活部分（玩家站立面判断用） */
  floorAlive(s: number): boolean {
    const g = this.graph;
    return (this.layout.slabsByStory[s] ?? []).some(n => g.state[n] <= NState.Overloaded);
  }
  /** 引爆安全检查：点是否在楼体投影外扩 margin 之外 */
  isSafe(x: number, z: number): boolean {
    const f = this.layout.footprint, m = CONFIG.tools.safeMargin;
    return x < f.minX - m || x > f.maxX + m || z < f.minZ - m || z > f.maxZ + m;
  }
  /** 还有东西在动 / 在排期 / 刚发生过事件 → 坍塌过程尚未结束 */
  isActive(): boolean { return this.awake > 0 || this.pendingCharges > 0 || this.simTime - this.lastEventTime < 0.6; }
  stats(): { bodies: number; awake: number; charges: number } { return { bodies: this.bridge.activeBodies, awake: this.awake, charges: this.charges.length }; }

  dispose(): void {
    this.scene.remove(this.root);
    for (const G of this.groups) G.mesh.dispose();
    for (const c of this.charges) disposeTree(c.obj);
    this.disposables.forEach(d => d.dispose());
    this.textures.forEach(t => t.dispose());
    this.labelCache.forEach(t => t.dispose());
    this.bridge.dispose();
    this.world.free();
  }
}
