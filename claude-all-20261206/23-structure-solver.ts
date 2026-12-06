/**
 * structure-solver.ts — RUIN 逐层结构求解器（纯 TS，不依赖渲染/物理，可在 Node 里单测）
 *
 * 约定：右手系，Y 向上；米 / 千克 / 牛顿 / 秒。
 *
 * 模型（一句话）：
 *   第 s 层的竖向构件（柱/墙/核心筒）要托住"s 层及以上所有仍连着的质量"；
 *   上方楼板视为刚性隔板 → 各构件分到的轴力服从平面截面假定（线性分布，含偏心弯矩）；
 *   构件只受压（受拉的角点"脱开"，从解里剔除，重解）；
 *   超载构件刚度软化 → 荷载横向重分配给邻柱；超载计时到头 → 构件压溃；
 *   当"上方荷载质心跑出剩余支撑多边形"或"总承载力 < 荷载"或"楼板被打穿"→ 该层失稳，
 *   整个上部块交给刚体层（rigid-bridge.ts）。
 *
 * 为什么只需要标"脏层"而不是向上 BFS：
 *   拆掉第 s 层的支撑，只会改变第 s 层的受力分配；s 层以上要么还连着（受力不变），
 *   要么 s 层失稳后整块脱离（交给物理）。所以脏集合 = {被破坏构件所在层} ∪ {质量变化大的下方层}。
 */

export const G = 9.81;

export enum Kind { Column, Wall, Core, Beam, Slab, Facade, Fixture }
/** Detached = 已转入刚体；Gone = 已粉碎成粒子/被移除 */
export enum NState { Intact, Overloaded, Detached, Gone }
export enum StoryStatus { Stable, Distressed, Failed }
export enum FailMode { None, Crush, Overturn, SlabPunch }

export const isSupport = (k: number): boolean =>
  k === Kind.Column || k === Kind.Wall || k === Kind.Core;
/** 这些种类在物理世界里有碰撞体；幕墙/杂物只有质量与外观 */
export const hasCollider = (k: number): boolean => k !== Kind.Facade && k !== Kind.Fixture;

/* ───────────────────────── 配置 ───────────────────────── */

export interface SolverConfig {
  /** 完好状态下"承载力 / 荷载"的设计安全系数；cap0 由 calibrate() 反推 */
  designSF: number;
  /** supportRatio = (Σ有效承载力 / 荷载) / designSF；完好=1。≥rStable 稳定，<rFail 失稳 */
  rStable: number;
  rFail: number;
  /** 构件利用率 N/cap 超过它进入"预警"（呻吟音/裂纹/尘埃） */
  uWarn: number;
  /** 质心离支撑多边形的有符号距离（米，内正外负）小于它 → 倾覆 */
  minHullMargin: number;
  damageCapLoss: number;    // 构件 100% 受损时损失的承载力比例
  damageStiffLoss: number;  // 同上，刚度
  uCreep: number;           // 利用率超过它就开始累计"蠕变/超载"计时（略低于屈服，避免卡在塑性平台永不破坏）
  overloadRate: number;     // 超载计时速率：d(overload)/dt = rate * (u - uCreep + 0.05)
  recoverRate: number;      // 不超载时计时衰减速率
  softenRate: number;       // 超载构件刚度软化速率（/s）
  minSoft: number;          // 软化下限
  crushHold: number;        // supportRatio<rFail 需持续多久才判压溃（秒）= "呻吟时间"
  slabMin: number;          // 楼板剩余质量比 < 它 → 打穿
  budgetMs: number;         // 每次 update 的求解预算（毫秒）
  dirtyBelowFrac: number;   // 移除质量 > 下方某层荷载的这个比例 → 该层也入脏队列
}

export function makeConfig(designSF = 3.33, o: Partial<SolverConfig> = {}): SolverConfig {
  const rFail = 1 / designSF;                    // 自洽：ΣcapE == 荷载 的临界点
  return {
    designSF, rFail, rStable: rFail * 2.17,      // designSF=3.33 时即 0.30 / 0.65
    uWarn: 0.7, minHullMargin: 0,
    damageCapLoss: 0.6, damageStiffLoss: 0.7,
    uCreep: 0.9, overloadRate: 1.2, recoverRate: 0.4, softenRate: 0.8, minSoft: 0.25,
    crushHold: 0.3, slabMin: 0.35, budgetMs: 2.5, dirtyBelowFrac: 0.05,
    ...o,
  };
}
export const DEFAULT_CFG = makeConfig();

/* ───────────────────────── 数据结构 ───────────────────────── */

export interface NodeSpec {
  kind: Kind; story: number;
  x: number; y: number; z: number;      // 中心，世界坐标
  hx: number; hy: number; hz: number;   // 半尺寸（AABB）
  mass: number;                         // kg
  hp: number;                           // 抗冲击耐久（焦耳量级，按工具伤害标定）
  cap?: number;                         // 初始承载力（N）；缺省用截面积占位，随后 calibrate()
}

export interface Story {
  level: number;
  y0: number; y1: number;               // 本层竖向范围
  supports: number[];                   // 竖向构件 id
  carried: number[];                    // 本层其余节点（楼板/梁/幕墙/杂物）；楼板在本层顶部
  // —— 增量聚合（仅统计 Intact/Overloaded 节点），Σm、Σm·x、Σm·z ——
  m: number; mx: number; mz: number;
  slabM0: number; slabM: number;
  // —— 求解/调度态 ——
  status: StoryStatus;
  ratio: number; margin: number; maxUtil: number;
  crushHold: number; dtAccum: number; lastVisit: number;
  inQueue: boolean; detached: boolean; hasOverload: boolean; lastEmitUtil: number;
}

function newStory(level: number): Story {
  return {
    level, y0: Infinity, y1: -Infinity, supports: [], carried: [],
    m: 0, mx: 0, mz: 0, slabM0: 0, slabM: 0,
    status: StoryStatus.Stable, ratio: 1, margin: Infinity, maxUtil: 0,
    crushHold: 0, dtAccum: 0, lastVisit: 0,
    inQueue: false, detached: false, hasOverload: false, lastEmitUtil: 0,
  };
}

/** Structure-of-Arrays：几千节点也不产生 GC；联机时 state/hp 的变化量就是同步载荷 */
export class BuildingGraph {
  readonly n: number;
  // 静态（生成时一次写入；联机时双方用同一 seed 生成，不需要传输）
  readonly kind: Uint8Array;
  readonly story: Uint8Array;
  readonly pos: Float32Array;    // xyz × n
  readonly half: Float32Array;   // xyz × n
  readonly mass: Float32Array;
  readonly cap0: Float32Array;
  readonly hp0: Float32Array;
  // 动态
  readonly hp: Float32Array;
  readonly state: Uint8Array;
  readonly soft: Float32Array;      // 刚度软化 minSoft..1（只降不升，相当于塑性屈服）
  readonly overload: Float32Array;  // 0..1，到 1 构件压溃
  readonly load: Float32Array;      // 最近一次求解得到的轴力（N），给结构透视着色
  readonly block: Int32Array;       // 所属刚体块 id，-1 = 仍在结构上
  readonly stories: Story[] = [];

  constructor(specs: NodeSpec[], storyCount: number) {
    const n = specs.length;
    this.n = n;
    this.kind = new Uint8Array(n); this.story = new Uint8Array(n);
    this.pos = new Float32Array(3 * n); this.half = new Float32Array(3 * n);
    this.mass = new Float32Array(n); this.cap0 = new Float32Array(n); this.hp0 = new Float32Array(n);
    this.hp = new Float32Array(n); this.state = new Uint8Array(n);
    this.soft = new Float32Array(n).fill(1); this.overload = new Float32Array(n);
    this.load = new Float32Array(n); this.block = new Int32Array(n).fill(-1);
    for (let k = 0; k < storyCount; k++) this.stories.push(newStory(k));

    specs.forEach((s, i) => {
      this.kind[i] = s.kind; this.story[i] = s.story;
      this.pos.set([s.x, s.y, s.z], 3 * i); this.half.set([s.hx, s.hy, s.hz], 3 * i);
      this.mass[i] = s.mass; this.hp0[i] = s.hp; this.hp[i] = s.hp;
      this.cap0[i] = s.cap ?? 4 * s.hx * s.hz;
      const st = this.stories[s.story];
      (isSupport(s.kind) ? st.supports : st.carried).push(i);
      st.y0 = Math.min(st.y0, s.y - s.hy); st.y1 = Math.max(st.y1, s.y + s.hy);
      st.m += s.mass; st.mx += s.mass * s.x; st.mz += s.mass * s.z;
      if (s.kind === Kind.Slab) { st.slabM0 += s.mass; st.slabM += s.mass; }
    });
  }

  damage(i: number): number { return 1 - this.hp[i] / this.hp0[i]; }

  /** 节点离开结构（压溃/脱离）时从层聚合里扣除；sign=-1 */
  aggAdd(i: number, sign: 1 | -1): void {
    const st = this.stories[this.story[i]];
    const m = this.mass[i] * sign;
    st.m += m; st.mx += m * this.pos[3 * i]; st.mz += m * this.pos[3 * i + 2];
    if (this.kind[i] === Kind.Slab) st.slabM += m;
  }
}

/* ───────────────────────── 几何工具 ───────────────────────── */

/** 复用的暂存缓冲，避免每次求解分配内存 */
export class Scratch {
  fx = new Float64Array(0); fz = new Float64Array(0); fw = new Float64Array(0);
  fl = new Float64Array(0); fo = new Int32Array(0); fa = new Uint8Array(0);
  idx = new Int32Array(0); hull = new Int32Array(0);
  ensure(n: number): void {
    if (this.fx.length >= n) return;
    const c = Math.max(n, 256);
    this.fx = new Float64Array(c); this.fz = new Float64Array(c); this.fw = new Float64Array(c);
    this.fl = new Float64Array(c); this.fo = new Int32Array(c); this.fa = new Uint8Array(c);
    this.idx = new Int32Array(c); this.hull = new Int32Array(2 * c + 2);
  }
}

/** Andrew 单调链凸包，结果为 sc.hull 里的前 k 个点索引（逆时针） */
function convexHull(sc: Scratch, n: number): number {
  const { fx, fz, idx, hull } = sc;
  for (let i = 0; i < n; i++) idx[i] = i;
  idx.subarray(0, n).sort((a, b) => fx[a] - fx[b] || fz[a] - fz[b]);
  const cross = (o: number, a: number, b: number) =>
    (fx[a] - fx[o]) * (fz[b] - fz[o]) - (fz[a] - fz[o]) * (fx[b] - fx[o]);
  let k = 0;
  for (let i = 0; i < n; i++) {
    while (k >= 2 && cross(hull[k - 2], hull[k - 1], idx[i]) <= 0) k--;
    hull[k++] = idx[i];
  }
  for (let i = n - 2, t = k + 1; i >= 0; i--) {
    while (k >= t && cross(hull[k - 2], hull[k - 1], idx[i]) <= 0) k--;
    hull[k++] = idx[i];
  }
  return k - 1;
}

export interface StoryResult {
  ratio: number; maxUtil: number;
  margin: number;           // 质心到支撑多边形的有符号距离，内正外负
  mode: FailMode;
  tx: number; tz: number;   // 倾倒方向（单位向量，从多边形指向质心所在侧）
  px: number; pz: number;   // 倾覆铰点（多边形最近边上离质心最近的点）
  cx: number; cz: number;   // 上方荷载质心
}
export const newResult = (): StoryResult =>
  ({ ratio: 1, maxUtil: 0, margin: Infinity, mode: FailMode.None, tx: 0, tz: 0, px: 0, pz: 0, cx: 0, cz: 0 });

/** 质心 (cx,cz) 到凸包（逆时针）的有符号距离，同时写出倾倒方向与铰点 */
function hullMargin(sc: Scratch, k: number, cx: number, cz: number, out: StoryResult): void {
  const { fx, fz, hull } = sc;
  let best = Infinity;
  for (let e = 0; e < k; e++) {
    const a = hull[e], b = hull[(e + 1) % k];
    const ex = fx[b] - fx[a], ez = fz[b] - fz[a];
    const len = Math.hypot(ex, ez) || 1e-9;
    const d = (ex * (cz - fz[a]) - ez * (cx - fx[a])) / len;   // 左侧(内侧)为正
    if (d < best) {
      best = d;
      out.tx = ez / len; out.tz = -ex / len;                     // 右法线 = 外法线
      const t = Math.max(0, Math.min(1, ((cx - fx[a]) * ex + (cz - fz[a]) * ez) / (len * len)));
      out.px = fx[a] + t * ex; out.pz = fz[a] + t * ez;
    }
  }
  out.margin = best;
}

/* ───────────────────────── 逐层求解（核心） ───────────────────────── */

const capEff = (g: BuildingGraph, i: number, cfg: SolverConfig): number =>
  g.cap0[i] * (1 - cfg.damageCapLoss * g.damage(i));

/**
 * 求第 s 层的受力。只读图（除了写 g.load 供透视显示），不改状态；状态变化由调度器做。
 * W / Wx / Wz = 上方荷载（牛顿）及其对 x、z 的一阶矩（N·m）。
 */
export function solveStory(
  g: BuildingGraph, s: number, W: number, Wx: number, Wz: number,
  cfg: SolverConfig, sc: Scratch, out: StoryResult,
): void {
  const st = g.stories[s];
  out.mode = FailMode.None; out.maxUtil = 0; out.margin = Infinity; out.ratio = 1;
  out.tx = out.tz = out.px = out.pz = 0;
  if (W <= 1) return;                                  // 头顶没东西
  const cx = Wx / W, cz = Wz / W;
  out.cx = cx; out.cz = cz;

  // 1) 每个存活竖向构件展开为 4 个"角点纤维"（用占地面积代替点支撑，单柱也有稳定域）
  sc.ensure(4 * st.supports.length);
  let nf = 0, capSum = 0;
  for (const i of st.supports) {
    if (g.state[i] > NState.Overloaded) continue;
    const d = g.damage(i);
    capSum += capEff(g, i, cfg);
    const w = 0.25 * g.cap0[i] * g.soft[i] * (1 - cfg.damageStiffLoss * d);  // 刚度 ∝ 承载力
    const px = g.pos[3 * i], pz = g.pos[3 * i + 2], hx = g.half[3 * i], hz = g.half[3 * i + 2];
    for (let c = 0; c < 4; c++) {
      sc.fx[nf] = px + (c & 1 ? hx : -hx); sc.fz[nf] = pz + (c & 2 ? hz : -hz);
      sc.fw[nf] = w; sc.fo[nf] = i; sc.fa[nf] = 1; nf++;
    }
  }
  for (const i of st.supports) g.load[i] = 0;
  if (nf === 0) { out.ratio = 0; out.mode = FailMode.Crush; return; }
  out.ratio = capSum / W / cfg.designSF;

  // 2) 支撑多边形 + 质心判定（廉价早退：质心出界 = 必倾覆，不必解荷载）
  const hk = convexHull(sc, nf);
  hullMargin(sc, hk, cx, cz, out);
  if (out.margin < cfg.minHullMargin) { out.mode = FailMode.Overturn; return; }

  // 3) 平面截面法 + 只受压：N_j = w_j (a + b·dx + c·dz)，解 3 个平衡方程；有受拉纤维则剔除重解
  let active = nf, ok = false;
  for (let it = 0; it < 4 && active >= 3; it++) {
    let K = 0, Sx = 0, Sz = 0;
    for (let j = 0; j < nf; j++) if (sc.fa[j]) { K += sc.fw[j]; Sx += sc.fw[j] * sc.fx[j]; Sz += sc.fw[j] * sc.fz[j]; }
    if (K <= 0) break;
    const xc = Sx / K, zc = Sz / K;
    let Ixx = 0, Izz = 0, Ixz = 0;
    for (let j = 0; j < nf; j++) if (sc.fa[j]) {
      const dx = sc.fx[j] - xc, dz = sc.fz[j] - zc, w = sc.fw[j];
      Ixx += w * dx * dx; Izz += w * dz * dz; Ixz += w * dx * dz;
    }
    const det = Ixx * Izz - Ixz * Ixz;
    if (!(Ixx * Izz > 0) || !(det > 1e-9 * Ixx * Izz)) break;      // 共线/退化 → 无稳定解
    const mxp = W * (cx - xc), mzp = W * (cz - zc);                  // 相对刚度中心的偏心弯矩
    const a = W / K;
    const b = (mxp * Izz - mzp * Ixz) / det;
    const c = (mzp * Ixx - mxp * Ixz) / det;
    let tension = 0;
    const tol = -1e-4 * (W / active);
    for (let j = 0; j < nf; j++) if (sc.fa[j]) {
      const f = sc.fw[j] * (a + b * (sc.fx[j] - xc) + c * (sc.fz[j] - zc));
      sc.fl[j] = f;
      if (f < tol) { sc.fa[j] = 0; tension++; }
    }
    if (tension === 0) { ok = true; break; }
    active -= tension;
  }
  if (!ok) { out.mode = FailMode.Overturn; return; }

  // 4) 纤维轴力汇总为构件轴力，算利用率
  for (let j = 0; j < nf; j++) if (sc.fa[j] && sc.fl[j] > 0) g.load[sc.fo[j]] += sc.fl[j];
  for (const i of st.supports) {
    if (g.state[i] > NState.Overloaded) continue;
    const u = g.load[i] / Math.max(1, capEff(g, i, cfg));
    if (u > out.maxUtil) out.maxUtil = u;
  }

  // 5) 楼板完整度（楼板被炸穿 → 上方荷载传不下来）
  if (st.slabM0 > 0 && st.slabM / st.slabM0 < cfg.slabMin) out.mode = FailMode.SlabPunch;
}

/** 以截面积为刚度，按完好状态的受力分布反推 cap0 = designSF × 轴力，使初始 supportRatio≈1 */
export function calibrate(g: BuildingGraph, cfg: SolverConfig = DEFAULT_CFG): void {
  const sc = new Scratch(), res = newResult(), S = g.stories.length;
  const suf = new Float64Array(3 * (S + 1));
  for (let k = S - 1; k >= 0; k--) {
    const st = g.stories[k];
    suf[3 * k] = suf[3 * k + 3] + st.m; suf[3 * k + 1] = suf[3 * k + 4] + st.mx; suf[3 * k + 2] = suf[3 * k + 5] + st.mz;
  }
  for (let s = 0; s < S; s++) {
    solveStory(g, s, suf[3 * s] * G, suf[3 * s + 1] * G, suf[3 * s + 2] * G, cfg, sc, res);
    for (const i of g.stories[s].supports) g.cap0[i] = Math.max(1, g.load[i] * cfg.designSF);
  }
}

/* ───────────────────────── 调度器 ───────────────────────── */

export type StructEvent =
  | { t: 'gone'; node: number; cause: 'damage' | 'crush' }
  | { t: 'stress'; story: number; util: number; ratio: number; margin: number }
  | { t: 'fail'; story: number; mode: FailMode; tx: number; tz: number; px: number; pz: number; margin: number; cx: number; cz: number };

export class StructureSolver {
  private sc = new Scratch();
  private res = newResult();
  private queue: number[] = [];
  private events: StructEvent[] = [];
  private sufM: Float64Array; private sufMx: Float64Array; private sufMz: Float64Array;
  private aggDirty = true;
  private tick = 0;

  constructor(readonly g: BuildingGraph, readonly cfg: SolverConfig = DEFAULT_CFG) {
    const S = g.stories.length;
    this.sufM = new Float64Array(S + 1); this.sufMx = new Float64Array(S + 1); this.sufMz = new Float64Array(S + 1);
    this.refreshSuffix();
  }

  /* ---- 对外：伤害入口（工具层调用，只在房主执行） ---- */

  markDirty(s: number): void {
    const st = this.g.stories[s];
    if (!st.inQueue && !st.detached && st.status !== StoryStatus.Failed) { st.inQueue = true; this.queue.push(s); }
  }

  applyDamage(i: number, dmg: number): void {
    const g = this.g;
    if (g.state[i] > NState.Overloaded || dmg <= 0) return;
    g.hp[i] -= dmg;
    if (g.hp[i] <= 0) this.destroyNode(i, 'damage');
    else if (isSupport(g.kind[i])) this.markDirty(g.story[i]);     // 受损降低承载力
  }

  /** 球形爆破：能量按 (1-d/R)² 衰减；只遍历 y 范围相交的层，不需要空间哈希 */
  applyBlast(cx: number, cy: number, cz: number, R: number, energy: number): void {
    const g = this.g;
    for (const st of g.stories) {
      if (st.detached || st.y1 < cy - R || st.y0 > cy + R) continue;
      for (const list of [st.supports, st.carried]) for (const i of list) {
        if (g.state[i] > NState.Overloaded) continue;
        const dx = g.pos[3 * i] - cx, dy = g.pos[3 * i + 1] - cy, dz = g.pos[3 * i + 2] - cz;
        const ext = Math.max(g.half[3 * i], g.half[3 * i + 1], g.half[3 * i + 2]);
        const d = Math.max(0, Math.hypot(dx, dy, dz) - ext);
        if (d >= R) continue;
        const f = 1 - d / R;
        this.applyDamage(i, energy * f * f);
      }
    }
  }

  destroyNode(i: number, cause: 'damage' | 'crush'): void {
    const g = this.g;
    if (g.state[i] > NState.Overloaded) return;
    g.state[i] = NState.Gone; g.hp[i] = 0; g.load[i] = 0;
    g.aggAdd(i, -1); this.aggDirty = true;
    this.events.push({ t: 'gone', node: i, cause });
    const s = g.story[i];
    this.markDirty(s);
    // 质量被移走会改变下方各层的荷载/形心；只有占比够大才值得重算
    const mG = g.mass[i] * G;
    for (let k = 0; k < s; k++) if (mG > this.cfg.dirtyBelowFrac * this.sufM[k] * G) this.markDirty(k);
  }

  /* ---- 每帧调度：脏层队列 + 时间预算 ---- */

  update(dt: number, now: () => number = () => performance.now()): void {
    if (this.queue.length === 0) return;
    const g = this.g;
    for (const s of this.queue) g.stories[s].dtAccum += dt;      // 没轮到的层，计时器按累计时间补偿
    if (this.aggDirty) this.refreshSuffix();

    const batch = this.queue; this.queue = [];
    for (const s of batch) g.stories[s].inQueue = false;
    // 优先级：有过载构件（计时器在走）的层先算；其次最久没算的层
    batch.sort((a, b) => {
      const A = g.stories[a], B = g.stories[b];
      return (A.hasOverload ? 0 : 1) - (B.hasOverload ? 0 : 1) || A.lastVisit - B.lastVisit;
    });

    const t0 = now();
    let i = 0;
    for (; i < batch.length; i++) {
      const s = batch[i];
      if (g.stories[s].detached) continue;
      if (this.visit(s)) this.markDirty(s);
      if (now() - t0 > this.cfg.budgetMs) { i++; break; }       // 超预算：剩下的留到下一帧
    }
    for (; i < batch.length; i++) this.markDirty(batch[i]);
  }

  /** 取走事件。同一批里若多层同时失稳，只保留最低的那层：它的块已经包含了上面所有层 */
  drain(): StructEvent[] {
    const e = this.events; this.events = [];
    let low = Infinity;
    for (const x of e) if (x.t === 'fail' && x.story < low) low = x.story;
    return low === Infinity ? e : e.filter(x => x.t !== 'fail' || x.story === low);
  }

  private refreshSuffix(): void {
    const S = this.g.stories.length;
    for (let k = S - 1; k >= 0; k--) {
      const st = this.g.stories[k];
      this.sufM[k] = this.sufM[k + 1] + st.m; this.sufMx[k] = this.sufMx[k + 1] + st.mx; this.sufMz[k] = this.sufMz[k + 1] + st.mz;
    }
    this.aggDirty = false;
  }

  /** 访问一层。返回 true = 还需要再算（有预警/过载计时/状态变化） */
  private visit(s: number): boolean {
    const g = this.g, cfg = this.cfg, st = g.stories[s], res = this.res;
    if (st.status === StoryStatus.Failed) return false;
    const dt = st.dtAccum; st.dtAccum = 0; st.lastVisit = ++this.tick;
    const W = this.sufM[s] * G;
    solveStory(g, s, W, this.sufMx[s] * G, this.sufMz[s] * G, cfg, this.sc, res);
    st.ratio = res.ratio; st.margin = res.margin; st.maxUtil = res.maxUtil;

    // 压溃要"持续"一会儿（给玩家看裂纹、听呻吟的窗口）；倾覆/打穿立即判
    if (W > 1 && res.ratio < cfg.rFail) st.crushHold += dt; else st.crushHold = Math.max(0, st.crushHold - dt);
    let mode = res.mode;
    if (mode === FailMode.None && st.crushHold >= cfg.crushHold) mode = FailMode.Crush;
    if (mode !== FailMode.None) { this.failStory(s, mode); return false; }

    const changed = this.stepMembers(st, dt);
    const distressed = res.ratio < cfg.rStable || res.maxUtil > cfg.uWarn || st.hasOverload;
    st.status = distressed ? StoryStatus.Distressed : StoryStatus.Stable;
    if (distressed && Math.abs(res.maxUtil - st.lastEmitUtil) > 0.05) {
      st.lastEmitUtil = res.maxUtil;
      this.events.push({ t: 'stress', story: s, util: res.maxUtil, ratio: res.ratio, margin: res.margin });
    }
    return distressed || changed;
  }

  /** 构件级动力学：超载计时、刚度软化（= 横向荷载重分配）、压溃 */
  private stepMembers(st: Story, dt: number): boolean {
    const g = this.g, cfg = this.cfg;
    let changed = false, any = false;
    const crushed: number[] = [];
    for (const i of st.supports) {
      if (g.state[i] > NState.Overloaded) continue;
      const u = g.load[i] / Math.max(1, capEff(g, i, cfg));
      if (u > cfg.uCreep) {
        g.overload[i] = Math.min(1, g.overload[i] + dt * cfg.overloadRate * (u - cfg.uCreep + 0.05));
        g.soft[i] = Math.max(cfg.minSoft, g.soft[i] - cfg.softenRate * dt);   // 下次求解时它少分担，邻柱多分担
        g.state[i] = NState.Overloaded; changed = true;
      } else if (g.overload[i] > 0 && u < cfg.uWarn) {
        g.overload[i] = Math.max(0, g.overload[i] - dt * cfg.recoverRate);
        if (g.overload[i] === 0) g.state[i] = NState.Intact;
        changed = true;
      }
      if (g.overload[i] >= 1) crushed.push(i);
      if (g.overload[i] > 0) any = true;
    }
    st.hasOverload = any && crushed.length < st.supports.length;
    for (const i of crushed) this.destroyNode(i, 'crush');
    return changed || crushed.length > 0;
  }

  private failStory(s: number, mode: FailMode): void {
    const st = this.g.stories[s], r = this.res;
    st.status = StoryStatus.Failed; st.crushHold = 0;
    this.events.push({ t: 'fail', story: s, mode, tx: r.tx, tz: r.tz, px: r.px, pz: r.pz, margin: r.margin, cx: r.cx, cz: r.cz });
  }

  /* ---- 与刚体层的衔接点：失稳层以上整块脱离 ---- */

  /**
   * 第 s 层失稳后由刚体层调用。块 = s 层的 carried（楼板/梁/幕墙…）+ s 以上所有层的全部节点。
   * s 层的竖向构件留在原地当"断桩"（仍是静态碰撞体，仍可被砸坏）。
   * 返回脱离的节点 id；它们的状态改为 Detached，聚合量被扣除，上方各层不再参与求解。
   */
  detachBlock(s: number, blockId: number): number[] {
    const g = this.g, out: number[] = [];
    for (let k = s; k < g.stories.length; k++) {
      const st = g.stories[k];
      const take = (i: number) => {
        if (g.state[i] > NState.Overloaded) return;
        g.state[i] = NState.Detached; g.block[i] = blockId; g.aggAdd(i, -1); out.push(i);
      };
      st.carried.forEach(take);
      if (k > s) { st.supports.forEach(take); st.detached = true; st.status = StoryStatus.Failed; }
    }
    this.aggDirty = true;
    this.refreshSuffix();
    for (let k = 0; k < s; k++) this.markDirty(k);   // 头顶荷载骤减，下方各层重新评估
    return out;
  }

  /** 刚体块拆分后，把节点改挂到子块 */
  reassign(nodes: number[], blockId: number): void { for (const i of nodes) this.g.block[i] = blockId; }

  /** 刚体块溶解为粒子：节点永久消失（不再有碰撞体） */
  retire(nodes: number[]): void {
    for (const i of nodes) { this.g.state[i] = NState.Gone; this.g.block[i] = -1; }
  }
}
