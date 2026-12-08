/**
 * building.ts — 一栋"实景建筑"：结构求解器 + Rapier 刚体 + 外观/室内 + 电梯（含事故表现）
 *
 * v2.1：激活制已取消 —— 建筑一建出来就挂着求解器与刚体桥接（全世界共享一个物理世界），随时可拆、没有"接任务/完成任务"，
 *       也没有安全线与自动撤离。远景里只做景的楼仍是一个 InstancedMesh 的实例。
 *
 * 渲染同步的核心：每个节点有固定的 (组, 槽位)。
 *   还在结构上：矩阵=平移；转入刚体：矩阵=刚体位姿 × (节点初始位置 − 块质心)；粉碎：缩放为 0 并喷尘。
 * 电梯事故（导靴刮擦/卡梯/断缆坠落/撞底/门卡死/对重脱落/轿厢随块脱离）的"判定"在 elevator.ts，
 * 这里负责：把结构状态翻译成 ElevatorHealth、把事故事件翻译成火花/扬尘/震动/字幕/触感，并给车内玩家提供非惯性系的 CabinFrame。
 */
import * as THREE from 'three';
import { BuildingGraph, Kind, NState, StructureSolver, calibrate, makeConfig, type StructEvent } from './structure-solver.js';
import { DEFAULT_BRIDGE, RigidBridge, type Chunk } from './rigid-bridge.js';
import { CONFIG, type ArchName, type TierCfg } from './config.js';
import { MAT, buildLayout, type FacadeInfo, type Layout } from './layout.js';
import { Elevator, type ElevatorHealth } from './elevator.js';
import { ElevatorView, type CabinPose } from './elevator-view.js';
import { tiltQuat, type CabinFrame } from './cabinrider.js';
import type { Fx } from './dust.js';
import type { MaterialKit } from './materials.js';
import type { PhysicsWorld } from './physics.js';
import type { Wall } from './player.js';
import { labelTexture } from './textures.js';

type FailEvent = Extract<StructEvent, { t: 'fail' }>;

export interface BuildingHooks {
  onBlast(x: number, y: number, z: number): void;
  onImpact(x: number, y: number, z: number, strength: number): void;     // 也用于相机震动
  onFail(ev: FailEvent): void;
  onToast(msg: string): void;
  /** 声音的替代表现：把"该听到的声音"写成字幕（如【金属刮擦声】） */
  onCaption(text: string): void;
  /** 触感（手机振动）。仅在玩家就在这部电梯里时才会被调用 */
  onHaptic(pattern: number | number[]): void;
}
export interface BuildingEnv { scene: THREE.Scene; fx: Fx; tier: TierCfg; hooks: BuildingHooks; physics: PhysicsWorld; mats: MaterialKit }
export interface LotRef { id: string; x: number; z: number; archetype: ArchName; name: string }
export interface Pick { node: number; point: THREE.Vector3; normal: THREE.Vector3; dist: number }
export interface SimTimes { solver: number; physics: number }

interface Group { kind: Kind; mat: number; mesh: THREE.InstancedMesh; nodes: number[]; normal: THREE.Material; xray: THREE.Material; dynColor: boolean }
interface Charge { pos: THREE.Vector3; delay: number; fireAt: number; fired: boolean; obj: THREE.Group; led: THREE.Mesh }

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
const CAPS = {
  rub: ['【金属刮擦声——吱——】', '【导靴摩擦、尖啸】', '【轿厢在导轨上颤抖】'],
};

export class Building {
  readonly layout: Layout;
  readonly graph: BuildingGraph;
  readonly elevator: Elevator;
  readonly root = new THREE.Group();
  readonly solver: StructureSolver;
  readonly bridge: RigidBridge;
  simTime = 0; lastEventTime = -99; failed = false;
  times: SimTimes = { solver: 0, physics: 0 };
  /** 每层层门累计变形 0..1（被砸/被炸/被撬会变） */
  readonly doorDamage: number[];

  private cfgSolver: ReturnType<typeof makeConfig>;
  private view: ElevatorView;
  private groups: Group[] = [];
  private nodeGroup: Int16Array; private nodeSlot: Int32Array;
  private hidden: Uint8Array; private tint: Float32Array; private dirty: Uint8Array;
  private columns: number[] = [];
  private facadeByColumn = new Map<number, FacadeInfo[]>();
  private lightsBySlab = new Map<number, number[]>();
  private charges: Charge[] = []; private chargesArmed = false;
  private labelCache = new Map<string, THREE.CanvasTexture>();
  private owned: { dispose(): void }[] = [];
  private dustScale = 1; private dmgLoss: number;
  private floorAlive: boolean[]; private aliveT = 0;
  private health: ElevatorHealth;
  private riding = false;
  private cabinChunk = -1; private cabinY0 = 0; private cabinGone = false; private cabinAnchor = -1;
  private goneCause: 'damage' | 'crush' | 'debris' = 'debris';
  private poseP = new THREE.Vector3(); private poseQ = new THREE.Quaternion(); private pose: CabinPose = { pos: this.poseP, quat: this.poseQ };
  private cabPrevP = new THREE.Vector3(); private cabVel = new THREE.Vector3(); private cabAcc = new THREE.Vector3(); private cabHave = false;
  private prevCabY = 0; private fallRattleT = 0; private rubCount = 0;

  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v3 = new THREE.Vector3(); private v3b = new THREE.Vector3(); private v3c = new THREE.Vector3();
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
    this.doorDamage = new Array(L.stories).fill(0);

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

    /* ---- 电梯：逻辑 + 画面 + 事故事件 ---- */
    const E = L.elevator, gg = this.graph;
    this.elevator = new Elevator(E.floorY, 0);
    this.view = new ElevatorView(E, env.mats);
    this.floorAlive = new Array(E.floors).fill(true);
    this.root.add(this.view.group);
    const wallsDmg = (f: number): number => { const a = E.anchor[f]; return (gg.damage(a) + gg.damage(a + 1) + gg.damage(a + 2)) / 3; };
    const self = this;
    this.health = {
      get machineOk() { return gg.state[E.machineNode] <= NState.Overloaded; },
      shaftOk: f => { const a = E.anchor[f]; return gg.state[a] <= NState.Overloaded && gg.state[a + 1] <= NState.Overloaded && gg.state[a + 2] <= NState.Overloaded; },
      shaftDamage: wallsDmg,
      wallGone: f => { const a = E.anchor[f]; return { back: gg.state[a] > NState.Overloaded, left: gg.state[a + 1] > NState.Overloaded, right: gg.state[a + 2] > NState.Overloaded }; },
      doorDamage: f => self.doorDamage[f],
    };
    this.wireElevatorEvents();

    env.scene.add(this.root);
    this.updateColors(true);
    this.refreshAlive(); this.view.update(this.elevator, null, 0);

    /* ---- 结构求解 + 刚体（一建出来就挂上） ---- */
    this.solver = new StructureSolver(this.graph, this.cfgSolver);
    this.bridge = new RigidBridge(env.physics.world, this.solver, { ...DEFAULT_BRIDGE, ...CONFIG.bridge, maxActiveBodies: env.tier.activeBodies });
    this.bridge.onDebris = nn => this.dissolveNode(nn);
    this.bridge.onChunk = (c, p) => this.onChunk(c, p);
    env.physics.attach(this.bridge);
  }

  setTier(t: TierCfg): void { this.env.tier = t; this.dustScale = t.dust / CONFIG.tiers.mid.dust; this.bridge.cfg.maxActiveBodies = t.activeBodies; }

  /* ───────────────────────── 电梯事故：事件 → 表现 ───────────────────────── */
  private cabinCenter(out: THREE.Vector3, up = 1.0): THREE.Vector3 {
    const E = this.layout.elevator; return out.set(E.cx, this.elevator.y + up, E.cz);
  }
  private haptic(p: number | number[]): void { if (this.riding || this.caged) this.env.hooks.onHaptic(p); }
  private caged = false;
  private shoes(out: THREE.Vector3, side: -1 | 1, hi: boolean): THREE.Vector3 {                 // 导靴位置：轿厢四角
    const E = this.layout.elevator, C = CONFIG.elevator;
    return out.set(E.cx + side * (C.hw - 0.05), this.elevator.y + (hi ? C.cabinH - 0.25 : 0.25), E.cz - 0.1);
  }
  private wireElevatorEvents(): void {
    const el = this.elevator, E = this.layout.elevator, fx = this.env.fx, H = this.env.hooks, C = CONFIG.elevator;
    el.ev.onRub = level => {
      const side: -1 | 1 = this.health.wallGone(el.displayFloor()).left ? -1 : (Math.random() < 0.5 ? -1 : 1);
      this.shoes(this.v3, side, Math.random() < 0.5);
      fx.sparks.emit(this.v3.x, this.v3.y, this.v3.z, Math.round(3 + 6 * level), 3 + 4 * level, side * 0.6, -0.4, 0);
      if (++this.rubCount % 4 === 1) H.onCaption(CAPS.rub[this.rubCount % CAPS.rub.length]);
      H.onImpact(E.cx, el.y + 1, E.cz, 0.1 + 0.25 * level);
      this.haptic(8 + 12 * level);
    };
    el.ev.onJam = speed => {
      const k = Math.max(0.3, Math.min(1, speed / C.speed));
      for (const side of [-1, 1] as const) for (const hi of [false, true]) { this.shoes(this.v3, side, hi); fx.sparks.emit(this.v3.x, this.v3.y, this.v3.z, Math.round(18 * k) + 4, 6 + 5 * k, side * 0.5, -0.3, 0); }
      this.cabinCenter(this.v3b); fx.flash.fire(this.v3b.x, this.v3b.y, this.v3b.z, 3.5 * k);
      fx.dust.emit(E.cx, el.y + 1.2, E.cz - 0.4, Math.round(22 * this.dustScale), { speed: 2.5, size: 1.6, life: 3.5, spread: 0.6 });
      H.onCaption(speed > 1 ? '【安全钳咬死导轨——哐！！】' : '【卡死的金属声】');
      H.onImpact(E.cx, el.y + 1, E.cz, 0.9 * k); this.haptic([30, 40, 70]);
    };
    el.ev.onFall = () => {
      this.view.topAnchor(this.v3);
      fx.sparks.emit(E.cx, this.v3.y, E.cz, 40, 9, 0, -0.2, 0); fx.dust.emit(E.cx, this.v3.y, E.cz, Math.round(30 * this.dustScale), { speed: 3, size: 2, life: 4 });
      H.onCaption('【钢缆崩断——】'); H.onImpact(E.cx, this.v3.y, E.cz, 0.6); this.haptic([90, 40, 90]);
    };
    el.ev.onCrash = speed => {
      const k = Math.min(1, speed / 22), s = this.dustScale;
      fx.dust.emit(E.cx, el.pitY + 0.4, E.cz, Math.round(70 * s), { speed: 8, up: 0.8, size: 3.2, growth: 2, life: 6, spread: 1.2 });
      fx.dust.emitRing(E.cx, el.pitY + 0.3, E.cz, 1.2, Math.round(20 * s), 16, 3.5, 6);
      fx.sparks.emit(E.cx, el.pitY + 0.3, E.cz, 60, 8, 0, 0.8, 0); fx.bits.emit(E.cx, el.pitY + 0.6, E.cz, Math.round(14 * s), 7, 0.14);
      for (let f = 0; f < Math.min(3, E.floors); f++) fx.dust.emit(E.cx, E.floorY[f] + 1.0, E.frontZ + 0.3, Math.round(18 * s), { speed: 5, size: 1.8, life: 4, spread: 0.4 });   // 活塞效应：灰从层门缝里喷出
      this.addDoorDamage(0, 0.9);
      H.onCaption('【轿厢撞击底坑——轰！！】'); H.onImpact(E.cx, el.pitY + 1, E.cz, 1.0 * k + 0.2); this.haptic([220, 60, 120]);
    };
    el.ev.onCwCrash = speed => {
      const k = Math.min(1, speed / 22);
      fx.dust.emit(E.cx, el.pitY + 0.5, E.cz - C.hd + 0.3, Math.round(30 * this.dustScale), { speed: 5, size: 2.2, life: 4.5 });
      fx.sparks.emit(E.cx, el.pitY + 0.4, E.cz - C.hd + 0.3, 24, 6, 0, 0.5, 0);
      H.onCaption('【对重坠底——咚！】'); H.onImpact(E.cx, el.pitY + 1, E.cz, 0.55 * k); this.haptic([80, 30, 60]);
    };
    el.ev.onDoorJam = f => {
      H.onCaption('【金属变形声——门卡死了】');
      this.view.doorSparks(f, fx.sparks); this.haptic([30, 30]);
    };
  }

  /** 层门累计变形（锤击/爆炸/撞底会调用）。超过 doorJamDamage 后门开始变形卡死 */
  addDoorDamage(f: number, amount: number): void {
    if (f < 0 || f >= this.doorDamage.length) return;
    this.doorDamage[f] = Math.max(0, Math.min(1, this.doorDamage[f] + amount));
    this.view.setDoorDamage(this.doorDamage);
  }
  /** 撬门：降低层门变形（长按交互调用） */
  pryDoor(f: number, amount = CONFIG.elevator.pryAmount): void {
    if (this.doorDamage[f] <= 0) return;
    this.addDoorDamage(f, -amount); this.elevator.resetDoorReport();
    this.view.doorSparks(f, this.env.fx.sparks);
    this.env.hooks.onCaption('【撬棍卡进门缝——吱嘎——】'); this.haptic([25, 25, 25]);
  }

  /* ───────────────────────── 拾取 / 工具 ───────────────────────── */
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

  hammer(p: Pick): void {
    this.solver.applyDamage(p.node, CONFIG.tools.hammerDamage);
    const E = this.layout.elevator, f = this.graph.story[p.node], rel = p.node - E.anchor[f];
    if (rel >= 3 && rel <= 5) this.addDoorDamage(f, 0.3);                       // 砸门垛/门头 → 门变形
    const { x, y, z } = p.point, glass = this.layout.matOf[p.node] === MAT.GLASS;
    this.env.fx.dust.emit(x, y, z, Math.round(7 * this.dustScale), { speed: 1.4, size: 1.0, life: 2.6, spread: 0.2 });
    this.env.fx.bits.emit(x, y, z, Math.round(5 * this.dustScale), 4, 0.1, glass);
    if (rel >= 0 && rel <= 5) this.env.fx.sparks.emit(x, y, z, 6, 4, p.normal.x, p.normal.y, p.normal.z);   // 敲钢筋混凝土井壁：火星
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
    if (!this.chargesArmed) return;
    const T = CONFIG.tools, fx = this.env.fx, E = this.layout.elevator;
    for (const c of this.charges) {
      if (c.fired || this.simTime < c.fireAt) continue;
      c.fired = true; c.obj.visible = false;
      const { x, y, z } = c.pos;
      this.solver.applyBlast(x, y, z, T.chargeRadius, T.chargeEnergy);
      for (let f = 0; f < E.floors; f++) {                                       // 冲击波震坏附近层门
        const d = Math.hypot(x - E.cx, y - (E.floorY[f] + 1.05), z - E.frontZ);
        if (d < T.chargeRadius + 1) this.addDoorDamage(f, 1.2 * Math.pow(1 - d / (T.chargeRadius + 1), 2));
      }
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
  /** 定时雷 → 求解器 → 事件分发（转刚体）→ 电梯。Rapier 步进由 PhysicsWorld 统一做一次 */
  preStep(dt: number, px: number, py: number, pz: number): SimTimes {
    this.simTime += dt;
    this.tickCharges();
    const t0 = performance.now();
    this.solver.update(dt);
    for (const ev of this.solver.drain()) this.handleEvent(ev);
    this.times.solver = performance.now() - t0;
    const E = this.layout.elevator;
    const blocked = Math.abs(px - E.cx) < 0.8 && Math.abs(pz - E.frontZ) < 1.2 && Math.abs(py - this.elevator.y) < 1.3;
    const el = this.elevator;
    el.update(dt, this.health, blocked);
    if (el.status === 'falling') this.fallFx(dt);
    return this.times;
  }

  /** 坠落途中：导轨火花、经过每层时层门缝喷尘、持续震颤 */
  private fallFx(dt: number): void {
    const el = this.elevator, E = this.layout.elevator, fx = this.env.fx, s = this.dustScale;
    for (let f = 0; f < E.floors; f++) {
      const fy = E.floorY[f];
      if (this.prevCabY > fy && el.y <= fy) { fx.dust.emit(E.cx, fy + 1.0, E.frontZ + 0.3, Math.round(12 * s), { speed: 4.5, size: 1.6, life: 3.5, spread: 0.4 }); this.env.hooks.onImpact(E.cx, fy + 1, E.frontZ, 0.18); }
    }
    this.prevCabY = el.y;
    this.fallRattleT -= dt;
    if (this.fallRattleT <= 0) {
      this.fallRattleT = 0.12;
      this.shoes(this.v3, Math.random() < 0.5 ? -1 : 1, Math.random() < 0.5);
      fx.sparks.emit(this.v3.x, this.v3.y, this.v3.z, 4, 4, 0, 0.6, 0);
      this.haptic(10);
    }
  }

  private handleEvent(ev: StructEvent): void {
    if (ev.t === 'gone') { this.goneCause = ev.cause; this.bridge.onSolverEvent(ev); this.goneCause = 'debris'; this.afterGone(ev.node); this.lastEventTime = this.simTime; }
    else if (ev.t === 'fail') { this.failed = true; this.bridge.onSolverEvent(ev); this.env.hooks.onFail(ev); this.lastEventTime = this.simTime; }
  }

  private afterGone(node: number): void {
    const g = this.graph, s = this.solver;
    const fl = this.facadeByColumn.get(node);
    if (fl) for (const f of fl) {
      if (g.state[f.node] > NState.Overloaded) continue;
      if (g.state[f.colA] >= NState.Detached && g.state[f.colB] >= NState.Detached) s.destroyNode(f.node, 'damage');
    }
    const ls = this.lightsBySlab.get(node);
    if (ls) for (const l of ls) if (g.state[l] <= NState.Overloaded) s.destroyNode(l, 'damage');
  }

  /** 新刚体块诞生：若电梯轿厢所在层的井壁在这个块里 → 轿厢跟着这个块走（位姿、速度、加速度都来自刚体） */
  private onChunk(c: Chunk, parent: Chunk | null): void {
    const el = this.elevator, E = this.layout.elevator;
    if (el.status === 'wrecked') return;
    if (parent === null) {
      if (el.status === 'detached') return;
      const st = Math.max(0, Math.min(E.floors - 1, Math.floor((el.y + 1) / this.layout.storyH)));
      if (c.nodes.includes(E.anchor[st])) {
        this.cabinChunk = c.id; this.cabinY0 = el.y; this.cabinAnchor = E.anchor[st]; this.cabHave = false;
        el.detach(); this.env.hooks.onCaption('【轿厢随楼体脱离——井道在尖叫】'); this.haptic([120, 50, 120]);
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

    this.bridge.forEachChunk((c, pos, rot, sleeping) => {
      if (sleeping) { if (this.sleepDone.has(c.id)) return; this.sleepDone.add(c.id); } else { this.sleepDone.delete(c.id); awake++; }
      this.writeChunk(c, pos, rot);
      if (!sleeping) this.detectImpact(c, pos, rot);
    });
    this.awake = awake;

    this.trickleT -= dt;
    const emit = this.trickleT <= 0; if (emit) this.trickleT = 0.14;
    const now = this.shakeTmp; now.clear();
    for (const i of this.columns) {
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
    if (this.colorT <= 0) { this.updateColors(false); this.colorT = this.xray ? 0.05 : 0.083; }

    /* 电梯画面：存活楼层(0.25s 刷新) + 轿厢位姿（脱离时跟随刚体块） */
    this.aliveT -= dt; if (this.aliveT <= 0) { this.aliveT = 0.25; this.refreshAlive(); }
    let pose: CabinPose | null = null;
    if (this.elevator.status === 'detached') {
      const c = this.bridge.getChunk(this.cabinChunk);
      if (c) {
        const E = this.layout.elevator, p = c.body.translation(), r = c.body.rotation();
        this.poseQ.set(r.x, r.y, r.z, r.w);
        this.poseP.set(E.cx - c.com0.x, this.cabinY0 - c.com0.y, E.cz - c.com0.z).applyQuaternion(this.poseQ).add(this.v3b.set(p.x, p.y, p.z));
        pose = this.pose;
        // 速度/加速度（有限差分 + 低通）：车内玩家的"视重力"要用
        if (this.cabHave && dt > 1e-4) {
          this.v3c.copy(this.poseP).sub(this.cabPrevP).multiplyScalar(1 / dt);
          const ax = (this.v3c.x - this.cabVel.x) / dt, ay = (this.v3c.y - this.cabVel.y) / dt, az = (this.v3c.z - this.cabVel.z) / dt;
          const cl = (v: number) => Math.max(-60, Math.min(60, v));
          this.cabAcc.set(this.cabAcc.x * 0.6 + cl(ax) * 0.4, this.cabAcc.y * 0.6 + cl(ay) * 0.4, this.cabAcc.z * 0.6 + cl(az) * 0.4);
          this.cabVel.copy(this.v3c);
        } else { this.cabVel.set(0, 0, 0); this.cabAcc.set(0, 0, 0); }
        this.cabPrevP.copy(this.poseP); this.cabHave = true;
      } else if (!this.cabinGone) { this.cabinGone = true; this.view.hideCabin(); this.env.hooks.onCaption('【轿厢在撞击中粉碎】'); }
    }
    if (!this.cabinGone) this.view.update(this.elevator, pose, dt);

    for (let gi = 0; gi < this.groups.length; gi++) if (this.dirty[gi]) this.groups[gi].mesh.instanceMatrix.needsUpdate = true;
  }

  private refreshAlive(): void {
    const E = this.layout.elevator, g = this.graph;
    for (let f = 0; f < E.floors; f++) { const a = E.anchor[f]; this.floorAlive[f] = g.state[a + 3] <= NState.Overloaded && g.state[a + 4] <= NState.Overloaded && g.state[a] <= NState.Overloaded; }
    this.view.setFloorAlive(this.floorAlive); this.view.setDoorDamage(this.doorDamage);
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
    if (kind === Kind.Core) fx.sparks.emit(x, y, z, 10, 6, 0, 0.5, 0);                          // 井壁断裂：钢筋火星
  }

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
    if (CONFIG.look.dustWave && s > 0.55 && y < 6) fx.dust.emitRing(x, 0.2, z, 2 + 6 * s, Math.round((14 + 30 * s) * S), 40 + 30 * s, 5 + 3 * s, 8);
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
      if (!G.dynColor) continue;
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

  /* ───────────────────────── 行走：楼板 / 障碍 / 电梯 / 轿厢 ───────────────────────── */
  private inFootprint(x: number, z: number, m: number): boolean {
    const f = this.layout.footprint; return x >= f.minX - m && x <= f.maxX + m && z >= f.minZ - m && z <= f.maxZ + m;
  }
  groundY(x: number, z: number, feetY: number): number {
    if (!this.inFootprint(x, z, 0)) return -Infinity;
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
    if (!this.inFootprint(x, z, 1.2)) return;
    const L = this.layout, g = this.graph, s = Math.max(0, Math.min(L.stories - 1, Math.round(feetY / L.storyH)));
    for (const b of L.blockersByStory[s]) for (const n of b.nodes) if (g.state[n] <= NState.Overloaded) { out.push(b); break; }
    this.elevatorWalls(s, out);
  }
  private elevatorWalls(s: number, out: Wall[]): void {
    const el = this.elevator, E = this.layout.elevator, C = CONFIG.elevator, dw = C.doorW / 2;
    const inShaft = el.status === 'ok' || el.status === 'jamming' || el.status === 'jammed';
    const atFloor = inShaft && Math.abs(el.y - E.floorY[s]) < 0.06;
    const o = atFloor ? dw * el.door : 0;
    const leaves = (zc: number) => {
      if (o < dw - 0.01) { out.push({ minX: E.cx - dw, maxX: E.cx - o, minZ: zc - 0.05, maxZ: zc + 0.05 }); out.push({ minX: E.cx + o, maxX: E.cx + dw, minZ: zc - 0.05, maxZ: zc + 0.05 }); }
    };
    if (this.floorAlive[s]) leaves(E.frontZ);
    if (inShaft && (this.riding || atFloor)) {
      const hw = C.cabinHW, hd = C.cabinHD;
      out.push({ minX: E.cx - hw - 0.04, maxX: E.cx - hw + 0.04, minZ: E.cz - hd, maxZ: E.cz + hd });
      out.push({ minX: E.cx + hw - 0.04, maxX: E.cx + hw + 0.04, minZ: E.cz - hd, maxZ: E.cz + hd });
      out.push({ minX: E.cx - hw, maxX: E.cx + hw, minZ: E.cz - hd - 0.04, maxZ: E.cz - hd + 0.04 });
      leaves(E.cz + hd);
    }
  }
  /** 正常乘梯（含卡梯倾斜、安全钳急刹）：玩家脚下高度跟随轿厢 */
  rideY(x: number, z: number, feetY: number): number | null {
    const el = this.elevator, E = this.layout.elevator, C = CONFIG.elevator;
    const inShaft = el.status === 'ok' || el.status === 'jamming' || el.status === 'jammed';
    if (inShaft && Math.abs(x - E.cx) < C.cabinHW - 0.02 && Math.abs(z - E.cz) < C.cabinHD - 0.02 && Math.abs(feetY - el.y) < 0.5) { this.riding = true; return el.y; }
    this.riding = false; return null;
  }

  /* ───────────────────────── 轿厢内的非惯性系（坠落/撞底/脱离时） ───────────────────────── */
  /** 玩家此刻是否应该进入"轿厢内随轿厢运动"的模式 */
  cageCandidate(x: number, y: number, z: number): boolean {
    const el = this.elevator, E = this.layout.elevator, C = CONFIG.elevator;
    if (el.status !== 'falling' && el.status !== 'wrecked' && el.status !== 'detached') return false;
    if (el.status === 'detached') {
      if (this.cabinGone || !this.cabHave) return false;
      return Math.hypot(x - this.poseP.x, y - (this.poseP.y + 1), z - this.poseP.z) < 1.8;
    }
    return Math.abs(x - E.cx) < C.cabinHW && Math.abs(z - E.cz) < C.cabinHD && y > el.y - 0.5 && y < el.y + C.cabinH;
  }
  /** 填充轿厢系：位姿、加速度、一次性速度突变、净空。status 非坠落/撞底/脱离时返回 false */
  cabinFrame(out: CabinFrame): boolean {
    const el = this.elevator, E = this.layout.elevator, C = CONFIG.elevator;
    const H = C.cabinH - el.wreck * C.cabinDeform;
    if (el.status === 'falling' || el.status === 'wrecked') {
      const q = tiltQuat(el.tiltPitch, el.tiltRoll);
      out.px = E.cx; out.py = el.y; out.pz = E.cz; out.q = q; out.ax = 0; out.ay = el.accY; out.az = 0;
      out.dvY = el.takeImpact(); out.hw = C.cabinHW; out.hd = C.cabinHD; out.H = H; out.status = el.status; return true;
    }
    if (el.status === 'detached' && !this.cabinGone && this.cabHave) {
      out.px = this.poseP.x; out.py = this.poseP.y; out.pz = this.poseP.z;
      out.q = { x: this.poseQ.x, y: this.poseQ.y, z: this.poseQ.z, w: this.poseQ.w };
      out.ax = this.cabAcc.x; out.ay = this.cabAcc.y; out.az = this.cabAcc.z; out.dvY = 0;
      out.hw = C.cabinHW; out.hd = C.cabinHD; out.H = H; out.status = 'detached'; return true;
    }
    return false;
  }
  setCaged(v: boolean): void { this.caged = v; }
  /** 手动脱困的落点：首层电梯厅（轿厢坠毁/脱离后玩家从检修口爬出来） */
  escapePoint(): { x: number; y: number; z: number } { const E = this.layout.elevator; return { x: E.cx, y: 0, z: E.frontZ + 1.6 }; }

  playerFloor(y: number): number { return Math.max(0, Math.min(this.layout.stories - 1, Math.round(y / this.layout.storyH))); }
  nearHallPanel(px: number, py: number, pz: number): number {
    const E = this.layout.elevator, f = this.playerFloor(py);
    if (Math.abs(py - E.floorY[f]) > 0.7 || !this.floorAlive[f]) return -1;
    const dx = px - E.panel.x, dz = pz - E.panel.z;
    return dx * dx + dz * dz <= 2.4 * 2.4 ? f : -1;
  }
  get panelPos(): { x: number; y: number; z: number } { const E = this.layout.elevator; return { x: E.panel.x, y: E.floorY[0] + 1.2, z: E.panel.z }; }
  get isRiding(): boolean { return this.riding; }
  contains(x: number, z: number, m = 0): boolean { return this.inFootprint(x, z, m); }

  isActive(): boolean { return this.awake > 0 || this.pendingCharges > 0 || this.simTime - this.lastEventTime < 0.6; }
  stats(): { bodies: number; awake: number; charges: number } { return { bodies: this.bridge.activeBodies, awake: this.awake, charges: this.charges.length }; }

  dispose(): void {
    this.env.physics.detach(this.bridge); this.bridge.dispose();
    this.env.scene.remove(this.root);
    for (const G of this.groups) G.mesh.dispose();
    for (const c of this.charges) disposeTree(c.obj);
    this.view.dispose();
    this.owned.forEach(d => d.dispose());
    this.labelCache.forEach(t => t.dispose());
  }
}
