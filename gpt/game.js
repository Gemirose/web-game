// src-snap/main.ts
import * as THREE17 from "three";
import * as RAPIER3 from "@dimforge/rapier3d-compat";

// src-snap/config.ts
var CONFIG = {
  tiers: {
    high: { label: "高", dprMax: 2, antialias: true, shadows: true, shadowMap: 2048, shadowExtent: 90, dust: 2600, bits: 460, activeBodies: 400, maxSubSteps: 4, playerLight: true, viewDist: 760, envMap: true, patches: true, props: true, proxyDist: 1100 },
    mid: { label: "中", dprMax: 1.5, antialias: false, shadows: true, shadowMap: 1024, shadowExtent: 70, dust: 1400, bits: 240, activeBodies: 280, maxSubSteps: 3, playerLight: true, viewDist: 560, envMap: true, patches: true, props: true, proxyDist: 800 },
    low: { label: "低", dprMax: 1, antialias: false, shadows: false, shadowMap: 0, shadowExtent: 50, dust: 650, bits: 100, activeBodies: 160, maxSubSteps: 2, playerLight: false, viewDist: 380, envMap: false, patches: true, props: false, proxyDist: 520 }
  },
  quality: {
    initial: "auto",
    desktopDefault: "high",
    mobileDefault: "mid",
    lowEndDefault: "low",
    autoDown: true,
    downFps: 38,
    windowSec: 2,
    strikes: 2,
    graceSec: 6,
    dynRes: { enabled: true, min: 0.65, step: 0.05, downMs: 24, upMs: 15, evalSec: 1 }
  },
  sim: { dt: 1 / 60, gravity: -9.81, solverIterations: 8, settleSeconds: 1, collapseTimeout: 45 },
  solver: { realistic: false, designSF: 2.2, rStable: 0.8, uWarn: 0.7, uCreep: 0.9, crushHold: 0.35 },
  bridge: {
    crushDrop: 0.25,
    omegaBase: 0.05,
    omegaK: 4,
    omegaMax: 0.4,
    cell: 6,
    toughK: [6, 4, 2.5],
    eventThreshK: 1.5,
    impactK: 0.002,
    impactMinForce: 200000,
    scatter: 2.5
  },
  building: {
    stories: 8,
    nx: 5,
    nz: 4,
    bay: 6,
    storyH: 3.6,
    slabT: 0.3,
    colSize: 0.7,
    wallT: 0.3,
    sillH: 1,
    headerH: 0.9,
    doorBays: [1, 2],
    density: { concrete: 2500, wall: 1800, glass: 25 },
    hp: { column: 3000, slab: 6000, wall: 450, core: 5000, pane: 45, light: 40 },
    preDamagedLines: [0],
    preDamagedHp: 0.4,
    style: "brick",
    coreCell: [2, 1]
  },
  archetypes: {
    oldtown8: { name: "老城 8 层砖混楼", stories: 8, storyH: 3.6, style: "brick", preDamagedLines: [0] },
    oldtown5: { name: "巷口公寓 · 5F", stories: 5, storyH: 3.4, style: "brick", preDamagedLines: [0, 4] },
    tower14: { name: "CBD 14 层玻璃塔", stories: 14, storyH: 3.8, style: "curtain", preDamagedLines: [0, 4] },
    tower24: { name: "潮汐中心 · 24F", stories: 24, storyH: 3.9, style: "curtain", preDamagedLines: [] },
    mall5: {
      name: "海港购物中心 · 5F",
      stories: 5,
      storyH: 5.2,
      style: "curtain",
      preDamagedLines: [],
      nx: 7,
      nz: 5,
      bay: 9,
      coreCell: [5, 2],
      doorBays: [2, 3]
    },
    dock2: {
      name: "七号码头 · 储运仓",
      stories: 2,
      storyH: 6.4,
      style: "brick",
      preDamagedLines: [0],
      nx: 6,
      nz: 4,
      bay: 8,
      coreCell: [4, 0],
      doorBays: [0, 1, 2, 3, 4]
    }
  },
  world: {
    seed: 20260,
    seaLevel: -1.6,
    island: { cx: 20, cz: -120, rx: 640, rz: 520 },
    plateau: { x0: -300, x1: 300, z0: -400, z1: 170, blend: 90 },
    grid: { pitch: 110, street: 18, blockHalf: 46 },
    terrain: { chunk: 96, res: [36, 18, 8], lodDist: [170, 360], perFrame: 1, skirt: 4 },
    lod: { detailIn: 89, detailOut: 120 },
    spawn: { x: 0, z: 34 },
    waterTexRes: 512,
    bounds: 760,
    wadeDepth: 1,
    maxSlope: 1
  },
  elevator: {
    speed: 2.6,
    accel: 1.15,
    doorTime: 1.2,
    dwell: 3.4,
    levelTol: 0.015,
    hw: 1.15,
    hd: 1.3,
    wallT: 0.25,
    doorW: 1.1,
    cabinHW: 0.95,
    cabinHD: 1.05,
    cabinH: 2.3,
    pit: 1.2
  },
  escalator: { speed: 0.55, width: 1.1, rise: 3.8, run: 6.6, steps: 30 },
  tools: {
    reach: 5,
    hammerDamage: 1250,
    hammerCooldown: 0.38,
    maxCharges: 16,
    chargeRadius: 3.6,
    chargeEnergy: 5200,
    delays: [0, 0.4, 0.8, 1.2, 2],
    holdToDetonate: 0.7,
    requireSafeDistance: false,
    safeMargin: 7
  },
  player: { eye: 1.65, radius: 0.32, walk: 3.4, sprint: 5.8, accel: 16, step: 0.45 },
  camera: { fovLandscape: 68, fovPortrait: 84, near: 0.08, far: 2200 },
  input: { lookSensTouch: 0.0042, lookSensMouse: 0.0022, joyRadius: 58, joyDead: 0.1, joySprintAt: 0.92, touchLeftFrac: 0.45, pitchLimit: 1.45 },
  look: {
    exposure: 1,
    sunIntensity: 3,
    hemiIntensity: 0.55,
    envIntensity: 1,
    fogDensity: 0.0042,
    moodDecaySec: 9,
    shakeDecay: 3.2,
    dustWave: true
  },
  perf: { window: 600, panelHz: 4 }
};

// src-snap/structure-solver.ts
var G = 9.81;
var isSupport = (k) => k === 0 /* Column */ || k === 1 /* Wall */ || k === 2 /* Core */;
var hasCollider = (k) => k !== 5 /* Facade */ && k !== 6 /* Fixture */;
function makeConfig(designSF = 3.33, o = {}) {
  const rFail = 1 / designSF;
  return {
    designSF,
    rFail,
    rStable: rFail * 2.17,
    uWarn: 0.7,
    minHullMargin: 0,
    damageCapLoss: 0.6,
    damageStiffLoss: 0.7,
    uCreep: 0.9,
    overloadRate: 1.2,
    recoverRate: 0.4,
    softenRate: 0.8,
    minSoft: 0.25,
    crushHold: 0.3,
    slabMin: 0.35,
    budgetMs: 2.5,
    dirtyBelowFrac: 0.05,
    ...o
  };
}
var DEFAULT_CFG = makeConfig();
function newStory(level) {
  return {
    level,
    y0: Infinity,
    y1: -Infinity,
    supports: [],
    carried: [],
    m: 0,
    mx: 0,
    mz: 0,
    slabM0: 0,
    slabM: 0,
    status: 0 /* Stable */,
    ratio: 1,
    margin: Infinity,
    maxUtil: 0,
    crushHold: 0,
    dtAccum: 0,
    lastVisit: 0,
    inQueue: false,
    detached: false,
    hasOverload: false,
    lastEmitUtil: 0
  };
}

class BuildingGraph {
  n;
  kind;
  story;
  pos;
  half;
  mass;
  cap0;
  hp0;
  hp;
  state;
  soft;
  overload;
  load;
  block;
  stories = [];
  constructor(specs, storyCount) {
    const n = specs.length;
    this.n = n;
    this.kind = new Uint8Array(n);
    this.story = new Uint8Array(n);
    this.pos = new Float32Array(3 * n);
    this.half = new Float32Array(3 * n);
    this.mass = new Float32Array(n);
    this.cap0 = new Float32Array(n);
    this.hp0 = new Float32Array(n);
    this.hp = new Float32Array(n);
    this.state = new Uint8Array(n);
    this.soft = new Float32Array(n).fill(1);
    this.overload = new Float32Array(n);
    this.load = new Float32Array(n);
    this.block = new Int32Array(n).fill(-1);
    for (let k = 0;k < storyCount; k++)
      this.stories.push(newStory(k));
    specs.forEach((s, i) => {
      this.kind[i] = s.kind;
      this.story[i] = s.story;
      this.pos.set([s.x, s.y, s.z], 3 * i);
      this.half.set([s.hx, s.hy, s.hz], 3 * i);
      this.mass[i] = s.mass;
      this.hp0[i] = s.hp;
      this.hp[i] = s.hp;
      this.cap0[i] = s.cap ?? 4 * s.hx * s.hz;
      const st = this.stories[s.story];
      (isSupport(s.kind) ? st.supports : st.carried).push(i);
      st.y0 = Math.min(st.y0, s.y - s.hy);
      st.y1 = Math.max(st.y1, s.y + s.hy);
      st.m += s.mass;
      st.mx += s.mass * s.x;
      st.mz += s.mass * s.z;
      if (s.kind === 4 /* Slab */) {
        st.slabM0 += s.mass;
        st.slabM += s.mass;
      }
    });
  }
  damage(i) {
    return 1 - this.hp[i] / this.hp0[i];
  }
  aggAdd(i, sign) {
    const st = this.stories[this.story[i]];
    const m = this.mass[i] * sign;
    st.m += m;
    st.mx += m * this.pos[3 * i];
    st.mz += m * this.pos[3 * i + 2];
    if (this.kind[i] === 4 /* Slab */)
      st.slabM += m;
  }
}

class Scratch {
  fx = new Float64Array(0);
  fz = new Float64Array(0);
  fw = new Float64Array(0);
  fl = new Float64Array(0);
  fo = new Int32Array(0);
  fa = new Uint8Array(0);
  idx = new Int32Array(0);
  hull = new Int32Array(0);
  ensure(n) {
    if (this.fx.length >= n)
      return;
    const c = Math.max(n, 256);
    this.fx = new Float64Array(c);
    this.fz = new Float64Array(c);
    this.fw = new Float64Array(c);
    this.fl = new Float64Array(c);
    this.fo = new Int32Array(c);
    this.fa = new Uint8Array(c);
    this.idx = new Int32Array(c);
    this.hull = new Int32Array(2 * c + 2);
  }
}
function convexHull(sc, n) {
  const { fx, fz, idx, hull } = sc;
  for (let i = 0;i < n; i++)
    idx[i] = i;
  idx.subarray(0, n).sort((a, b) => fx[a] - fx[b] || fz[a] - fz[b]);
  const cross = (o, a, b) => (fx[a] - fx[o]) * (fz[b] - fz[o]) - (fz[a] - fz[o]) * (fx[b] - fx[o]);
  let k = 0;
  for (let i = 0;i < n; i++) {
    while (k >= 2 && cross(hull[k - 2], hull[k - 1], idx[i]) <= 0)
      k--;
    hull[k++] = idx[i];
  }
  for (let i = n - 2, t = k + 1;i >= 0; i--) {
    while (k >= t && cross(hull[k - 2], hull[k - 1], idx[i]) <= 0)
      k--;
    hull[k++] = idx[i];
  }
  return k - 1;
}
var newResult = () => ({ ratio: 1, maxUtil: 0, margin: Infinity, mode: 0 /* None */, tx: 0, tz: 0, px: 0, pz: 0, cx: 0, cz: 0 });
function hullMargin(sc, k, cx, cz, out) {
  const { fx, fz, hull } = sc;
  let best = Infinity;
  for (let e = 0;e < k; e++) {
    const a = hull[e], b = hull[(e + 1) % k];
    const ex = fx[b] - fx[a], ez = fz[b] - fz[a];
    const len = Math.hypot(ex, ez) || 0.000000001;
    const d = (ex * (cz - fz[a]) - ez * (cx - fx[a])) / len;
    if (d < best) {
      best = d;
      out.tx = ez / len;
      out.tz = -ex / len;
      const t = Math.max(0, Math.min(1, ((cx - fx[a]) * ex + (cz - fz[a]) * ez) / (len * len)));
      out.px = fx[a] + t * ex;
      out.pz = fz[a] + t * ez;
    }
  }
  out.margin = best;
}
var capEff = (g, i, cfg) => g.cap0[i] * (1 - cfg.damageCapLoss * g.damage(i));
function solveStory(g, s, W, Wx, Wz, cfg, sc, out) {
  const st = g.stories[s];
  out.mode = 0 /* None */;
  out.maxUtil = 0;
  out.margin = Infinity;
  out.ratio = 1;
  out.tx = out.tz = out.px = out.pz = 0;
  if (W <= 1)
    return;
  const cx = Wx / W, cz = Wz / W;
  out.cx = cx;
  out.cz = cz;
  sc.ensure(4 * st.supports.length);
  let nf = 0, capSum = 0;
  for (const i of st.supports) {
    if (g.state[i] > 1 /* Overloaded */)
      continue;
    const d = g.damage(i);
    capSum += capEff(g, i, cfg);
    const w = 0.25 * g.cap0[i] * g.soft[i] * (1 - cfg.damageStiffLoss * d);
    const px = g.pos[3 * i], pz = g.pos[3 * i + 2], hx = g.half[3 * i], hz = g.half[3 * i + 2];
    for (let c = 0;c < 4; c++) {
      sc.fx[nf] = px + (c & 1 ? hx : -hx);
      sc.fz[nf] = pz + (c & 2 ? hz : -hz);
      sc.fw[nf] = w;
      sc.fo[nf] = i;
      sc.fa[nf] = 1;
      nf++;
    }
  }
  for (const i of st.supports)
    g.load[i] = 0;
  if (nf === 0) {
    out.ratio = 0;
    out.mode = 1 /* Crush */;
    return;
  }
  out.ratio = capSum / W / cfg.designSF;
  const hk = convexHull(sc, nf);
  hullMargin(sc, hk, cx, cz, out);
  if (out.margin < cfg.minHullMargin) {
    out.mode = 2 /* Overturn */;
    return;
  }
  let active = nf, ok = false;
  for (let it = 0;it < 4 && active >= 3; it++) {
    let K = 0, Sx = 0, Sz = 0;
    for (let j = 0;j < nf; j++)
      if (sc.fa[j]) {
        K += sc.fw[j];
        Sx += sc.fw[j] * sc.fx[j];
        Sz += sc.fw[j] * sc.fz[j];
      }
    if (K <= 0)
      break;
    const xc = Sx / K, zc = Sz / K;
    let Ixx = 0, Izz = 0, Ixz = 0;
    for (let j = 0;j < nf; j++)
      if (sc.fa[j]) {
        const dx = sc.fx[j] - xc, dz = sc.fz[j] - zc, w = sc.fw[j];
        Ixx += w * dx * dx;
        Izz += w * dz * dz;
        Ixz += w * dx * dz;
      }
    const det = Ixx * Izz - Ixz * Ixz;
    if (!(Ixx * Izz > 0) || !(det > 0.000000001 * Ixx * Izz))
      break;
    const mxp = W * (cx - xc), mzp = W * (cz - zc);
    const a = W / K;
    const b = (mxp * Izz - mzp * Ixz) / det;
    const c = (mzp * Ixx - mxp * Ixz) / det;
    let tension = 0;
    const tol = -0.0001 * (W / active);
    for (let j = 0;j < nf; j++)
      if (sc.fa[j]) {
        const f = sc.fw[j] * (a + b * (sc.fx[j] - xc) + c * (sc.fz[j] - zc));
        sc.fl[j] = f;
        if (f < tol) {
          sc.fa[j] = 0;
          tension++;
        }
      }
    if (tension === 0) {
      ok = true;
      break;
    }
    active -= tension;
  }
  if (!ok) {
    out.mode = 2 /* Overturn */;
    return;
  }
  for (let j = 0;j < nf; j++)
    if (sc.fa[j] && sc.fl[j] > 0)
      g.load[sc.fo[j]] += sc.fl[j];
  for (const i of st.supports) {
    if (g.state[i] > 1 /* Overloaded */)
      continue;
    const u = g.load[i] / Math.max(1, capEff(g, i, cfg));
    if (u > out.maxUtil)
      out.maxUtil = u;
  }
  if (st.slabM0 > 0 && st.slabM / st.slabM0 < cfg.slabMin)
    out.mode = 3 /* SlabPunch */;
}
function calibrate(g, cfg = DEFAULT_CFG) {
  const sc = new Scratch, res = newResult(), S = g.stories.length;
  const suf = new Float64Array(3 * (S + 1));
  for (let k = S - 1;k >= 0; k--) {
    const st = g.stories[k];
    suf[3 * k] = suf[3 * k + 3] + st.m;
    suf[3 * k + 1] = suf[3 * k + 4] + st.mx;
    suf[3 * k + 2] = suf[3 * k + 5] + st.mz;
  }
  for (let s = 0;s < S; s++) {
    solveStory(g, s, suf[3 * s] * G, suf[3 * s + 1] * G, suf[3 * s + 2] * G, cfg, sc, res);
    for (const i of g.stories[s].supports)
      g.cap0[i] = Math.max(1, g.load[i] * cfg.designSF);
  }
}

class StructureSolver {
  g;
  cfg;
  sc = new Scratch;
  res = newResult();
  queue = [];
  events = [];
  sufM;
  sufMx;
  sufMz;
  aggDirty = true;
  tick = 0;
  pull = { story: -1, x: 0, z: 0, height: 0 };
  get pending() {
    return this.queue.length > 0 || this.events.length > 0;
  }
  setPull(story, fx, fz, height) {
    const high = Math.max(this.pull.story, story);
    this.pull = { story, x: fx, z: fz, height };
    for (let s = 0;s <= high; s++)
      this.markDirty(s);
  }
  constructor(g, cfg = DEFAULT_CFG) {
    this.g = g;
    this.cfg = cfg;
    const S = g.stories.length;
    this.sufM = new Float64Array(S + 1);
    this.sufMx = new Float64Array(S + 1);
    this.sufMz = new Float64Array(S + 1);
    this.refreshSuffix();
  }
  markDirty(s) {
    const st = this.g.stories[s];
    if (!st.inQueue && !st.detached && st.status !== 2 /* Failed */) {
      st.inQueue = true;
      this.queue.push(s);
    }
  }
  applyDamage(i, dmg) {
    const g = this.g;
    if (g.state[i] > 1 /* Overloaded */ || dmg <= 0)
      return;
    g.hp[i] -= dmg;
    if (g.hp[i] <= 0)
      this.destroyNode(i, "damage");
    else if (isSupport(g.kind[i]))
      this.markDirty(g.story[i]);
  }
  applyBlast(cx, cy, cz, R, energy) {
    const g = this.g;
    for (const st of g.stories) {
      if (st.detached || st.y1 < cy - R || st.y0 > cy + R)
        continue;
      for (const list of [st.supports, st.carried])
        for (const i of list) {
          if (g.state[i] > 1 /* Overloaded */)
            continue;
          const dx = Math.max(0, Math.abs(g.pos[3 * i] - cx) - g.half[3 * i]);
          const dy = Math.max(0, Math.abs(g.pos[3 * i + 1] - cy) - g.half[3 * i + 1]);
          const dz = Math.max(0, Math.abs(g.pos[3 * i + 2] - cz) - g.half[3 * i + 2]);
          const d = Math.hypot(dx, dy, dz);
          if (d >= R)
            continue;
          const f = 1 - d / R;
          this.applyDamage(i, energy * f * f);
        }
    }
  }
  destroyNode(i, cause) {
    const g = this.g;
    if (g.state[i] > 1 /* Overloaded */)
      return;
    g.state[i] = 3 /* Gone */;
    g.hp[i] = 0;
    g.load[i] = 0;
    g.aggAdd(i, -1);
    this.aggDirty = true;
    this.events.push({ t: "gone", node: i, cause });
    const s = g.story[i];
    this.markDirty(s);
    const mG = g.mass[i] * G;
    for (let k = 0;k < s; k++)
      if (mG > this.cfg.dirtyBelowFrac * this.sufM[k] * G)
        this.markDirty(k);
  }
  update(dt, now = () => performance.now()) {
    if (this.queue.length === 0)
      return;
    const g = this.g;
    for (const s of this.queue)
      g.stories[s].dtAccum += dt;
    if (this.aggDirty)
      this.refreshSuffix();
    const batch = this.queue;
    this.queue = [];
    for (const s of batch)
      g.stories[s].inQueue = false;
    batch.sort((a, b) => {
      const A = g.stories[a], B = g.stories[b];
      return (A.hasOverload ? 0 : 1) - (B.hasOverload ? 0 : 1) || A.lastVisit - B.lastVisit;
    });
    const t0 = now();
    let i = 0;
    for (;i < batch.length; i++) {
      const s = batch[i];
      if (g.stories[s].detached)
        continue;
      if (this.visit(s))
        this.markDirty(s);
      if (now() - t0 > this.cfg.budgetMs) {
        i++;
        break;
      }
    }
    for (;i < batch.length; i++)
      this.markDirty(batch[i]);
  }
  drain() {
    const e = this.events;
    this.events = [];
    let low = Infinity;
    for (const x of e)
      if (x.t === "fail" && x.story < low)
        low = x.story;
    return low === Infinity ? e : e.filter((x) => x.t !== "fail" || x.story === low);
  }
  refreshSuffix() {
    const S = this.g.stories.length;
    for (let k = S - 1;k >= 0; k--) {
      const st = this.g.stories[k];
      this.sufM[k] = this.sufM[k + 1] + st.m;
      this.sufMx[k] = this.sufMx[k + 1] + st.mx;
      this.sufMz[k] = this.sufMz[k + 1] + st.mz;
    }
    this.aggDirty = false;
  }
  visit(s) {
    const g = this.g, cfg = this.cfg, st = g.stories[s], res = this.res;
    if (st.status === 2 /* Failed */)
      return false;
    const dt = st.dtAccum;
    st.dtAccum = 0;
    st.lastVisit = ++this.tick;
    const W = this.sufM[s] * G;
    const lever = s <= this.pull.story ? Math.max(0, this.pull.height - st.y0) : 0;
    solveStory(g, s, W, this.sufMx[s] * G + this.pull.x * lever, this.sufMz[s] * G + this.pull.z * lever, cfg, this.sc, res);
    st.ratio = res.ratio;
    st.margin = res.margin;
    st.maxUtil = res.maxUtil;
    if (W > 1 && res.ratio < cfg.rFail)
      st.crushHold += dt;
    else
      st.crushHold = Math.max(0, st.crushHold - dt);
    let mode = res.mode;
    if (mode === 0 /* None */ && st.crushHold >= cfg.crushHold)
      mode = 1 /* Crush */;
    if (mode !== 0 /* None */) {
      this.failStory(s, mode);
      return false;
    }
    const changed = this.stepMembers(st, dt);
    const distressed = res.ratio < cfg.rStable || res.maxUtil > cfg.uWarn || st.hasOverload;
    st.status = distressed ? 1 /* Distressed */ : 0 /* Stable */;
    if (distressed && Math.abs(res.maxUtil - st.lastEmitUtil) > 0.05) {
      st.lastEmitUtil = res.maxUtil;
      this.events.push({ t: "stress", story: s, util: res.maxUtil, ratio: res.ratio, margin: res.margin });
    }
    return changed || st.crushHold > 0;
  }
  stepMembers(st, dt) {
    const g = this.g, cfg = this.cfg;
    let changed = false, any = false;
    const crushed = [];
    for (const i of st.supports) {
      if (g.state[i] > 1 /* Overloaded */)
        continue;
      const u = g.load[i] / Math.max(1, capEff(g, i, cfg));
      if (u > cfg.uCreep) {
        g.overload[i] = Math.min(1, g.overload[i] + dt * cfg.overloadRate * (u - cfg.uCreep + 0.05));
        g.soft[i] = Math.max(cfg.minSoft, g.soft[i] - cfg.softenRate * dt);
        g.state[i] = 1 /* Overloaded */;
        changed = true;
      } else if (g.overload[i] > 0 && u < cfg.uWarn) {
        g.overload[i] = Math.max(0, g.overload[i] - dt * cfg.recoverRate);
        if (g.overload[i] === 0)
          g.state[i] = 0 /* Intact */;
        changed = true;
      }
      if (g.overload[i] >= 1)
        crushed.push(i);
      if (g.overload[i] > 0)
        any = true;
    }
    st.hasOverload = any && crushed.length < st.supports.length;
    for (const i of crushed)
      this.destroyNode(i, "crush");
    return changed || crushed.length > 0;
  }
  failStory(s, mode) {
    const st = this.g.stories[s], r = this.res;
    st.status = 2 /* Failed */;
    st.crushHold = 0;
    this.events.push({ t: "fail", story: s, mode, tx: r.tx, tz: r.tz, px: r.px, pz: r.pz, margin: r.margin, cx: r.cx, cz: r.cz });
  }
  detachBlock(s, blockId) {
    const g = this.g, out = [];
    for (let k = s;k < g.stories.length; k++) {
      const st = g.stories[k];
      const take = (i) => {
        if (g.state[i] > 1 /* Overloaded */)
          return;
        g.state[i] = 2 /* Detached */;
        g.block[i] = blockId;
        g.aggAdd(i, -1);
        out.push(i);
      };
      st.carried.forEach(take);
      if (k > s) {
        st.supports.forEach(take);
        st.detached = true;
        st.status = 2 /* Failed */;
      }
    }
    this.aggDirty = true;
    this.refreshSuffix();
    for (let k = 0;k < s; k++)
      this.markDirty(k);
    return out;
  }
  reassign(nodes, blockId) {
    for (const i of nodes)
      this.g.block[i] = blockId;
  }
  retire(nodes) {
    for (const i of nodes) {
      this.g.state[i] = 3 /* Gone */;
      this.g.block[i] = -1;
    }
  }
}

// src-snap/scene.ts
import * as THREE2 from "three";

// src-snap/textures.ts
import * as THREE from "three";
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function mk(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}
function tex(c, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb)
    t.colorSpace = THREE.SRGBColorSpace;
  if (repeat)
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function tileNoise(size, cells, r) {
  const g = new Float32Array(cells * cells);
  for (let i = 0;i < g.length; i++)
    g[i] = r();
  const s = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = x / size * cells, fy = y / size * cells;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = s(fx - x0), ty = s(fy - y0);
    const a = g[y0 % cells * cells + x0 % cells], b = g[y0 % cells * cells + (x0 + 1) % cells];
    const c = g[(y0 + 1) % cells * cells + x0 % cells], d = g[(y0 + 1) % cells * cells + (x0 + 1) % cells];
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  };
}
function concreteTexture(size = 256) {
  const [c, x] = mk(size, size), r = rng(11);
  const n1 = tileNoise(size, 4, r), n2 = tileNoise(size, 16, r);
  const img = x.createImageData(size, size);
  for (let j = 0;j < size; j++)
    for (let i = 0;i < size; i++) {
      const v = 0.74 + 0.16 * n1(i, j) + 0.08 * n2(i, j) + (r() - 0.5) * 0.06;
      const k = (j * size + i) * 4;
      img.data[k] = 150 * v;
      img.data[k + 1] = 166 * v;
      img.data[k + 2] = 174 * v;
      img.data[k + 3] = 255;
    }
  x.putImageData(img, 0, 0);
  return tex(c);
}
function brickTexture(size = 256) {
  const [c, x] = mk(size, size), r = rng(23);
  x.fillStyle = "#7d766c";
  x.fillRect(0, 0, size, size);
  const rows = 10, cols = 4, bh = size / rows, bw = size / cols, m = Math.max(1, size / 128);
  for (let j = 0;j < rows; j++)
    for (let i = -1;i < cols; i++) {
      const ox = j % 2 * bw / 2, l = 150 + r() * 36 - 18;
      x.fillStyle = `rgb(${l + 22},${l - 18},${l - 52})`;
      x.fillRect(i * bw + ox + m, j * bh + m, bw - 2 * m, bh - 2 * m);
    }
  const img = x.getImageData(0, 0, size, size);
  for (let k = 0;k < img.data.length; k += 4) {
    const d = (r() - 0.5) * 22;
    img.data[k] += d;
    img.data[k + 1] += d;
    img.data[k + 2] += d;
  }
  x.putImageData(img, 0, 0);
  return tex(c);
}
function radialTexture() {
  const [c, x] = mk(64, 64), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.6)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return tex(c, false, false);
}
function dashTexture() {
  const [c, x] = mk(64, 8);
  x.fillStyle = "#f0c15a";
  x.fillRect(0, 0, 36, 8);
  return tex(c);
}
function labelTexture(text) {
  const [c, x] = mk(128, 64);
  x.font = "700 40px ui-monospace, Menlo, monospace";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.lineWidth = 8;
  x.strokeStyle = "rgba(6,18,24,0.9)";
  x.strokeText(text, 64, 34);
  x.fillStyle = "#f4c968";
  x.fillText(text, 64, 34);
  return tex(c, false);
}
function normalFromHeight(h, size, strength) {
  const [c, x] = mk(size, size), img = x.createImageData(size, size);
  const at = (i, j) => h[(j + size) % size * size + (i + size) % size];
  for (let j = 0;j < size; j++)
    for (let i = 0;i < size; i++) {
      const dx = at(i + 1, j - 1) + 2 * at(i + 1, j) + at(i + 1, j + 1) - (at(i - 1, j - 1) + 2 * at(i - 1, j) + at(i - 1, j + 1));
      const dz = at(i - 1, j + 1) + 2 * at(i, j + 1) + at(i + 1, j + 1) - (at(i - 1, j - 1) + 2 * at(i, j - 1) + at(i + 1, j - 1));
      let nx = -dx * strength, ny = -dz * strength, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      const k = (j * size + i) * 4;
      img.data[k] = (nx * 0.5 + 0.5) * 255;
      img.data[k + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[k + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[k + 3] = 255;
    }
  x.putImageData(img, 0, 0);
  return tex(c, true, false);
}
function concreteNormal(size = 256) {
  const r = rng(12), n1 = tileNoise(size, 8, r), n2 = tileNoise(size, 32, r), h = new Float32Array(size * size);
  for (let j = 0;j < size; j++)
    for (let i = 0;i < size; i++) {
      let v = n1(i, j) * 0.6 + n2(i, j) * 0.4 + (r() - 0.5) * 0.15;
      if (i < 2 || j < 2)
        v -= 0.5;
      h[j * size + i] = v;
    }
  return normalFromHeight(h, size, 2.2);
}
function brickNormal(size = 256) {
  const r = rng(24), n = tileNoise(size, 24, r), h = new Float32Array(size * size);
  const rows = 10, cols = 4, bh = size / rows, bw = size / cols, m = Math.max(1, size / 128);
  for (let j = 0;j < size; j++)
    for (let i = 0;i < size; i++) {
      const row = Math.floor(j / bh), ox = row % 2 * bw / 2;
      const fx = ((i - ox) % bw + bw) % bw, fy = j % bh;
      const mortar = fx < m || fx > bw - m || fy < m || fy > bh - m;
      h[j * size + i] = (mortar ? 0 : 0.8) + n(i, j) * 0.25;
    }
  return normalFromHeight(h, size, 3);
}
function metalTexture() {
  const S = 128, [c, x] = mk(S, S), r = rng(61);
  for (let j = 0;j < S; j++) {
    const v = 150 + (r() - 0.5) * 40;
    x.fillStyle = `rgb(${v * 0.92},${v},${v * 1.04})`;
    x.fillRect(0, j, S, 1);
  }
  return tex(c);
}
function makeFloorDisplay() {
  const [c, x] = mk(128, 64), t = tex(c, false);
  const draw = (floor, dir, out) => {
    x.fillStyle = "#04100f";
    x.fillRect(0, 0, 128, 64);
    x.font = "700 44px ui-monospace, Menlo, monospace";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillStyle = out ? "#ff6a3d" : "#ffb347";
    x.fillText(out ? "--" : String(floor + 1), 64, 34);
    x.fillStyle = "#ffb347";
    if (!out && dir !== 0) {
      x.beginPath();
      const y0 = dir > 0 ? 20 : 46, y1 = dir > 0 ? 32 : 34;
      x.moveTo(14, y1);
      x.lineTo(26, y1);
      x.lineTo(20, y0);
      x.closePath();
      x.fill();
    }
    t.needsUpdate = true;
  };
  draw(0, 0, false);
  return { tex: t, draw };
}
function enamelSign() {
  const w = 1536, h = 128, [c, ctx] = mk(w, h), r = rng(43);
  ctx.fillStyle = "#153f48";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0;i < 2; i++) {
    const x = i * w / 2;
    ctx.strokeStyle = "#6a908b";
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 9, 8, w / 2 - 18, h - 16);
    for (const j of [0, 1])
      for (const k of [0, 1]) {
        ctx.fillStyle = "#adc2bd";
        ctx.beginPath();
        ctx.arc(x + 22 + 724 * j, 20 + k * 88, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    ctx.fillStyle = "#e4e2cb";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = i === 0 ? "900 78px sans-serif" : "800 52px sans-serif";
    ctx.fillText(i === 0 ? "港  湾  公  寓" : "HARBOUR   •   08", x + 384, 68);
    for (const s of [-1, 1]) {
      ctx.fillStyle = "#dfa54b";
      ctx.fillRect(x + 384 + s * 298 - 18, 58, 36, 9);
    }
  }
  for (let i = 0;i < 11000; i++) {
    ctx.fillStyle = r() < 0.5 ? "rgba(28,52,55,.18)" : "rgba(214,208,174,.10)";
    ctx.fillRect(r() * w, r() * h, r() * 3, r() * 6);
  }
  return tex(c, false);
}
function rainMap() {
  const S = 256, [c, x] = mk(S, S), r = rng(403), a = tileNoise(S, 4, r), b = tileNoise(S, 13, r), d = tileNoise(S, 31, r);
  const img = x.createImageData(S, S);
  for (let j = 0;j < S; j++)
    for (let i = 0;i < S; i++) {
      const k = (j * S + i) * 4;
      const grit = r();
      img.data[k] = 255 * (0.6 * a(i, j) + 0.25 * b(i, j) + 0.11 * d(i, j) + 0.04 * grit);
      img.data[k + 1] = 255 * (0.52 * d(i, j) + 0.48 * grit);
      img.data[k + 2] = 255 * (0.52 * b(i, j) + 0.38 * d(i, j) + 0.1 * grit);
      img.data[k + 3] = 255;
    }
  x.putImageData(img, 0, 0);
  return tex(c, true, false);
}

// src-snap/scene.ts
var C = (hex) => new THREE2.Color(hex);
var PAL = {
  fogCold: C("#b6ced3"),
  fogGold: C("#c7975a"),
  skyTopCold: C("#285773"),
  skyMidCold: C("#76a6bc"),
  skyTopGold: C("#4a3a2c"),
  skyMidGold: C("#9a7448"),
  sunCold: C("#ffe4ba"),
  sunGold: C("#ffa650"),
  hemiSkyCold: C("#b2d5ee"),
  hemiSkyGold: C("#c49a62"),
  hemiGround: C("#42515a"),
  rimCold: C("#91c5df")
};
var SUN_DIR = new THREE2.Vector3(-0.76, 0.54, 0.42).normalize();
function createSceneKit(renderer, tier) {
  const L = CONFIG.look;
  const scene = new THREE2.Scene;
  scene.fog = new THREE2.FogExp2(PAL.fogCold.clone(), L.fogDensity);
  scene.background = PAL.fogCold.clone();
  const camera = new THREE2.PerspectiveCamera(CONFIG.camera.fovLandscape, 1, CONFIG.camera.near, CONFIG.camera.far);
  camera.rotation.order = "YXZ";
  renderer.toneMapping = THREE2.ACESFilmicToneMapping;
  renderer.toneMappingExposure = L.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE2.PCFSoftShadowMap;
  const sun = new THREE2.DirectionalLight(PAL.sunCold.clone(), L.sunIntensity);
  sun.castShadow = tier.shadows;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 520;
  scene.add(sun, sun.target);
  const hemi = new THREE2.HemisphereLight(PAL.hemiSkyCold.clone(), PAL.hemiGround.clone(), L.hemiIntensity);
  const rim = new THREE2.DirectionalLight(PAL.rimCold.clone(), 0.72);
  rim.position.set(60, 30, -70);
  scene.add(hemi, rim);
  const playerLight = new THREE2.PointLight("#9fd8e6", 14, 10, 2);
  scene.add(playerLight);
  const skyMat = new THREE2.ShaderMaterial({
    side: THREE2.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uCloud: { value: rainMap() },
      uTop: { value: PAL.skyTopCold.clone() },
      uMid: { value: PAL.skyMidCold.clone() },
      uFog: { value: PAL.fogCold.clone() },
      uSun: { value: new THREE2.Color("#ffcf8a") },
      uSunDir: { value: SUN_DIR.clone() },
      uGold: { value: C("#e2b570") },
      uMood: { value: 0 }
    },
    vertexShader: `
      varying vec3 vDir;
      void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform sampler2D uCloud; uniform vec3 uTop, uMid, uFog, uSun, uSunDir, uGold; uniform float uMood; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); float h = clamp(d.y, -0.3, 1.0);
        vec3 col = mix(uMid, uTop, smoothstep(0.10, 0.83, h));
        col = mix(uFog, col, smoothstep(0.0, 0.32, h));                       // 地平线 = 雾色
        vec2 p = d.xz / (max(.0,h) + .12) * vec2(.25,.39);
        vec3 n = texture2D(uCloud,p).rgb;
        vec3 hi = texture2D(uCloud,p*2.85+n.r*.067).rgb;
        float bank = n.r*.61 + n.b*.17 + hi.r*.16 + hi.g*.06;
        float billow=smoothstep(.41,.70,bank);
        vec3 overcast=mix(vec3(.36,.46,.55),vec3(.94,1.03,1.04),smoothstep(.32,.64,bank-.10*n.b));
        col=mix(col,overcast,billow*smoothstep(.0,.21,h)*.85);
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSun * (pow(sd, 5.0) * 0.36 + pow(sd, 70.0) * 1.2 + 6.0*smoothstep(.9997,.99998,sd));
        col = mix(col, uGold, uMood * 0.55 * (1.0 - smoothstep(0.0, 0.7, h) * 0.55));
        col = mix(col, uFog, (1.0-smoothstep(-0.18,0.02,d.y)));                   // 地平线以下 = 雾色
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const skyGeo = new THREE2.SphereGeometry(450, 24, 14);
  const sky = new THREE2.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  function setIBL(on) {
    hemi.intensity = on ? 0.41 : L.hemiIntensity * 2.05;
    if (scene.environment)
      scene.environmentIntensity = L.envIntensity;
  }
  function captureEnv(r) {
    if (!tier.envMap)
      return;
    const pm = new THREE2.PMREMGenerator(r);
    const es = new THREE2.Scene;
    es.add(new THREE2.Mesh(skyGeo, skyMat));
    const rt = pm.fromScene(es, 0, 0.5, 1500);
    scene.environment = rt.texture;
    pm.dispose();
    setIBL(true);
  }
  const fog = scene.fog, u = skyMat.uniforms;
  function setMood(k) {
    k = Math.max(0, Math.min(1, k));
    scene.background.copy(PAL.fogCold).lerp(PAL.fogGold, k);
    fog.color.copy(PAL.fogCold).lerp(PAL.fogGold, k);
    fog.density = L.fogDensity * (1.3 + 1.3 * k);
    u.uFog.value.copy(fog.color);
    sun.color.copy(PAL.sunCold).lerp(PAL.sunGold, k);
    sun.intensity = L.sunIntensity * (1 - 0.25 * k);
    hemi.color.copy(PAL.hemiSkyCold).lerp(PAL.hemiSkyGold, k);
    renderer.toneMappingExposure = L.exposure * (1 - 0.08 * k);
    u.uTop.value.copy(PAL.skyTopCold).lerp(PAL.skyTopGold, k);
    u.uMid.value.copy(PAL.skyMidCold).lerp(PAL.skyMidGold, k);
    u.uMood.value = k;
  }
  function applyTier(t) {
    tier = t;
    sun.castShadow = t.shadows;
    const e = t.shadowExtent;
    sun.shadow.camera.left = -e;
    sun.shadow.camera.right = e;
    sun.shadow.camera.top = e;
    sun.shadow.camera.bottom = -e;
    sun.shadow.camera.updateProjectionMatrix();
    if (t.shadows && t.shadowMap !== sun.shadow.mapSize.x) {
      sun.shadow.mapSize.set(t.shadowMap, t.shadowMap);
      const sh = sun.shadow;
      if (sh.map) {
        sh.map.dispose();
        sh.map = null;
      }
    }
    playerLight.visible = t.playerLight;
    setIBL(!!scene.environment && t.envMap);
  }
  function resize(w, h) {
    camera.aspect = w / h;
    camera.fov = h > w ? CONFIG.camera.fovPortrait : CONFIG.camera.fovLandscape;
    camera.updateProjectionMatrix();
  }
  function follow(px, py, pz) {
    sky.position.copy(camera.position);
    const e = tier.shadowExtent, texel = tier.shadowMap > 0 ? 2 * e / tier.shadowMap : 1;
    const tx = Math.round(px / texel) * texel, tz = Math.round(pz / texel) * texel;
    const ty = Math.max(0, Math.round((py - 2) / texel) * texel);
    sun.target.position.set(tx, ty, tz);
    sun.position.set(tx + SUN_DIR.x * 220, ty + SUN_DIR.y * 220, tz + SUN_DIR.z * 220);
    playerLight.position.set(px, py + 1.8, pz);
  }
  applyTier(tier);
  setMood(0);
  setIBL(tier.envMap);
  return { scene, camera, sun, playerLight, setMood, applyTier, resize, follow, captureEnv, setIBL };
}

// src-snap/materials.ts
import * as THREE5 from "three";

// src-snap/layout.ts
var MAT = { CONCRETE: 0, BRICK: 1, GLASS: 2, METAL: 3, LIGHT: 4, PANEL: 5 };
function buildLayout(arch = "oldtown8", origin = { x: 0, z: 0 }) {
  const b = { ...CONFIG.building, ...CONFIG.archetypes[arch] };
  const E = CONFIG.elevator;
  const { stories, nx, nz, bay, storyH: h, slabT, colSize: cs, wallT, sillH, headerH } = b;
  const xs = (i) => origin.x + (i - (nx - 1) / 2) * bay;
  const zs = (i) => origin.z + (i - (nz - 1) / 2) * bay;
  const colH = h - slabT;
  const specs = [], matOf = [];
  const tilt = [], stairs = [], escalators = [], tanks = [], signs = [];
  const mall = arch === "mall5", dock = arch === "dock2";
  const push = (s, m) => {
    specs.push(s);
    matOf.push(m);
    return specs.length - 1;
  };
  const colId = [], slabsByStory = [], facade = [], blockersByStory = [];
  const slabLights = [];
  const wallLen = bay - cs;
  const [bx, bz] = b.coreCell;
  const cellX0 = xs(bx), cellX1 = xs(bx + 1), cellZ0 = zs(bz), cellZ1 = zs(bz + 1);
  const ecx = (cellX0 + cellX1) / 2, ecz = (cellZ0 + cellZ1) / 2;
  const { wallT: wt, hw, hd } = E, dw = E.doorW / 2;
  const jw = (hw + wt - dw) / 2;
  const frontZ = ecz + hd + wt / 2;
  const anchor = [], coreNodes = [];
  let machineNode = -1;
  for (let s = 0;s < stories; s++) {
    const y0 = s * h, cy = y0 + colH / 2;
    colId.push([]);
    slabsByStory.push([]);
    blockersByStory.push([]);
    const bl = blockersByStory[s];
    const fixture = (x, y, z, w, height, depth, mat, mass, hp, angle = 0) => {
      const i = push({ kind: 6 /* Fixture */, story: s, x, y, z, hx: w / 2, hy: height / 2, hz: depth / 2, mass, hp }, mat);
      if (angle)
        tilt[i] = angle;
      return i;
    };
    const block = (i) => {
      const n = specs[i];
      bl.push({ minX: n.x - n.hx, maxX: n.x + n.hx, minZ: n.z - n.hz, maxZ: n.z + n.hz, nodes: [i], story: s });
    };
    for (let ix = 0;ix < nx; ix++) {
      colId[s].push([]);
      for (let iz = 0;iz < nz; iz++) {
        if (mall && ix === 3 && iz === 2) {
          colId[s][ix].push(-1);
          continue;
        }
        const id = push({ kind: 0 /* Column */, story: s, x: xs(ix), y: cy, z: zs(iz), hx: cs / 2, hy: colH / 2, hz: cs / 2, mass: cs * cs * colH * (dock ? 1450 : b.density.concrete), hp: dock ? 3800 : b.hp.column }, dock ? MAT.METAL : MAT.CONCRETE);
        colId[s][ix].push(id);
        bl.push({ minX: xs(ix) - cs / 2, maxX: xs(ix) + cs / 2, minZ: zs(iz) - cs / 2, maxZ: zs(iz) + cs / 2, nodes: [id], story: s });
      }
    }
    const slabRect = (x0, x1, z0, z1) => {
      const id = push({
        kind: 4 /* Slab */,
        story: s,
        x: (x0 + x1) / 2,
        y: y0 + h - slabT / 2,
        z: (z0 + z1) / 2,
        hx: (x1 - x0) / 2,
        hy: slabT / 2,
        hz: (z1 - z0) / 2,
        mass: (x1 - x0) * (z1 - z0) * slabT * b.density.concrete,
        hp: b.hp.slab
      }, MAT.CONCRETE);
      slabsByStory[s].push(id);
      return id;
    };
    for (let ix = 0;ix < nx - 1; ix++)
      for (let iz = 0;iz < nz - 1; iz++) {
        const x0 = xs(ix), x1 = xs(ix + 1), z0 = zs(iz), z1 = zs(iz + 1);
        if (mall && (ix === 2 || ix === 3) && (iz === 1 || iz === 2))
          continue;
        if (ix === (mall ? 0 : 1) && iz === (mall ? 2 : 1)) {
          const start = x1 - 0.48, run = bay - (mall ? 1.92 : 0.96), z = (z0 + z1) * 0.5;
          const halfWidth = mall ? 1.25 : 0.94, treads = [], rails = [];
          const end = start - run, south = z + halfWidth, north = z - halfWidth;
          const landing = slabRect(x0, end, z0, z1);
          slabRect(start, x1, z0, z1);
          slabRect(end, start, z0, north);
          slabRect(end, start, south, z1);
          const count = Math.ceil(h / 0.2), step = run / count, riser = h / count;
          for (let t = 0;t < count; t++) {
            const id = fixture(start - (t + 0.5) * step, y0 + (t + 0.5) * riser, z, step + 0.012, riser, 2 * halfWidth, MAT.CONCRETE, 90, 680);
            treads.push(id);
            slabLights.push([landing, id]);
          }
          for (const side of [-1, 1]) {
            const rz = z + side * halfWidth, length = Math.hypot(run, h), a = -Math.atan2(h, run);
            for (const dh of [-0.11, 1.04]) {
              const rail = fixture(start - run / 2, y0 + h / 2 + dh, rz, length, dh < 0 ? 0.2 : 0.067, 0.085, MAT.METAL, 27, 200, a);
              if (dh > 0)
                rails.push(rail);
              slabLights.push([landing, rail]);
            }
            for (let j = 1;j < 5; j++) {
              const post = fixture(start - run * j / 5, y0 + h * j / 5 + 0.46, rz, 0.052, 1.14, 0.052, MAT.METAL, 9, 100);
              slabLights.push([landing, post]);
            }
          }
          stairs.push({ start, run, z, halfWidth, y: y0, rise: h, treads, rails });
        } else if (ix === bx && iz === bz) {
          const ox0 = ecx - hw - wt, ox1 = ecx + hw + wt, oz0 = ecz - hd - wt, oz1 = ecz + hd + wt;
          slabRect(x0, ox0, z0, z1);
          slabRect(ox1, x1, z0, z1);
          slabRect(ox0, ox1, z0, oz0);
          slabRect(ox0, ox1, oz1, z1);
          if (s < stories - 1)
            slabRect(ecx - dw, ecx + dw, ecz + E.cabinHD - 0.025, oz1);
        } else {
          const sid = slabRect(x0, x1, z0, z1);
          const lid = push({ kind: 6 /* Fixture */, story: s, x: (x0 + x1) / 2, y: y0 + h - slabT - 0.05, z: (z0 + z1) / 2, hx: 1.6, hy: 0.03, hz: 0.07, mass: 12, hp: b.hp.light }, MAT.LIGHT);
          slabLights.push([sid, lid]);
        }
      }
    const core = (x, z, hx, hz) => {
      const id = push({ kind: 2 /* Core */, story: s, x, y: cy, z, hx, hy: colH / 2, hz, mass: 4 * hx * hz * colH * b.density.concrete, hp: b.hp.core }, MAT.CONCRETE);
      coreNodes.push(id);
      bl.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, nodes: [id], story: s });
      return id;
    };
    anchor.push(core(ecx, ecz - hd - wt / 2, hw + wt, wt / 2));
    core(ecx - hw - wt / 2, ecz, wt / 2, hd);
    core(ecx + hw + wt / 2, ecz, wt / 2, hd);
    core(ecx - dw - jw, frontZ, jw, wt / 2);
    core(ecx + dw + jw, frontZ, jw, wt / 2);
    const headTop = y0 + colH, headBot = y0 + 2.1;
    coreNodes.push(push({ kind: 3 /* Beam */, story: s, x: ecx, y: (headTop + headBot) / 2, z: frontZ, hx: dw, hy: (headTop - headBot) / 2, hz: wt / 2, mass: 2 * dw * (headTop - headBot) * wt * b.density.concrete, hp: b.hp.core }, MAT.CONCRETE));
    const addWall = (side, k) => {
      const alongX = side === "n" || side === "s";
      const ca = alongX ? colId[s][k][side === "n" ? nz - 1 : 0] : colId[s][side === "e" ? nx - 1 : 0][k];
      const cb = alongX ? colId[s][k + 1][side === "n" ? nz - 1 : 0] : colId[s][side === "e" ? nx - 1 : 0][k + 1];
      const cx = alongX ? (xs(k) + xs(k + 1)) / 2 : side === "e" ? xs(nx - 1) : xs(0);
      const cz = alongX ? side === "n" ? zs(nz - 1) : zs(0) : (zs(k) + zs(k + 1)) / 2;
      const door = s === 0 && side === "n" && b.doorBays.includes(k);
      const hx = alongX ? wallLen / 2 : wallT / 2, hz = alongX ? wallT / 2 : wallLen / 2;
      const phx = alongX ? wallLen / 2 : 0.03, phz = alongX ? 0.03 : wallLen / 2;
      const ids = [];
      const part = (p, kind, hgt, yc, mat, ex, ez, mass, hp) => {
        const id = push({ kind, story: s, x: cx, y: yc, z: cz, hx: ex, hy: hgt / 2, hz: ez, mass, hp }, mat);
        ids.push(id);
        facade.push({ node: id, story: s, side, part: p, colA: ca, colB: cb });
      };
      const wmass = (hgt) => wallLen * hgt * wallT * b.density.wall;
      if (b.style === "brick") {
        const gap = colH - sillH - headerH;
        if (!door) {
          part("sill", 5 /* Facade */, sillH, y0 + sillH / 2, MAT.BRICK, hx, hz, wmass(sillH), b.hp.wall);
          part("pane", 6 /* Fixture */, gap, y0 + sillH + gap / 2, MAT.GLASS, phx, phz, wallLen * gap * b.density.glass, b.hp.pane);
        }
        part("header", 5 /* Facade */, headerH, y0 + colH - headerH / 2, MAT.BRICK, hx, hz, wmass(headerH), b.hp.wall);
      } else if (!door) {
        const sp = 0.9, gh = colH - sp;
        part("spandrel", 5 /* Facade */, sp, y0 + sp / 2, MAT.METAL, hx, hz, wallLen * sp * 0.3 * 400, b.hp.wall);
        part("pane", 6 /* Fixture */, gh, y0 + sp + gh / 2, MAT.GLASS, phx, phz, wallLen * gh * b.density.glass, b.hp.pane);
      }
      if (!door)
        bl.push({ minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz, nodes: ids.filter((i) => specs[i].y - specs[i].hy < y0 + 2.05), story: s });
    };
    for (let k = 0;k < nx - 1; k++) {
      addWall("n", k);
      addWall("s", k);
    }
    for (let k = 0;k < nz - 1; k++) {
      addWall("e", k);
      addWall("w", k);
    }
    const { x: X, z: Z } = origin;
    const placard = (anchor, x, y, z, width, height, top, bottom, angle = 0) => signs.push({ anchor, x, y, z, width, height, top, bottom, angle });
    placard(anchor[s], ecx, y0 + 2.51, ecz + hd + wt + 0.02, 1.86, 0.44, "电 梯   /   " + (s + 1) + " F", "L I F T     ·     0 1");
    if (mall) {
      const run = 10, ap = run / 2;
      if (s < stories - 1) {
        const north = slabRect(X - 5.1, X + 5.1, Z - 9, Z - ap);
        const south = slabRect(X - 5.1, X + 5.1, Z + ap, Z + 9);
        const side = s % 2 ? 1 : -1;
        for (const up of [true, false]) {
          const spec = {
            x0: X + side * (up ? 3.58 : 1.56),
            z0: Z - side * ap,
            y0,
            dx: 0,
            dz: side,
            run,
            rise: h,
            width: 1.48,
            speed: 0.72,
            up
          };
          escalators.push({ spec, anchor: side === -1 ? north : south });
        }
        fixture(X, y0 + h - 0.19, Z + ap + 0.03, 9.98, 0.065, 0.09, MAT.LIGHT, 14, 60);
        fixture(X, y0 + h - 0.19, Z - ap - 0.03, 9.98, 0.065, 0.09, MAT.LIGHT, 14, 60);
      }
      if (s > 0) {
        const guard = (x, z, dx, dz) => {
          const pane = fixture(x, y0 + 0.53, z, dx, 1.06, dz, MAT.PANEL, 61, 70);
          block(pane);
          const rail = fixture(x, y0 + 1.08, z, dx, 0.072, dz, MAT.METAL, 22, 110);
          slabLights.push([pane, rail]);
        };
        for (const sg of [-1, 1]) {
          guard(X + sg * 9, Z, 0.09, 17.95);
          for (const sx of [-1, 1]) {
            guard(X + sx * 7.06, Z + sg * 9, 3.87, 0.09);
            guard(X + sx * 5.1, Z + sg * 7, 0.09, 4);
          }
        }
      }
      const shops = [["晴岸书局", "TIDE BOOKS"], ["北纬咖啡", "NORTH COFFEE"], ["云岛影院", "ISLE CINEMA"], ["海风商店", "COAST GOODS"], ["晨曦照相馆", "DAYBREAK STUDIO"]];
      for (const side of [-1, 1]) {
        const x = X + side * 15;
        const row = shops[s === 4 && side === -1 ? 2 : [0, 1, 3, 4][(s + (side > 0 ? 1 : 0)) % 4]];
        const head = fixture(x, y0 + 3.41, Z - 4.5, 0.32, 1.24, 8.92, MAT.METAL, 116, 360);
        placard(head, x - side * 0.18, y0 + 3.42, Z - 4.5, 5.8, 1.12, row[0], row[1], -side * Math.PI / 2);
        for (const oz of [-7.4, -1.6])
          block(fixture(x, y0 + 1.38, Z + oz, 0.09, 2.76, 3.13, MAT.PANEL, 102, 65));
        block(fixture(X + side * 21, y0 + 1.7, Z - 9, 11.94, 3.4, 0.14, MAT.CONCRETE, 1430, 600));
        if (s === 4 && side === -1) {
          fixture(X - 26.55, y0 + 2.45, Z - 4.5, 0.07, 3.3, 7.6, MAT.LIGHT, 68, 90);
          for (let r = 0;r < 3; r++)
            for (let c = 0;c < 6; c++) {
              const cx = X - 23.1 + r * 1.65, cz = Z - 7.52 + c * 1.14;
              const seat = fixture(cx, y0 + 0.31, cz, 0.64, 0.62, 0.78, MAT.BRICK, 18, 150);
              block(seat);
              const back = fixture(cx + 0.3, y0 + 0.92, cz, 0.12, 0.88, 0.78, MAT.METAL, 8, 95);
              slabLights.push([seat, back]);
            }
        } else {
          for (const oz of [-7, -2]) {
            const bar = fixture(X + side * 20.6, y0 + 0.49, Z + oz, 4.6, 0.98, 1.25, MAT.METAL, 147, 260);
            block(bar);
            const display = fixture(X + side * 20.6, y0 + 1.23, Z + oz, 4.6, 0.48, 1.25, MAT.PANEL, 60, 80);
            slabLights.push([bar, display]);
          }
        }
      }
      if (s === 0) {
        const canopy = fixture(X, 4.3, Z + 19.24, 20.6, 0.36, 3.4, MAT.METAL, 1180, 600);
        fixture(X, 4.09, Z + 20.66, 20.6, 0.066, 0.095, MAT.LIGHT, 18, 65);
        placard(canopy, X, 5.64, Z + 20.62, 13.4, 2.38, "海 港 购 物 中 心", "H A R B O U R    G A L L E R I A");
        const toLift = fixture(X + 10.2, 3.03, Z + 10, 5.5, 0.89, 0.18, MAT.METAL, 67, 180);
        placard(toLift, X + 10.2, 3.03, Z + 10.1, 5.5, 0.89, "← 中庭      电梯 →", "ATRIUM           LIFT");
      }
      if (s === stories - 1) {
        const rise = 4.1, halfSpan = 9, r = (halfSpan ** 2 + rise ** 2) / (2 * rise), a = Math.asin(halfSpan / r);
        const K = 12, len = 2 * r * Math.sin(a / K);
        for (let j = 0;j < K; j++) {
          const t = a * (2 * (j + 0.5) / K - 1), radius = r * Math.cos(a / K);
          const x = X + radius * Math.sin(t), y = y0 + h + rise - r + radius * Math.cos(t);
          for (let q = 0;q <= 6; q++) {
            const z = Z - 9 + 3 * q;
            const rib = fixture(x, y, z, len + 0.035, 0.22, 0.14, MAT.METAL, 87, 470, -t);
            if (q < 6) {
              const panel = fixture(x, y, z + 1.5, len, 0.075, 2.98, MAT.PANEL, 103, 80, -t);
              slabLights.push([rib, panel]);
            }
          }
          fixture(X + r * Math.sin(t - a / K), y0 + h + rise - r + r * Math.cos(t - a / K), Z, 0.082, 0.12, 18, MAT.METAL, 81, 250);
        }
      }
    } else if (dock) {
      if (s === 0) {
        for (const offset of [-8, 0, 8]) {
          const tank = fixture(X + offset, 2.54, Z + 7.2, 4.5, 5.08, 4.5, MAT.METAL, 8400, 900);
          tanks.push(tank);
          block(tank);
          placard(tank, X + offset, 2.55, Z + 9.46, 2.08, 0.71, "储 罐   0" + (offset / 8 + 2), "F U E L    /    0 7");
        }
        const board = fixture(X, 5.65, Z + 12.51, 14.1, 1.77, 0.23, MAT.METAL, 580, 380);
        placard(board, X, 5.65, Z + 12.64, 14.1, 1.77, "七 号 码 头    /    储 运 仓", "P I E R   0 7     ·     H A Z A R D O U S   C A R G O");
      }
    } else if (b.style === "brick") {
      const desk = fixture(X - 8.8, y0 + 0.78, Z - 6.4, 2.18, 0.12, 0.88, MAT.BRICK, 32, 140);
      block(desk);
      for (const side of [-1, 1]) {
        const leg = fixture(X - 8.8 + side * 0.86, y0 + 0.37, Z - 6.4, 0.12, 0.74, 0.78, MAT.METAL, 6, 90);
        const stool = fixture(X - 8.8 + side * 0.62, y0 + 0.24, Z - 5.41, 0.46, 0.48, 0.46, MAT.METAL, 11, 100);
        slabLights.push([desk, leg]);
        block(stool);
      }
      const frame = fixture(X - 8.81, y0 + 1.11, Z - 6.54, 0.76, 0.54, 0.06, MAT.METAL, 1.5, 20);
      slabLights.push([desk, frame]);
      if (s === 0)
        placard(frame, X - 8.81, y0 + 1.11, Z - 6.5, 0.7, 0.49, "记得回家", "海边 · 盛夏");
    }
  }
  machineNode = push({ kind: 5 /* Facade */, story: stories - 1, x: ecx, y: stories * h + 1.3, z: ecz, hx: hw + wt, hy: 1.3, hz: hd + wt, mass: 6000, hp: 900 }, MAT.CONCRETE);
  const preDamaged = [];
  for (const ix of b.preDamagedLines)
    for (let iz = 0;iz < nz; iz++)
      preDamaged.push(colId[0][ix][iz]);
  return {
    arch,
    style: b.style,
    origin,
    specs,
    matOf,
    tilt,
    stairs,
    escalators,
    tanks,
    signs,
    stories,
    storyH: h,
    slabT,
    colId,
    slabsByStory,
    slabLights,
    facade,
    blockersByStory,
    preDamaged,
    height: stories * h,
    footprint: { minX: xs(0) - cs / 2, maxX: xs(nx - 1) + cs / 2, minZ: zs(0) - cs / 2, maxZ: zs(nz - 1) + cs / 2 },
    elevator: {
      cx: ecx,
      cz: ecz,
      hw,
      hd,
      wallT: wt,
      doorW: E.doorW,
      floors: stories,
      floorY: Array.from({ length: stories }, (_, k) => k * h),
      frontZ,
      panel: { x: ecx + dw + jw * 0.55, z: ecz + hd + wt + 0.03 },
      anchor,
      machineNode,
      coreNodes
    },
    floorY: (k) => k * h
  };
}

// src-snap/facade.ts
import * as THREE4 from "three";

// src-snap/art-mesh.ts
import * as THREE3 from "three";
function joinParts(parts) {
  const vertexCount = parts.reduce((n, { g }) => n + g.getAttribute("position").count, 0);
  const pos = new Float32Array(3 * vertexCount), normal = new Float32Array(3 * vertexCount), uv = new Float32Array(2 * vertexCount), trim = new Float32Array(vertexCount);
  const indices = [];
  let start = 0;
  for (const p of parts) {
    const g = p.g, n = g.getAttribute("position").count, idx = g.index;
    pos.set(g.getAttribute("position").array, start * 3);
    normal.set(g.getAttribute("normal").array, start * 3);
    uv.set(g.getAttribute("uv").array, start * 2);
    trim.fill(p.trim ?? 0, start, start + n);
    if (idx)
      for (let k = 0;k < idx.count; k++)
        indices.push(start + idx.getX(k));
    else
      for (let k = 0;k < n; k++)
        indices.push(start + k);
    start += n;
    g.dispose();
  }
  const geometry = new THREE3.BufferGeometry;
  geometry.setAttribute("position", new THREE3.BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new THREE3.BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE3.BufferAttribute(uv, 2));
  geometry.setAttribute("aTrim", new THREE3.BufferAttribute(trim, 1));
  geometry.setIndex(indices);
  return geometry;
}

// src-snap/facade.ts
function dressFacade(base, glass, brick, old, w, h, d, nodes, pos) {
  const alongX = w > d, width = Math.max(w, d);
  const parts = [{ g: base, trim: 0 }];
  const add = (x, y, bw, bh, bd, trim) => {
    const g = alongX ? new THREE4.BoxGeometry(bw, bh, bd) : new THREE4.BoxGeometry(bd, bh, bw);
    g.translate(alongX ? x : 0, y, alongX ? 0 : x);
    parts.push({ g, trim });
  };
  if (width > 2.5 && glass) {
    const n = Math.max(2, Math.round(width / (old ? 1.31 : 1.72)));
    for (let i = 0;i <= n; i++)
      add(width * (i / n - 0.5), 0, i === 0 || i === n || i * 2 === n ? 0.105 : 0.06, h, 0.14, 1);
    for (const s of [-1, 1])
      add(0, s * (h / 2 - 0.037), width, 0.075, 0.16, 1);
    if (old)
      add(0, h * 0.212, width, 0.042, 0.125, 1);
  } else if (width > 2.5 && brick && h <= 1.2) {
    if (h >= 0.95) {
      add(0, h / 2 - 0.047, width + 0.06, 0.094, 0.54, 2);
      add(0, h / 2 - 0.119, width, 0.05, 0.4, 1);
    } else {
      add(0, -h / 2 + 0.043, width, 0.086, 0.48, 1);
      add(0, h / 2 - 0.054, width, 0.108, 0.39, 2);
    }
  }
  const geometry = joinParts(parts);
  const homes = new Float32Array(nodes.length * 3);
  for (let i = 0;i < nodes.length; i++)
    homes.set(pos.subarray(nodes[i] * 3, nodes[i] * 3 + 3), i * 3);
  geometry.setAttribute("aHome", new THREE4.InstancedBufferAttribute(homes, 3));
  return geometry;
}
function facadeSurface(m, old, sign) {
  m.onBeforeCompile = (sh) => {
    if (sign)
      sh.uniforms.uRuinSign = { value: sign };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
      attribute vec3 aHome; attribute float aTrim;
      varying vec3 vHome; varying float vTrim; varying vec3 vPoint; varying vec3 vViewWorld;`).replace("#include <begin_vertex>", `#include <begin_vertex>
        vHome = aHome; vTrim = aTrim; vPoint = position;
        #ifdef USE_INSTANCING
          vViewWorld = (modelMatrix * instanceMatrix * vec4(position,1.0)).xyz;
        #else
          vViewWorld = (modelMatrix * vec4(position,1.0)).xyz;
        #endif
      `);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vHome; varying float vTrim; varying vec3 vPoint; varying vec3 vViewWorld;
      ${sign ? "uniform sampler2D uRuinSign;" : ""}
      float ruinRand(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787)); q+=dot(q,q.yzx+19.19);
        return fract((q.x+q.y)*q.z);
      }`).replace("#include <color_fragment>", `#include <color_fragment>
        float along = abs(vPoint.z)<0.19 ? vPoint.x : vPoint.z;
        vec3 ruinExtra = vec3(0.);
        if(vTrim>0.5){
          diffuseColor = vec4(vTrim<1.5 ? vec3(.028,.042,.052) : vec3(.27,.31,.33),1.);
        } else {
          ${sign ? `
            vec2 p = vec2(vPoint.x + vPoint.z, vPoint.y);
            float grime = ruinRand(floor(vec2(p.x * 13.0, (p.y + vHome.y) * 0.39)));
            float edge = smoothstep(1.7,2.68,abs(p.x));
            diffuseColor.rgb *= (0.95 - 0.23 * edge - 0.12 * grime) * mix(0.68, 1.0, smoothstep(0., 2.7, vViewWorld.y));
            if (abs(vHome.y-2.85)<.015 && abs(vHome.x)<5. && abs(vHome.z-9.)<.01 && vPoint.z>0.145) {
              vec2 st=vec2(vPoint.x/5.3+.5, vPoint.y/.9+.5);
              st.x=st.x*.5+step(0.,vHome.x)*.5;
              vec3 signInk=texture2D(uRuinSign,st).rgb;
              diffuseColor.rgb=signInk*.7;
              ruinExtra=signInk*.48;
            }
          ` : `
            vec2 key = vec2(vHome.x+vHome.z*7.1, vHome.y);
            float bay=floor((along+2.65) * ${old ? ".75472" : ".56604"});
            float seed=ruinRand(key+vec2(bay,0.0));
            vec3 viewRay=normalize(cameraPosition-vViewWorld);
            float elevation=clamp(-viewRay.y*1.2+.22,0.,1.);
            float reflection=smoothstep(0.06,.30, elevation+vPoint.y*.085);
            float blind=step(.68,seed)*step(.6-seed,vPoint.y);
            vec3 sky=mix(vec3(.025,.052,.061),vec3(.17,.29,.34),reflection);
            vec3 mirrored=mix(sky,vec3(.17,.19,.165)*(1.0+0.10*cos(vPoint.y*72.)),blind);
            float lit=step(.92,seed);
            mirrored=mix(mirrored,vec3(.33,.235,.125),lit);
            diffuseColor.rgb=mirrored*(.57+.35*seed);
            diffuseColor.a=${old ? ".74 + .18 * blind" : "1.0"};
            ruinExtra=lit*vec3(.25,.139,.042)+sky*.17;
          `}
        }`).replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        totalEmissiveRadiance += ruinExtra;`).replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        if(vTrim>0.5) roughnessFactor=0.57;`).replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        if(vTrim>0.5) metalnessFactor=0.2;`);
  };
  m.customProgramCacheKey = () => "ruin-skin-" + (sign ? "brick" : old ? "apartment" : "tower");
}

// src-snap/materials.ts
function patchesDisabled() {
  try {
    return localStorage.getItem("ruin.noPatch") === "1";
  } catch {
    return false;
  }
}
function installGrime(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
varying float vWY; varying vec2 vWXZ;`).replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 gw = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 gw = modelMatrix * vec4(position, 1.0);
        #endif
        vWY = gw.y; vWXZ = gw.xz;`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying float vWY; varying vec2 vWXZ;`).replace("#include <color_fragment>", `#include <color_fragment>
        { float g = 1.0 - 0.4 * (1.0 - smoothstep(0.0, 2.4, vWY));
          float st = 0.5 + 0.5 * sin(vWXZ.x * 2.9 + vWXZ.y * 2.1 + sin(vWXZ.y * 0.7) * 2.0);
          g *= 1.0 - 0.13 * st * (1.0-smoothstep(0.0,14.0,vWY));
          float co = vWXZ.x+vWXZ.y;
          float streak = sin(36.0*co+sin(7.3*co)+vWY*.16)*.38 + .5;
          g *= 1.0 - .19*streak*st;
          diffuseColor.rgb *= g; }`);
  };
  m.customProgramCacheKey = () => "ruin-grime-v1";
}

class MaterialKit {
  concrete;
  brick;
  metal;
  panel = new THREE5.MeshStandardMaterial({ color: "#72949f", roughness: 0.16, metalness: 0.06, transparent: true, opacity: 0.32, depthWrite: false });
  glassWindow;
  glassCurtain;
  light;
  xrayCol = new THREE5.MeshBasicMaterial({ color: 16777215 });
  xraySlab = new THREE5.MeshBasicMaterial({ color: "#3a93a8", wireframe: true, transparent: true, opacity: 0.2, depthWrite: false });
  xrayWall = new THREE5.MeshBasicMaterial({ color: "#c9a45e", wireframe: true, transparent: true, opacity: 0.1, depthWrite: false });
  tex = [];
  lit;
  constructor(tier) {
    const ct = concreteTexture(256), cn = concreteNormal(256), bt = brickTexture(256), bn = brickNormal(256), mt = metalTexture();
    this.tex.push(ct, cn, bt, bn, mt);
    const ns = new THREE5.Vector2(0.24, 0.24);
    this.concrete = new THREE5.MeshStandardMaterial({ map: ct, normalMap: cn, normalScale: ns, roughness: 0.74, metalness: 0 });
    this.brick = new THREE5.MeshStandardMaterial({ map: bt, normalMap: bn, normalScale: new THREE5.Vector2(0.48, 0.48), roughness: 0.78, metalness: 0 });
    this.metal = new THREE5.MeshStandardMaterial({ map: mt, roughness: 0.34, metalness: 0.85 });
    this.glassWindow = new THREE5.MeshStandardMaterial({ color: "#1d3c46", roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false });
    this.glassCurtain = new THREE5.MeshStandardMaterial({ color: "#2b6677", roughness: 0.07, metalness: 0.92 });
    this.light = new THREE5.MeshStandardMaterial({ color: "#222a2e", emissive: new THREE5.Color("#ffe3ad"), emissiveIntensity: 2.4 });
    this.lit = [this.concrete, this.brick, this.metal, this.glassWindow, this.glassCurtain, this.panel];
    if (tier.patches && !patchesDisabled()) {
      installGrime(this.concrete);
      const sign = enamelSign();
      this.tex.push(sign);
      this.brick.userData = { ...this.brick.userData, enamel: sign };
      facadeSurface(this.brick, true, sign);
      facadeSurface(this.glassWindow, true);
      facadeSurface(this.glassCurtain, false);
    }
    this.setIBL(tier.envMap);
  }
  dress(base, mat, style, w, h, d, nodes, pos) {
    if (mat !== MAT.BRICK && mat !== MAT.GLASS)
      return base;
    return dressFacade(base, mat === MAT.GLASS, mat === MAT.BRICK, style === "brick", w, h, d, nodes, pos);
  }
  setIBL(on) {
    const k = on ? 1 : 0;
    this.concrete.envMapIntensity = 0.63 * k;
    this.brick.envMapIntensity = 0.42 * k;
    this.metal.envMapIntensity = 1.3 * k;
    this.glassWindow.envMapIntensity = 0.86 * k;
    this.glassCurtain.envMapIntensity = 1.38 * k;
    for (const m of this.lit)
      m.needsUpdate = true;
  }
  pair(mat, style) {
    switch (mat) {
      case MAT.PANEL:
        return { normal: this.panel, xray: this.xrayWall, dynColor: false };
      case MAT.BRICK:
        return { normal: this.brick, xray: this.xrayWall, dynColor: true };
      case MAT.GLASS:
        return { normal: style === "curtain" ? this.glassCurtain : this.glassWindow, xray: this.xrayWall, dynColor: false };
      case MAT.METAL:
        return { normal: this.metal, xray: this.xrayWall, dynColor: true };
      case MAT.LIGHT:
        return { normal: this.light, xray: this.xraySlab, dynColor: false };
      default:
        return { normal: this.concrete, xray: this.xraySlab, dynColor: true };
    }
  }
  dispose() {
    for (const m of [...this.lit, this.light, this.xrayCol, this.xraySlab, this.xrayWall])
      m.dispose();
    this.tex.forEach((t) => t.dispose());
  }
}

// src-snap/viewmodel.ts
import * as THREE6 from "three";
var ease = (t) => t * t * (3 - 2 * t);
var metal = (color, roughness = 0.52, metalness = 0.28) => new THREE6.MeshStandardMaterial({ color, roughness, metalness });
function rounded(w, h, d, rad) {
  const g = new THREE6.BoxGeometry(w, h, d, 3, 3, 3);
  const v = g.getAttribute("position"), n = g.getAttribute("normal");
  const half = new THREE6.Vector3(w / 2, h / 2, d / 2), p = new THREE6.Vector3, q = new THREE6.Vector3;
  const inset = half.clone().addScalar(-Math.min(rad, w * 0.46, h * 0.46, d * 0.46));
  for (let i = 0;i < v.count; i++) {
    p.fromBufferAttribute(v, i);
    q.set(Math.sign(p.x) * inset.x, Math.sign(p.y) * inset.y, Math.sign(p.z) * inset.z);
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    p.set(Math.abs(p.x) > half.x * 0.7 ? Math.sign(p.x) : 0, Math.abs(p.y) > half.y * 0.7 ? Math.sign(p.y) : 0, Math.abs(p.z) > half.z * 0.7 ? Math.sign(p.z) : 0);
    p.normalize();
    const radius = half.x - inset.x;
    v.setXYZ(i, q.x + p.x * radius, q.y + p.y * radius, q.z + p.z * radius);
    n.setXYZ(i, p.x * (1 + 0.35 * ax), p.y * (1 + 0.35 * ay), p.z * (1 + 0.35 * az));
  }
  return g;
}
function plate(kind) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 228;
  const x = c.getContext("2d");
  let seed = 308;
  const random = () => {
    seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
    return seed / 4294967296;
  };
  const gold = kind === 0 || kind === 3, background = gold ? "#eca916" : "#101b22", ink = gold ? "#1a2126" : "#d1f1f0";
  x.fillStyle = background;
  x.fillRect(0, 0, 512, 228);
  x.fillStyle = ink;
  if (kind === 0) {
    x.save();
    x.translate(29, 0);
    x.transform(1, 0, -0.17, 1, 0, 0);
    x.font = "1000 128px Arial, sans-serif";
    x.fillText("RUIN", 29, 146, 358);
    for (let i = 0;i < 3; i++)
      x.fillRect(389 + 28 * i, 55, 16, 89);
    x.restore();
    x.fillRect(34, 170, 438, 6);
    for (let i = 0;i < 21; i++)
      x.fillRect(35 + 21 * i, 184, 13, 7);
  } else {
    x.fillStyle = kind === 1 ? "#ffb936" : kind === 2 ? "#89fff3" : "#172b30";
    x.font = "bold 43px monospace";
    x.fillText(["", "DELAY  /  RX", "RESONANCE", "WINCH"][kind], 30, 63);
    for (let i = 0;i < 32; i++) {
      const h = kind === 1 ? 12 + 10 * (i % 4) : kind === 2 ? 15 + 62 * Math.abs(Math.cos(i * 0.62) * Math.sin(i * 0.23)) : 45;
      x.fillRect(27 + 14 * i, 125 - h * 0.47, 9, h);
    }
    x.fillRect(30, 183, 445, 5);
  }
  for (let i = 0;i < 2600; i++) {
    x.fillStyle = random() > 0.5 ? "rgba(14,21,28,.23)" : "rgba(254,255,255,.15)";
    const y = i < 950 ? random() * 228 : random() > 0.5 ? random() * 9 : 228 - random() * 9;
    x.fillRect(random() * 512, y, random() * 6, random() * 3);
  }
  const map = new THREE6.CanvasTexture(c);
  map.colorSpace = THREE6.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE6.MeshStandardMaterial({ map, roughness: 0.55, emissiveMap: map, emissive: 16777215, emissiveIntensity: gold ? 0.14 : 0.62 });
}

class ToolParts {
  pieces = new Map;
  add(g, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    g.rotateX(rx);
    g.rotateY(ry);
    g.rotateZ(rz);
    g.translate(x, y, z);
    const parts = this.pieces.get(mat) ?? [];
    parts.push({ g });
    this.pieces.set(mat, parts);
  }
  box(m, x, y, z, w, h, d, rad = 0, rot = 0) {
    this.add(rad ? rounded(w, h, d, rad) : new THREE6.BoxGeometry(w, h, d), m, x, y, z, 0, 0, rot);
  }
  ring(m, x, y, z, r, h, axis = "y", segments = 12) {
    this.add(new THREE6.CylinderGeometry(r, r, h, segments), m, x, y, z, axis === "z" ? Math.PI / 2 : 0, 0, axis === "x" ? Math.PI / 2 : 0);
  }
  done() {
    const root = new THREE6.Group;
    for (const [m, p] of this.pieces)
      root.add(new THREE6.Mesh(joinParts(p), m));
    return root;
  }
}

class ViewModel {
  scene = new THREE6.Scene;
  root = new THREE6.Group;
  tools = [];
  swingT = -1;
  pending = null;
  punchT = -1;
  holdShake = 0;
  time = 0;
  current = 0;
  switchT = 0;
  constructor() {
    const key = new THREE6.DirectionalLight("#fff2db", 3);
    key.position.set(-1, 1.1, 0.85);
    const rim = new THREE6.DirectionalLight("#b3e4ff", 3.7);
    rim.position.set(0.22, 0.9, -1.3);
    const bounce = new THREE6.DirectionalLight("#b8ccde", 1.3);
    bounce.position.set(1, -0.15, 0.65);
    const fill = new THREE6.HemisphereLight("#bbdfef", "#384d55", 1.15);
    this.scene.add(key, rim, bounce, fill, this.root);
    const dark = metal("#232b31", 0.48, 0.36), edge = metal("#60717a", 0.4, 0.49), steel = metal("#a5b6b9", 0.34, 0.53);
    const rubber = metal("#101519", 0.83, 0.02), paint = metal("#f0a616", 0.53, 0.12), cuff = metal("#3c4a52", 0.83, 0.07);
    const orange = new THREE6.MeshBasicMaterial({ color: "#ffc052" }), cyan = new THREE6.MeshBasicMaterial({ color: "#80fff6" });
    const createGrip = (p, h) => {
      p.ring(rubber, 0, h - 0.052, 0, 0.036, 0.22, "y", 12);
      for (let j = 0;j < 7; j++)
        p.ring(dark, 0, h - 0.121 + j * 0.029, 0, 0.0375, 0.006);
      p.box(cuff, 0.014, h - 0.057, -0.014, 0.096, 0.155, 0.094, 0.028);
      for (let j = 0;j < 4; j++)
        p.box(rubber, -0.014, h - 0.11 + j * 0.032, 0.022, 0.09, 0.031, 0.063, 0.012, -0.06);
      p.box(cuff, 0.03, h - 0.03, 0.053, 0.043, 0.097, 0.036, 0.013, 0.54);
      p.box(rubber, 0.064, h - 0.218, -0.02, 0.147, 0.23, 0.144, 0.032, 0.25);
      p.box(cuff, 0.046, h - 0.153, -0.012, 0.156, 0.049, 0.153, 0.013, 0.22);
      p.box(paint, 0.045, h - 0.145, -0.01, 0.159, 0.012, 0.155, 0.004, 0.22);
    };
    const h = new ToolParts, y = 0.329;
    h.box(paint, 0, 0.09, 0, 0.051, 0.5, 0.055, 0.014);
    h.box(dark, 0, 0.126, 0.028, 0.015, 0.22, 0.004, 0.0016);
    h.box(rubber, 0, 0.234, 0, 0.073, 0.117, 0.081, 0.012);
    h.box(paint, 0, 0.187, 0, 0.075, 0.017, 0.083, 0.005);
    for (let j = 0;j < 4; j++)
      h.box(edge, 0, 0.207 + j * 0.012, 0, 0.075, 0.004, 0.083, 0.001);
    h.box(dark, 0, y, 0, 0.289, 0.137, 0.144, 0.027);
    h.box(edge, 0, y, 0, 0.261, 0.143, 0.142, 0.021);
    for (const side of [-1, 1]) {
      h.box(rubber, side * 0.116, y, 0, 0.02, 0.149, 0.147, 0.009);
      h.box(dark, side * 0.143, y, 0, 0.046, 0.155, 0.155, 0.012);
      h.box(steel, side * 0.167, y, 0, 0.012, 0.143, 0.143, 0.005);
      h.box(edge, side * 0.173, y, 0, 0.002, 0.12, 0.12, 0.0007);
      h.box(dark, side * 0.086, y, 0, 0.013, 0.149, 0.146, 0.004);
      h.box(paint, side * 0.069, y, 0, 0.012, 0.147, 0.147, 0.005);
      for (const sign of [-1, 1])
        h.ring(steel, side * 0.1, y + sign * 0.039, 0.074, 0.007, 0.004, "z", 6);
    }
    h.box(dark, 0, y, 0, 0.114, 0.151, 0.154, 0.012);
    h.box(paint, 0, y, 0, 0.104, 0.157, 0.158, 0.011);
    h.box(steel, 0, y + 0.081, 0, 0.07, 0.008, 0.084, 0.003);
    h.box(dark, 0, y + 0.086, 0, 0.045, 0.004, 0.061, 0.0017);
    h.add(new THREE6.PlaneGeometry(0.098, 0.058), plate(0), 0, y, 0.0795);
    for (const sign of [-1, 1]) {
      h.box(rubber, 0, y + sign * 0.048, 0.0798, 0.076, 0.009, 0.004, 0.0015);
      for (let j = 0;j < 5; j++)
        h.box(paint, -0.028 + j * 0.014, y + sign * 0.048, 0.0825, 0.005, 0.01, 0.001, 0, -0.48);
    }
    createGrip(h, 0.036);
    this.tools.push(h.done());
    for (const k of [1, 2, 3]) {
      const p = new ToolParts;
      createGrip(p, -0.018);
      p.box(dark, 0, 0.035, 0, 0.087, 0.2, 0.101, 0.016);
      if (k === 1) {
        p.box(rubber, 0, 0.108, 0, 0.258, 0.147, 0.085, 0.014);
        p.box(edge, 0, 0.108, 0.007, 0.241, 0.136, 0.089, 0.012);
        for (const s of [-1, 1]) {
          p.box(paint, s * 0.095, 0.107, 0, 0.026, 0.15, 0.108, 0.006);
          for (const m of [-1, 1])
            p.ring(steel, s * 0.095, 0.108 + m * 0.051, 0.055, 0.006, 0.003, "z", 6);
        }
        p.box(dark, 0, 0.117, 0.052, 0.145, 0.082, 0.013, 0.006);
        p.add(new THREE6.PlaneGeometry(0.126, 0.056), plate(k), 0, 0.117, 0.059);
        p.ring(orange, 0.055, 0.059, 0.054, 0.008, 0.004, "z");
        for (let i = 0;i < 6; i++)
          p.box(rubber, -0.058 + i * 0.014, 0.06, 0.053, 0.008, 0.009, 0.004);
        p.ring(rubber, -0.073, 0.198, 0, 0.012, 0.038);
        p.ring(edge, -0.073, 0.238, 0, 0.005, 0.061);
      } else {
        p.box(dark, 0, 0.108, -0.047, 0.195, 0.176, 0.258, 0.038);
        for (let i = 0;i < 5; i++) {
          const z = -0.15 + i * 0.037;
          if (k === 2) {
            p.ring(edge, 0, 0.114, z, 0.12, 0.025, "z", 16);
            p.ring(cyan, 0, 0.114, z + 0.013, 0.115, 0.003, "z", 16);
          } else {
            p.ring(i === 0 || i === 4 ? paint : steel, 0, 0.158, z, 0.111, 0.027, "x", 14);
          }
        }
        if (k === 3)
          for (const side of [-1, 1]) {
            p.box(paint, side * 0.103, 0.129, -0.072, 0.026, 0.157, 0.26, 0.009);
            p.ring(dark, side * 0.12, 0.157, -0.066, 0.054, 0.013, "x");
          }
        p.box(paint, 0, 0.104, 0.072, 0.19, 0.131, 0.046, 0.017);
        p.box(rubber, 0, 0.106, 0.095, 0.166, 0.088, 0.012, 0.004);
        p.add(new THREE6.PlaneGeometry(0.149, 0.066), plate(k), 0, 0.106, 0.102);
      }
      this.tools.push(p.done());
    }
    this.tools.forEach((t, i) => {
      t.visible = i === 0;
      this.root.add(t);
    });
  }
  setTool(i) {
    if (this.current !== i)
      this.switchT = 0.2;
    this.current = i;
    this.tools.forEach((t, k) => t.visible = k === i);
  }
  swing(onHit) {
    if (this.swingT >= 0)
      return;
    this.swingT = 0;
    this.pending = onHit;
  }
  isSwinging() {
    return this.swingT >= 0;
  }
  punch() {
    this.punchT = 0;
  }
  update(dt, camera, walkPhase, speed) {
    this.time += dt;
    this.root.position.copy(camera.position);
    this.root.quaternion.copy(camera.quaternion);
    const t = this.tools[this.current];
    if (!t)
      return;
    const stretch = THREE6.MathUtils.clamp((camera.aspect || 1.78) / 1.78, 0.66, 1.46);
    const gait = Math.min(1, speed / 3);
    const bx = Math.sin(walkPhase) * 0.012 * gait + 0.003 * Math.cos(this.time * 1.45), by = Math.abs(Math.cos(walkPhase)) * 0.014 * gait + 0.004 * Math.sin(this.time * 1.64);
    this.switchT = Math.max(0, this.switchT - dt);
    let rx = 0, pz = 0, hit = 0;
    if (this.swingT >= 0) {
      this.swingT += dt;
      const p = Math.min(1, this.swingT / 0.365);
      if (p < 0.31)
        rx = 0.84 * ease(p / 0.31);
      else if (p < 0.52) {
        hit = ease((p - 0.31) / 0.21);
        rx = 0.84 - 1.84 * hit;
      } else {
        hit = 1 - ease((p - 0.52) / 0.48);
        rx = -hit;
      }
      if (this.pending && p >= 0.47) {
        const onHit = this.pending;
        this.pending = null;
        onHit();
      }
      if (p >= 1)
        this.swingT = -1;
    }
    if (this.punchT >= 0) {
      this.punchT += dt;
      const p = Math.min(1, this.punchT / 0.28);
      pz = -0.14 * Math.sin(p * Math.PI);
      if (p >= 1)
        this.punchT = -1;
    }
    const lower = this.switchT * 0.96;
    if (this.current === 0) {
      t.position.set(0.463 * stretch + bx - 0.3 * hit, -0.351 + by - lower + 0.145 * hit, -0.53 - 0.115 * hit);
      t.rotation.set(-0.18 + rx, -0.58 + 0.36 * hit, 0.3 + 0.16 * hit + 0.01 * Math.sin(this.time * 1.1));
    } else {
      const sh = this.holdShake * (Math.random() - 0.5) * 0.009;
      t.position.set(0.322 * stretch + bx + sh, -0.306 + by + sh - lower, -0.53 + pz);
      t.rotation.set(-0.23, -0.47, -0.11);
    }
  }
  setHold(p) {
    this.holdShake = p;
  }
}

// src-snap/dust.ts
import * as THREE7 from "three";
class DustSystem {
  mesh;
  geo = new THREE7.InstancedBufferGeometry;
  aOrigin;
  aVel;
  aTime;
  aParams;
  mat;
  cap;
  max;
  head = 0;
  dirty = false;
  t0 = performance.now();
  level = 0;
  constructor(maxCap, cap) {
    this.max = maxCap;
    this.cap = Math.min(cap, maxCap);
    const base = new THREE7.PlaneGeometry(1, 1);
    this.geo.index = base.index;
    this.geo.setAttribute("position", base.getAttribute("position"));
    this.geo.setAttribute("uv", base.getAttribute("uv"));
    const mk = (n) => {
      const a = new THREE7.InstancedBufferAttribute(new Float32Array(maxCap * n), n);
      a.setUsage(THREE7.DynamicDrawUsage);
      return a;
    };
    this.aOrigin = mk(3);
    this.aVel = mk(3);
    this.aTime = mk(2);
    this.aParams = mk(3);
    this.geo.setAttribute("aOrigin", this.aOrigin);
    this.geo.setAttribute("aVel", this.aVel);
    this.geo.setAttribute("aTime", this.aTime);
    this.geo.setAttribute("aParams", this.aParams);
    this.geo.instanceCount = this.cap;
    this.mat = new THREE7.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      uniforms: { uTime: { value: 0 }, uGold: { value: new THREE7.Color("#f2c070") }, uCool: { value: new THREE7.Color("#7fa1ab") } },
      vertexShader: `
        attribute vec3 aOrigin; attribute vec3 aVel; attribute vec2 aTime; attribute vec3 aParams;
        uniform float uTime; varying vec2 vUv; varying float vT; varying float vSeed;
        void main(){
          float age = uTime - aTime.x;
          float t = age / max(aTime.y, 0.001);
          if (aTime.y <= 0.0 || age < 0.0 || t > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float k = 1.7;
          vec3 p = aOrigin + aVel * (1.0 - exp(-k * age)) / k;                 // 指数阻尼的位移解析解
          p.y += 0.22 * age;                                                    // 浮力
          p.x += sin(age * 1.3 + aParams.z * 6.2831) * 0.18 * age;            // 轻微涡旋
          p.z += cos(age * 1.1 + aParams.z * 9.0) * 0.18 * age;
          float size = aParams.x * (1.0 + aParams.y * (1.0 - exp(-1.4 * age)));
          vec4 mv = viewMatrix * vec4(p, 1.0);
          mv.xy += position.xy * size;                                          // 视空间 billboard
          gl_Position = projectionMatrix * mv;
          vUv = uv; vT = t; vSeed = aParams.z;
        }`,
      fragmentShader: `
        uniform vec3 uGold; uniform vec3 uCool; varying vec2 vUv; varying float vT; varying float vSeed;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
        void main(){
          float d = length(vUv - 0.5) * 2.0;
          float n = vnoise(vUv * 3.5 + vSeed * 17.0);
          float a = smoothstep(1.0, 0.12, d + (n - 0.5) * 0.55);
          float fade = smoothstep(0.0, 0.05, vT) * pow(1.0 - vT, 1.5);
          vec3 col = mix(uGold, uCool, smoothstep(0.12, 0.85, vT)) * (0.72 + 0.4 * n);
          gl_FragColor = vec4(col, a * fade * 0.5);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    this.mesh = new THREE7.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  now() {
    return (performance.now() - this.t0) / 1000;
  }
  setCapacity(n) {
    this.cap = Math.min(n, this.max);
    this.geo.instanceCount = this.cap;
    this.head %= this.cap;
  }
  takeLevel() {
    const l = this.level;
    this.level = 0;
    return l;
  }
  emit(x, y, z, count, o = {}) {
    const speed = o.speed ?? 2.2, up = o.up ?? 0.5, size = o.size ?? 2.2, growth = o.growth ?? 1.6, life = o.life ?? 4.5, spread = o.spread ?? 0.5;
    const t = this.now();
    for (let i = 0;i < count; i++) {
      const k = this.head;
      this.head = (this.head + 1) % this.cap;
      const th = Math.random() * 6.2832, ph = Math.acos(2 * Math.random() - 1), sp = speed * (0.3 + Math.random());
      this.aOrigin.setXYZ(k, x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * spread * 0.6, z + (Math.random() - 0.5) * spread);
      this.aVel.setXYZ(k, Math.sin(ph) * Math.cos(th) * sp, Math.abs(Math.cos(ph)) * sp * up + sp * 0.2, Math.sin(ph) * Math.sin(th) * sp);
      this.aTime.setXY(k, t, life * (0.65 + Math.random() * 0.7));
      this.aParams.setXYZ(k, size * (0.6 + Math.random() * 0.8), growth, Math.random());
    }
    this.level += count;
    this.dirty = true;
  }
  emitRing(x, y, z, radius, count, speed = 50, size = 5.5, life = 8) {
    const t = this.now();
    for (let i = 0;i < count; i++) {
      const k = this.head;
      this.head = (this.head + 1) % this.cap;
      const a = i / count * 6.2832 + Math.random() * 0.3, sp = speed * (0.6 + Math.random() * 0.5);
      this.aOrigin.setXYZ(k, x + Math.cos(a) * radius, y + 0.4 + Math.random() * 0.8, z + Math.sin(a) * radius);
      this.aVel.setXYZ(k, Math.cos(a) * sp, 1 + Math.random() * 2, Math.sin(a) * sp);
      this.aTime.setXY(k, t, life * (0.7 + Math.random() * 0.6));
      this.aParams.setXYZ(k, size * (0.7 + Math.random() * 0.7), 1.8, Math.random());
    }
    this.level += count * 0.6;
    this.dirty = true;
  }
  update() {
    this.mat.uniforms.uTime.value = this.now();
    if (this.dirty) {
      this.aOrigin.needsUpdate = this.aVel.needsUpdate = this.aTime.needsUpdate = this.aParams.needsUpdate = true;
      this.dirty = false;
    }
  }
  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}

class Bits {
  mesh;
  max;
  cap;
  head = 0;
  px;
  py;
  pz;
  vx;
  vy;
  vz;
  rx;
  ry;
  rz;
  wx;
  wy;
  wz;
  sz;
  life;
  m = new THREE7.Matrix4;
  e = new THREE7.Euler;
  q = new THREE7.Quaternion;
  p = new THREE7.Vector3;
  s = new THREE7.Vector3;
  col = new THREE7.Color;
  mapTex;
  constructor(maxCap, cap) {
    this.max = maxCap;
    this.cap = Math.min(cap, maxCap);
    const f = () => new Float32Array(maxCap);
    [this.px, this.py, this.pz, this.vx, this.vy, this.vz, this.rx, this.ry, this.rz, this.wx, this.wy, this.wz, this.sz, this.life] = [f(), f(), f(), f(), f(), f(), f(), f(), f(), f(), f(), f(), f(), f()];
    this.mapTex = concreteTexture(128);
    this.mesh = new THREE7.InstancedMesh(new THREE7.BoxGeometry(1, 1, 1), new THREE7.MeshStandardMaterial({ map: this.mapTex, roughness: 0.95 }), maxCap);
    this.mesh.instanceMatrix.setUsage(THREE7.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = this.cap;
    this.s.set(0, 0, 0);
    for (let i = 0;i < maxCap; i++) {
      this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, this.col.setRGB(1, 1, 1));
    }
  }
  setCapacity(n) {
    this.cap = Math.min(n, this.max);
    this.mesh.count = this.cap;
    this.head %= this.cap;
  }
  emit(x, y, z, n, speed = 5, size = 0.22, glass = false) {
    for (let i = 0;i < n; i++) {
      const k = this.head;
      this.head = (this.head + 1) % this.cap;
      const a = Math.random() * 6.2832, sp = speed * (0.3 + Math.random() * 0.9);
      this.px[k] = x;
      this.py[k] = y;
      this.pz[k] = z;
      this.vx[k] = Math.cos(a) * sp;
      this.vz[k] = Math.sin(a) * sp;
      this.vy[k] = sp * (0.3 + Math.random() * 0.9);
      this.rx[k] = Math.random() * 6;
      this.ry[k] = Math.random() * 6;
      this.rz[k] = Math.random() * 6;
      this.wx[k] = (Math.random() - 0.5) * 14;
      this.wy[k] = (Math.random() - 0.5) * 14;
      this.wz[k] = (Math.random() - 0.5) * 14;
      this.sz[k] = size * (0.4 + Math.random() * 1.2);
      this.life[k] = 5 + Math.random() * 4;
      const v = 0.55 + Math.random() * 0.6;
      if (glass)
        this.col.setRGB(v * 0.55, v * 1.05, v * 1.1);
      else
        this.col.setRGB(v, v * 0.98, v * 0.94);
      this.mesh.setColorAt(k, this.col);
    }
    if (this.mesh.instanceColor)
      this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    let any = false;
    for (let k = 0;k < this.cap; k++) {
      if (this.life[k] <= 0)
        continue;
      any = true;
      this.life[k] -= dt;
      const sz = this.sz[k];
      if (this.life[k] <= 0) {
        this.mesh.setMatrixAt(k, this.m.makeScale(0, 0, 0));
        continue;
      }
      this.vy[k] -= 9.81 * dt;
      this.px[k] += this.vx[k] * dt;
      this.py[k] += this.vy[k] * dt;
      this.pz[k] += this.vz[k] * dt;
      if (this.py[k] < sz * 0.5) {
        this.py[k] = sz * 0.5;
        this.vy[k] *= -0.3;
        this.vx[k] *= 0.6;
        this.vz[k] *= 0.6;
        this.wx[k] *= 0.5;
        this.wy[k] *= 0.5;
        this.wz[k] *= 0.5;
        if (Math.abs(this.vy[k]) < 0.6)
          this.vy[k] = 0;
      }
      this.rx[k] += this.wx[k] * dt;
      this.ry[k] += this.wy[k] * dt;
      this.rz[k] += this.wz[k] * dt;
      const shrink = Math.min(1, this.life[k] / 1);
      this.e.set(this.rx[k], this.ry[k], this.rz[k]);
      this.q.setFromEuler(this.e);
      this.p.set(this.px[k], this.py[k], this.pz[k]);
      this.s.setScalar(sz * shrink);
      this.mesh.setMatrixAt(k, this.m.compose(this.p, this.q, this.s));
    }
    if (any)
      this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mapTex.dispose();
  }
}

class Flashes {
  group = new THREE7.Group;
  items = [];
  tex = radialTexture();
  constructor(n = 6) {
    for (let i = 0;i < n; i++) {
      const s = new THREE7.Sprite(new THREE7.SpriteMaterial({ map: this.tex, color: "#ffd28a", blending: THREE7.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
      s.visible = false;
      this.group.add(s);
      this.items.push({ s, t: 1, size: 1 });
    }
  }
  fire(x, y, z, size = 6) {
    const it = this.items.find((i) => i.t >= 1) ?? this.items[0];
    it.t = 0;
    it.size = size;
    it.s.position.set(x, y, z);
    it.s.visible = true;
  }
  update(dt) {
    for (const it of this.items) {
      if (it.t >= 1)
        continue;
      it.t = Math.min(1, it.t + dt / 0.22);
      it.s.scale.setScalar(it.size * (0.5 + it.t * 1.4));
      it.s.material.opacity = (1 - it.t) * (1 - it.t);
      if (it.t >= 1)
        it.s.visible = false;
    }
  }
  dispose() {
    this.tex.dispose();
    this.items.forEach((i) => i.s.material.dispose());
  }
}

// src-snap/physics.ts
import * as RAPIER from "@dimforge/rapier3d-compat";
class PhysicsWorld {
  world;
  eq;
  bridges = new Set;
  stepMs = 0;
  constructor() {
    this.world = new RAPIER.World({ x: 0, y: CONFIG.sim.gravity, z: 0 });
    this.world.timestep = CONFIG.sim.dt;
    const ip = this.world.integrationParameters;
    if ("numSolverIterations" in ip)
      ip.numSolverIterations = CONFIG.sim.solverIterations;
    this.eq = new RAPIER.EventQueue(true);
    const P = CONFIG.world.plateau, m = 40;
    const w = (P.x1 - P.x0) / 2 + m, d = (P.z1 - P.z0) / 2 + m;
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(w, 1, d).setTranslation((P.x0 + P.x1) / 2, -1, (P.z0 + P.z1) / 2).setFriction(0.9));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -41, 0).setFriction(0.9));
  }
  attach(b) {
    this.bridges.add(b);
  }
  detach(b) {
    this.bridges.delete(b);
  }
  step() {
    const t0 = performance.now();
    this.world.step(this.eq);
    this.eq.drainContactForceEvents((ev) => {
      const a = ev.collider1(), b = ev.collider2(), f = ev.totalForceMagnitude();
      for (const br of this.bridges)
        br.onForce(a, b, f);
    });
    for (const br of this.bridges)
      br.flush();
    this.stepMs = performance.now() - t0;
  }
  dispose() {
    this.world.free();
  }
}

// src-snap/world/world.ts
import * as THREE16 from "three";

// src-snap/escalator.ts
class Escalator {
  s;
  slope;
  cosT;
  len;
  phase = 0;
  constructor(s) {
    this.s = s;
    this.slope = s.rise / s.run;
    this.len = Math.hypot(s.run, s.rise);
    this.cosT = s.run / this.len;
  }
  local(x, z, out) {
    const px = x - this.s.x0, pz = z - this.s.z0;
    out.t = px * this.s.dx + pz * this.s.dz;
    out.u = -px * this.s.dz + pz * this.s.dx;
  }
  tmp = { t: 0, u: 0 };
  contains(x, z) {
    this.local(x, z, this.tmp);
    return this.tmp.t >= 0 && this.tmp.t <= this.s.run && Math.abs(this.tmp.u) <= this.s.width / 2;
  }
  surfaceY(x, z) {
    this.local(x, z, this.tmp);
    if (this.tmp.t < 0 || this.tmp.t > this.s.run || Math.abs(this.tmp.u) > this.s.width / 2)
      return -Infinity;
    return this.s.y0 + this.tmp.t * this.slope;
  }
  conveyor(x, z, out) {
    if (!this.contains(x, z))
      return;
    const v = this.s.speed * this.cosT * (this.s.up ? 1 : -1);
    out.x += this.s.dx * v;
    out.z += this.s.dz * v;
  }
  update(dt) {
    const stepLen = this.len / CONFIG.escalator.steps;
    this.phase = (this.phase + this.s.speed * dt / stepLen) % 1;
  }
  rails() {
    const { x0, z0, dx, dz, run, width } = this.s, h = width / 2 + 0.12, o = 0.12;
    const out = [];
    for (const side of [-1, 1]) {
      const cx = x0 + dx * run / 2 - dz * side * h, cz = z0 + dz * run / 2 + dx * side * h;
      const hx = Math.abs(dx) * run / 2 + Math.abs(dz) * o, hz = Math.abs(dz) * run / 2 + Math.abs(dx) * o;
      out.push({ minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz });
    }
    return out;
  }
}

// src-snap/escalator-view.ts
import * as THREE8 from "three";
class EscalatorView {
  esc;
  group = new THREE8.Group;
  steps;
  owned = [];
  m4 = new THREE8.Matrix4;
  p = new THREE8.Vector3;
  one = new THREE8.Vector3(1, 1, 1);
  q = new THREE8.Quaternion;
  constructor(esc, mats) {
    this.esc = esc;
    const S = esc.s, N = CONFIG.escalator.steps, tread = S.run / N, riser = S.rise / N;
    const theta = Math.atan2(S.rise, S.run), yaw = Math.atan2(S.dx, S.dz);
    this.q.setFromAxisAngle(new THREE8.Vector3(0, 1, 0), yaw);
    const plate = document.createElement("canvas");
    plate.width = 128;
    plate.height = 64;
    const ctx = plate.getContext("2d");
    ctx.fillStyle = "#485b62";
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = "#25353c";
    for (let i = 0;i < 128; i += 5)
      ctx.fillRect(i, 0, 2, 64);
    ctx.fillStyle = "#deb464";
    ctx.fillRect(0, 0, 128, 4);
    ctx.fillRect(0, 0, 3, 64);
    ctx.fillRect(125, 0, 3, 64);
    const texture = new THREE8.CanvasTexture(plate);
    texture.colorSpace = THREE8.SRGBColorSpace;
    const metal = new THREE8.MeshStandardMaterial({ map: texture, roughness: 0.46, metalness: 0.31 });
    const dark = new THREE8.MeshStandardMaterial({ color: "#202a2e", roughness: 0.5, metalness: 0.4 });
    const light = new THREE8.MeshBasicMaterial({ color: S.up ? "#7af2d2" : "#efb456" });
    const geo = new THREE8.BoxGeometry(S.width - 0.1, riser * 1.35, tread * 1.025);
    this.owned.push(texture, dark, metal, light, geo);
    this.steps = new THREE8.InstancedMesh(geo, metal, N);
    this.steps.instanceMatrix.setUsage(THREE8.DynamicDrawUsage);
    this.steps.frustumCulled = false;
    this.steps.castShadow = true;
    this.group.add(this.steps);
    const piles = new Map;
    const piece = (w, h, d, mat, t, u, y) => {
      const g = new THREE8.BoxGeometry(w, h, d);
      g.rotateX(-theta).rotateY(yaw).translate(S.x0 + S.dx * t + S.dz * u, S.y0 + esc.slope * t + y, S.z0 + S.dz * t - S.dx * u);
      if (!piles.has(mat))
        piles.set(mat, []);
      piles.get(mat).push({ g });
    };
    for (const sd of [-1, 1]) {
      const u = sd * (S.width / 2 + 0.06);
      piece(0.06, 0.95, esc.len, mats.panel, S.run / 2, u, 0.5);
      piece(0.1, 0.08, esc.len, dark, S.run / 2, u, 1.03);
      piece(0.14, 0.32, esc.len, dark, S.run / 2, u, -0.1);
      piece(0.077, 0.044, esc.len - 0.1, light, S.run / 2, u, 0.94);
    }
    for (const t of [0.14, S.run - 0.14])
      piece(S.width, 0.045, 0.3, dark, t, 0, 0.02);
    piece(S.width, 0.2, esc.len, dark, S.run / 2, 0, -0.31);
    for (const [mat, parts] of piles) {
      const g = joinParts(parts);
      this.owned.push(g);
      const m = new THREE8.Mesh(g, mat);
      m.castShadow = mat === dark;
      this.group.add(m);
    }
    this.update();
  }
  update() {
    const S = this.esc.s, N = CONFIG.escalator.steps, tread = S.run / N, riser = S.rise / N;
    for (let i = 0;i < N; i++) {
      const t = (i + (S.up ? this.esc.phase : 1 - this.esc.phase)) * tread;
      this.p.set(S.x0 + S.dx * t, S.y0 + t * this.esc.slope - riser * 0.57, S.z0 + S.dz * t);
      this.steps.setMatrixAt(i, this.m4.compose(this.p, this.q, this.one));
    }
    this.steps.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.steps.dispose();
    this.owned.forEach((o) => o.dispose());
  }
}

// src-snap/building.ts
import * as THREE10 from "three";

// src-snap/structure-tools.ts
function prepareBuilding(L, realistic = CONFIG.solver.realistic) {
  const intro = L.arch === "oldtown8" && L.origin.x === 0 && L.origin.z === 0 && !realistic;
  const focusNode = intro ? L.colId[0][2][3] : -1;
  const g = new BuildingGraph(L.specs, L.stories);
  const { designSF, rStable, uWarn, uCreep, crushHold } = CONFIG.solver;
  const cfg = makeConfig(realistic ? 3.33 : designSF, { rStable, uWarn, uCreep, crushHold, overloadRate: intro ? 1.8 : 1.2 });
  calibrate(g, cfg);
  if (intro) {
    for (const i of g.stories[0].supports)
      if (i !== focusNode)
        g.cap0[i] *= 0.52;
    g.hp[focusNode] *= 0.65;
  } else {
    for (const i of L.preDamaged)
      if (i >= 0)
        g.hp[i] *= CONFIG.building.preDamagedHp;
  }
  if (realistic) {
    for (let i = 0;i < g.n; i++) {
      g.hp[i] /= 0.6;
      g.hp0[i] /= 0.6;
    }
  }
  return { graph: g, cfg, focusNode };
}
var stressOf = (g) => {
  let stress = 0;
  for (const st of g.stories)
    if (!st.detached && st.status !== 2 /* Failed */) {
      stress = Math.max(stress, (st.maxUtil - 0.65) / 0.56, st.crushHold > 0 ? 1 : 0);
    }
  return Math.min(1, stress);
};
function previewBlasts(L, g, cfg, blasts) {
  const result = { mode: 0 /* None */, tx: 0, tz: 0, story: 0, delay: 0, stress: stressOf(g) };
  if (!blasts.length)
    return result;
  const clone = new BuildingGraph(L.specs, L.stories);
  for (const key of ["cap0", "hp0", "state", "hp", "soft", "overload", "load", "block"])
    clone[key].set(g[key]);
  for (let s = 0;s < g.stories.length; s++) {
    const copy = clone.stories[s];
    Object.assign(copy, g.stories[s], { inQueue: false, dtAccum: 0 });
  }
  const sv = new StructureSolver(clone, { ...cfg, budgetMs: Infinity });
  for (const st of clone.stories)
    if (st.hasOverload || g.stories[st.level].inQueue)
      sv.markDirty(st.level);
  const seq = blasts.slice().sort((a, b) => a.delay - b.delay);
  let next = 0;
  const dt = CONFIG.sim.dt, maxTime = seq[seq.length - 1].delay + 8;
  for (let tick = 0;tick * dt < maxTime; tick++) {
    const time = tick * dt;
    while (next < seq.length && seq[next].delay <= time + 0.000001) {
      const c = seq[next++];
      sv.applyBlast(c.x, c.y, c.z, CONFIG.tools.chargeRadius, CONFIG.tools.chargeEnergy);
    }
    sv.update(dt, () => 0);
    for (const event of sv.drain())
      if (event.t === "fail") {
        return { mode: event.mode, tx: event.mode === 2 /* Overturn */ ? event.tx : 0, tz: event.mode === 2 /* Overturn */ ? event.tz : 0, story: event.story, delay: time, stress: 1 };
      }
    if (next === seq.length && !sv.pending)
      break;
  }
  result.stress = stressOf(clone);
  let max = -1;
  for (const st of clone.stories)
    if (!st.detached && st.maxUtil > max) {
      max = st.maxUtil;
      result.story = st.level;
    }
  return result;
}

// src-snap/rigid-bridge.ts
import * as RAPIER2 from "@dimforge/rapier3d-compat";
var ZERO = { x: 0, y: 0, z: 0 };
var add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
var sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
var scale = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
var cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
var qRot = (q, v) => {
  const u = { x: q.x, y: q.y, z: q.z };
  const t = add(cross(u, v), scale(v, q.w));
  return add(v, scale(cross(u, t), 2));
};
var DEFAULT_BRIDGE = {
  maxActiveBodies: 400,
  crushDrop: 0.25,
  omegaBase: 0.05,
  omegaK: 4,
  omegaMax: 0.4,
  cell: 6,
  toughK: [6, 4, 2.5],
  eventThreshK: 1.5,
  impactK: 0.002,
  impactMinForce: 200000,
  scatter: 2.5
};

class RigidBridge {
  world;
  solver;
  cfg;
  rng;
  eq = new RAPIER2.EventQueue(true);
  onDebris;
  onChunk;
  fixed;
  nodeCol = new Map;
  handleNode = new Map;
  chunks = new Map;
  frozen = new Map;
  handleChunk = new Map;
  pendingFracture = new Map;
  nextId = 1;
  impacts = new Map;
  constructor(world, solver, cfg = DEFAULT_BRIDGE, rng = Math.random) {
    this.world = world;
    this.solver = solver;
    this.cfg = cfg;
    this.rng = rng;
    const g = solver.g;
    this.fixed = world.createRigidBody(RAPIER2.RigidBodyDesc.fixed());
    for (let i = 0;i < g.n; i++) {
      if (!hasCollider(g.kind[i]))
        continue;
      const d = RAPIER2.ColliderDesc.cuboid(g.half[3 * i], g.half[3 * i + 1], g.half[3 * i + 2]).setTranslation(g.pos[3 * i], g.pos[3 * i + 1], g.pos[3 * i + 2]).setFriction(0.8);
      const c = world.createCollider(d, this.fixed);
      this.nodeCol.set(i, c);
      this.handleNode.set(c.handle, i);
    }
  }
  onSolverEvent(ev) {
    if (ev.t === "gone") {
      this.removeStatic(ev.node);
      this.onDebris?.(ev.node);
    } else if (ev.t === "fail")
      this.spawnBlock(ev);
  }
  spawnBlock(ev) {
    const id = this.nextId++;
    if (ev.mode === 1 /* Crush */) {
      for (const node of this.solver.g.stories[ev.story].supports) {
        this.solver.destroyNode(node, "crush");
        this.removeStatic(node);
      }
    }
    const nodes = this.solver.detachBlock(ev.story, id);
    if (nodes.length === 0)
      return;
    for (const i of nodes)
      this.removeStatic(i);
    const com = this.com(nodes);
    const { lin, ang } = this.handoverVelocity(ev, com);
    this.makeChunk(0, nodes, id, null, lin, ang);
  }
  handoverVelocity(ev, com) {
    const c = this.cfg, vDrop = Math.sqrt(2 * G * c.crushDrop);
    if (ev.mode !== 2 /* Overturn */)
      return { lin: { x: 0, y: -vDrop, z: 0 }, ang: ZERO };
    const hy = this.solver.g.stories[ev.story].y1;
    const arm = Math.max(1, com.y - hy);
    const ecc = Math.max(0, -ev.margin) / arm;
    const w = Math.min(c.omegaMax, c.omegaBase + c.omegaK * ecc);
    const ang = scale(cross({ x: 0, y: 1, z: 0 }, { x: ev.tx, y: 0, z: ev.tz }), w);
    const r = { x: com.x - ev.px, y: com.y - hy, z: com.z - ev.pz };
    return { lin: add(cross(ang, r), { x: 0, y: -0.3 * vDrop, z: 0 }), ang };
  }
  makeChunk(level, nodes, id, parent, lin, ang) {
    const g = this.solver.g, cfg = this.cfg;
    const com0 = this.com(nodes);
    let pos = com0, rot = { x: 0, y: 0, z: 0, w: 1 };
    if (parent) {
      rot = parent.body.rotation();
      pos = add(parent.body.translation(), qRot(rot, sub(com0, parent.com0)));
    }
    let mass = 0;
    for (const i of nodes)
      mass += g.mass[i];
    const body = this.world.createRigidBody(RAPIER2.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation(rot).setLinvel(lin.x, lin.y, lin.z).setAngvel(ang).setLinearDamping(level === 2 ? 0.22 : 0.02).setAngularDamping(level === 2 ? 0.8 : 0.15).setCcdEnabled(level === 2).setCanSleep(true));
    const chunk = { id, level, body, nodes, mass, com0, handles: [], prevV: { ...lin }, age: 0 };
    const shapes = this.colliderDescs(nodes, com0);
    const thr = cfg.eventThreshK * mass * G / Math.min(24, Math.max(1, shapes.length));
    for (const d of shapes) {
      const col = this.world.createCollider(d.setActiveEvents(RAPIER2.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(thr), body);
      chunk.handles.push(col.handle);
      this.handleChunk.set(col.handle, chunk);
    }
    this.chunks.set(id, chunk);
    this.onChunk?.(chunk, parent);
    return chunk;
  }
  colliderDescs(nodes, com0) {
    const g = this.solver.g, cell = this.cfg.cell;
    const grow = (b, i) => {
      const x = g.pos[3 * i], y = g.pos[3 * i + 1], z = g.pos[3 * i + 2];
      const hx = g.half[3 * i], hy = g.half[3 * i + 1], hz = g.half[3 * i + 2];
      if (!b)
        return { x0: x - hx, y0: y - hy, z0: z - hz, x1: x + hx, y1: y + hy, z1: z + hz };
      b.x0 = Math.min(b.x0, x - hx);
      b.y0 = Math.min(b.y0, y - hy);
      b.z0 = Math.min(b.z0, z - hz);
      b.x1 = Math.max(b.x1, x + hx);
      b.y1 = Math.max(b.y1, y + hy);
      b.z1 = Math.max(b.z1, z + hz);
      return b;
    };
    const groups = new Map;
    for (const i of nodes) {
      const key = `${g.story[i]}:${isSupport(g.kind[i]) ? "c" : g.kind[i] === 3 /* Beam */ ? "b" : "s"}:${Math.floor(g.pos[3 * i] / cell)}:${Math.floor(g.pos[3 * i + 2] / cell)}`;
      let grp = groups.get(key);
      if (!grp) {
        grp = { m: 0 };
        groups.set(key, grp);
      }
      grp.m += g.mass[i];
      grp.any = grow(grp.any, i);
      if (hasCollider(g.kind[i]))
        grp.box = grow(grp.box, i);
    }
    const out = [];
    let structuralMass = 0, totalMass = 0;
    for (const grp of groups.values()) {
      if (grp.box)
        structuralMass += grp.m;
      totalMass += grp.m;
    }
    for (const { m, box, any } of groups.values()) {
      if (!box && structuralMass > 0)
        continue;
      const b = box ?? any;
      out.push(RAPIER2.ColliderDesc.cuboid(Math.max(0.05, (b.x1 - b.x0) / 2), Math.max(0.05, (b.y1 - b.y0) / 2), Math.max(0.05, (b.z1 - b.z0) / 2)).setTranslation((b.x0 + b.x1) / 2 - com0.x, (b.y0 + b.y1) / 2 - com0.y, (b.z0 + b.z1) / 2 - com0.z).setMass(m * (structuralMass > 0 ? totalMass / structuralMass : 1)).setFriction(0.8).setRestitution(0.05));
    }
    return out;
  }
  step() {
    this.world.step(this.eq);
    this.eq.drainContactForceEvents((ev) => {
      this.onForce(ev.collider1(), ev.collider2(), ev.totalForceMagnitude());
    });
    this.flush();
  }
  flush() {
    for (const [node, f] of this.impacts)
      this.solver.applyDamage(node, (f - this.cfg.impactMinForce) * this.cfg.impactK);
    this.impacts.clear();
    for (const [id, F] of this.pendingFracture) {
      const c = this.chunks.get(id);
      if (c && F > this.cfg.toughK[c.level] * c.mass * G)
        this.fracture(c, F);
    }
    this.pendingFracture.clear();
    this.reclaim();
    for (const c of this.chunks.values()) {
      c.age += this.world.timestep;
      if (!c.body.isSleeping())
        c.prevV = { ...c.body.linvel() };
    }
  }
  onForce(a, b, F) {
    const cfg = this.cfg;
    for (const [x, y] of [[a, b], [b, a]]) {
      const ch = this.handleChunk.get(x);
      if (ch && this.chunks.has(ch.id) && ch.level < 2)
        this.pendingFracture.set(ch.id, F + (this.pendingFracture.get(ch.id) ?? 0));
      const node = this.handleNode.get(y);
      if (node !== undefined && F > cfg.impactMinForce)
        this.impacts.set(node, Math.max(F, this.impacts.get(node) ?? 0));
    }
  }
  fracture(c, F) {
    const g = this.solver.g, cfg = this.cfg;
    if (c.level === 2)
      return;
    const groups = new Map, chips = [];
    for (const i of c.nodes) {
      if (c.level === 1 && g.kind[i] !== 4 /* Slab */) {
        chips.push(i);
        continue;
      }
      const key = c.level === 0 ? `${g.story[i]}` : `${Math.floor(g.pos[3 * i] / cfg.cell)}:${Math.floor(g.pos[3 * i + 2] / cfg.cell)}`;
      (groups.get(key) ?? groups.set(key, []).get(key)).push(i);
    }
    const mass = (ns) => ns.reduce((s, i) => s + g.mass[i], 0);
    const list = [...groups.values()].sort((a, b) => mass(b) - mass(a));
    const room = Math.max(1, cfg.maxActiveBodies - this.chunks.size + 1);
    const keep = list.slice(0, room), dust = chips.concat(list.slice(room).flat());
    const q = c.body.rotation(), v = c.body.linvel(), w = c.body.angvel();
    const spread = cfg.scatter * Math.min(1, F / (cfg.toughK[c.level] * c.mass * G * 4));
    for (const grp of keep) {
      const id = this.nextId++;
      this.solver.reassign(grp, id);
      const r = qRot(q, sub(this.com(grp), c.com0));
      const rnd = { x: this.rng() - 0.5, y: this.rng() * 0.3, z: this.rng() - 0.5 };
      const inherit = c.level === 0 && g.story[grp[0]] > g.story[c.nodes[0]] ? c.prevV : v;
      const spin = c.level === 0 ? w : add(w, scale({ x: rnd.z, y: rnd.y, z: -rnd.x }, 1.4));
      this.makeChunk(c.level + 1, grp, id, c, add(add(inherit, cross(w, r)), scale(rnd, (c.level === 0 ? 0.2 : 2) * spread)), spin);
    }
    if (dust.length)
      this.emitDebris(c, dust);
    this.removeChunk(c);
  }
  emitDebris(c, nodes) {
    this.solver.retire(nodes);
    if (!this.onDebris)
      return;
    const p = c.body.translation(), q = c.body.rotation(), g = this.solver.g;
    for (const i of nodes) {
      const local = { x: g.pos[i * 3] - c.com0.x, y: g.pos[i * 3 + 1] - c.com0.y, z: g.pos[i * 3 + 2] - c.com0.z };
      this.onDebris(i, add(p, qRot(q, local)));
    }
  }
  dissolve(c) {
    this.emitDebris(c, c.nodes);
    this.removeChunk(c);
  }
  reclaim() {
    if (this.chunks.size <= this.cfg.maxActiveBodies)
      return;
    const cand = [...this.chunks.values()].filter((c) => c.level > 0).map((c) => {
      const v = c.body.linvel();
      return { c, speed: Math.hypot(v.x, v.y, v.z), sleep: c.body.isSleeping() };
    }).sort((a, b) => Number(b.sleep) - Number(a.sleep) || a.speed - b.speed);
    for (const { c, speed, sleep } of cand) {
      if (this.chunks.size <= this.cfg.maxActiveBodies)
        break;
      if (sleep || speed < 0.5)
        this.freeze(c);
      else if (c.level === 2)
        this.dissolve(c);
    }
  }
  freeze(c) {
    c.body.setBodyType(RAPIER2.RigidBodyType.Fixed, false);
    this.chunks.delete(c.id);
    this.frozen.set(c.id, c);
  }
  removeStatic(i) {
    const c = this.nodeCol.get(i);
    if (!c)
      return;
    this.world.removeCollider(c, true);
    this.nodeCol.delete(i);
    this.handleNode.delete(c.handle);
  }
  removeChunk(c) {
    for (const h of c.handles)
      this.handleChunk.delete(h);
    this.world.removeRigidBody(c.body);
    this.chunks.delete(c.id);
  }
  com(nodes) {
    const g = this.solver.g;
    let m = 0, x = 0, y = 0, z = 0;
    for (const i of nodes) {
      const w = g.mass[i];
      m += w;
      x += w * g.pos[3 * i];
      y += w * g.pos[3 * i + 1];
      z += w * g.pos[3 * i + 2];
    }
    return m > 0 ? { x: x / m, y: y / m, z: z / m } : ZERO;
  }
  forEachChunk(cb) {
    for (const c of this.chunks.values())
      cb(c, c.body.translation(), c.body.rotation(), c.body.isSleeping());
  }
  forEachChunkAll(cb) {
    for (const c of this.chunks.values())
      cb(c, c.body.translation(), c.body.rotation());
    for (const c of this.frozen.values())
      cb(c, c.body.translation(), c.body.rotation());
  }
  getChunk(id) {
    return this.chunks.get(id) ?? this.frozen.get(id);
  }
  get activeBodies() {
    return this.chunks.size;
  }
  dispose() {
    for (const c of this.nodeCol.values())
      this.world.removeCollider(c, false);
    this.nodeCol.clear();
    this.handleNode.clear();
    for (const c of this.chunks.values())
      this.world.removeRigidBody(c.body);
    for (const c of this.frozen.values())
      this.world.removeRigidBody(c.body);
    this.chunks.clear();
    this.frozen.clear();
    this.handleChunk.clear();
    this.pendingFracture.clear();
    this.world.removeRigidBody(this.fixed);
    this.eq.free();
  }
}

// src-snap/elevator.ts
class Elevator {
  floors;
  floorY;
  pitY;
  y;
  v = 0;
  door = 0;
  doorState = "closed";
  status = "ok";
  dir = 0;
  car;
  hall;
  crashSpeed = 0;
  ev = {};
  dwellT = 0;
  cfg = CONFIG.elevator;
  constructor(floorY, startFloor = 0) {
    this.floors = floorY.length;
    this.floorY = floorY;
    this.pitY = floorY[0] - this.cfg.pit;
    this.y = floorY[startFloor];
    this.car = new Array(this.floors).fill(false);
    this.hall = new Array(this.floors).fill(false);
  }
  levelFloor() {
    if (Math.abs(this.v) > 0.00001)
      return -1;
    for (let f = 0;f < this.floors; f++)
      if (Math.abs(this.y - this.floorY[f]) <= this.cfg.levelTol)
        return f;
    return -1;
  }
  displayFloor() {
    let best = 0, bd = 1e9;
    for (let f = 0;f < this.floors; f++) {
      const d = Math.abs(this.y - this.floorY[f]);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    return best;
  }
  get operational() {
    return this.status === "ok";
  }
  pending(f) {
    return this.car[f] || this.hall[f];
  }
  anyPending() {
    return this.car.some(Boolean) || this.hall.some(Boolean);
  }
  pressCar(f) {
    this.request(f, true);
  }
  pressHall(f) {
    this.request(f, false);
  }
  request(f, car) {
    if (!this.operational || !Number.isInteger(f) || f < 0 || f >= this.floors)
      return;
    const lvl = this.levelFloor();
    if (f === lvl) {
      if (this.doorState === "closed" || this.doorState === "closing")
        this.doorState = "opening";
      else if (this.doorState === "open")
        this.dwellT = this.cfg.dwell;
      return;
    }
    (car ? this.car : this.hall)[f] = true;
  }
  pressOpen() {
    if (this.operational && this.levelFloor() >= 0) {
      if (this.doorState === "open")
        this.dwellT = this.cfg.dwell;
      else if (this.doorState !== "opening")
        this.doorState = "opening";
    }
  }
  pressClose() {
    if (this.operational && this.doorState === "open")
      this.dwellT = Math.min(this.dwellT, 0.25);
  }
  setStatus(s) {
    if (this.status !== s) {
      this.status = s;
      this.ev.onStatus?.(s);
    }
  }
  update(dt, health, doorBlocked) {
    const C = this.cfg;
    if (this.status === "detached" || this.status === "wrecked")
      return;
    if (this.status === "falling") {
      this.v -= 9.81 * dt;
      this.y += this.v * dt;
      if (this.y <= this.pitY) {
        this.y = this.pitY;
        this.crashSpeed = -this.v;
        this.v = 0;
        this.setStatus("wrecked");
        this.ev.onCrash?.(this.crashSpeed);
      }
      return;
    }
    if (this.status === "jammed") {
      if (!health.machineOk && !health.shaftOk(this.displayFloor()))
        this.setStatus("falling");
      return;
    }
    if (!health.machineOk) {
      this.setStatus("falling");
      return;
    }
    if (!health.shaftOk(this.displayFloor())) {
      this.v = 0;
      this.setStatus("jammed");
      return;
    }
    switch (this.doorState) {
      case "opening":
        this.door = Math.min(1, this.door + dt / C.doorTime);
        if (this.door >= 1) {
          this.doorState = "open";
          this.dwellT = C.dwell;
        }
        return;
      case "open":
        if (doorBlocked)
          this.dwellT = Math.max(this.dwellT, 1.2);
        this.dwellT -= dt;
        if (this.dwellT <= 0)
          this.doorState = "closing";
        return;
      case "closing":
        if (doorBlocked) {
          this.doorState = "opening";
          return;
        }
        this.door = Math.max(0, this.door - dt / C.doorTime);
        if (this.door <= 0)
          this.doorState = "closed";
        return;
      case "closed":
        break;
    }
    const lvl = this.levelFloor();
    if (lvl >= 0 && this.pending(lvl)) {
      this.arrive(lvl);
      return;
    }
    const target = this.chooseTarget();
    if (target < 0) {
      this.v = 0;
      if (lvl < 0)
        this.snapToNearest();
      return;
    }
    const ty = this.floorY[target], dist = ty - this.y, ad = Math.abs(dist);
    const maxDv = C.accel * dt;
    const vDes = Math.sign(dist) * Math.min(C.speed, Math.sqrt(maxDv * maxDv + 2 * C.accel * ad) - maxDv);
    const dv = vDes - this.v;
    this.v += Math.max(-maxDv, Math.min(maxDv, dv));
    this.y += this.v * dt;
    if (Math.abs(ty - this.y) < 0.001 && Math.abs(this.v) <= maxDv)
      this.arrive(target);
  }
  arrive(f) {
    this.y = this.floorY[f];
    this.v = 0;
    this.car[f] = false;
    this.hall[f] = false;
    this.doorState = "opening";
    this.ev.onArrive?.(f);
  }
  chooseTarget() {
    const stopDist = this.v * this.v / (2 * this.cfg.accel);
    const ahead = (dir) => {
      let best = -1, bd = 1e9;
      for (let f = 0;f < this.floors; f++) {
        if (!this.pending(f))
          continue;
        const d = (this.floorY[f] - this.y) * dir;
        if (d < -0.05)
          continue;
        if (Math.abs(this.v) > 0.3 && d < stopDist - 0.05)
          continue;
        if (d < bd) {
          bd = d;
          best = f;
        }
      }
      return best;
    };
    if (this.dir === 0) {
      let best = -1, bd = 1e9;
      for (let f = 0;f < this.floors; f++)
        if (this.pending(f)) {
          const d = Math.abs(this.floorY[f] - this.y);
          if (d < bd) {
            bd = d;
            best = f;
          }
        }
      if (best >= 0)
        this.dir = this.floorY[best] >= this.y ? 1 : -1;
      return best;
    }
    let t = ahead(this.dir);
    if (t < 0) {
      this.dir = this.dir === 1 ? -1 : 1;
      t = ahead(this.dir);
    }
    if (t < 0)
      this.dir = 0;
    return t;
  }
  snapToNearest() {
    const f = this.displayFloor();
    if (Math.abs(this.y - this.floorY[f]) < 0.2)
      this.y += (this.floorY[f] - this.y) * 0.2;
  }
}

// src-snap/elevator-view.ts
import * as THREE9 from "three";

// src-snap/rope.ts
class Rope {
  n;
  x;
  y;
  z;
  px;
  py;
  pz;
  free = false;
  seg = 1;
  constructor(n) {
    this.n = n;
    const m = n + 1;
    this.x = new Float32Array(m);
    this.y = new Float32Array(m);
    this.z = new Float32Array(m);
    this.px = new Float32Array(m);
    this.py = new Float32Array(m);
    this.pz = new Float32Array(m);
  }
  setStraight(x, z, yTop, yBot) {
    this.seg = Math.max(0.05, (yTop - yBot) / this.n);
    for (let i = 0;i <= this.n; i++) {
      const y = yTop + (yBot - yTop) * (i / this.n);
      this.x[i] = this.px[i] = x;
      this.y[i] = this.py[i] = y;
      this.z[i] = this.pz[i] = z;
    }
  }
  snap(whipX, whipZ) {
    this.free = true;
    for (let i = 0;i <= this.n; i++) {
      const w = Math.pow(1 - i / this.n, 1.5), dt = 1 / 60;
      this.px[i] = this.x[i] - whipX * w * dt;
      this.pz[i] = this.z[i] - whipZ * w * dt;
    }
  }
  step(dt, pin, floor) {
    if (!this.free)
      return;
    const n = this.n, g = -9.81 * dt * dt, damp = 0.995;
    for (let i = 0;i <= n; i++) {
      const vx = (this.x[i] - this.px[i]) * damp, vy = (this.y[i] - this.py[i]) * damp, vz = (this.z[i] - this.pz[i]) * damp;
      this.px[i] = this.x[i];
      this.py[i] = this.y[i];
      this.pz[i] = this.z[i];
      this.x[i] += vx;
      this.y[i] += vy + g;
      this.z[i] += vz;
    }
    for (let it = 0;it < 8; it++) {
      if (pin) {
        this.x[n] = pin.x;
        this.y[n] = pin.y;
        this.z[n] = pin.z;
      }
      for (let i = 0;i < n; i++) {
        const dx = this.x[i + 1] - this.x[i], dy = this.y[i + 1] - this.y[i], dz = this.z[i + 1] - this.z[i];
        const d = Math.hypot(dx, dy, dz) || 0.000001, k = (d - this.seg) / d;
        const wA = 0.5, wB = pin && i + 1 === n ? 0 : 0.5, sum = wA + wB, a = wA / sum, b = wB / sum;
        this.x[i] += dx * k * a;
        this.y[i] += dy * k * a;
        this.z[i] += dz * k * a;
        this.x[i + 1] -= dx * k * b;
        this.y[i + 1] -= dy * k * b;
        this.z[i + 1] -= dz * k * b;
      }
      for (let i = 0;i <= n; i++)
        if (this.y[i] < floor) {
          this.y[i] = floor;
          this.py[i] = floor;
        }
    }
  }
  length() {
    let L = 0;
    for (let i = 0;i < this.n; i++)
      L += Math.hypot(this.x[i + 1] - this.x[i], this.y[i + 1] - this.y[i], this.z[i + 1] - this.z[i]);
    return L;
  }
}

// src-snap/elevator-view.ts
class ElevatorView {
  L;
  group = new THREE9.Group;
  floorAlive;
  cabin = new THREE9.Group;
  leaf = [];
  landing;
  panels;
  rails = new THREE9.Group;
  cw;
  disp = makeFloorDisplay();
  lastDisp = "";
  lastLanding = "";
  lastHall = "";
  rope = new Rope(16);
  ropeFree = false;
  swing = 0;
  swingV = 0;
  previousSpeed = 0;
  cable;
  cableUp = new THREE9.Vector3(0, 1, 0);
  cableDir = new THREE9.Vector3;
  cableSize = new THREE9.Vector3(1, 1, 1);
  cabinGoneFlag = false;
  owned = [];
  m4 = new THREE9.Matrix4;
  p = new THREE9.Vector3;
  q = new THREE9.Quaternion;
  one = new THREE9.Vector3(1, 1, 1);
  col = new THREE9.Color;
  constructor(L, mats) {
    this.L = L;
    const E = CONFIG.elevator, n = L.floors;
    this.floorAlive = new Array(n).fill(true);
    const box = (w, h, d) => {
      const g = new THREE9.BoxGeometry(w, h, d);
      this.owned.push(g);
      return g;
    };
    const mesh = (g, m, x, y, z) => {
      const o = new THREE9.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = false;
      this.cabin.add(o);
      return o;
    };
    const { cabinHW: hw, cabinHD: hd, cabinH: H } = E, dark = new THREE9.MeshStandardMaterial({ color: "#1b2326", roughness: 0.6 });
    this.owned.push(dark);
    mesh(box(hw * 2, 0.06, hd * 2), dark, 0, -0.03, 0);
    mesh(box(hw * 2, 0.05, hd * 2), mats.metal, 0, H, 0);
    mesh(box(hw * 1.4, 0.02, hd * 1.5), mats.light, 0, H - 0.03, 0);
    mesh(box(hw * 2, H, 0.05), mats.metal, 0, H / 2, -hd);
    mesh(box(0.05, H, hd * 2), mats.metal, -hw, H / 2, 0);
    mesh(box(0.05, H, hd * 2), mats.metal, hw, H / 2, 0);
    for (const s of [-1, 1]) {
      const jamb = hw - E.doorW * 0.5;
      mesh(box(jamb, 2.1, 0.065), dark, s * (hw - jamb / 2), 1.05, hd - 0.065);
    }
    mesh(box(hw * 1.83, 0.055, 0.058), dark, 0, 1.01, -hd + 0.105);
    for (const s of [-1, 1]) {
      const l = mesh(box(0.55, 2.1, 0.04), mats.metal, s * 0.275, 1.05, hd);
      this.leaf.push(l);
    }
    mesh(box(hw * 2, H - 2.1, 0.05), mats.metal, 0, 2.1 + (H - 2.1) / 2, hd);
    const dm = new THREE9.MeshBasicMaterial({ map: this.disp.tex });
    this.owned.push(dm);
    const dsp = new THREE9.Mesh(new THREE9.PlaneGeometry(0.34, 0.17), dm);
    this.owned.push(dsp.geometry);
    dsp.position.set(hw - 0.03, 1.95, 0.35);
    dsp.rotation.y = -Math.PI / 2;
    this.cabin.add(dsp);
    this.group.add(this.cabin);
    this.landing = new THREE9.InstancedMesh(box(0.55, 2.1, 0.05), mats.metal, n * 2);
    this.landing.instanceMatrix.setUsage(THREE9.DynamicDrawUsage);
    this.landing.frustumCulled = false;
    this.panels = new THREE9.InstancedMesh(box(0.13, 0.26, 0.04), new THREE9.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 1 }), n);
    this.owned.push(this.panels.material);
    this.panels.frustumCulled = false;
    for (let f = 0;f < n; f++) {
      this.panels.setMatrixAt(f, this.m4.makeTranslation(L.panel.x, L.floorY[f] + 1.2, L.panel.z));
      this.panels.setColorAt(f, this.col.set("#40525a"));
    }
    this.group.add(this.landing, this.panels);
    const top = L.floorY[n - 1] + E.cabinH + 1.2, bot = L.floorY[0] - E.pit;
    const railM = new THREE9.MeshStandardMaterial({ color: "#59666b", roughness: 0.5, metalness: 0.7 });
    this.owned.push(railM);
    for (const sx of [-1, 1]) {
      const r = new THREE9.Mesh(box(0.06, top - bot, 0.08), railM);
      r.position.set(L.cx + sx * (L.hw - 0.06), (top + bot) / 2, L.cz);
      this.rails.add(r);
    }
    this.cw = new THREE9.Mesh(box(0.7, 1.7, 0.15), dark);
    this.cw.position.set(L.cx, 0, L.cz - L.hd + 0.105);
    this.rails.add(this.cw);
    this.group.add(this.rails);
    const ropeGeo = new THREE9.CylinderGeometry(0.021, 0.021, 1, 6);
    this.owned.push(ropeGeo);
    this.cable = new THREE9.InstancedMesh(ropeGeo, railM, this.rope.n * 3);
    this.cable.instanceMatrix.setUsage(THREE9.DynamicDrawUsage);
    this.cable.frustumCulled = false;
    this.group.add(this.cable);
    this.rope.setStraight(L.cx, L.cz, L.floorY[n - 1] + E.cabinH + 1.2, L.floorY[0] + E.cabinH);
    this.update(null, null);
  }
  setFloorAlive(alive) {
    this.floorAlive = alive;
    this.lastLanding = "";
    this.lastHall = "";
  }
  hideCabin() {
    this.cabin.visible = this.cable.visible = this.rails.visible = false;
    this.cabinGoneFlag = true;
  }
  update(el, pose, dt = 0) {
    if (!el)
      return;
    const L = this.L, E = CONFIG.elevator, n = L.floors, intact = el.status === "ok" || el.status === "jammed";
    if (pose) {
      this.cabin.position.copy(pose.pos);
      this.cabin.quaternion.copy(pose.quat);
    } else {
      this.cabin.position.set(L.cx, el.y, L.cz);
      this.cabin.quaternion.identity();
    }
    {
      let tx = L.cx, ty = el.y + E.cabinH, tz = L.cz;
      if (pose) {
        this.p.set(0, E.cabinH, 0).applyQuaternion(pose.quat);
        tx = pose.pos.x + this.p.x;
        ty = pose.pos.y + this.p.y;
        tz = pose.pos.z + this.p.z;
      }
      if (!this.ropeFree && (el.status === "falling" || el.status === "detached")) {
        this.rope.snap(2.4, 1.6);
        this.ropeFree = true;
      }
      if (this.ropeFree) {
        if (dt > 0)
          this.rope.step(dt, this.cabinGoneFlag ? null : { x: tx, y: ty, z: tz }, el.pitY);
      } else {
        const top = L.floorY[n - 1] + E.cabinH + 1.2;
        this.rope.setStraight(L.cx, L.cz, top, ty);
        const step = Math.max(0, Math.min(0.1, dt)), w = 3.1 + 7 / Math.sqrt(Math.max(1, top - ty));
        this.swingV += (el.v - this.previousSpeed) * 0.47 - (w * w * this.swing + 1.35 * this.swingV) * step;
        this.previousSpeed = el.v;
        this.swing = Math.max(-0.22, Math.min(0.22, this.swing + this.swingV * step));
        for (let i = 1;i < this.rope.n; i++)
          this.rope.x[i] += Math.sin(Math.PI * i / this.rope.n) * this.swing;
      }
      for (let i = 0;i < this.rope.n; i++) {
        const { x, y, z } = this.rope;
        const d = this.cableDir.set(x[i + 1] - x[i], y[i + 1] - y[i], z[i + 1] - z[i]);
        this.cableSize.y = d.length() + 0.008;
        this.q.setFromUnitVectors(this.cableUp, d.normalize());
        for (let j = 0;j < 3; j++) {
          this.p.set((x[i] + x[i + 1]) / 2 + (j - 1) * 0.12, (y[i] + y[i + 1]) / 2, (z[i] + z[i + 1]) / 2);
          this.cable.setMatrixAt(3 * i + j, this.m4.compose(this.p, this.q, this.cableSize));
        }
      }
      this.cable.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0;i < 2; i++)
      this.leaf[i].position.x = (i === 0 ? -1 : 1) * (0.275 + el.door * 0.55);
    this.rails.visible = intact;
    this.cw.position.y = L.floorY[n - 1] + E.cabinH + 0.9 - el.y + L.floorY[0];
    const key = `${el.displayFloor()}|${el.dir}|${el.status}`;
    if (key !== this.lastDisp) {
      this.lastDisp = key;
      this.disp.draw(el.displayFloor(), el.dir, el.status !== "ok");
    }
    let lvl = -1;
    if (intact) {
      for (let f = 0;f < n; f++)
        if (Math.abs(el.y - L.floorY[f]) < 0.05) {
          lvl = f;
          break;
        }
    }
    const lk = `${lvl}|${el.door.toFixed(3)}|${this.floorAlive.join("")}`;
    if (lk !== this.lastLanding) {
      this.lastLanding = lk;
      for (let f = 0;f < n; f++)
        for (let i = 0;i < 2; i++) {
          const d = f === lvl ? el.door : 0, s = i === 0 ? -1 : 1;
          if (!this.floorAlive[f]) {
            this.landing.setMatrixAt(f * 2 + i, this.m4.makeScale(0, 0, 0));
            continue;
          }
          this.p.set(L.cx + s * (0.275 + d * 0.55), L.floorY[f] + 1.05, L.frontZ);
          this.landing.setMatrixAt(f * 2 + i, this.m4.compose(this.p, this.q.identity(), this.one));
        }
      this.landing.instanceMatrix.needsUpdate = true;
    }
    const hk = el.hall.map(Number).join("") + el.status + this.floorAlive.join("");
    if (hk !== this.lastHall) {
      this.lastHall = hk;
      for (let f = 0;f < n; f++) {
        if (!this.floorAlive[f]) {
          this.panels.setMatrixAt(f, this.m4.makeScale(0, 0, 0));
          continue;
        }
        this.panels.setMatrixAt(f, this.m4.makeTranslation(L.panel.x, L.floorY[f] + 1.2, L.panel.z));
        this.panels.setColorAt(f, this.col.set(el.status !== "ok" && el.status !== "detached" ? "#ff4a2a" : el.hall[f] ? "#ffb347" : "#40525a"));
      }
      this.panels.instanceMatrix.needsUpdate = true;
      if (this.panels.instanceColor)
        this.panels.instanceColor.needsUpdate = true;
    }
  }
  dispose() {
    this.landing.dispose();
    this.panels.dispose();
    this.cable.dispose();
    this.owned.forEach((o) => o.dispose());
    this.disp.tex.dispose();
  }
}

// src-snap/cabinrider.ts
function qRot2(q, v) {
  const [x, y, z] = v, { x: ux, y: uy, z: uz, w } = q;
  const tx = uy * z - uz * y + w * x, ty = uz * x - ux * z + w * y, tz = ux * y - uy * x + w * z;
  return [x + 2 * (uy * tz - uz * ty), y + 2 * (uz * tx - ux * tz), z + 2 * (ux * ty - uy * tx)];
}
var qInv = (q) => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

class CabinRider {
  radius;
  height;
  lx = 0;
  ly = 0;
  lz = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  grounded = true;
  weightless = 0;
  gFeel = 1;
  ev = {};
  constructor(radius = 0.3, height = 1.75) {
    this.radius = radius;
    this.height = height;
  }
  enter(lx, ly, lz, vy = 0) {
    this.lx = lx;
    this.ly = ly;
    this.lz = lz;
    this.vx = 0;
    this.vy = vy;
    this.vz = 0;
    this.grounded = ly < 0.02;
  }
  update(dt, f, mx, mz, walk) {
    const gl = qRot2(qInv(f.q), [-f.ax, -9.81 - f.ay, -f.az]);
    const gmag = Math.hypot(gl[0], gl[1], gl[2]);
    this.gFeel = gmag / 9.81;
    this.weightless = Math.max(0, Math.min(1, 1 - gmag / 4));
    if (f.dvY) {
      this.vy -= f.dvY;
      this.grounded = false;
    }
    const r = this.radius, top = f.H - this.height;
    const standing = this.grounded && gl[1] < -3;
    if (standing) {
      const ax = mx * walk * 6, az = mz * walk * 6;
      this.vx += (ax - this.vx) * Math.min(1, 10 * dt);
      this.vz += (az - this.vz) * Math.min(1, 10 * dt);
      this.vy = Math.min(this.vy, 0);
    } else {
      this.vx += gl[0] * dt;
      this.vy += gl[1] * dt;
      this.vz += gl[2] * dt;
      this.vx *= 1 - 0.1 * dt;
      this.vz *= 1 - 0.1 * dt;
    }
    if (!standing && this.grounded) {
      this.vx += gl[0] * dt;
      this.vz += gl[2] * dt;
    }
    this.vy += standing ? 0 : 0;
    this.lx += this.vx * dt;
    this.ly += this.vy * dt;
    this.lz += this.vz * dt;
    const hit = (v, where) => {
      const m = Math.abs(v);
      if (m > 3)
        this.ev.onImpact?.(m, where);
    };
    if (this.ly < 0) {
      this.ly = 0;
      if (this.vy < 0) {
        hit(this.vy, "floor");
        this.vy = -this.vy * 0.2;
        if (this.vy < 0.4) {
          this.vy = 0;
        }
      }
      this.vx *= 0.8;
      this.vz *= 0.8;
    }
    if (this.ly > top) {
      this.ly = top;
      if (this.vy > 0) {
        hit(this.vy, "ceiling");
        this.vy = -this.vy * 0.2;
      }
    }
    const wx = f.hw - r, wz = f.hd - r;
    if (this.lx > wx) {
      this.lx = wx;
      if (this.vx > 0) {
        hit(this.vx, "wall");
        this.vx = -this.vx * 0.2;
      }
    }
    if (this.lx < -wx) {
      this.lx = -wx;
      if (this.vx < 0) {
        hit(this.vx, "wall");
        this.vx = -this.vx * 0.2;
      }
    }
    if (this.lz > wz) {
      this.lz = wz;
      if (this.vz > 0) {
        hit(this.vz, "wall");
        this.vz = -this.vz * 0.2;
      }
    }
    if (this.lz < -wz) {
      this.lz = -wz;
      if (this.vz < 0) {
        hit(this.vz, "wall");
        this.vz = -this.vz * 0.2;
      }
    }
    this.grounded = this.ly <= 0.001 && gl[1] < -1;
  }
  world(f, out) {
    const r = qRot2(f.q, [this.lx, this.ly, this.lz]);
    out[0] = f.px + r[0];
    out[1] = f.py + r[1];
    out[2] = f.pz + r[2];
  }
}

// src-snap/building.ts
function boxGeo(w, h, d, texM = 1) {
  const g = new THREE10.BoxGeometry(w, h, d);
  const uv = g.getAttribute("uv");
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0;f < 6; f++)
    for (let v = 0;v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * dims[f][0] / texM, uv.getY(i) * dims[f][1] / texM);
    }
  uv.needsUpdate = true;
  return g;
}
var XR = ["#2fd0d8", "#e8c96a", "#ff6a3d"].map((c) => new THREE10.Color(c));
function utilColor(u, out) {
  const t = Math.max(0, Math.min(1, (u - 0.3) / 0.8));
  if (t < 0.5)
    out.copy(XR[0]).lerp(XR[1], t * 2);
  else
    out.copy(XR[1]).lerp(XR[2], (t - 0.5) * 2);
}
function disposeTree(o) {
  o.traverse((n) => {
    const m = n;
    if (m.geometry && !n.isSprite)
      m.geometry.dispose();
    const mat = m.material;
    if (mat)
      mat.dispose();
  });
}
var ZERO_M = new THREE10.Matrix4().makeScale(0, 0, 0);
var ONE = new THREE10.Vector3(1, 1, 1);
var IDQ = new THREE10.Quaternion;

class Building {
  env;
  lot;
  layout;
  graph;
  elevator;
  root = new THREE10.Group;
  mode = "dormant";
  solver = null;
  bridge = null;
  simTime = 0;
  lastEventTime = -99;
  failed = false;
  times = { solver: 0, physics: 0 };
  focusNode;
  initialMass;
  cfgSolver;
  serial = 0;
  prediction = null;
  targetMark = null;
  resonance = null;
  cooldownEnds = -100;
  pullLine = null;
  pullEnd = -1;
  pullStart = -1;
  pullNode = -1;
  pullAnchor = new THREE10.Vector3;
  pullOrigin = new THREE10.Vector3;
  pullNormal = new THREE10.Vector3;
  view;
  groups = [];
  nodeGroup;
  nodeSlot;
  hidden;
  tint;
  dirty;
  columns = [];
  facadeByColumn = new Map;
  lightsBySlab = new Map;
  charges = [];
  chargesArmed = false;
  labelCache = new Map;
  ribbon = new THREE10.Group;
  owned = [];
  dustScale = 1;
  dmgLoss;
  floorAlive;
  aliveT = 0;
  health;
  riding = false;
  cabinChunk = -1;
  cabinY0 = 0;
  cabinGone = false;
  cabinAnchor = -1;
  pendingDvY = 0;
  prevChunkVel = new THREE10.Vector3;
  chunkVelOk = false;
  riderSpentStatus = "";
  goneCause = "debris";
  poseP = new THREE10.Vector3;
  poseQ = new THREE10.Quaternion;
  pose = { pos: this.poseP, quat: this.poseQ };
  m4 = new THREE10.Matrix4;
  q = new THREE10.Quaternion;
  v3 = new THREE10.Vector3;
  v3b = new THREE10.Vector3;
  col = new THREE10.Color;
  xray = false;
  hover = -1;
  colorT = 0;
  time = 0;
  trickleT = 0;
  sleepDone = new Set;
  prevSpeed = new Map;
  lastImpact = new Map;
  awake = 0;
  shaking = new Set;
  shakeTmp = new Set;
  constructor(env, lot) {
    this.env = env;
    this.lot = lot;
    const L = this.layout = buildLayout(lot.archetype, { x: lot.x, z: lot.z });
    const initial = prepareBuilding(L);
    this.graph = initial.graph;
    this.cfgSolver = initial.cfg;
    this.focusNode = initial.focusNode;
    this.initialMass = this.graph.stories.reduce((total, s) => total + s.m, 0);
    this.dmgLoss = this.cfgSolver.damageCapLoss;
    if (this.focusNode >= 0)
      this.markOpeningColumn();
    this.dustScale = env.tier.dust / CONFIG.tiers.mid.dust * (L.style === "brick" ? 1.5 : 1);
    for (const f of L.facade)
      for (const c of [f.colA, f.colB]) {
        const a = this.facadeByColumn.get(c);
        if (a)
          a.push(f);
        else
          this.facadeByColumn.set(c, [f]);
      }
    for (const [s, l] of L.slabLights) {
      const a = this.lightsBySlab.get(s);
      if (a)
        a.push(l);
      else
        this.lightsBySlab.set(s, [l]);
    }
    const g = this.graph, n = g.n;
    for (let i = 0;i < n; i++)
      if (g.kind[i] === 0 /* Column */ || g.kind[i] === 2 /* Core */)
        this.columns.push(i);
    this.nodeGroup = new Int16Array(n).fill(-1);
    this.nodeSlot = new Int32Array(n);
    this.hidden = new Uint8Array(n);
    this.tint = new Float32Array(n);
    const byKey = new Map;
    for (let i = 0;i < n; i++) {
      const key = `${g.kind[i]}:${L.matOf[i]}:${Math.round(g.half[3 * i] * 100)}:${Math.round(g.half[3 * i + 1] * 100)}:${Math.round(g.half[3 * i + 2] * 100)}:${L.tilt[i] ?? 0}:${Number(L.tanks.includes(i))}`;
      (byKey.get(key) ?? byKey.set(key, []).get(key)).push(i);
      this.tint[i] = 0.9 + i * 2654435761 % 1000 / 1000 * 0.18;
    }
    for (const nodes of byKey.values()) {
      const i0 = nodes[0], kind = g.kind[i0], mat = L.matOf[i0];
      const w = g.half[3 * i0] * 2, h = g.half[3 * i0 + 1] * 2, d = g.half[3 * i0 + 2] * 2;
      const geo = L.tanks.includes(i0) ? new THREE10.CylinderGeometry(w / 2, w / 2, h, 20) : env.mats.dress(boxGeo(w, h, d), mat, L.style, w, h, d, nodes, g.pos);
      if (L.tilt[i0])
        geo.rotateZ(L.tilt[i0]);
      const pair = env.mats.pair(mat, L.style);
      const mesh = new THREE10.InstancedMesh(geo, pair.normal, nodes.length);
      mesh.instanceMatrix.setUsage(THREE10.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = mat !== MAT.LIGHT && mat !== MAT.GLASS && mat !== MAT.PANEL;
      mesh.receiveShadow = mat !== MAT.LIGHT;
      const gi = this.groups.length;
      nodes.forEach((i, slot) => {
        this.nodeGroup[i] = gi;
        this.nodeSlot[i] = slot;
        mesh.setMatrixAt(slot, this.m4.makeTranslation(g.pos[3 * i], g.pos[3 * i + 1], g.pos[3 * i + 2]));
        mesh.setColorAt(slot, this.col.setRGB(this.tint[i], this.tint[i], this.tint[i]));
      });
      this.groups.push({ kind, mat, mesh, nodes, normal: pair.normal, xray: pair.xray, dynColor: pair.dynColor });
      this.owned.push(geo);
      this.root.add(mesh);
    }
    this.dirty = new Uint8Array(this.groups.length);
    const E = L.elevator;
    this.elevator = new Elevator(E.floorY, 0);
    this.elevator.ev.onCrash = (sp) => {
      this.pendingDvY = sp;
      this.env.hooks.onCabinCrash(sp, E.cx, this.elevator.y, E.cz);
    };
    this.view = new ElevatorView(E, env.mats);
    this.floorAlive = new Array(E.floors).fill(true);
    this.root.add(this.view.group);
    const gg = this.graph;
    this.health = {
      get machineOk() {
        return gg.state[E.machineNode] <= 1 /* Overloaded */;
      },
      shaftOk: (f) => {
        const a = E.anchor[f];
        return gg.state[a] <= 1 /* Overloaded */ && gg.state[a + 1] <= 1 /* Overloaded */ && gg.state[a + 2] <= 1 /* Overloaded */;
      }
    };
    const m = CONFIG.tools.safeMargin, f = L.footprint, x0 = f.minX - m, x1 = f.maxX + m, z0 = f.minZ - m, z1 = f.maxZ + m, dash = dashTexture();
    this.owned.push(dash);
    const rib = (cx, cz, len, rot) => {
      const t = dash.clone();
      t.needsUpdate = true;
      t.repeat.set(len / 1.6, 1);
      const mat = new THREE10.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.85, depthWrite: false });
      this.owned.push(mat, t);
      const geo = new THREE10.PlaneGeometry(len, 0.22);
      this.owned.push(geo);
      const r = new THREE10.Mesh(geo, mat);
      r.rotation.set(-Math.PI / 2, 0, rot);
      r.position.set(cx, 0.16, cz);
      this.ribbon.add(r);
    };
    rib((x0 + x1) / 2, z0, x1 - x0, 0);
    rib((x0 + x1) / 2, z1, x1 - x0, 0);
    rib(x0, (z0 + z1) / 2, z1 - z0, Math.PI / 2);
    rib(x1, (z0 + z1) / 2, z1 - z0, Math.PI / 2);
    this.ribbon.visible = false;
    this.root.add(this.ribbon);
    env.scene.add(this.root);
    this.updateColors(true);
    this.refreshAlive();
    this.view.update(this.elevator, null);
  }
  activate() {
    if (this.mode !== "dormant")
      return;
    const solver = this.solver = new StructureSolver(this.graph, this.cfgSolver);
    let seed = CONFIG.world.seed ^ this.lot.x * 1103515245 ^ this.lot.z * 1274126177 | 0;
    const rng = () => {
      seed = Math.imul(1664525, seed) + 1013904223 | 0;
      return (seed >>> 0) / 4294967296;
    };
    const bridge = this.bridge = new RigidBridge(this.env.physics.world, solver, { ...DEFAULT_BRIDGE, ...CONFIG.bridge, maxActiveBodies: this.env.tier.activeBodies }, rng);
    bridge.onDebris = (n, point) => this.dissolveNode(n, point);
    bridge.onChunk = (c, p) => this.onChunk(c, p);
    this.env.physics.attach(bridge);
    this.mode = "active";
    this.ribbon.visible = true;
    this.failed = false;
  }
  finish() {
    if (this.mode !== "active" || !this.bridge)
      return;
    this.bridge.forEachChunkAll((c, pos, rot) => this.writeChunk(c, pos, rot));
    for (let gi = 0;gi < this.groups.length; gi++)
      this.groups[gi].mesh.instanceMatrix.needsUpdate = true;
    this.env.physics.detach(this.bridge);
    this.bridge.dispose();
    this.bridge = null;
    this.solver = null;
    for (const c of this.charges) {
      this.root.remove(c.obj);
      disposeTree(c.obj);
    }
    this.charges = [];
    this.chargesArmed = false;
    this.ribbon.visible = false;
    this.hover = -1;
    if (this.xray)
      this.setXray(false);
    this.mode = "ruin";
  }
  setTier(t) {
    this.env.tier = t;
    this.dustScale = t.dust / CONFIG.tiers.mid.dust * (this.layout.style === "brick" ? 1.5 : 1);
    if (this.bridge)
      this.bridge.cfg.maxActiveBodies = t.activeBodies;
  }
  markOpeningColumn() {
    const mark = document.createElement("canvas");
    mark.width = 256;
    mark.height = 1024;
    const ctx = mark.getContext("2d");
    let seed = 1234;
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
    for (const y of [94, 792]) {
      ctx.fillStyle = "#eab74a";
      ctx.fillRect(0, y, 256, 98);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y + 7, 256, 84);
      ctx.clip();
      ctx.fillStyle = "#182429";
      ctx.beginPath();
      for (let x = -70;x < 355; x += 91) {
        ctx.moveTo(x, y + 7);
        ctx.lineTo(x + 44, y + 7);
        ctx.lineTo(x - 2, y + 91);
        ctx.lineTo(x - 46, y + 91);
        ctx.closePath();
      }
      ctx.fill();
      ctx.restore();
    }
    ctx.lineCap = "round";
    for (let k = 0;k < 11; k++) {
      let x = 120 + random() * 25, y = 507 + random() * 46;
      const xDir = k % 2 ? 1 : -1, yDir = (random() - 0.5) * 7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = 0;j < 11; j++) {
        x += xDir * 14 + (random() - 0.5) * 32;
        y += yDir * 10 + (random() - 0.5) * 32;
        ctx.lineTo(x, y);
      }
      ctx.lineWidth = k < 4 ? 11 : 4;
      ctx.strokeStyle = "#9e8665";
      ctx.stroke();
      ctx.lineWidth = k < 4 ? 7 : 2;
      ctx.strokeStyle = "#142228";
      ctx.stroke();
    }
    ctx.strokeStyle = "#ffcd62";
    ctx.lineWidth = 8;
    for (const y of [293, 699]) {
      const sign = y === 293 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(60, y);
      ctx.lineTo(128, y + 45 * sign);
      ctx.lineTo(196, y);
      ctx.stroke();
    }
    for (let i = 0;i < 1000; i++)
      ctx.clearRect(random() * 256, random() * 1024, random() * 4, random() * 8);
    const tex = new THREE10.CanvasTexture(mark);
    tex.colorSpace = THREE10.SRGBColorSpace;
    const mat = new THREE10.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const geo = new THREE10.PlaneGeometry(0.7, 3.27), mesh = this.targetMark = new THREE10.Mesh(geo, mat);
    const g = this.graph, i = this.focusNode;
    mesh.position.set(g.pos[3 * i], g.pos[3 * i + 1], g.pos[3 * i + 2] + g.half[3 * i + 2] + 0.012);
    mesh.renderOrder = 3;
    this.owned.push(tex, mat, geo);
    this.root.add(mesh);
  }
  poseGroups() {
    return this.groups;
  }
  get connectedMass() {
    return Math.max(0, this.graph.stories.reduce((sum, s) => sum + s.m, 0));
  }
  get progress() {
    return Math.min(1, Math.max(0, 1 - this.connectedMass / Math.max(1, this.initialMass)));
  }
  get stress() {
    return stressOf(this.graph);
  }
  pick(o, d, maxDist) {
    if (this.mode !== "active")
      return null;
    const g = this.graph;
    if (!this.inFootprint(o.x, o.z, maxDist + 5))
      return null;
    let best = -1, bt = maxDist, bAxis = 0, bSign = 1;
    const oa = [o.x, o.y, o.z], da = [d.x, d.y, d.z];
    for (let i = 0;i < g.n; i++) {
      if (g.state[i] > 1 /* Overloaded */ || this.hidden[i])
        continue;
      let t0 = 0, t1 = bt, axis = -1, sign = 1, miss = false;
      const tilt = this.layout.tilt[i];
      if (tilt) {
        const co = Math.cos(tilt), si = Math.sin(tilt), x = g.pos[3 * i], y = g.pos[3 * i + 1];
        oa[0] = x + co * (o.x - x) + si * (o.y - y);
        oa[1] = y - si * (o.x - x) + co * (o.y - y);
        da[0] = co * d.x + si * d.y;
        da[1] = -si * d.x + co * d.y;
      }
      for (let a = 0;a < 3; a++) {
        const c = g.pos[3 * i + a], h = g.half[3 * i + a], lo = c - h, hi = c + h;
        if (Math.abs(da[a]) < 0.000000001) {
          if (oa[a] < lo || oa[a] > hi) {
            miss = true;
            break;
          }
          continue;
        }
        const inv = 1 / da[a];
        let ta = (lo - oa[a]) * inv, tb = (hi - oa[a]) * inv;
        if (ta > tb) {
          const s = ta;
          ta = tb;
          tb = s;
        }
        if (ta > t0) {
          t0 = ta;
          axis = a;
          sign = da[a] > 0 ? -1 : 1;
        }
        if (tb < t1)
          t1 = tb;
        if (t1 < t0) {
          miss = true;
          break;
        }
      }
      if (tilt) {
        oa[0] = o.x;
        oa[1] = o.y;
        da[0] = d.x;
        da[1] = d.y;
      }
      if (miss || axis < 0 || t0 >= bt)
        continue;
      bt = t0;
      best = i;
      bAxis = axis;
      bSign = sign;
    }
    if (best < 0)
      return null;
    const normal = new THREE10.Vector3;
    normal.setComponent(bAxis, bSign);
    if (this.layout.tilt[best])
      normal.applyQuaternion(this.q.setFromAxisAngle(new THREE10.Vector3(0, 0, 1), this.layout.tilt[best]));
    return { node: best, point: o.clone().addScaledVector(d, bt), normal, dist: bt };
  }
  setHover(node) {
    this.hover = node;
  }
  hammer(p) {
    if (!this.solver)
      return;
    this.prediction = null;
    this.solver.applyDamage(p.node, CONFIG.tools.hammerDamage);
    const { x, y, z } = p.point, glass = this.layout.matOf[p.node] === MAT.GLASS || this.layout.matOf[p.node] === MAT.PANEL;
    this.env.fx.dust.emit(x, y, z, Math.round(7 * this.dustScale), { speed: 1.4, size: 1, life: 2.6, spread: 0.2 });
    this.env.fx.bits.emit(x, y, z, Math.round(5 * this.dustScale), 4, 0.1, glass);
    this.env.hooks.onImpact(x, y, z, 0.5);
  }
  placeCharge(p, delay) {
    if (this.chargesArmed)
      return "armed";
    if (this.charges.length >= CONFIG.tools.maxCharges)
      return "full";
    const obj = new THREE10.Group;
    const body = new THREE10.Mesh(boxGeo(0.34, 0.2, 0.12, 0.3), new THREE10.MeshStandardMaterial({ color: "#2a373e", roughness: 0.6 }));
    const led = new THREE10.Mesh(new THREE10.SphereGeometry(0.035, 8, 6), new THREE10.MeshBasicMaterial({ color: "#f4c968" }));
    led.position.set(0.11, 0.06, 0.075);
    const stripe = new THREE10.Mesh(boxGeo(0.34, 0.03, 0.125, 0.3), new THREE10.MeshBasicMaterial({ color: "#d9a640" }));
    stripe.position.y = -0.05;
    const key = delay.toFixed(1);
    let lt = this.labelCache.get(key);
    if (!lt) {
      lt = labelTexture(delay === 0 ? "0" : key + "s");
      this.labelCache.set(key, lt);
    }
    const label = new THREE10.Sprite(new THREE10.SpriteMaterial({ map: lt, transparent: true, depthWrite: false, fog: false }));
    label.scale.set(0.5, 0.25, 1);
    label.position.set(0, 0.28, 0.1);
    obj.add(body, led, stripe, label);
    obj.position.copy(p.point).addScaledVector(p.normal, 0.07);
    obj.quaternion.setFromUnitVectors(new THREE10.Vector3(0, 0, 1), p.normal);
    this.root.add(obj);
    this.prediction = null;
    this.charges.push({ id: ++this.serial, node: p.node, normal: p.normal.clone(), label, pos: p.point.clone(), delay, fireAt: 0, fired: false, obj, led });
    return "ok";
  }
  get chargeCount() {
    return this.charges.length;
  }
  get armed() {
    return this.chargesArmed;
  }
  get pendingCharges() {
    return this.charges.filter((c) => !c.fired).length;
  }
  chargeList() {
    return this.charges.map((c) => ({
      id: c.id,
      node: c.node,
      floor: this.graph.story[c.node] + 1,
      x: c.pos.x,
      y: c.pos.y,
      z: c.pos.z,
      normal: { x: c.normal.x, y: c.normal.y, z: c.normal.z },
      delay: c.delay,
      remaining: c.fired ? 0 : this.chargesArmed ? Math.max(0, c.fireAt - this.simTime) : c.delay,
      fired: c.fired
    }));
  }
  editCharge(id, delay) {
    if (this.chargesArmed)
      return false;
    const index = this.charges.findIndex((c) => c.id === id);
    if (index < 0)
      return false;
    const c = this.charges[index];
    this.prediction = null;
    if (delay === null) {
      this.root.remove(c.obj);
      disposeTree(c.obj);
      this.charges.splice(index, 1);
    } else {
      if (!Number.isFinite(delay) || delay < 0 || delay > 30)
        return false;
      c.delay = delay;
      const key = delay.toFixed(1);
      let tex = this.labelCache.get(key);
      if (!tex) {
        tex = labelTexture(delay === 0 ? "0" : key + "s");
        this.labelCache.set(key, tex);
      }
      c.label.material.map = tex;
    }
    return true;
  }
  preview() {
    return this.prediction ??= previewBlasts(this.layout, this.graph, this.cfgSolver, this.charges.filter((c) => !c.fired).map((c) => ({ x: c.pos.x, y: c.pos.y, z: c.pos.z, delay: c.delay })));
  }
  get resonanceLeft() {
    return this.resonance ? Math.max(0, this.resonance.end - this.simTime) : 0;
  }
  get cooldownLeft() {
    return Math.max(0, this.cooldownEnds - this.simTime);
  }
  resonate(p) {
    if (!this.solver || this.cooldownLeft > 0 || this.graph.state[p.node] > 1 /* Overloaded */)
      return false;
    this.resonance = { point: p.point.clone(), start: this.simTime, end: this.simTime + 3, pulse: 0 };
    this.cooldownEnds = this.simTime + 12;
    return true;
  }
  stopResonance() {
    this.resonance = null;
  }
  pull(p, origin) {
    if (!this.solver || p.dist > 30 || this.graph.state[p.node] > 1 /* Overloaded */)
      return false;
    if (this.pullNode < 0) {
      this.pullStart = this.simTime;
      this.pullNode = p.node;
      this.pullAnchor.copy(p.point);
      this.pullNormal.copy(p.normal);
    }
    this.pullOrigin.copy(origin);
    this.pullEnd = this.simTime + 0.15;
    if (!this.pullLine) {
      const geo = new THREE10.CylinderGeometry(0.018, 0.018, 1, 6);
      const mat = new THREE10.MeshStandardMaterial({ color: "#d49b45", metalness: 0.46, roughness: 0.4 });
      this.pullLine = new THREE10.Mesh(geo, mat);
      this.root.add(this.pullLine);
      this.owned.push(geo, mat);
    }
    const line = this.pullLine;
    line.visible = true;
    this.v3.copy(origin);
    this.v3.y -= 0.35;
    line.position.copy(this.v3).lerp(this.pullAnchor, 0.5);
    this.v3.sub(this.pullAnchor);
    line.scale.y = this.v3.length();
    line.quaternion.setFromUnitVectors(this.v3b.set(0, 1, 0), this.v3.normalize());
    return true;
  }
  tickTools(dt) {
    const sv = this.solver, g = this.graph;
    if (this.resonance) {
      const r = this.resonance, { x, y, z } = r.point;
      if (this.simTime >= r.end)
        this.stopResonance();
      else if (this.simTime >= r.start + r.pulse * 0.2 - 0.000001) {
        const radius = 1.1 + 4.9 * Math.min(1, r.pulse / 8);
        r.pulse++;
        for (const st of g.stories) {
          if (st.detached || st.y0 > y + radius || st.y1 < y - radius)
            continue;
          for (const ids of [st.supports, st.carried])
            for (const i of ids) {
              if (g.state[i] > 1 /* Overloaded */)
                continue;
              const dx = Math.max(0, Math.abs(g.pos[3 * i] - x) - g.half[i * 3]);
              const dy = Math.max(0, Math.abs(g.pos[3 * i + 1] - y) - g.half[i * 3 + 1]);
              const dz = Math.max(0, Math.abs(g.pos[3 * i + 2] - z) - g.half[i * 3 + 2]);
              const d = Math.hypot(dx, dy, dz);
              if (d <= radius)
                sv.applyDamage(i, (0.35 + 0.65 * (1 - d / radius)) * 440);
            }
        }
        this.prediction = null;
        this.env.fx.dust.emitRing(x, y, z, radius * 0.54, Math.max(5, Math.round(12 * this.dustScale)), 3, 0.8, 1);
        this.env.hooks.onImpact(x, y, z, 0.12 + 0.1 * r.pulse / 15);
      }
    }
    if (this.pullNode >= 0) {
      const i = this.pullNode, from = this.pullOrigin, at = this.pullAnchor;
      if (this.simTime > this.pullEnd || g.state[i] > 1 /* Overloaded */ || from.distanceTo(at) > 30.2) {
        this.pullNode = -1;
        if (this.pullLine)
          this.pullLine.visible = false;
        sv.setPull(-1, 0, 0, 0);
      } else {
        const u = Math.min(1, (this.simTime - this.pullStart) * 1.6);
        const d = Math.max(0.2, from.distanceTo(at));
        const traction = 25000 * u;
        sv.setPull(g.story[i], (from.x - at.x) * traction / d, (from.z - at.z) * traction / d, at.y);
        const shear = 1 - Math.abs(this.pullNormal.dot(this.v3.copy(from).sub(at).normalize()));
        sv.applyDamage(i, dt * u * (510 + shear * 430));
        this.prediction = null;
      }
    }
  }
  detonate() {
    if (this.chargesArmed)
      return -1;
    const live = this.charges.filter((c) => !c.fired);
    if (live.length === 0)
      return 0;
    this.chargesArmed = true;
    this.prediction = null;
    for (const c of live)
      c.fireAt = this.simTime + c.delay;
    return live.length;
  }
  chargePoint(c) {
    const chunk = this.bridge?.getChunk(this.graph.block[c.node]);
    if (!chunk)
      return c.pos;
    const p = chunk.body.translation(), q = chunk.body.rotation();
    return this.v3.set(c.pos.x - chunk.com0.x, c.pos.y - chunk.com0.y, c.pos.z - chunk.com0.z).applyQuaternion(this.q.set(q.x, q.y, q.z, q.w)).add(this.v3b.set(p.x, p.y, p.z));
  }
  tickCharges() {
    if (!this.chargesArmed || !this.solver)
      return;
    const T = CONFIG.tools, fx = this.env.fx;
    for (const c of this.charges) {
      if (c.fired || this.simTime < c.fireAt)
        continue;
      c.fired = true;
      c.obj.visible = false;
      const { x, y, z } = this.chargePoint(c);
      this.solver.applyBlast(x, y, z, T.chargeRadius, T.chargeEnergy);
      const s = this.dustScale;
      fx.flash.fire(x, y, z, 7);
      fx.dust.emit(x, y, z, Math.round(46 * s), { speed: 5.5, up: 0.4, size: 2.8, growth: 1.8, life: 5.5, spread: 0.8 });
      fx.bits.emit(x, y, z, Math.round(16 * s), 9, 0.2);
      this.env.hooks.onBlast(x, y, z, this);
      this.lastEventTime = this.simTime;
    }
    if (this.charges.every((c) => c.fired)) {
      this.chargesArmed = false;
      for (const c of this.charges) {
        this.root.remove(c.obj);
        disposeTree(c.obj);
      }
      this.charges = [];
    }
  }
  preStep(dt) {
    this.simTime += dt;
    if (this.mode !== "active" || !this.solver) {
      this.times.solver = 0;
      return this.times;
    }
    this.tickCharges();
    this.tickTools(dt);
    const t0 = performance.now();
    this.solver.update(dt);
    for (const ev of this.solver.drain())
      this.handleEvent(ev);
    this.times.solver = performance.now() - t0;
    return this.times;
  }
  stepElevator(dt, px, py, pz) {
    if (this.mode === "ruin")
      return;
    const E = this.layout.elevator;
    const blocked = Math.abs(px - E.cx) < 0.8 && Math.abs(pz - E.frontZ) < 0.63 && Math.abs(py - this.elevator.y) < 1.3;
    const pv = this.elevator.v, wasOk = this.elevator.status === "ok";
    this.elevator.update(dt, this.health, blocked);
    if (wasOk && this.elevator.status === "jammed" && Math.abs(pv) > 0.4)
      this.pendingDvY = -pv;
  }
  cabinPoseNow() {
    const c = this.bridge?.getChunk(this.cabinChunk);
    if (!c)
      return false;
    const E = this.layout.elevator, p = c.body.translation(), r = c.body.rotation();
    this.poseQ.set(r.x, r.y, r.z, r.w);
    this.poseP.set(E.cx - c.com0.x, this.cabinY0 - c.com0.y, E.cz - c.com0.z).applyQuaternion(this.poseQ).add(this.v3b.set(p.x, p.y, p.z));
    return true;
  }
  playerInCabin(px, py, pz) {
    const el = this.elevator, E = this.layout.elevator, C = CONFIG.elevator;
    let lx, ly, lz;
    if (el.status === "detached") {
      if (!this.cabinPoseNow())
        return false;
      const r = qRot2(qInv({ x: this.poseQ.x, y: this.poseQ.y, z: this.poseQ.z, w: this.poseQ.w }), [px - this.poseP.x, py - this.poseP.y, pz - this.poseP.z]);
      lx = r[0];
      ly = r[1];
      lz = r[2];
    } else {
      lx = px - E.cx;
      ly = py - el.y;
      lz = pz - E.cz;
    }
    return Math.abs(lx) <= C.cabinHW + 0.35 && Math.abs(lz) <= C.cabinHD + 0.35 && ly >= -0.8 && ly <= C.cabinH + 0.8;
  }
  cabinAccidentLive(px, py, pz) {
    if (this.mode === "ruin" || this.cabinGone)
      return false;
    const st = this.elevator.status;
    if (st !== "falling" && st !== "detached" && st !== "wrecked" && this.pendingDvY === 0) {
      this.riderSpentStatus = "";
      return false;
    }
    if (!this.playerInCabin(px, py, pz)) {
      this.riderSpentStatus = "";
      return false;
    }
    if (this.riderSpentStatus === st)
      return false;
    return true;
  }
  cabinFrame(dt) {
    const el = this.elevator, E = this.layout.elevator, C = CONFIG.elevator;
    const f = {
      px: E.cx,
      py: el.y,
      pz: E.cz,
      q: { x: 0, y: 0, z: 0, w: 1 },
      ax: 0,
      ay: 0,
      az: 0,
      dvY: this.pendingDvY,
      hw: C.cabinHW,
      hd: C.cabinHD,
      H: C.cabinH,
      status: el.status
    };
    this.pendingDvY = 0;
    if (el.status === "falling") {
      f.ay = CONFIG.sim.gravity;
      this.chunkVelOk = false;
    } else if (el.status === "detached") {
      const c = this.bridge?.getChunk(this.cabinChunk);
      if (!c || !this.cabinPoseNow())
        return null;
      f.px = this.poseP.x;
      f.py = this.poseP.y;
      f.pz = this.poseP.z;
      f.q = { x: this.poseQ.x, y: this.poseQ.y, z: this.poseQ.z, w: this.poseQ.w };
      const v = c.body.linvel();
      if (this.chunkVelOk && dt > 0.0001) {
        const k = 1 / dt;
        let ax = (v.x - this.prevChunkVel.x) * k, ay = (v.y - this.prevChunkVel.y) * k, az = (v.z - this.prevChunkVel.z) * k;
        const m = Math.hypot(ax, ay, az), cap = 80;
        if (m > cap) {
          const s = cap / m;
          ax *= s;
          ay *= s;
          az *= s;
        }
        f.ax = ax;
        f.ay = ay;
        f.az = az;
      }
      this.prevChunkVel.set(v.x, v.y, v.z);
      this.chunkVelOk = true;
    } else
      this.chunkVelOk = false;
    return f;
  }
  endRiderSession() {
    this.riderSpentStatus = this.elevator.status;
  }
  handleEvent(ev) {
    if (!this.bridge)
      return;
    if (ev.t === "gone") {
      this.goneCause = ev.cause;
      this.bridge.onSolverEvent(ev);
      this.goneCause = "debris";
      this.afterGone(ev.node);
      this.lastEventTime = this.simTime;
    } else if (ev.t === "fail") {
      this.failed = true;
      this.bridge.onSolverEvent(ev);
      this.env.hooks.onFail(ev, this);
      this.lastEventTime = this.simTime;
    }
  }
  afterGone(node) {
    const g = this.graph, s = this.solver;
    const fl = this.facadeByColumn.get(node);
    if (fl)
      for (const f of fl) {
        if (g.state[f.node] > 1 /* Overloaded */)
          continue;
        if (g.state[f.colA] >= 2 /* Detached */ && g.state[f.colB] >= 2 /* Detached */)
          s.destroyNode(f.node, "damage");
      }
    const ls = this.lightsBySlab.get(node);
    if (ls) {
      for (const l of ls)
        if (g.state[l] <= 1 /* Overloaded */)
          s.destroyNode(l, "damage");
    }
  }
  onChunk(c, parent) {
    const el = this.elevator, E = this.layout.elevator;
    if (el.status === "wrecked")
      return;
    if (parent === null) {
      if (el.status === "detached")
        return;
      const st = Math.max(0, Math.min(E.floors - 1, Math.floor((el.y + 1) / this.layout.storyH)));
      if (c.nodes.includes(E.anchor[st])) {
        this.cabinChunk = c.id;
        this.cabinY0 = el.y;
        this.cabinAnchor = E.anchor[st];
        el.setStatus("detached");
        this.env.hooks.onCabinDetached();
      }
    } else if (this.cabinChunk === parent.id && c.nodes.includes(this.cabinAnchor))
      this.cabinChunk = c.id;
  }
  writeChunk(c, pos, rot) {
    const g = this.graph;
    this.q.set(rot.x, rot.y, rot.z, rot.w);
    for (const i of c.nodes) {
      if (this.hidden[i])
        continue;
      this.v3.set(g.pos[3 * i] - c.com0.x, g.pos[3 * i + 1] - c.com0.y, g.pos[3 * i + 2] - c.com0.z).applyQuaternion(this.q).add(this.v3b.set(pos.x, pos.y, pos.z));
      const gi = this.nodeGroup[i];
      this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], this.m4.compose(this.v3, this.q, ONE));
      this.dirty[gi] = 1;
    }
  }
  syncVisuals(dt) {
    this.time += dt;
    const g = this.graph;
    let awake = 0;
    if (this.bridge) {
      this.bridge.forEachChunk((c, pos, rot, sleeping) => {
        if (sleeping) {
          if (this.sleepDone.has(c.id))
            return;
          this.sleepDone.add(c.id);
        } else {
          this.sleepDone.delete(c.id);
          awake++;
        }
        this.writeChunk(c, pos, rot);
        if (!sleeping)
          this.detectImpact(c, pos, rot);
      });
    }
    this.awake = awake;
    this.trickleT -= dt;
    const emit = this.trickleT <= 0;
    if (emit)
      this.trickleT = 0.14;
    const now = this.shakeTmp;
    now.clear();
    if (this.mode === "active")
      for (const i of this.columns) {
        if (g.state[i] !== 1 /* Overloaded */ || g.block[i] >= 0 || this.hidden[i])
          continue;
        now.add(i);
        const a = 0.006 + 0.02 * g.overload[i], gi = this.nodeGroup[i];
        this.v3.set(g.pos[3 * i] + (Math.random() - 0.5) * a, g.pos[3 * i + 1], g.pos[3 * i + 2] + (Math.random() - 0.5) * a);
        this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], this.m4.compose(this.v3, IDQ, ONE));
        this.dirty[gi] = 1;
        if (emit) {
          const hy = g.half[3 * i + 1];
          this.env.fx.dust.emit(g.pos[3 * i], g.pos[3 * i + 1] + (Math.random() < 0.5 ? hy : -hy), g.pos[3 * i + 2], Math.max(1, Math.round(2 * this.dustScale)), { speed: 0.7, size: 0.9, life: 2.4, spread: 0.5 });
        }
      }
    for (const i of this.shaking)
      if (!now.has(i) && !this.hidden[i] && g.block[i] < 0 && g.state[i] <= 1 /* Overloaded */) {
        const gi = this.nodeGroup[i];
        this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], this.m4.makeTranslation(g.pos[3 * i], g.pos[3 * i + 1], g.pos[3 * i + 2]));
        this.dirty[gi] = 1;
      }
    this.shakeTmp = this.shaking;
    this.shaking = now;
    const blink = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.time * (this.chargesArmed ? 14 : 2.4)));
    for (const c of this.charges) {
      c.led.material.color.set("#f4c968").multiplyScalar(blink);
      if (g.block[c.node] >= 0) {
        const point = this.chargePoint(c), normal = this.v3b.copy(c.normal).applyQuaternion(this.q);
        c.obj.position.copy(point).addScaledVector(normal, 0.07);
        c.obj.quaternion.setFromUnitVectors(this.v3.set(0, 0, 1), normal);
      }
    }
    this.colorT -= dt;
    if (this.colorT <= 0) {
      if (this.mode === "active" || this.xray)
        this.updateColors(false);
      this.colorT = this.xray ? 0.05 : 0.083;
    }
    this.aliveT -= dt;
    if (this.aliveT <= 0) {
      this.aliveT = 0.25;
      this.refreshAlive();
    }
    let pose = null;
    if (this.elevator.status === "detached") {
      if (this.cabinPoseNow())
        pose = this.pose;
      else if (!this.cabinGone && this.mode === "active") {
        this.cabinGone = true;
        this.view.hideCabin();
      }
    }
    if (!this.cabinGone)
      this.view.update(this.elevator, pose, dt);
    for (let gi = 0;gi < this.groups.length; gi++)
      if (this.dirty[gi])
        this.groups[gi].mesh.instanceMatrix.needsUpdate = true;
    this.dirty.fill(0);
  }
  refreshAlive() {
    const E = this.layout.elevator, g = this.graph;
    for (let f = 0;f < E.floors; f++) {
      const a = E.anchor[f];
      this.floorAlive[f] = g.state[a + 3] <= 1 /* Overloaded */ && g.state[a + 4] <= 1 /* Overloaded */ && g.state[a] <= 1 /* Overloaded */;
    }
    this.view.setFloorAlive(this.floorAlive);
  }
  dissolveNode(i, point) {
    if (this.hidden[i])
      return;
    this.hidden[i] = 1;
    this.prediction = null;
    if (this.targetMark && i === this.focusNode)
      this.targetMark.visible = false;
    const gi = this.nodeGroup[i];
    this.groups[gi].mesh.setMatrixAt(this.nodeSlot[i], ZERO_M);
    this.dirty[gi] = 1;
    const g = this.graph, kind = g.kind[i], mat = this.layout.matOf[i], fx = this.env.fx, s = this.dustScale;
    const x = point?.x ?? g.pos[3 * i], y = point?.y ?? g.pos[3 * i + 1], z = point?.z ?? g.pos[3 * i + 2], big = this.goneCause === "crush" ? 1.5 : 1;
    this.env.hooks.onBreak?.(mat, x, y, z, this);
    if (mat === MAT.GLASS || mat === MAT.PANEL) {
      fx.bits.emit(x, y, z, Math.round(7 * s) + 1, 6, 0.09, true);
      fx.dust.emit(x, y, z, Math.max(1, Math.round(2 * s)), { speed: 1.8, size: 1.3, life: 3 });
      return;
    }
    if (mat === MAT.LIGHT) {
      fx.bits.emit(x, y, z, 1, 3, 0.07);
      return;
    }
    const base = kind === 4 /* Slab */ ? 20 : kind === 0 /* Column */ || kind === 2 /* Core */ ? 16 : 7;
    fx.dust.emit(x, y, z, Math.round(base * big * s), { speed: kind === 4 /* Slab */ ? 3.6 : 2.6, size: kind === 4 /* Slab */ ? 3.2 : 2.2, life: 4.8, spread: 0.9 });
    if (kind !== 5 /* Facade */)
      fx.bits.emit(x, y, z, Math.round(4 * s), 5, 0.16);
  }
  detectImpact(c, pos, rot) {
    const v = c.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
    const prev = this.prevSpeed.get(c.id) ?? sp;
    this.prevSpeed.set(c.id, sp);
    const dv = prev - sp;
    if (dv < 3.5 || c.mass < 6000)
      return;
    const last = this.lastImpact.get(c.id) ?? -9;
    if (this.time - last < 0.25)
      return;
    this.lastImpact.set(c.id, this.time);
    const g = this.graph, i = c.nodes[Math.floor(Math.random() * c.nodes.length)], fx = this.env.fx, S = this.dustScale;
    this.q.set(rot.x, rot.y, rot.z, rot.w);
    this.v3.set(g.pos[3 * i] - c.com0.x, g.pos[3 * i + 1] - c.com0.y, g.pos[3 * i + 2] - c.com0.z).applyQuaternion(this.q);
    const x = pos.x + this.v3.x, y = Math.max(0.3, pos.y + this.v3.y), z = pos.z + this.v3.z;
    const s = Math.min(1, dv / 14) * Math.min(1, Math.pow(c.mass / 200000, 0.25));
    fx.dust.emit(x, y, z, Math.round((8 + 26 * s) * S), { speed: 3 + 5 * s, size: 2.4 + 1.6 * s, life: 5, spread: 1.5 });
    fx.bits.emit(x, y, z, Math.round(6 * s * S) + 1, 4 + 6 * s, 0.16);
    if (CONFIG.look.dustWave && s > 0.55 && y < 6)
      fx.dust.emitRing(x, 0.2, z, 2 + 6 * s, Math.round((14 + 30 * s) * S), 40 + 30 * s, 5 + 3 * s, 8);
    this.env.hooks.onImpact(x, y, z, s);
    this.lastEventTime = this.simTime;
    if (this.prevSpeed.size > 1500) {
      this.prevSpeed.clear();
      this.lastImpact.clear();
    }
  }
  nodeColor(i, out) {
    const g = this.graph, t = this.tint[i];
    if (this.xray && (g.kind[i] === 0 /* Column */ || g.kind[i] === 2 /* Core */)) {
      if (g.state[i] > 1 /* Overloaded */) {
        out.setRGB(0.16, 0.2, 0.24);
        return;
      }
      utilColor(g.load[i] / Math.max(1, g.cap0[i] * (1 - this.dmgLoss * g.damage(i))), out);
      if (g.state[i] === 1 /* Overloaded */)
        out.multiplyScalar(1.2 + 0.3 * Math.sin(this.time * 12));
      return;
    }
    const d = g.damage(i), k = t * (1 - 0.62 * d);
    out.setRGB(k * (1 + 0.04 * d), k * (1 - 0.03 * d), k * (1 - 0.1 * d));
    if (g.state[i] === 1 /* Overloaded */) {
      const p = 0.5 + 0.5 * Math.sin(this.time * 9);
      out.r *= 1 + 0.35 * p;
      out.g *= 1 + 0.18 * p;
    }
    if (i === this.hover && !this.xray) {
      out.multiplyScalar(1.45);
      out.r += 0.18;
      out.g += 0.12;
    }
  }
  updateColors(all) {
    for (let gi = 0;gi < this.groups.length; gi++) {
      const G = this.groups[gi];
      if (!G.dynColor || this.mode === "ruin" && !all)
        continue;
      if (this.xray && G.kind !== 0 /* Column */ && G.kind !== 2 /* Core */ && !all)
        continue;
      for (let s = 0;s < G.nodes.length; s++) {
        this.nodeColor(G.nodes[s], this.col);
        G.mesh.setColorAt(s, this.col);
      }
      if (G.mesh.instanceColor)
        G.mesh.instanceColor.needsUpdate = true;
    }
  }
  setXray(on) {
    this.xray = on;
    for (const G of this.groups) {
      G.mesh.material = on ? G.xray : G.normal;
      G.mesh.castShadow = !on && G.mat !== MAT.LIGHT && G.mat !== MAT.GLASS && G.mat !== MAT.PANEL;
    }
    this.updateColors(true);
  }
  inFootprint(x, z, m) {
    const f = this.layout.footprint;
    return x >= f.minX - m && x <= f.maxX + m && z >= f.minZ - m && z <= f.maxZ + m;
  }
  groundY(x, z, feetY) {
    if (this.mode === "ruin" || !this.inFootprint(x, z, 0))
      return -Infinity;
    const L = this.layout, g = this.graph, step = CONFIG.player.step;
    for (let k = L.stories;k >= 1; k--) {
      const y = k * L.storyH;
      if (y > feetY + step)
        continue;
      for (const id of L.slabsByStory[k - 1]) {
        if (g.state[id] > 1 /* Overloaded */)
          continue;
        if (Math.abs(x - g.pos[3 * id]) <= g.half[3 * id] && Math.abs(z - g.pos[3 * id + 2]) <= g.half[3 * id + 2])
          return y;
      }
    }
    return -Infinity;
  }
  walls(x, z, feetY, out) {
    if (this.mode === "ruin" || !this.inFootprint(x, z, 1.2))
      return;
    const L = this.layout, g = this.graph, s = Math.max(0, Math.min(L.stories - 1, Math.round(feetY / L.storyH)));
    for (const b of L.blockersByStory[s])
      for (const n of b.nodes)
        if (g.state[n] <= 1 /* Overloaded */) {
          out.push(b);
          break;
        }
    this.elevatorWalls(s, out);
  }
  elevatorWalls(s, out) {
    const el = this.elevator, E = this.layout.elevator, C = CONFIG.elevator, dw = C.doorW / 2;
    const intact = el.status === "ok" || el.status === "jammed";
    const atFloor = intact && Math.abs(el.y - E.floorY[s]) < 0.06;
    const o = atFloor ? dw * el.door : 0;
    const leaves = (zc) => {
      if (o < dw - 0.01) {
        out.push({ minX: E.cx - dw, maxX: E.cx - o, minZ: zc - 0.05, maxZ: zc + 0.05 });
        out.push({ minX: E.cx + o, maxX: E.cx + dw, minZ: zc - 0.05, maxZ: zc + 0.05 });
      }
    };
    if (this.floorAlive[s])
      leaves(E.frontZ);
    if (intact && (this.riding || atFloor)) {
      const { cabinHW: hw, cabinHD: hd } = C;
      out.push({ minX: E.cx - hw - 0.04, maxX: E.cx - hw + 0.04, minZ: E.cz - hd, maxZ: E.cz + hd });
      out.push({ minX: E.cx + hw - 0.04, maxX: E.cx + hw + 0.04, minZ: E.cz - hd, maxZ: E.cz + hd });
      out.push({ minX: E.cx - hw, maxX: E.cx + hw, minZ: E.cz - hd - 0.04, maxZ: E.cz - hd + 0.04 });
      leaves(E.cz + hd);
    }
  }
  rideY(x, z, feetY) {
    const el = this.elevator, E = this.layout.elevator, C = CONFIG.elevator;
    const intact = el.status === "ok" || el.status === "jammed";
    if (this.mode !== "ruin" && intact && Math.abs(x - E.cx) < C.cabinHW - 0.02 && Math.abs(z - E.cz) < C.cabinHD - 0.02 && Math.abs(feetY - el.y) < 0.5) {
      this.riding = true;
      return el.y;
    }
    this.riding = false;
    return null;
  }
  playerFloor(y) {
    return Math.max(0, Math.min(this.layout.stories - 1, Math.round(y / this.layout.storyH)));
  }
  nearHallPanel(px, py, pz) {
    if (this.mode === "ruin")
      return -1;
    const E = this.layout.elevator, f = this.playerFloor(py);
    if (Math.abs(py - E.floorY[f]) > 0.7 || !this.floorAlive[f])
      return -1;
    const dx = px - E.panel.x, dz = pz - E.panel.z;
    return dx * dx + dz * dz <= 2.4 * 2.4 ? f : -1;
  }
  get panelPos() {
    const E = this.layout.elevator;
    return { x: E.panel.x, y: E.floorY[0] + 1.2, z: E.panel.z };
  }
  get isRiding() {
    return this.riding;
  }
  contains(x, z, m = 0) {
    return this.inFootprint(x, z, m);
  }
  isSafe(x, z) {
    return !this.inFootprint(x, z, CONFIG.tools.safeMargin);
  }
  isActive() {
    return this.awake > 0 || this.chargesArmed || !!this.solver?.pending || !!this.resonance || this.pullNode >= 0 || this.simTime - this.lastEventTime < 0.6;
  }
  stats() {
    return { bodies: this.bridge?.activeBodies ?? 0, awake: this.awake, charges: this.charges.length };
  }
  dispose() {
    if (this.bridge) {
      this.env.physics.detach(this.bridge);
      this.bridge.dispose();
      this.bridge = null;
    }
    this.env.scene.remove(this.root);
    for (const G of this.groups)
      G.mesh.dispose();
    for (const c of this.charges)
      disposeTree(c.obj);
    this.view.dispose();
    this.owned.forEach((d) => d.dispose());
    this.labelCache.forEach((t) => t.dispose());
  }
}

// src-snap/world/fittings.ts
import * as THREE11 from "three";

// src-snap/tank-chain.ts
class TankChain {
  fuses = new Map;
  step(dt, tanks, g, solver, emit) {
    for (const id of tanks) {
      if (!this.fuses.has(id) && g.state[id] === 3 /* Gone */ && g.hp[id] <= 0)
        this.fuses.set(id, 0.31);
    }
    for (const [id, t] of this.fuses) {
      if (t === -1)
        continue;
      if (t > dt) {
        this.fuses.set(id, t - dt);
        continue;
      }
      this.fuses.set(id, -1);
      const x = g.pos[id * 3], y = g.pos[id * 3 + 1], z = g.pos[id * 3 + 2];
      solver.applyBlast(x, y, z, 11.5, 19800);
      emit(x, y, z);
    }
  }
}

// src-snap/world/fittings.ts
class Fittings {
  b;
  escalators = [];
  chain = new TankChain;
  signs;
  positions;
  tex;
  mat;
  v = new THREE11.Vector3;
  q = new THREE11.Quaternion;
  prev;
  constructor(b, mats) {
    this.b = b;
    for (const { spec, anchor } of b.layout.escalators) {
      const esc = new Escalator(spec), view = new EscalatorView(esc, mats);
      this.escalators.push({ esc, view, anchor, rails: esc.rails(), owner: b });
      b.root.add(view.group);
    }
    const signs = b.layout.signs;
    const canvas = document.createElement("canvas"), width = 512, height = 128, cols = 2;
    const rows = Math.ceil(signs.length / cols);
    canvas.width = cols * width;
    canvas.height = rows * height;
    const ctx = canvas.getContext("2d");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const geo = new THREE11.BufferGeometry, indices = [], uv = [], normal = [];
    this.prev = new Uint8Array(signs.length).fill(255);
    signs.forEach((s, i) => {
      const c = i % cols, r = Math.floor(i / cols), x = width * c, y = height * r;
      const hazard = s.bottom.startsWith("F U E L"), letter = s.top === "记得回家";
      ctx.fillStyle = hazard ? "#ba5025" : letter ? "#cfb082" : "#0d262f";
      ctx.fillRect(x, y, width, height);
      ctx.fillStyle = letter ? "#563b23" : "#eec379";
      ctx.fillRect(x + 10, y + 9, width - 20, 4);
      ctx.font = "bold 50px sans-serif";
      ctx.fillStyle = letter ? "#211f1b" : "#f5f3e6";
      ctx.fillText(s.top, x + width / 2, y + 55, width - 44);
      ctx.font = "bold 21px sans-serif";
      ctx.fillStyle = letter ? "#563b23" : "#ffcf82";
      ctx.fillText(s.bottom, x + width / 2, y + 101, width - 46);
      for (let j = 0;j < 4; j++) {
        uv.push((c + (j & 1 ? 0.995 : 0.005)) / cols, 1 - (r + (j > 1 ? 0.01 : 0.99)) / rows);
        normal.push(Math.sin(s.angle), 0, Math.cos(s.angle));
      }
      const a = i * 4;
      indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    });
    this.positions = new THREE11.BufferAttribute(new Float32Array(12 * signs.length), 3).setUsage(THREE11.DynamicDrawUsage);
    geo.setAttribute("position", this.positions);
    geo.setAttribute("uv", new THREE11.BufferAttribute(new Float32Array(uv), 2));
    geo.setAttribute("normal", new THREE11.BufferAttribute(new Float32Array(normal), 3));
    geo.setIndex(indices);
    this.tex = new THREE11.CanvasTexture(canvas);
    this.tex.colorSpace = THREE11.SRGBColorSpace;
    this.mat = new THREE11.MeshBasicMaterial({ map: this.tex });
    this.signs = new THREE11.Mesh(geo, this.mat);
    this.signs.frustumCulled = false;
    b.root.add(this.signs);
    this.sync();
  }
  offset(node) {
    const chunk = this.b.bridge?.getChunk(this.b.graph.block[node]);
    if (!chunk)
      return null;
    const p = chunk.body.translation(), r = chunk.body.rotation();
    this.q.set(r.x, r.y, r.z, r.w);
    this.v.set(-chunk.com0.x, -chunk.com0.y, -chunk.com0.z).applyQuaternion(this.q);
    return this.v.set(this.v.x + p.x, this.v.y + p.y, this.v.z + p.z);
  }
  point = new THREE11.Vector3;
  sync() {
    const { layout, graph } = this.b;
    for (const { anchor, view } of this.escalators) {
      const state = graph.state[anchor];
      if (state <= 1 /* Overloaded */) {
        view.group.visible = true;
        view.group.position.set(0, 0, 0);
        view.group.quaternion.identity();
        view.update();
      } else {
        const p = state === 2 /* Detached */ && this.offset(anchor);
        view.group.visible = !!p;
        if (p) {
          view.group.position.copy(p);
          view.group.quaternion.copy(this.q);
        }
      }
    }
    let dirty = false;
    for (let i = 0;i < layout.signs.length; i++) {
      const s = layout.signs[i], state = graph.state[s.anchor];
      if (this.prev[i] === state && state !== 2 /* Detached */)
        continue;
      this.prev[i] = state;
      const p = state === 2 /* Detached */ && this.offset(s.anchor);
      for (let j = 0;j < 4; j++) {
        const dx = ((j & 1) - 0.5) * s.width;
        const v = this.point.set(s.x + dx * Math.cos(s.angle), s.y + (j > 1 ? 0.5 : -0.5) * s.height, s.z - dx * Math.sin(s.angle));
        if (p)
          v.applyQuaternion(this.q).add(p);
        else if (state > 1 /* Overloaded */)
          v.set(0, 0, 0);
        this.positions.setXYZ(4 * i + j, v.x, v.y, v.z);
      }
      dirty = true;
    }
    if (dirty)
      this.positions.needsUpdate = true;
  }
  dispose() {
    this.tex.dispose();
    this.mat.dispose();
    this.signs.geometry.dispose();
    this.b.root.remove(this.signs);
    for (const { view } of this.escalators) {
      this.b.root.remove(view.group);
      view.dispose();
    }
  }
}

// src-snap/world/activation.ts
class Activation {
  env;
  scenery;
  buildings = new Map;
  fittings = new Map;
  lots;
  residents = [];
  pristine = new WeakMap;
  xray = false;
  constructor(env, plan, scenery) {
    this.env = env;
    this.scenery = scenery;
    this.lots = plan.lots.filter((l) => l.archetype);
  }
  update(px, pz, force = false) {
    const L = CONFIG.world.lod;
    for (const l of this.lots) {
      if (!this.buildings.has(l.id) && Math.hypot(l.x - px, l.z - pz) < L.detailIn) {
        this.materialize(l);
        if (!force)
          return;
      }
    }
    for (const b of this.residents) {
      const { x, z, id } = b.lot;
      if (Math.hypot(x - px, z - pz) < L.detailOut || b.chargeCount || b.failed || b.isActive() || b.isRiding)
        continue;
      if (b.elevator.status !== "ok" || b.elevator.anyPending() || b.elevator.y !== 0 || b.elevator.door > 0)
        continue;
      if (this.residents.some((v) => v !== b && Math.hypot(v.lot.x - x, v.lot.z - z) < 65 && (v.chargeCount || v.failed || v.isActive() || Math.hypot(v.lot.x - px, v.lot.z - pz) < L.detailOut)))
        continue;
      const hp = this.pristine.get(b);
      if (!hp)
        continue;
      if (!b.graph.hp.every((h, i) => h === hp[i])) {
        this.pristine.delete(b);
        continue;
      }
      this.remove(b);
      this.residents = [...this.buildings.values()];
      this.scenery.setLotVisible(id, true);
      if (!force)
        return;
    }
  }
  materialize(l) {
    const b = new Building(this.env, { id: l.id, x: l.x, z: l.z, archetype: l.archetype, name: l.name });
    b.activate();
    this.fittings.set(b, new Fittings(b, this.env.mats));
    if (this.xray)
      b.setXray(true);
    this.buildings.set(l.id, b);
    this.residents = [...this.buildings.values()];
    this.pristine.set(b, b.graph.hp.slice());
    this.scenery.setLotVisible(l.id, false);
  }
  setXray(on) {
    this.xray = on;
    for (const b of this.residents)
      b.setXray(on);
  }
  reset(id) {
    const l = this.lotOf(id);
    if (!l)
      return;
    const b = this.buildings.get(id);
    if (b)
      this.remove(b);
    this.materialize(l);
  }
  remove(b) {
    this.fittings.get(b)?.dispose();
    this.fittings.delete(b);
    b.dispose();
    this.buildings.delete(b.lot.id);
  }
  all() {
    return this.residents;
  }
  lotOf(id) {
    return this.lots.find((l) => l.id === id);
  }
  dispose() {
    for (const b of this.residents)
      this.remove(b);
    this.residents = [];
  }
}

// src-snap/world/cityplan.ts
function rng2(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
var ZONES = {
  "0,0": "oldtown",
  "-1,0": "oldtown",
  "1,0": "plaza",
  "2,0": "residential",
  "-2,0": "residential",
  "0,-1": "cbd",
  "-1,-1": "cbd",
  "1,-1": "cbd",
  "2,-1": "mall",
  "-2,-1": "residential",
  "0,-2": "cbd",
  "-1,-2": "cbd",
  "1,-2": "cbd",
  "2,-2": "residential",
  "-2,-2": "residential",
  "0,-3": "cbd",
  "-1,-3": "cbd",
  "1,-3": "cbd",
  "2,-3": "park",
  "-2,-3": "park",
  "0,1": "park",
  "-1,1": "park",
  "1,1": "port",
  "2,1": "port",
  "-2,1": "port"
};
function buildCityPlan() {
  const G = CONFIG.world.grid, A = CONFIG.archetypes;
  const lots = [], blocks = [];
  const roads = [];
  let n = 0;
  const add = (l) => lots.push({ id: `L${n++}`, ...l });
  const landmark = (archetype, zone, x, z, seed) => {
    const b = { ...CONFIG.building, ...A[archetype] };
    add({
      zone,
      x,
      z,
      w: (b.nx - 1) * b.bay + b.colSize,
      d: (b.nz - 1) * b.bay + b.colSize,
      floors: b.stories,
      storyH: b.storyH,
      style: b.style === "curtain" ? "glass" : "brick",
      seed,
      archetype,
      name: b.name
    });
  };
  for (let ix = -2;ix <= 2; ix++)
    for (let iz = -3;iz <= 1; iz++) {
      const zone = ZONES[`${ix},${iz}`] ?? "park";
      const cx = ix * G.pitch, cz = iz * G.pitch;
      blocks.push({ ix, iz, x: cx, z: cz, zone });
      const r = rng2(CONFIG.world.seed + ix * 97 + iz * 211);
      const H = G.blockHalf - 4;
      if (ix === 0 && iz === 0) {
        landmark("oldtown8", zone, 0, 0, 1);
        landmark("oldtown5", zone, -32, 0, 7);
        for (const [dx, dz, w, d] of [[-34, -26, 22, 20], [34, -26, 22, 20], [-34, 28, 22, 18], [34, 28, 22, 18]])
          add({ zone, x: dx, z: dz, w, d, floors: 3 + Math.floor(r() * 3), storyH: 3.4, style: "brick", seed: Math.floor(r() * 1e6), archetype: null, name: "老城临街楼" });
        continue;
      }
      if ((ix === 0 || ix === 1) && iz === -1) {
        landmark(ix === 0 ? "tower14" : "tower24", zone, cx, cz, 2 + ix);
        for (const [dx, dz] of [[-32, -28], [32, -28], [-32, 28], [32, 28]])
          add({ zone, x: cx + dx, z: cz + dz, w: 20, d: 18, floors: 6 + Math.floor(r() * 6), storyH: 3.8, style: "glass", seed: Math.floor(r() * 1e6), archetype: null, name: "写字楼" });
        continue;
      }
      switch (zone) {
        case "cbd": {
          const core = 1 - (Math.abs(ix) * 0.35 + Math.abs(iz + 2) * 0.25);
          for (const [dx, dz] of [[-26, -26], [26, -26], [-26, 26], [26, 26]]) {
            const fl = Math.round(16 + 34 * core * r() + 8 * r());
            add({ zone, x: cx + dx, z: cz + dz, w: 30 + r() * 8, d: 30 + r() * 8, floors: fl, storyH: 3.9, style: "glass", seed: Math.floor(r() * 1e6), archetype: null, name: `写字楼 ${fl}F` });
          }
          break;
        }
        case "mall":
          landmark("mall5", zone, cx, cz, 5);
          break;
        case "residential":
          for (const [dx, dz] of [[-24, -22], [24, -22], [-24, 24], [24, 24]])
            add({ zone, x: cx + dx, z: cz + dz, w: 16 + r() * 8, d: 22 + r() * 10, floors: 10 + Math.floor(r() * 10), storyH: 3, style: "resi", seed: Math.floor(r() * 1e6), archetype: null, name: "住宅楼" });
          break;
        case "port":
          if (ix === 1)
            landmark("dock2", zone, cx, cz - 20, 9);
          else
            add({ zone, x: cx - 18, z: cz - 20, w: 50, d: 26, floors: 2, storyH: 7, style: "concrete", seed: Math.floor(r() * 1e6), archetype: null, name: "仓库" });
          break;
        case "plaza":
        case "park":
        case "oldtown":
        default:
          if (zone === "oldtown")
            for (const [dx, dz] of [[-24, -24], [24, -24], [-24, 24], [24, 24]])
              add({ zone, x: cx + dx, z: cz + dz, w: 24, d: 20, floors: 3 + Math.floor(r() * 3), storyH: 3.4, style: "brick", seed: Math.floor(r() * 1e6), archetype: null, name: "老城临街楼" });
      }
    }
  const P = CONFIG.world.plateau;
  for (let k = -2.5;k <= 2.5; k++)
    roads.push({ x0: k * G.pitch, z0: P.z0, x1: k * G.pitch, z1: P.z1, horizontal: false });
  for (let k = -3.5;k <= 1.5; k++)
    roads.push({ x0: P.x0, z0: k * G.pitch, x1: P.x1, z1: k * G.pitch, horizontal: true });
  return { lots, blocks, roads, spawn: { ...CONFIG.world.spawn } };
}

// src-snap/world/island.ts
var W = CONFIG.world;
function hash2(ix, iz, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
var sm = (t) => t * t * (3 - 2 * t);
function vnoise(x, z, seed = W.seed) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = sm(x - ix), fz = sm(z - iz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}
function fbm(x, z, oct = 4, seed = W.seed) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0;i < oct; i++) {
    s += vnoise(x * f, z * f, seed + i * 31) * a;
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
}
var smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
var mix = (a, b, t) => a + (b - a) * t;
function plateauMask(x, z) {
  const P = W.plateau;
  const dx = Math.max(P.x0 - x, 0, x - P.x1), dz = Math.max(P.z0 - z, 0, z - P.z1);
  return 1 - smoothstep(0, P.blend, Math.hypot(dx, dz));
}
var SEA_FLOOR = -30;
function heightAt(x, z) {
  const I = W.island;
  const warp = (fbm(x * 0.0035, z * 0.0035, 3, W.seed + 7) - 0.5) * 0.16;
  const t = Math.hypot((x - I.cx) / I.rx, (z - I.cz) / I.rz) + warp;
  const shore = smoothstep(0.7, 0.96, t);
  const hill = Math.pow(fbm(x * 0.0065, z * 0.0065, 4, W.seed + 3), 2.2) * 34;
  const westNorth = smoothstep(0.1, 0.9, (-(x - I.cx) * 0.6 - (z - I.cz) * 0.4) / 420 + 0.5);
  const inland = 2.6 + hill * (0.35 + 0.65 * westNorth);
  let h = mix(inland, SEA_FLOOR, shore);
  h += (fbm(x * 0.03, z * 0.03, 2, W.seed + 11) - 0.5) * 0.8 * (1 - shore);
  const m = plateauMask(x, z);
  return mix(h, 0, m);
}
function surfaceAt(x, z, h, slope) {
  if (plateauMask(x, z) > 0.98)
    return 3;
  if (slope > 0.75)
    return 2;
  if (h < 1.6)
    return 0;
  if (h > 24 && slope > 0.45)
    return 2;
  return 1;
}
function isWalkable(x, z) {
  return heightAt(x, z) > W.seaLevel - W.wadeDepth && Math.abs(x) < W.bounds && Math.abs(z) < W.bounds;
}

// src-snap/world/scenery.ts
import * as THREE13 from "three";

// src-snap/world/wet.ts
function wetSurface(m, sidewalk) {
  const rain = rainMap();
  m.onBeforeCompile = (s) => {
    s.uniforms.uRain = { value: rain };
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
      varying vec3 vRainWorld;`).replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vRainWorld=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        #else
          vRainWorld=(modelMatrix*vec4(position,1.)).xyz;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vRainWorld; uniform sampler2D uRain;`).replace("#include <color_fragment>", `#include <color_fragment>
        vec2 wp=vRainWorld.xz;
        vec3 eyeToRoad=vRainWorld-cameraPosition;
        float nearby=1.0-smoothstep(16.,82.,length(eyeToRoad));
        // 只在非草地、非滩涂、台地表面着色。
        float flatGround=(1.0-smoothstep(.16,.22,abs(vRainWorld.y))) * step(diffuseColor.g*.94,diffuseColor.b);
        vec3 fields=texture2D(uRain,wp*vec2(.059,.074)).rgb;
        vec3 grains=texture2D(uRain,wp*.51).rgb;
        float wetness=fields.r*.78+fields.b*.09+grains.r*.1+grains.g*.03;
        float pond=smoothstep(.50,.555,wetness)*flatGround;
        float wetFilm=flatGround*(.24+.76*pond);
        diffuseColor.rgb*=mix(1.,(.67+.36*fields.b+grains.g*.25)*(1.-wetFilm*.52),flatGround);
        ${sidewalk ? `
        vec2 slab=wp/vec2(2.4,1.5);
        vec2 delta=abs(fract(slab+.5)-.5);
        vec2 aaw=max(vec2(.002),fwidth(slab));
        vec2 joint=(vec2(1.)-smoothstep(vec2(.001),vec2(.006)+aaw,delta))*min(vec2(1.),.008/aaw);
        float seam=max(joint.x,joint.y);
        float variation=texture2D(uRain,floor(slab)*.135).g;
        diffuseColor.rgb*=(.80+.33*variation)*(1.-.67*seam*flatGround*nearby);
        ` : ""}`).replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.15+.16*grains.b,wetFilm);`).replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        normal=normalize(normal+vec3(grains.gb-.50,0.)*(.08-.07*pond)*flatGround*nearby);`).replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        // 低分辨率的天空环境镜面，在低画质关闭 IBL 后仍有湿地高光。
        vec3 ray=normalize(eyeToRoad);
        float grazing=pow(1.-min(abs(ray.y),1.),3.);
        float reflectMask=(.30+.70*grains.r)*(.18+.82*fields.b);
        totalEmissiveRadiance+=vec3(.20,.32,.39)*grazing*wetFilm*reflectMask*nearby;`);
  };
  m.customProgramCacheKey = () => sidewalk ? "ruin-wet-slabs" : "ruin-wet-road";
  return rain;
}

// src-snap/world/streetlife.ts
import * as THREE12 from "three";
function streetLife(plan, props, owned) {
  const root = new THREE12.Group, mat = new THREE12.MeshStandardMaterial({ roughness: 0.68, metalness: 0.1 }), lit = new THREE12.MeshBasicMaterial({ color: "#ffffff" });
  const box = { g: new THREE12.BoxGeometry, m: mat, positions: [] }, lights = { g: box.g, m: lit, positions: [] };
  const cone = { g: new THREE12.CylinderGeometry(0.047, 0.226, 0.68, 12), m: mat, positions: [] };
  const retro = { g: new THREE12.CylinderGeometry(0.081, 0.109, 0.11, 12), m: lit, positions: [] };
  const post = { g: new THREE12.CylinderGeometry(0.79, 1, 1, 8), m: mat, positions: [] };
  const wire = { g: new THREE12.CylinderGeometry(1, 1, 1, 5), m: mat, positions: [] };
  const groups = [box, lights, cone, retro, post, wire];
  const up = new THREE12.Vector3(0, 1, 0);
  const paint = (g, x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) => {
    g.positions.push({ p: new THREE12.Vector3(x, y, z), q: new THREE12.Quaternion().setFromEuler(new THREE12.Euler(rx, ry, rz)), s: new THREE12.Vector3(w, h, d), c: new THREE12.Color(c) });
  };
  const rod = (g, a, b, r, c) => {
    const p1 = new THREE12.Vector3(a[0], a[1], a[2]), p2 = new THREE12.Vector3(b[0], b[1], b[2]);
    const delta = p2.clone().sub(p1), h = delta.length();
    g.positions.push({ p: p1.addScaledVector(delta, 0.5), q: new THREE12.Quaternion().setFromUnitVectors(up, delta.normalize()), s: new THREE12.Vector3(r, h, r), c: new THREE12.Color(c) });
  };
  const steel = "#44535a", black = "#222c33", gold = "#e5a128", safety = "#ec7728", white = "#d4dad4";
  const addCone = (x, z) => {
    paint(box, x, 0.196, z, 0.53, 0.11, 0.53, black);
    paint(cone, x, 0.585, z, 1, 1, 1, safety);
    paint(retro, x, 0.744, z, 1, 1, 1, white);
    paint(retro, x, 0.547, z, 1.56, 0.82, 1.56, white);
  };
  const barrier = (x, z) => {
    paint(box, x, 0.285, z, 3.38, 0.29, 0.65, "#737f81");
    paint(box, x, 0.605, z, 3.28, 0.56, 0.39, "#a3aaab");
    paint(box, x, 0.855, z, 3.24, 0.15, 0.3, "#919ca0");
    paint(box, x, 0.672, z + 0.201, 3.04, 0.36, 0.027, black);
    for (let i = -4;i <= 4; i++)
      paint(box, x + i * 0.337, 0.673, z + 0.22, 0.17, 0.38, 0.012, gold, 0, 0, -0.43);
    for (const side of [-1, 1]) {
      paint(box, x + side * 1.31, 0.19, z + 0.324, 0.28, 0.094, 0.009, black);
      paint(box, x + side * 1.385, 0.98, z, 0.13, 0.2, 0.11, black);
      paint(lights, x + side * 1.385, 1.1, z, 0.105, 0.075, 0.095, "#ffb83e");
    }
  };
  for (const side of [-1, 1]) {
    barrier(side * 8.1, 16.58);
    barrier(side * 11.58, 16.58);
    addCone(side * 5.36, 16.98);
    addCone(side * 13.96, 16.37);
    addCone(side * 6.85, 21.72);
    for (let j = 0;j < 4; j++) {
      const x = side * (6.4 + 3.2 * j);
      paint(box, x, 0.149, 26.8, 0.077, 0.012, 9.65, "#b1b8ae");
      paint(box, x + side * 1.58, 0.149, 22, 3.1, 0.011, 0.085, "#b1b8ae");
      paint(box, x + side * 1.58, 0.217, 23.1, 1.8, 0.15, 0.19, "#58676e");
    }
    const x = side * 15.6, z = 15.38;
    paint(post, x, 4.29, z, 0.122, 8.3, 0.122, steel);
    paint(post, x, 0.89, z, 0.21, 1.5, 0.21, black);
    for (let i = 0;i < 3; i++)
      paint(post, x, 0.47 + i * 0.36, z, 0.213, 0.15, 0.213, gold);
    rod(wire, [x, 8.22, z], [x - side * 2.2, 8.78, z], 0.078, steel);
    rod(wire, [x, 7.42, z], [x - side * 1.42, 8.58, z], 0.033, steel);
    paint(box, x - side * 2.44, 8.8, z, 0.96, 0.17, 0.36, steel);
    paint(lights, x - side * 2.44, 8.702, z, 0.84, 0.035, 0.31, "#fff0ce");
    if (props) {
      const ux = side * 18.2;
      for (let j = -1;j <= 1; j++) {
        const uz = j * 29 + 8;
        paint(post, ux, 5.62, uz, 0.17, 10.96, 0.17, "#504d42");
        for (const h of [9.55, 10.66]) {
          paint(box, ux, h, uz, 2.48, 0.12, 0.13, steel);
          for (const q of [-1, 0, 1])
            paint(post, ux + q, h + 0.19, uz, 0.092, 0.29, 0.092, "#90a6aa");
        }
        if (j < 1)
          for (const off of [-1, 0, 1])
            for (let t = 0;t < 10; t++) {
              const point = (f) => [ux + off, 11 - 0.92 * Math.sin(f * Math.PI) + off * 0.08, uz + 29 * f];
              rod(wire, point(t / 10), point((t + 1) / 10), 0.025, black);
            }
      }
      for (let j = 0;j < 2; j++) {
        const hx = side * 16.45, hz = 21.55 + j * 2.7;
        paint(box, hx, 0.89, hz, 1.78, 1.48, 0.95, "#708587");
        paint(box, hx, 1.66, hz, 1.87, 0.12, 1.02, "#526467");
        paint(box, hx, 0.23, hz, 1.83, 0.17, 1, "#394746");
        for (let q = 0;q < 7; q++)
          paint(box, hx, 0.49 + q * 0.06, hz + 0.477, 1.34, 0.026, 0.041, steel);
        paint(box, hx, 1.28, hz + 0.49, 0.22, 0.21, 0.018, gold);
      }
    }
  }
  if (props)
    for (const dock of plan.blocks.filter((b) => b.zone === "port")) {
      const x = dock.x, z = dock.z + 30;
      for (const side of [-1, 1]) {
        const k = x + side * 30;
        for (const end of [-1, 1]) {
          const foot = z + end * 5;
          rod(box, [k, 0.25, foot], [k - side * 3, 25, z + end * 1.46], 1.64, "#a65b39");
          paint(box, k, 0.75, foot, 3.3, 1.15, 3, black);
          paint(box, k, 1.42, foot, 3.35, 0.3, 3.05, gold);
        }
        paint(box, x, 24.5, z + side * 1.45, 70, 1.94, 1.6, "#bc6841");
        paint(box, x, 26.24, z + side * 1.45, 70, 0.16, 0.14, "#eaaa5e");
        for (let i = -17;i <= 17; i++)
          paint(box, x + i * 2, 25.94, z + side * 1.45, 0.056, 0.66, 0.056, "#dd8a4c");
        for (const t of [-1, 1])
          paint(box, x - 6 + side * 3.1, 20.18, z + t * 1.1, 0.062, 9, 0.062, black);
      }
      paint(box, x - 6, 15.44, z, 8, 0.62, 3.2, gold);
      paint(box, x - 6, 25.5, z, 9.9, 2.32, 5.5, "#985134");
      paint(box, x + 21, 22.21, z + 1.6, 3.37, 2.65, 3.08, "#a2a79b");
      paint(box, x + 21, 22.73, z + 3.15, 2.79, 1.08, 0.089, "#213d49");
    }
  if (props)
    for (const b of plan.blocks) {
      for (const s of [-1, 1]) {
        paint(box, b.x + s * 45.84, 0.136, b.z, 0.32, 0.126, 91.49, "#909b9d");
        paint(box, b.x, 0.136, b.z + s * 45.84, 91.49, 0.126, 0.32, "#909b9d");
        paint(box, b.x + s * 46.99, 0.025, b.z, 0.15, 0.014, 85, "#abb6b7");
        paint(box, b.x, 0.025, b.z + s * 46.99, 85, 0.014, 0.15, "#abb6b7");
        for (let j = 0;j < 9; j++) {
          const u = (j - 4) * 1.67;
          paint(box, b.x + s * 55 + u, 0.026, b.z - 41.4, 0.81, 0.014, 4.3, "#9ea7a5");
          paint(box, b.x + 41.4, 0.026, b.z + s * 55 + u, 4.3, 0.014, 0.81, "#9ea7a5");
        }
      }
    }
  const m4 = new THREE12.Matrix4;
  for (const a of groups) {
    if (a.positions.length === 0)
      continue;
    const mesh = new THREE12.InstancedMesh(a.g, a.m, a.positions.length);
    a.positions.forEach(({ p, q, s, c }, i) => {
      mesh.setMatrixAt(i, m4.compose(p, q, s));
      mesh.setColorAt(i, c);
    });
    mesh.castShadow = a.m === mat;
    mesh.receiveShadow = a.m === mat;
    root.add(mesh);
  }
  owned.push(...new Set(groups.map((g) => g.g)), mat, lit);
  return root;
}

// src-snap/world/scenery.ts
var STYLE_ID = { glass: 0, concrete: 1, brick: 2, resi: 3 };
function rng3(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function patchFacade(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
attribute vec3 aStyle; varying vec3 vStyle; varying vec3 vLocal; varying vec3 vScale; varying vec3 vNrm;`).replace("#include <begin_vertex>", `#include <begin_vertex>
        vStyle = aStyle; vLocal = position; vNrm = normal;
        vScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        varying vec3 vStyle; varying vec3 vLocal; varying vec3 vScale; varying vec3 vNrm;
        float fh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`).replace("#include <map_fragment>", `
        int st = int(vStyle.x + 0.5);
        vec3 mpos = vLocal * vScale;
        bool side = abs(vNrm.y) < 0.5;
        float u = abs(vNrm.x) > 0.5 ? mpos.z : mpos.x;
        float v = mpos.y + vScale.y * 0.5;
        float floorH = vStyle.y;
        float fy = floor(v / floorH), cv = fract(v / floorH);
        float bayW = st == 3 ? 3.2 : (st == 2 ? 3.0 : (st == 1 ? 6.0 : 1.8));
        float cu = fract(u / bayW), cid = floor(u / bayW);
        float win = 0.0;
        if (st == 0) win = step(0.10, cv) * step(cv, 0.92) * step(0.035, cu) * step(cu, 0.965);
        else if (st == 1) win = step(0.28, cv) * step(cv, 0.78) * step(0.04, cu) * step(cu, 0.96);
        else if (st == 2) win = step(0.34, cv) * step(cv, 0.80) * step(0.22, cu) * step(cu, 0.78);
        else win = step(0.30, cv) * step(cv, 0.88) * step(0.14, cu) * step(cu, 0.86);
        if (!side) win = 0.0;
        float rnd = fh(vec2(cid + vStyle.z * 13.0, fy + vStyle.z * 7.0));
        float lit = step(0.954, rnd) * win;
        vec3 wall = st == 0 ? vec3(0.13, 0.30, 0.36) : st == 2 ? vec3(0.52, 0.37, 0.28) : st == 3 ? vec3(0.62, 0.60, 0.56) : vec3(0.50, 0.54, 0.56);
        vec3 glassC = st == 0 ? vec3(0.07, 0.26, 0.34) : vec3(0.04, 0.12, 0.16);
        vec3 base = mix(wall, glassC, win);
        base *= .61 + .39*smoothstep(0.0,14.0,v);
        float towerTone = .68+.32*vStyle.z;
        float skyRefl = .59+.41*smoothstep(0.,120.,v);
        base *= towerTone * mix(1.0, skyRefl*(.8+.35*rnd), win);
        if (side && st==0) base*=.77+.23*smoothstep(.04,.10,fract(u*.087+.28*vStyle.z));
        if (side && st!=0) base*=.77+.23*smoothstep(.06,.14,cv);
        if (!side && vNrm.y > 0.5) base = vec3(0.30, 0.32, 0.33);
        diffuseColor.rgb = base;`).replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(0.86, st == 0 ? 0.07 : 0.16, win);").replace("#include <metalnessmap_fragment>", "float metalnessFactor = win * (st == 0 ? 0.92 : 0.25);").replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += vec3(1.0, 0.78, 0.45) * lit * 0.43;");
  };
  m.customProgramCacheKey = () => "ruin-facade-v1";
}

class Scenery {
  plan;
  group = new THREE13.Group;
  proxy;
  owned = [];
  byLot = new Map;
  props = [];
  constructor(plan, tier) {
    this.plan = plan;
    const lots = plan.lots;
    const inst = [];
    for (const l of lots) {
      const H = l.floors * l.storyH, st = STYLE_ID[l.style];
      inst.push({ lot: l, x: l.x, z: l.z, w: l.w, d: l.d, h: H, style: st, fh: l.storyH, seed: l.seed % 997 / 997 });
      if (l.floors > 24)
        inst.push({ lot: l, x: l.x, z: l.z, w: l.w * 0.62, d: l.d * 0.62, h: H + l.storyH * 5, style: st, fh: l.storyH, seed: l.seed % 991 / 991 });
      else if (l.floors > 12 && l.style === "glass")
        inst.push({ lot: l, x: l.x, z: l.z, w: l.w * 0.7, d: l.d * 0.7, h: H + l.storyH * 2, style: st, fh: l.storyH, seed: l.seed % 983 / 983 });
    }
    const geo = new THREE13.BoxGeometry(1, 1, 1);
    this.owned.push(geo);
    const aStyle = new Float32Array(inst.length * 3);
    const mat = new THREE13.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, metalness: 0 });
    this.owned.push(mat);
    this.proxy = new THREE13.InstancedMesh(geo, mat, inst.length);
    const m4 = new THREE13.Matrix4, col = new THREE13.Color;
    inst.forEach((b, i) => {
      m4.compose(new THREE13.Vector3(b.x, b.h / 2, b.z), new THREE13.Quaternion, new THREE13.Vector3(b.w, b.h, b.d));
      this.proxy.setMatrixAt(i, m4);
      aStyle[i * 3] = b.style;
      aStyle[i * 3 + 1] = b.fh;
      aStyle[i * 3 + 2] = b.seed;
      this.proxy.setColorAt(i, col.set(b.style === 0 ? "#3d7f90" : b.style === 2 ? "#8a6248" : b.style === 3 ? "#a09c92" : "#808a8e"));
      const e = this.byLot.get(b.lot.id) ?? { idx: [], mats: [] };
      e.idx.push(i);
      e.mats.push(m4.clone());
      this.byLot.set(b.lot.id, e);
    });
    geo.setAttribute("aStyle", new THREE13.InstancedBufferAttribute(aStyle, 3));
    if (tier.patches && !patchesDisabled()) {
      patchFacade(mat);
      this.proxy.instanceColor.array.fill(1);
    }
    this.proxy.castShadow = true;
    this.proxy.frustumCulled = false;
    this.group.add(this.proxy);
    const G = CONFIG.world.grid, blocks = plan.blocks;
    const padGeo = new THREE13.BoxGeometry(G.blockHalf * 2, 0.14, G.blockHalf * 2);
    this.owned.push(padGeo);
    const padMat = new THREE13.MeshStandardMaterial({ color: "#ffffff", roughness: 0.93 });
    this.owned.push(padMat);
    if (tier.patches && !patchesDisabled())
      this.owned.push(wetSurface(padMat, true));
    const pads = new THREE13.InstancedMesh(padGeo, padMat, blocks.length);
    blocks.forEach((b, i) => {
      pads.setMatrixAt(i, m4.makeTranslation(b.x, 0.07, b.z));
      pads.setColorAt(i, col.set(b.zone === "park" ? "#4a6a4b" : b.zone === "plaza" ? "#7d8a90" : b.zone === "port" ? "#4b555a" : "#4e5c64"));
    });
    pads.receiveShadow = true;
    this.group.add(pads);
    const dashes = [];
    for (const r of plan.roads) {
      const len = Math.hypot(r.x1 - r.x0, r.z1 - r.z0), n = Math.floor(len / 6);
      for (let k = 0;k < n; k++) {
        const t = (k * 6 + 1.5) / len;
        dashes.push({ x: r.x0 + (r.x1 - r.x0) * t, z: r.z0 + (r.z1 - r.z0) * t, horiz: r.horizontal });
      }
    }
    const dg = new THREE13.BoxGeometry(3, 0.02, 0.16);
    this.owned.push(dg);
    const dm = new THREE13.MeshBasicMaterial({ color: "#d9c58b", fog: true });
    this.owned.push(dm);
    const dash = new THREE13.InstancedMesh(dg, dm, dashes.length);
    dashes.forEach((d, i) => {
      m4.compose(new THREE13.Vector3(d.x, 0.02, d.z), new THREE13.Quaternion().setFromAxisAngle(new THREE13.Vector3(0, 1, 0), d.horiz ? 0 : Math.PI / 2), new THREE13.Vector3(1, 1, 1));
      dash.setMatrixAt(i, m4);
    });
    this.group.add(dash);
    this.group.add(streetLife(plan, tier.props, this.owned));
    if (tier.props)
      this.buildProps(plan);
  }
  buildProps(plan) {
    const G = CONFIG.world.grid, m4 = new THREE13.Matrix4, col = new THREE13.Color, r = rng3(CONFIG.world.seed);
    const lamps = [];
    for (const rd of plan.roads) {
      const len = Math.hypot(rd.x1 - rd.x0, rd.z1 - rd.z0), n = Math.floor(len / 48);
      for (let k = 0;k <= n; k++)
        for (const s of [-1, 1]) {
          const t = (k * 48 + 8) / len, x = rd.x0 + (rd.x1 - rd.x0) * t + (rd.horizontal ? 0 : s * (G.street / 2 + 1.2)), z = rd.z0 + (rd.z1 - rd.z0) * t + (rd.horizontal ? s * (G.street / 2 + 1.2) : 0);
          if (Math.abs(x) < 290 && z > -390 && z < 165)
            lamps.push([x, z]);
        }
    }
    const pg = new THREE13.CylinderGeometry(0.09, 0.13, 7, 6), hg = new THREE13.SphereGeometry(0.32, 8, 6);
    this.owned.push(pg, hg);
    const pm = new THREE13.MeshStandardMaterial({ color: "#2b3a42", roughness: 0.7 }), hm = new THREE13.MeshBasicMaterial({ color: "#cdeff5", fog: true });
    this.owned.push(pm, hm);
    const poles = new THREE13.InstancedMesh(pg, pm, lamps.length), heads = new THREE13.InstancedMesh(hg, hm, lamps.length);
    lamps.forEach(([x, z], i) => {
      poles.setMatrixAt(i, m4.makeTranslation(x, 3.5, z));
      heads.setMatrixAt(i, m4.makeTranslation(x, 7.1, z));
    });
    poles.castShadow = true;
    poles.frustumCulled = false;
    heads.frustumCulled = false;
    this.group.add(poles, heads);
    const trees = [];
    for (const b of plan.blocks)
      if (b.zone === "park")
        for (let k = 0;k < 70; k++)
          trees.push([b.x + (r() - 0.5) * 84, b.z + (r() - 0.5) * 84, 0.8 + r() * 0.9]);
    for (let k = 0;k < 160; k++) {
      const x = (r() - 0.5) * 1000, z = -520 + r() * 760, h = heightAt(x, z);
      if (h > 1.8 && h < 16 && Math.abs(x) > 300 || h > 1.8 && h < 16 && (z < -410 || z > 175))
        trees.push([x, z, 0.9 + r() * 0.9]);
    }
    const tg = new THREE13.CylinderGeometry(0.14, 0.2, 2.2, 5), cg = new THREE13.IcosahedronGeometry(1.5, 0);
    this.owned.push(tg, cg);
    const tm = new THREE13.MeshStandardMaterial({ color: "#5b4632", roughness: 1 }), cm = new THREE13.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95, flatShading: true });
    this.owned.push(tm, cm);
    const trunks = new THREE13.InstancedMesh(tg, tm, trees.length), crowns = new THREE13.InstancedMesh(cg, cm, trees.length);
    trees.forEach(([x, z, s], i) => {
      const y = Math.max(0, heightAt(x, z));
      trunks.setMatrixAt(i, m4.compose(new THREE13.Vector3(x, y + 1.1 * s, z), new THREE13.Quaternion, new THREE13.Vector3(s, s, s)));
      crowns.setMatrixAt(i, m4.compose(new THREE13.Vector3(x, y + 3.1 * s, z), new THREE13.Quaternion, new THREE13.Vector3(s * 1.1, s, s * 1.1)));
      crowns.setColorAt(i, col.setHSL(0.27 + r() * 0.06, 0.32, 0.26 + r() * 0.1));
    });
    trunks.castShadow = crowns.castShadow = true;
    trunks.frustumCulled = crowns.frustumCulled = false;
    this.group.add(trunks, crowns);
    const boxes = [];
    for (const b of plan.blocks)
      if (b.zone === "port")
        for (let i = -3;i <= 3; i++)
          for (let j = -1;j <= 3; j++)
            for (let k = 0;k < 1 + Math.floor(r() * 3); k++)
              boxes.push([b.x + i * 11 + 4, b.z + 8 + j * 5, k, r()]);
    const bg = new THREE13.BoxGeometry(10.8, 2.5, 2.4);
    this.owned.push(bg);
    const bm = new THREE13.MeshStandardMaterial({ color: "#ffffff", roughness: 0.7, metalness: 0.3 });
    this.owned.push(bm);
    const cont = new THREE13.InstancedMesh(bg, bm, Math.max(1, boxes.length));
    const pal = ["#2d6f7a", "#a85b3a", "#c0a04a", "#6d7a80", "#3a5f8a"];
    boxes.forEach(([x, z, k, c], i) => {
      cont.setMatrixAt(i, m4.makeTranslation(x, 1.25 + k * 2.5, z));
      cont.setColorAt(i, col.set(pal[Math.floor(c * pal.length) % pal.length]));
    });
    cont.count = boxes.length;
    cont.castShadow = true;
    cont.frustumCulled = false;
    this.group.add(cont);
  }
  setLotVisible(lotId, visible) {
    const e = this.byLot.get(lotId);
    if (!e)
      return;
    e.idx.forEach((i, k) => this.proxy.setMatrixAt(i, visible ? e.mats[k] : new THREE13.Matrix4().makeScale(0, 0, 0)));
    this.proxy.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.group.traverse((o) => {
      const m = o;
      if (m.isInstancedMesh)
        m.dispose();
    });
    this.owned.forEach((o) => o.dispose());
  }
}

// src-snap/world/terrain.ts
import * as THREE14 from "three";
var T = CONFIG.world.terrain;
var C2 = (h) => new THREE14.Color(h);
var COLORS = [C2("#cbb98d"), C2("#5c7752"), C2("#6d7174"), C2("#2b343b")];
var WET = C2("#9b967b");

class Terrain {
  tier;
  group = new THREE14.Group;
  chunks = new Map;
  mat = new THREE14.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  flatCache = new Map;
  lastX = 1e9;
  lastZ = 1e9;
  rain;
  constructor(tier) {
    this.tier = tier;
    if (tier.patches && !patchesDisabled())
      this.rain = wetSurface(this.mat, false);
  }
  setTier(t) {
    this.tier = t;
    this.lastX = 1e9;
  }
  isFlat(ix, iz) {
    const k = `${ix},${iz}`;
    let f = this.flatCache.get(k);
    if (f === undefined) {
      const S = T.chunk;
      f = true;
      for (let a = 0;a <= 4 && f; a++)
        for (let b = 0;b <= 4; b++)
          if (plateauMask(ix * S + a * S / 4, iz * S + b * S / 4) < 0.999) {
            f = false;
            break;
          }
      this.flatCache.set(k, f);
    }
    return f;
  }
  uwCache = new Map;
  underwater(ix, iz) {
    const k = `${ix},${iz}`;
    let r = this.uwCache.get(k);
    if (r === undefined) {
      const S = T.chunk;
      r = true;
      for (let a = 0;a <= 2 && r; a++)
        for (let b = 0;b <= 2; b++)
          if (heightAt(ix * S + a * S / 2, iz * S + b * S / 2) > -14) {
            r = false;
            break;
          }
      this.uwCache.set(k, r);
    }
    return r;
  }
  update(px, pz) {
    const S = T.chunk, view = this.tier.viewDist;
    if (Math.hypot(px - this.lastX, pz - this.lastZ) < 6 && this.chunks.size > 0 && !this.pendingWork)
      return;
    this.lastX = px;
    this.lastZ = pz;
    const r = Math.ceil((view + S) / S), cx = Math.floor(px / S), cz = Math.floor(pz / S);
    const want = [];
    for (let ix = cx - r;ix <= cx + r; ix++)
      for (let iz = cz - r;iz <= cz + r; iz++) {
        const d = Math.hypot((ix + 0.5) * S - px, (iz + 0.5) * S - pz);
        if (d > view + S * 0.7)
          continue;
        const key = `${ix},${iz}`;
        if (this.underwater(ix, iz))
          continue;
        const lod = this.isFlat(ix, iz) ? 3 : d < T.lodDist[0] ? 0 : d < T.lodDist[1] ? 1 : 2;
        want.push({ key, ix, iz, lod, d });
      }
    const keep = new Set(want.map((w) => w.key));
    for (const [k, c] of this.chunks)
      if (!keep.has(k)) {
        this.group.remove(c.mesh);
        c.mesh.geometry.dispose();
        this.chunks.delete(k);
      }
    want.sort((a, b) => a.d - b.d);
    let built = 0;
    this.pendingWork = false;
    for (const w of want) {
      const cur = this.chunks.get(w.key);
      if (cur && cur.lod === w.lod)
        continue;
      if (built >= T.perFrame) {
        this.pendingWork = true;
        break;
      }
      const mesh = this.build(w.ix, w.iz, w.lod);
      if (cur) {
        this.group.remove(cur.mesh);
        cur.mesh.geometry.dispose();
      }
      this.group.add(mesh);
      this.chunks.set(w.key, { mesh, lod: w.lod });
      built++;
    }
  }
  pendingWork = false;
  get chunkCount() {
    return this.chunks.size;
  }
  prewarm(px, pz) {
    for (let i = 0;i < 400; i++) {
      this.lastX = 1e9;
      this.update(px, pz);
      if (!this.pendingWork)
        break;
    }
  }
  build(ix, iz, lod) {
    const S = T.chunk, res = lod === 3 ? 2 : T.res[lod], x0 = ix * S, z0 = iz * S, step = S / res, n = res + 1, w = n + 2;
    const nv = n * n, edge = 4 * res, total = nv + edge;
    const H = new Float32Array(w * w);
    for (let j = -1;j <= n; j++)
      for (let i = -1;i <= n; i++)
        H[(j + 1) * w + (i + 1)] = heightAt(x0 + i * step, z0 + j * step);
    const hAt = (i, j) => H[(j + 1) * w + (i + 1)];
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
    const tmp = new THREE14.Color;
    const put = (vi, i, j, skirt) => {
      const x = x0 + i * step, z = z0 + j * step, h = hAt(i, j);
      pos[3 * vi] = x;
      pos[3 * vi + 1] = h - skirt;
      pos[3 * vi + 2] = z;
      const nx = hAt(i - 1, j) - hAt(i + 1, j), nz = hAt(i, j - 1) - hAt(i, j + 1), l = Math.hypot(nx, 2 * step, nz);
      nor[3 * vi] = nx / l;
      nor[3 * vi + 1] = 2 * step / l;
      nor[3 * vi + 2] = nz / l;
      const sl = Math.hypot(nx, nz) / (2 * step), sf = surfaceAt(x, z, h, sl);
      tmp.copy(COLORS[sf]);
      if (sf === 0 && h < 0.5)
        tmp.lerp(WET, Math.min(1, (0.5 - h) / 1.5));
      const v = 0.9 + vnoise(x * 0.09, z * 0.09) * 0.2;
      col[3 * vi] = tmp.r * v;
      col[3 * vi + 1] = tmp.g * v;
      col[3 * vi + 2] = tmp.b * v;
    };
    for (let j = 0;j < n; j++)
      for (let i = 0;i < n; i++)
        put(j * n + i, i, j, 0);
    const sk = T.skirt;
    let vi = nv;
    const skirtIdx = [[], [], [], []];
    for (let i = 0;i < n - 1; i++) {
      [[i, 0], [i, n - 1], [0, i], [n - 1, i]].forEach(([ci, cj], s) => {
        put(vi, ci, cj, sk);
        skirtIdx[s][i] = vi++;
      });
    }
    const idx = [];
    for (let j = 0;j < res; j++)
      for (let i = 0;i < res; i++) {
        const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    const link = (s, ring, flip) => {
      for (let i = 0;i < res - 1; i++) {
        const t0 = ring(i), t1 = ring(i + 1), b0 = skirtIdx[s][i], b1 = skirtIdx[s][i + 1];
        if (flip)
          idx.push(t0, t1, b0, t1, b1, b0);
        else
          idx.push(t0, b0, t1, t1, b0, b1);
      }
    };
    link(0, (i) => i, false);
    link(1, (i) => (n - 1) * n + i, true);
    link(2, (i) => i * n, true);
    link(3, (i) => i * n + (n - 1), false);
    const g = new THREE14.BufferGeometry;
    g.setAttribute("position", new THREE14.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE14.BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE14.BufferAttribute(col, 3));
    g.setIndex(new THREE14.BufferAttribute(total > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    g.computeBoundingSphere();
    const m = new THREE14.Mesh(g, this.mat);
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    return m;
  }
  dispose() {
    for (const c of this.chunks.values())
      c.mesh.geometry.dispose();
    this.chunks.clear();
    this.mat.dispose();
    this.rain?.dispose();
  }
}

// src-snap/world/water.ts
import * as THREE15 from "three";
var EXTENT = 1600;

class Water {
  mesh;
  mat;
  tex;
  t0 = performance.now();
  constructor() {
    const R = CONFIG.world.waterTexRes, data = new Uint16Array(R * R);
    for (let j = 0;j < R; j++)
      for (let i = 0;i < R; i++) {
        const x = -EXTENT / 2 + (i + 0.5) * EXTENT / R, z = -EXTENT / 2 + (j + 0.5) * EXTENT / R;
        data[j * R + i] = THREE15.DataUtils.toHalfFloat(Math.max(-40, Math.min(40, heightAt(x, z))));
      }
    this.tex = new THREE15.DataTexture(data, R, R, THREE15.RedFormat, THREE15.HalfFloatType);
    this.tex.minFilter = this.tex.magFilter = THREE15.LinearFilter;
    this.tex.wrapS = this.tex.wrapT = THREE15.ClampToEdgeWrapping;
    this.tex.needsUpdate = true;
    this.mat = new THREE15.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: THREE15.UniformsUtils.merge([THREE15.UniformsLib.fog, {
        uTime: { value: 0 },
        uDepthTex: { value: this.tex },
        uMapOrigin: { value: new THREE15.Vector2(-EXTENT / 2, -EXTENT / 2) },
        uMapSize: { value: EXTENT },
        uSea: { value: CONFIG.world.seaLevel },
        uShallow: { value: new THREE15.Color("#46b8ad") },
        uDeep: { value: new THREE15.Color("#0b3550") },
        uSkyMid: { value: new THREE15.Color("#76a6bc") },
        uSkyTop: { value: new THREE15.Color("#285773") },
        uSun: { value: new THREE15.Color("#ffcf8a") },
        uSunDir: { value: SUN_DIR.clone() },
        uMood: { value: 0 }
      }]),
      vertexShader: `
        uniform float uTime; varying vec3 vWorld;
        #include <fog_pars_vertex>
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w = sin(wp.x * 0.08 + uTime * 0.9) * 0.12 + sin(wp.z * 0.11 - uTime * 0.7) * 0.10 + sin((wp.x + wp.z) * 0.05 + uTime * 0.5) * 0.15;
          wp.y += w * 0.35; vWorld = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float uTime, uSea, uMapSize, uMood; uniform vec2 uMapOrigin; uniform sampler2D uDepthTex;
        uniform vec3 uShallow, uDeep, uSkyMid, uSkyTop, uSun, uSunDir; varying vec3 vWorld;
        #include <common>
        #include <fog_pars_fragment>
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
        vec3 sky(vec3 d){
          float h = clamp(d.y, 0.0, 1.0);
          vec3 c = mix(uSkyMid, uSkyTop, smoothstep(0.18, 0.95, h));
          c = mix(fogColor, c, smoothstep(0.0, 0.32, h));
          float sd = max(dot(d, normalize(uSunDir)), 0.0);
          return c + uSun * (pow(sd, 5.0) * 0.30 + pow(sd, 70.0) * 0.9);
        }
        void main(){
          vec2 p = vWorld.xz;
          float h = texture2D(uDepthTex, (p - uMapOrigin) / uMapSize).r;
          float depth = uSea - h;
          // 解析波浪法线 + 噪声涟漪
          float dx = cos(p.x * 0.08 + uTime * 0.9) * 0.0096 + cos((p.x + p.y) * 0.05 + uTime * 0.5) * 0.0075;
          float dz = cos(p.y * 0.11 - uTime * 0.7) * 0.011 + cos((p.x + p.y) * 0.05 + uTime * 0.5) * 0.0075;
          float r1 = vnoise(p * 0.8 + uTime * 0.35) - 0.5, r2 = vnoise(p * 1.7 - uTime * 0.5) - 0.5;
          vec3 N = normalize(vec3(-(dx * 6.0 + r1 * 0.18), 1.0, -(dz * 6.0 + r2 * 0.18)));
          vec3 V = normalize(cameraPosition - vWorld);
          float fres = 0.04 + 0.9 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          vec3 refl = sky(R);
          float dd = clamp(depth, 0.0, 30.0);
          vec3 shallow = mix(uShallow, vec3(0.62, 0.5, 0.3), uMood * 0.35), deep = mix(uDeep, vec3(0.2, 0.17, 0.12), uMood * 0.4);
          vec3 body = mix(shallow, deep, 1.0 - exp(-dd * 0.16));
          vec3 col = mix(body, refl, fres);
          col += uSun * pow(max(dot(R, normalize(uSunDir)), 0.0), 220.0) * 1.4;
          float band = 1.0-smoothstep(0.0, 1.2, depth);
          float foam = band * smoothstep(0.35, 0.75, vnoise(p * 0.9 + uTime * 0.4) + sin(depth * 5.0 - uTime * 1.6) * 0.25);
          col = mix(col, vec3(0.92, 0.96, 0.95), foam * 0.8);
          float alpha = smoothstep(-0.12, 0.35, depth) * mix(0.62, 1.0, 1.0 - exp(-dd * 0.25));
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`
    });
    this.mesh = new THREE15.Mesh(new THREE15.PlaneGeometry(2600, 2600, 64, 64), this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = CONFIG.world.seaLevel;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }
  update(camX, camZ, mood) {
    this.mesh.position.x = Math.round(camX / 24) * 24;
    this.mesh.position.z = Math.round(camZ / 24) * 24;
    this.mat.uniforms.uTime.value = (performance.now() - this.t0) / 1000;
    this.mat.uniforms.uMood.value = mood;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

// src-snap/circulation.ts
function stairHeight(f, state, x, z) {
  const t = (f.start - x) / f.run;
  if (t < 0 || t > 1 || Math.abs(z - f.z) > f.halfWidth)
    return -Infinity;
  const k = Math.min(f.treads.length - 1, Math.floor(t * f.treads.length));
  if (state[f.treads[k]] > 1 /* Overloaded */)
    return -Infinity;
  return f.y + f.rise * (k + 1) / f.treads.length;
}
function stairWalls(f, state, x, y, z, out) {
  if (x < f.start - f.run - 0.7 || x > f.start + 0.7 || Math.abs(z - f.z) > f.halfWidth + 0.7 || y < f.y - 0.15 || y > f.y + f.rise + 0.15)
    return;
  for (let k = 0;k < 2; k++) {
    if (state[f.rails[k]] > 1 /* Overloaded */)
      continue;
    const rz = f.z + (k === 0 ? -f.halfWidth : f.halfWidth);
    out.push({ minX: f.start - f.run, maxX: f.start, minZ: rz - 0.04, maxZ: rz + 0.04 });
  }
}

// src-snap/world/world.ts
var DECK = { x0: 97, x1: 123, z0: -10, z1: 7.4, y: 3.8, mouthX0: 103.3, mouthX1: 107 };
function boxGeo2(w, h, d) {
  const g = new THREE16.BoxGeometry(w, h, d), uv = g.getAttribute("uv");
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0;f < 6; f++)
    for (let v = 0;v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
    }
  return g;
}

class IslandWorld {
  d;
  plan = buildCityPlan();
  terrain;
  water;
  scenery;
  activation;
  destinations = [];
  escalators = [];
  escCache = [];
  cachedBuildings = null;
  extra = new THREE16.Group;
  owned = [];
  escUnits() {
    if (this.cachedBuildings !== this.activation.all()) {
      this.cachedBuildings = this.activation.all();
      this.escCache = [...this.escalators];
      for (const f of this.activation.fittings.values())
        this.escCache.push(...f.escalators);
    }
    return this.escCache;
  }
  usable(u) {
    return !u.owner || u.owner.graph.state[u.anchor] <= 1 /* Overloaded */;
  }
  constructor(d) {
    this.d = d;
    this.terrain = new Terrain(d.tier);
    this.water = new Water;
    this.scenery = new Scenery(this.plan, d.tier);
    d.scene.add(this.terrain.group, this.water.mesh, this.scenery.group, this.extra);
    const env = { scene: d.scene, fx: d.fx, tier: d.tier, hooks: d.hooks, physics: d.physics, mats: d.mats };
    this.activation = new Activation(env, this.plan, this.scenery);
    this.buildSkybridge();
    this.buildDestinations();
  }
  buildSkybridge() {
    const S = CONFIG.escalator, M = this.d.mats;
    const mk = (x0, up) => {
      const esc = new Escalator({ x0, z0: 14, y0: 0, dx: 0, dz: -1, run: S.run, rise: S.rise, width: S.width, speed: S.speed, up });
      const view = new EscalatorView(esc, M);
      this.extra.add(view.group);
      this.escalators.push({ esc, view, anchor: -1, rails: esc.rails() });
    };
    mk(104, true);
    mk(106.2, false);
    const deckG = boxGeo2(DECK.x1 - DECK.x0, 0.4, DECK.z1 - DECK.z0);
    this.owned.push(deckG);
    const deck = new THREE16.Mesh(deckG, M.concrete);
    deck.position.set((DECK.x0 + DECK.x1) / 2, DECK.y - 0.2, (DECK.z0 + DECK.z1) / 2);
    deck.castShadow = deck.receiveShadow = true;
    this.extra.add(deck);
    const pg = new THREE16.CylinderGeometry(0.35, 0.4, DECK.y, 10);
    this.owned.push(pg);
    for (const [x, z] of [[99, -8], [121, -8], [99, 5.5], [121, 5.5], [110, -8], [110, 5.5]]) {
      const p = new THREE16.Mesh(pg, M.concrete);
      p.position.set(x, DECK.y / 2, z);
      p.castShadow = true;
      this.extra.add(p);
    }
    const rail = (x0, x1, z0, z1) => {
      const g = new THREE16.BoxGeometry(Math.max(0.08, x1 - x0), 1.1, Math.max(0.08, z1 - z0));
      this.owned.push(g);
      const m = new THREE16.Mesh(g, M.panel);
      m.position.set((x0 + x1) / 2, DECK.y + 0.55, (z0 + z1) / 2);
      this.extra.add(m);
    };
    rail(DECK.x0, DECK.x0, DECK.z0, DECK.z1);
    rail(DECK.x1, DECK.x1, DECK.z0, DECK.z1);
    rail(DECK.x0, DECK.x1, DECK.z0, DECK.z0);
    rail(DECK.x0, DECK.mouthX0, DECK.z1, DECK.z1);
    rail(DECK.mouthX1, DECK.x1, DECK.z1, DECK.z1);
  }
  deckWalls(feetY, x, z, out) {
    if (feetY < DECK.y - 0.8 || x < DECK.x0 - 2 || x > DECK.x1 + 2 || z < DECK.z0 - 2 || z > DECK.z1 + 2)
      return;
    const t = 0.12;
    out.push({ minX: DECK.x0 - t, maxX: DECK.x0 + t, minZ: DECK.z0, maxZ: DECK.z1 }, { minX: DECK.x1 - t, maxX: DECK.x1 + t, minZ: DECK.z0, maxZ: DECK.z1 }, { minX: DECK.x0, maxX: DECK.x1, minZ: DECK.z0 - t, maxZ: DECK.z0 + t }, { minX: DECK.x0, maxX: DECK.mouthX0, minZ: DECK.z1 - t, maxZ: DECK.z1 + t }, { minX: DECK.mouthX1, maxX: DECK.x1, minZ: DECK.z1 - t, maxZ: DECK.z1 + t });
  }
  buildDestinations() {
    const D = this.destinations, sp = this.plan.spawn;
    D.push({ id: "spawn", name: "老城广场（出生点）", x: sp.x, z: sp.z });
    for (const l of this.plan.lots)
      if (l.archetype) {
        const x = l.x + (l.archetype === "mall5" ? -3.58 : l.archetype === "dock2" ? 0 : 3);
        const gap = l.archetype === "dock2" || l.archetype === "oldtown5" ? 6.5 : 13;
        D.push({ id: l.id, name: l.name, x, z: l.z + l.d / 2 + gap });
      }
    D.push({ id: "deck", name: "空中连廊（扶梯）", x: 104, z: 18 });
    D.push({ id: "port", name: "港口堆场", x: 110, z: 147 });
    let bz = 248;
    while (bz < 420 && heightAt(0, bz) > CONFIG.world.seaLevel + 0.25)
      bz += 2;
    D.push({ id: "beach", name: "南岸沙滩", x: 0, z: bz - 6 });
    D.push({ id: "hill", name: "北岸山丘", x: 0, z: -470 });
  }
  sampleHeight(x, z) {
    return heightAt(x, z);
  }
  walk = {
    walls: (x, z, feetY, out) => {
      for (const b of this.activation.all()) {
        if (!b.contains(x, z, 1.25))
          continue;
        if (feetY < b.layout.height - 0.35)
          b.walls(x, z, feetY, out);
        else {
          const m = b.layout.elevator.machineNode, n = b.layout.specs[m];
          if (b.graph.state[m] <= 1 /* Overloaded */)
            out.push({ minX: n.x - n.hx, maxX: n.x + n.hx, minZ: n.z - n.hz, maxZ: n.z + n.hz });
        }
        for (const flight of b.layout.stairs)
          stairWalls(flight, b.graph.state, x, feetY, z, out);
      }
      for (const unit of this.escUnits()) {
        if (!this.usable(unit))
          continue;
        const f = unit.esc.s;
        if (feetY < f.y0 - 0.2 || feetY > f.y0 + f.rise + 0.2)
          continue;
        for (const r of unit.rails)
          if (x > r.minX - 0.7 && x < r.maxX + 0.7 && z > r.minZ - 0.7 && z < r.maxZ + 0.7)
            out.push(r);
      }
      for (const l of this.plan.lots) {
        if (l.archetype || Math.abs(x - l.x) > l.w / 2 + 0.6 || Math.abs(z - l.z) > l.d / 2 + 0.6)
          continue;
        out.push({ minX: l.x - l.w / 2, maxX: l.x + l.w / 2, minZ: l.z - l.d / 2, maxZ: l.z + l.d / 2 });
      }
      if (x > 100 && x < 111 && z > 6 && z < 15)
        out.push({ minX: 104.5, maxX: 105.7, minZ: DECK.z1, maxZ: 14.2 });
      this.deckWalls(feetY, x, z, out);
    },
    groundY: (x, z, feetY) => {
      let g = heightAt(x, z);
      const step = CONFIG.player.step;
      for (const b of this.activation.all()) {
        if (!b.contains(x, z, 1))
          continue;
        g = Math.max(g, b.groundY(x, z, feetY));
        for (const f of b.layout.stairs) {
          if (f.y > feetY + step || f.y + f.rise <= g)
            continue;
          const y = stairHeight(f, b.graph.state, x, z);
          if (y > g && y <= feetY + step)
            g = y;
        }
      }
      for (const u of this.escUnits())
        if (this.usable(u)) {
          const s = u.esc.surfaceY(x, z);
          if (s > g && s <= feetY + step)
            g = s;
        }
      if (x >= DECK.x0 && x <= DECK.x1 && z >= DECK.z0 && z <= DECK.z1 && DECK.y <= feetY + step)
        g = Math.max(g, DECK.y);
      return g;
    },
    conveyor: (x, z, feetY, out) => {
      for (const u of this.escUnits())
        if (this.usable(u)) {
          const s = u.esc.surfaceY(x, z);
          if (s > -Infinity && Math.abs(feetY - s) < 0.5)
            u.esc.conveyor(x, z, out);
        }
    },
    ride: (x, z, feetY) => {
      let ride = null;
      for (const b of this.activation.all())
        ride = b.rideY(x, z, feetY) ?? ride;
      return ride;
    },
    passable: (x, z) => isWalkable(x, z)
  };
  update(px, pz, camX, camZ, mood) {
    this.terrain.update(px, pz);
    this.water.update(camX, camZ, mood);
    this.activation.update(px, pz);
  }
  prewarm(px, pz) {
    this.terrain.prewarm(px, pz);
    this.activation.update(px, pz, true);
  }
  stepSim(dt, px, py, pz) {
    let solver = 0, physics = 0;
    let anyActive = false;
    for (const b of this.activation.all()) {
      if (b.mode !== "ruin")
        b.stepElevator(dt, px, py, pz);
      if (b.layout.tanks.length && b.solver) {
        this.activation.fittings.get(b)?.chain.step(dt, b.layout.tanks, b.graph, b.solver, (x, y, z) => {
          const { dust, bits, flash } = this.d.fx;
          flash.fire(x, y, z, 14);
          dust.emit(x, y, z, 85, { size: 4.2, speed: 8.5, up: 1.35, life: 6.8, growth: 2.4, spread: 1.4 });
          dust.emitRing(x, 0.28, z, 2.1, 36, 44, 6.8, 6);
          bits.emit(x, y, z, 25, 12, 0.28);
          b.lastEventTime = b.simTime;
          this.d.hooks.onBlast(x, y, z, b);
        });
      }
      if (b.mode === "active") {
        solver += b.preStep(dt).solver;
        anyActive = true;
      }
    }
    if (anyActive) {
      this.d.physics.step();
      physics = this.d.physics.stepMs;
    }
    for (const u of this.escUnits())
      if (this.usable(u))
        u.esc.update(dt);
    return { solver, physics };
  }
  syncVisuals(dt) {
    for (const b of this.activation.all())
      b.syncVisuals(dt);
    for (const { view } of this.escalators)
      view.update();
    for (const f of this.activation.fittings.values())
      f.sync();
  }
  buildingAt(x, z, m = 3) {
    for (const b of this.activation.all())
      if (b.mode !== "ruin" && b.contains(x, z, m))
        return b;
    return null;
  }
  safeSpot(x, z) {
    let sx = x, sz = z;
    for (let it = 0;it < 4; it++)
      for (const b of this.activation.all()) {
        const f = b.layout.footprint, m = CONFIG.tools.safeMargin + 3;
        if (sx > f.minX - m && sx < f.maxX + m && sz > f.minZ - m && sz < f.maxZ + m) {
          const dl = sx - (f.minX - m), dr = f.maxX + m - sx, dt = sz - (f.minZ - m), db = f.maxZ + m - sz, mn = Math.min(dl, dr, dt, db);
          if (mn === db)
            sz = f.maxZ + m + 0.5;
          else if (mn === dl)
            sx = f.minX - m - 0.5;
          else if (mn === dr)
            sx = f.maxX + m + 0.5;
          else
            sz = f.minZ - m - 0.5;
        }
      }
    return { x: sx, y: Math.max(0, heightAt(sx, sz)), z: sz };
  }
  setTier(t) {
    this.terrain.setTier(t);
    for (const b of this.activation.all())
      b.setTier(t);
  }
  dispose() {
    this.activation.dispose();
    this.terrain.dispose();
    this.water.dispose();
    this.scenery.dispose();
    this.escalators.forEach((e) => e.view.dispose());
    this.owned.forEach((o) => o.dispose());
    this.d.scene.remove(this.terrain.group, this.water.mesh, this.scenery.group, this.extra);
  }
}

// src-snap/player.ts
class Player {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  vy = 0;
  grounded = true;
  riding = false;
  walkPhase = 0;
  speed = 0;
  vx = 0;
  vz = 0;
  walls = [];
  conv = { x: 0, z: 0 };
  teleport(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = this.vz = this.vy = 0;
    this.riding = false;
    this.grounded = true;
  }
  look(dx, dy) {
    this.yaw -= dx;
    this.pitch = Math.max(-CONFIG.input.pitchLimit, Math.min(CONFIG.input.pitchLimit, this.pitch - dy));
  }
  update(dt, mx, my, sprint, env) {
    if (dt > 1 / 45) {
      const n = Math.ceil(dt * 60);
      for (let i = 0;i < n; i++)
        this.update(dt / n, mx, my, sprint, env);
      return;
    }
    const P = CONFIG.player, M = CONFIG.world;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const want = sprint && !this.riding ? P.sprint : P.walk;
    const len = Math.hypot(mx, my), k = len > 1 ? 1 / len : 1;
    const tx = (mx * cy - my * sy) * k * want, tz = (-mx * sy - my * cy) * k * want;
    const a = Math.min(1, P.accel * dt);
    this.vx += (tx - this.vx) * a;
    this.vz += (tz - this.vz) * a;
    this.conv.x = 0;
    this.conv.z = 0;
    if (this.grounded)
      env.conveyor(this.x, this.z, this.y, this.conv);
    const ox = this.x, oz = this.z, oy = this.y;
    this.x += (this.vx + this.conv.x) * dt;
    this.z += (this.vz + this.conv.z) * dt;
    const r = P.radius;
    this.walls.length = 0;
    env.walls(this.x, this.z, this.y, this.walls);
    for (let it = 0;it < 3; it++)
      for (const b of this.walls) {
        const cx = Math.max(b.minX, Math.min(this.x, b.maxX)), cz = Math.max(b.minZ, Math.min(this.z, b.maxZ));
        const dx = this.x - cx, dz = this.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r)
          continue;
        if (d2 > 0.00000001) {
          const d = Math.sqrt(d2), push = (r - d) / d;
          this.x += dx * push;
          this.z += dz * push;
        } else {
          const l = this.x - b.minX, rr = b.maxX - this.x, t = this.z - b.minZ, bt = b.maxZ - this.z, m = Math.min(l, rr, t, bt);
          if (m === l)
            this.x = b.minX - r;
          else if (m === rr)
            this.x = b.maxX + r;
          else if (m === t)
            this.z = b.minZ - r;
          else
            this.z = b.maxZ + r;
        }
      }
    const hd = Math.hypot(this.x - ox, this.z - oz);
    let g = env.groundY(this.x, this.z, this.y);
    if (!env.passable(this.x, this.z) || this.grounded && g - this.y > P.step * 0.6 + M.maxSlope * hd) {
      this.x = ox;
      this.z = oz;
      this.vx = this.vz = 0;
      g = env.groundY(this.x, this.z, this.y);
    }
    const ride = env.ride(this.x, this.z, this.y);
    if (ride !== null) {
      this.y = ride;
      this.vy = 0;
      this.grounded = true;
      this.riding = true;
    } else {
      this.riding = false;
      if (this.grounded && this.y - g <= 0.35 && this.y - g >= -P.step) {
        this.y = g;
        this.vy = 0;
      } else {
        this.grounded = false;
        this.vy -= 9.81 * dt;
        this.y += this.vy * dt;
        if (this.y <= g) {
          this.y = g;
          this.vy = 0;
          this.grounded = true;
        }
      }
    }
    if (this.y < -60) {
      this.y = oy;
      this.vy = 0;
    }
    this.speed = Math.hypot(this.vx, this.vz);
    this.walkPhase += this.speed * dt * 2.1;
  }
  eyeY() {
    return this.y + CONFIG.player.eye + Math.sin(this.walkPhase * 2) * 0.035 * Math.min(1, this.speed / 3);
  }
}

// src-snap/input.ts
class Input {
  canvas;
  layer;
  joy;
  hooks;
  mode;
  move = { x: 0, y: 0 };
  sprint = false;
  useHeld = false;
  locked = false;
  keys = new Set;
  lookX = 0;
  lookY = 0;
  joyId = -1;
  joyOx = 0;
  joyOy = 0;
  lookId = -1;
  lastX = 0;
  lastY = 0;
  lastRot = document.documentElement.classList.contains("rot");
  rotated() {
    return document.documentElement.classList.contains("rot");
  }
  mapPt(e) {
    const vw = document.documentElement.clientWidth || innerWidth;
    return this.rotated() ? { x: e.clientY, y: vw - e.clientX } : { x: e.clientX, y: e.clientY };
  }
  mapDelta(rdx, rdy) {
    return this.rotated() ? { x: rdy, y: -rdx } : { x: rdx, y: rdy };
  }
  resetTouch() {
    this.joyId = this.lookId = -1;
    this.move.x = this.move.y = 0;
    this.sprint = false;
    this.joy.base.classList.remove("on");
  }
  constructor(canvas, layer, joy, hooks) {
    this.canvas = canvas;
    this.layer = layer;
    this.joy = joy;
    this.hooks = hooks;
    this.mode = matchMedia("(pointer: coarse)").matches ? "touch" : "desktop";
    const I = CONFIG.input;
    for (const ev of ["gesturestart", "gesturechange", "gestureend"])
      document.addEventListener(ev, (e) => e.preventDefault());
    document.addEventListener("touchmove", (e) => {
      if (!e.target.closest(".scroll-ok"))
        e.preventDefault();
    }, { passive: false });
    document.addEventListener("contextmenu", (e) => e.preventDefault());
    addEventListener("resize", () => {
      const r = this.rotated();
      if (r !== this.lastRot) {
        this.lastRot = r;
        this.resetTouch();
      }
    });
    layer.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") {
        this.setMode("desktop");
        if (!this.locked) {
          canvas.requestPointerLock?.();
          return;
        }
        if (e.button === 0) {
          this.useHeld = true;
          hooks.onUse();
        }
        return;
      }
      this.setMode("touch");
      layer.setPointerCapture(e.pointerId);
      const p = this.mapPt(e);
      if (p.x < this.layer.clientWidth * I.touchLeftFrac && this.joyId < 0) {
        this.joyId = e.pointerId;
        this.joyOx = e.clientX;
        this.joyOy = e.clientY;
        joy.base.style.transform = `translate(${p.x}px, ${p.y}px)`;
        joy.knob.style.transform = "translate(0px, 0px)";
        joy.base.classList.add("on");
      } else if (this.lookId < 0) {
        this.lookId = e.pointerId;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    });
    layer.addEventListener("pointermove", (e) => {
      if (e.pointerId === this.joyId) {
        const jd = this.mapDelta(e.clientX - this.joyOx, e.clientY - this.joyOy);
        let { x: dx, y: dy } = jd;
        const len = Math.hypot(dx, dy);
        if (len > I.joyRadius) {
          dx *= I.joyRadius / len;
          dy *= I.joyRadius / len;
        }
        joy.knob.style.transform = `translate(${dx}px, ${dy}px)`;
        const mag = Math.min(1, len / I.joyRadius);
        const k = mag < I.joyDead ? 0 : (mag - I.joyDead) / (1 - I.joyDead);
        this.move.x = dx / Math.max(1, len) * k;
        this.move.y = -dy / Math.max(1, len) * k;
        this.sprint = mag >= I.joySprintAt;
      } else if (e.pointerId === this.lookId) {
        const ld = this.mapDelta(e.clientX - this.lastX, e.clientY - this.lastY);
        this.lookX += ld.x * I.lookSensTouch;
        this.lookY += ld.y * I.lookSensTouch;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    });
    const release = (e) => {
      if (e.pointerType === "mouse") {
        if (e.button === 0)
          this.useHeld = false;
        return;
      }
      if (e.pointerId === this.joyId) {
        this.joyId = -1;
        this.move.x = this.move.y = 0;
        this.sprint = false;
        joy.base.classList.remove("on");
      }
      if (e.pointerId === this.lookId)
        this.lookId = -1;
    };
    layer.addEventListener("pointerup", release);
    layer.addEventListener("pointercancel", release);
    layer.addEventListener("lostpointercapture", release);
    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked)
        this.useHeld = false;
      hooks.onLockChange(this.locked);
    });
    document.addEventListener("mousemove", (e) => {
      if (!this.locked)
        return;
      this.lookX += e.movementX * I.lookSensMouse;
      this.lookY += e.movementY * I.lookSensMouse;
    });
    layer.addEventListener("wheel", (e) => {
      e.preventDefault();
      hooks.onCycleTool(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    addEventListener("keydown", (e) => {
      if (e.target.tagName === "TEXTAREA")
        return;
      if (e.repeat)
        return;
      this.keys.add(e.code);
      switch (e.code) {
        case "Digit1":
          hooks.onTool(0);
          break;
        case "Digit2":
          hooks.onTool(1);
          break;
        case "KeyX":
          hooks.onXray();
          break;
        case "KeyT":
          hooks.onCycleDelay();
          break;
        case "KeyG":
          hooks.onToggleStats();
          break;
        case "KeyE":
          hooks.onAction();
          break;
        case "KeyM":
          hooks.onMap();
          break;
        case "KeyF":
          hooks.onDetonate(true);
          break;
        case "Space":
          this.useHeld = true;
          hooks.onUse();
          e.preventDefault();
          break;
      }
      if (/^(Key[WASD]|Arrow|Shift)/.test(e.code))
        this.setMode("desktop");
    });
    addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
      if (e.code === "KeyF")
        hooks.onDetonate(false);
      if (e.code === "Space")
        this.useHeld = false;
    });
    addEventListener("blur", () => {
      this.keys.clear();
      this.useHeld = false;
      hooks.onDetonate(false);
    });
  }
  setMode(m) {
    if (m === this.mode)
      return;
    this.mode = m;
    if (m === "desktop") {
      this.move.x = this.move.y = 0;
      this.sprint = false;
      this.joy.base.classList.remove("on");
      this.joyId = this.lookId = -1;
    }
    this.hooks.onModeChange(m);
  }
  update() {
    if (this.mode !== "desktop")
      return;
    const k = this.keys;
    const x = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    const y = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    const l = Math.hypot(x, y) || 1;
    this.move.x = x / l;
    this.move.y = y / l;
    this.sprint = k.has("ShiftLeft") || k.has("ShiftRight");
  }
  takeLook() {
    const r = { x: this.lookX, y: this.lookY };
    this.lookX = this.lookY = 0;
    return r;
  }
  requestLock() {
    if (this.mode === "desktop")
      this.canvas.requestPointerLock?.();
  }
}

// src-snap/ui.ts
var $ = (id) => {
  const e = document.getElementById(id);
  if (!e)
    throw new Error(`index.html 缺少元素 #${id}`);
  return e;
};
var f1 = (x) => x.toFixed(1).padStart(5);

class UI {
  cb;
  useHeld = false;
  toastEl = $("toast");
  toastTimer = 0;
  statsEl = $("stats");
  statsText = $("stats-text");
  lastStats = 0;
  holdRaf = 0;
  holdStart = 0;
  holding = false;
  tools = [$("tool-0"), $("tool-1")];
  boom = $("tool-boom");
  mapCanvas = $("map-canvas");
  mapData = null;
  mapBg = null;
  elevBuilt = 0;
  elevBtns = [];
  constructor(cb) {
    this.cb = cb;
    this.tools.forEach((el, i) => el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      cb.onTool(i);
    }));
    const b = this.boom;
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      this.startDetonateHold();
    });
    for (const ev of ["pointerup", "pointercancel", "lostpointercapture"])
      b.addEventListener(ev, () => this.stopDetonateHold());
    const use = $("btn-use");
    use.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      use.setPointerCapture(e.pointerId);
      this.useHeld = true;
      use.classList.add("down");
      cb.onUseDown();
    });
    const up = () => {
      if (!this.useHeld)
        return;
      this.useHeld = false;
      use.classList.remove("down");
      cb.onUseUp();
    };
    for (const ev of ["pointerup", "pointercancel", "lostpointercapture"])
      use.addEventListener(ev, up);
    const xr = $("btn-xray");
    xr.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const on = !xr.classList.contains("active");
      cb.onXray(on);
    });
    $("btn-quality").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      cb.onQuality();
    });
    $("btn-delay").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      cb.onDelay();
    });
    $("btn-restart").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      cb.onRestart();
    });
    $("btn-data").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      cb.onData();
    });
    $("btn-stats").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.toggleStats();
    });
    $("btn-data-close").addEventListener("pointerdown", () => $("overlay-data").classList.remove("show"));
    $("btn-copy").addEventListener("pointerdown", async () => {
      const ta = $("data-text");
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      try {
        await navigator.clipboard.writeText(ta.value);
        this.toast("已复制");
      } catch {
        try {
          document.execCommand("copy");
          this.toast("已复制");
        } catch {
          this.toast("请长按文本手动复制");
        }
      }
    });
    $("btn-start").addEventListener("pointerup", (e) => {
      e.preventDefault();
      cb.onStart();
    });
    $("btn-act").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      cb.onAction();
    });
    $("btn-map").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      cb.onMap();
    });
    $("btn-map-close").addEventListener("pointerdown", () => $("overlay-map").classList.remove("show"));
    $("elev-open").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      cb.onElevDoor(true);
    });
    $("elev-close").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      cb.onElevDoor(false);
    });
    this.mapCanvas.addEventListener("pointerdown", (e) => this.onMapTap(e));
  }
  setTool(t) {
    this.tools.forEach((el, i) => el.classList.toggle("active", i === t));
  }
  setXray(on) {
    $("btn-xray").classList.toggle("active", on);
  }
  setCharges(n, max, delay, armed) {
    $("chip-charges").textContent = armed ? `引爆序列中 · ${n}` : `雷 ${n}/${max}`;
    $("btn-delay").textContent = `延时 ${delay.toFixed(1)}s`;
    $("chip-charges").classList.toggle("armed", armed);
  }
  setQuality(label, auto) {
    $("btn-quality").textContent = `画质 ${label}${auto ? "·自动" : ""}`;
  }
  setCrosshair(hit) {
    $("crosshair").classList.toggle("hit", hit);
  }
  setMode(m) {
    document.body.dataset.input = m;
  }
  setLocked(locked) {
    document.body.classList.toggle("locked", locked);
  }
  toast(msg, ms = 1900) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove("show"), ms);
  }
  setLoading(msg) {
    const el = $("loading");
    if (msg === null) {
      el.classList.add("hide");
      return;
    }
    el.classList.remove("hide");
    $("loading-text").textContent = msg;
  }
  showStart(show) {
    $("overlay-start").classList.toggle("hide", !show);
  }
  fatal(msg) {
    $("fatal-text").textContent = msg;
    $("fatal").classList.add("show");
  }
  showData(text) {
    $("data-text").value = text;
    $("overlay-data").classList.add("show");
  }
  toggleStats() {
    this.statsEl.classList.toggle("collapsed");
  }
  setAction(label) {
    const b = $("btn-act");
    if (label === null) {
      b.classList.add("hide");
      return;
    }
    b.classList.remove("hide");
    if (b.dataset.l !== label) {
      b.dataset.l = label;
      $("act-label").textContent = label;
    }
  }
  setObjective(text) {
    const o = $("objective");
    if (o.textContent !== text)
      o.textContent = text;
  }
  updateElevator(v) {
    const p = $("elev-panel");
    if (!v) {
      p.classList.remove("show");
      return;
    }
    if (this.elevBuilt !== v.floors) {
      const grid = $("elev-grid");
      grid.textContent = "";
      this.elevBtns = [];
      for (let f = v.floors - 1;f >= 0; f--) {
        const b = document.createElement("button");
        b.textContent = String(f + 1);
        b.className = "ebtn";
        b.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          this.cb.onElevFloor(f);
        });
        grid.appendChild(b);
        this.elevBtns[f] = b;
      }
      this.elevBuilt = v.floors;
    }
    p.classList.add("show");
    this.elevBtns.forEach((b, f) => {
      b.classList.toggle("lit", v.car[f]);
      b.classList.toggle("here", f === v.current);
    });
    $("elev-disp").textContent = v.status === "ok" ? `${v.current + 1}${v.dir > 0 ? " ▲" : v.dir < 0 ? " ▼" : ""}` : "故障";
    $("elev-disp").classList.toggle("bad", v.status !== "ok");
  }
  showMap(d) {
    this.mapData = d;
    const c = this.mapCanvas, { width: W, height: H } = c;
    if (!this.mapBg) {
      const bg = document.createElement("canvas");
      bg.width = W;
      bg.height = H;
      const x = bg.getContext("2d"), img = x.createImageData(W, H);
      for (let j = 0;j < H; j++)
        for (let i = 0;i < W; i++) {
          const wx = -700 + i / W * 1400, wz = -700 + j / H * 1200, h = d.height(wx, wz), k = (j * W + i) * 4;
          let r = 14, g = 54, b = 82;
          if (h > -14) {
            r = 30;
            g = 98;
            b = 118;
          }
          if (h > -1.6) {
            r = 202;
            g = 186;
            b = 140;
          }
          if (h > 1.8) {
            r = 86 + h * 1.2;
            g = 122 + h;
            b = 84;
          }
          if (h === 0 && Math.abs(wx) < 300 && wz > -400 && wz < 170) {
            r = 52;
            g = 62;
            b = 70;
          }
          img.data[k] = r;
          img.data[k + 1] = g;
          img.data[k + 2] = b;
          img.data[k + 3] = 255;
        }
      x.putImageData(img, 0, 0);
      this.mapBg = bg;
    }
    this.drawMap();
    const list = $("map-list");
    list.textContent = "";
    for (const t of d.dest) {
      const b = document.createElement("button");
      b.className = "chipbtn";
      b.textContent = t.name;
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.cb.onTravel(t.id);
      });
      list.appendChild(b);
    }
    $("overlay-map").classList.add("show");
  }
  drawMap() {
    const d = this.mapData, c = this.mapCanvas, x = c.getContext("2d"), { width: W, height: H } = c;
    const sx = (wx) => (wx + 700) / 1400 * W, sz = (wz) => (wz + 700) / 1200 * H;
    x.drawImage(this.mapBg, 0, 0);
    for (const l of d.lots) {
      x.fillStyle = l.zone === "cbd" ? "#b9dce6" : l.zone === "residential" ? "#d8cfc0" : l.zone === "mall" ? "#e6c88a" : l.zone === "port" ? "#9aa6ab" : "#cdb59b";
      x.fillRect(sx(l.x - l.w / 2), sz(l.z - l.d / 2), Math.max(1.5, l.w / 1400 * W), Math.max(1.5, l.d / 1200 * H));
    }
    x.fillStyle = "#f0c15a";
    for (const t of d.dest) {
      x.beginPath();
      x.arc(sx(t.x), sz(t.z), 4, 0, 6.283);
      x.fill();
    }
    x.save();
    x.translate(sx(d.player.x), sz(d.player.z));
    x.rotate(-d.player.yaw);
    x.fillStyle = "#7fd6e0";
    x.strokeStyle = "#06141a";
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(0, -8);
    x.lineTo(6, 7);
    x.lineTo(0, 3);
    x.lineTo(-6, 7);
    x.closePath();
    x.stroke();
    x.fill();
    x.restore();
  }
  onMapTap(e) {
    if (!this.mapData)
      return;
    const r = this.mapCanvas.getBoundingClientRect(), W = this.mapCanvas.width, H = this.mapCanvas.height;
    const px = (e.clientX - r.left) / r.width * W, pz = (e.clientY - r.top) / r.height * H;
    let best = null, bd = 28 * (W / r.width);
    for (const t of this.mapData.dest) {
      const dx = (t.x + 700) / 1400 * W - px, dz = (t.z + 700) / 1200 * H - pz, d = Math.hypot(dx, dz);
      if (d < bd) {
        bd = d;
        best = t.id;
      }
    }
    if (best)
      this.cb.onTravel(best);
  }
  hideMap() {
    $("overlay-map").classList.remove("show");
  }
  startDetonateHold() {
    if (this.holding)
      return;
    this.holding = true;
    this.holdStart = performance.now();
    this.boom.classList.add("down");
    const total = CONFIG.tools.holdToDetonate * 1000;
    const loop = () => {
      if (!this.holding)
        return;
      const p = Math.min(1, (performance.now() - this.holdStart) / total);
      this.boom.style.setProperty("--p", String(p));
      this.cb.onHoldProgress(p);
      if (p >= 1) {
        this.stopDetonateHold();
        this.cb.onDetonate();
        return;
      }
      this.holdRaf = requestAnimationFrame(loop);
    };
    this.holdRaf = requestAnimationFrame(loop);
  }
  stopDetonateHold() {
    this.holding = false;
    cancelAnimationFrame(this.holdRaf);
    this.boom.classList.remove("down");
    this.boom.style.setProperty("--p", "0");
    this.cb.onHoldProgress(0);
  }
  updateStats(v) {
    const now = performance.now();
    if (now - this.lastStats < 1000 / CONFIG.perf.panelHz)
      return;
    this.lastStats = now;
    const { win: w, cpu: c } = v;
    const L = [
      `FPS ${w.fps.toFixed(0).padStart(3)}  画质 ${v.tierLabel}${v.auto ? "·自动" : ""}  ${v.res} @${v.dpr.toFixed(2)}x${v.lag ? "  ⚠模拟变慢" : ""}`,
      `帧间隔  avg ${f1(w.avg)}  P95 ${f1(w.p95)}  max ${f1(w.max)} ms`,
      `CPU  求解 ${c.solver.toFixed(2)} 物理 ${c.physics.toFixed(2)} 同步 ${c.sync.toFixed(2)} 渲染 ${c.render.toFixed(2)} = ${c.total.toFixed(1)} (max ${c.max.toFixed(0)})`,
      `刚体 ${v.bodies}/${v.cap}  活动 ${v.awake}  draw ${v.draws}  tri ${(v.tris / 1000).toFixed(0)}k`
    ];
    if (v.live)
      L.push(`▶ 坍塌中 ${v.phase}  avg ${f1(v.live.avg)}  P95 ${f1(v.live.p95)}  max ${f1(v.live.max)} ms  (${v.live.n} 帧)`);
    if (v.last) {
      const k = v.last;
      L.push(`■ 上次坍塌 ${k.seconds.toFixed(1)}s  间隔 avg ${f1(k.avg)}  P95 ${f1(k.p95)}  max ${f1(k.max)} ms`);
      L.push(`   物理步 P95 ${f1(k.physP95)}  max ${f1(k.physMax)} ms  峰值刚体 ${k.peakBodies}  档位 ${k.tier}${k.tierChanged ? " ⚠期间换档" : ""}`);
    } else if (!v.live)
      L.push("□ 还没有坍塌数据：接任务 → 布雷 → 长按引爆");
    L.push(v.extra);
    this.statsText.textContent = L.join(`
`);
  }
}

// src-snap/perf.ts
function pctl(src, n) {
  if (n === 0)
    return { n: 0, avg: 0, p95: 0, p99: 0, max: 0, fps: 0 };
  const a = new Float32Array(n);
  let sum = 0;
  for (let i = 0;i < n; i++) {
    a[i] = src[i];
    sum += a[i];
  }
  a.sort();
  const q = (p) => a[Math.min(n - 1, Math.floor(p * (n - 1)))];
  const avg = sum / n;
  return { n, avg, p95: q(0.95), p99: q(0.99), max: a[n - 1], fps: avg > 0 ? 1000 / avg : 0 };
}

class Perf {
  ring = new Float32Array(CONFIG.perf.window);
  head = 0;
  count = 0;
  stage = { input: 0, solver: 0, physics: 0, sync: 0, render: 0, cpu: 0 };
  cpuMax = 0;
  cFrames = [];
  cPhys = [];
  collapseActive = false;
  cStart = 0;
  cPeak = 0;
  cTierChanged = false;
  lastCollapse = null;
  frame(ms) {
    this.ring[this.head] = ms;
    this.head = (this.head + 1) % this.ring.length;
    this.count = Math.min(this.count + 1, this.ring.length);
    if (this.collapseActive)
      this.cFrames.push(ms);
  }
  setStage(k, ms) {
    this.stage[k] += (ms - this.stage[k]) * 0.1;
  }
  cpuSample(ms) {
    this.setStage("cpu", ms);
    if (ms > this.cpuMax)
      this.cpuMax = ms;
  }
  physSample(ms, bodies) {
    if (!this.collapseActive)
      return;
    this.cPhys.push(ms);
    if (bodies > this.cPeak)
      this.cPeak = bodies;
  }
  window() {
    return pctl(this.ring, this.count);
  }
  collapseLive() {
    return this.collapseActive ? pctl(this.cFrames, this.cFrames.length) : null;
  }
  beginCollapse() {
    if (this.collapseActive)
      return;
    this.collapseActive = true;
    this.cFrames = [];
    this.cPhys = [];
    this.cPeak = 0;
    this.cTierChanged = false;
    this.cStart = performance.now();
  }
  markTierChanged() {
    this.cTierChanged = true;
  }
  endCollapse(tier) {
    if (!this.collapseActive)
      return null;
    this.collapseActive = false;
    const f = pctl(this.cFrames, this.cFrames.length), p = pctl(this.cPhys, this.cPhys.length);
    this.lastCollapse = {
      seconds: (performance.now() - this.cStart) / 1000,
      frames: f.n,
      avg: f.avg,
      p95: f.p95,
      p99: f.p99,
      max: f.max,
      physP95: p.p95,
      physMax: p.max,
      peakBodies: this.cPeak,
      tier,
      tierChanged: this.cTierChanged
    };
    return this.lastCollapse;
  }
  report(extra) {
    const w = this.window(), c = this.lastCollapse, f = (x) => x.toFixed(1);
    const lines = [
      "RUIN 第0阶段原型 · 性能报告",
      ...Object.entries(extra).map(([k, v]) => `${k}: ${v}`),
      `UA: ${navigator.userAgent}`,
      `screen: ${screen.width}x${screen.height} @dpr ${devicePixelRatio} · viewport ${innerWidth}x${innerHeight}`,
      `cores: ${navigator.hardwareConcurrency ?? "?"} · memory(GB): ${navigator.deviceMemory ?? "?"}`,
      `[滚动窗口 ${w.n} 帧] 间隔 avg ${f(w.avg)} · P95 ${f(w.p95)} · P99 ${f(w.p99)} · max ${f(w.max)} ms · ${f(w.fps)} fps`,
      `[CPU 平均] solver ${this.stage.solver.toFixed(2)} · physics ${this.stage.physics.toFixed(2)} · sync ${this.stage.sync.toFixed(2)} · render ${this.stage.render.toFixed(2)} · 总 ${this.stage.cpu.toFixed(2)} ms（最大 ${f(this.cpuMax)}）`
    ];
    if (c)
      lines.push(`[上次坍塌 ${f(c.seconds)}s / ${c.frames} 帧 / 档位 ${c.tier}${c.tierChanged ? "（期间换档，数据不可靠）" : ""}] 间隔 avg ${f(c.avg)} · P95 ${f(c.p95)} · P99 ${f(c.p99)} · max ${f(c.max)} ms；物理步 P95 ${f(c.physP95)} · max ${f(c.physMax)} ms；活跃刚体峰值 ${c.peakBodies}`);
    else
      lines.push("[上次坍塌] 尚无");
    return lines.join(`
`);
  }
}

// src-snap/interact.ts
function findInteraction(c) {
  const p = c.player, b = c.world.buildingAt(p.x, p.z);
  if (!b || b.isRiding)
    return null;
  const E = b.layout.elevator;
  if (p.z < E.frontZ || Math.abs(p.x - E.cx) > E.hw + 0.8)
    return null;
  const f = b.nearHallPanel(p.x, p.y, p.z);
  if (f < 0)
    return null;
  const el = b.elevator;
  if (el.status !== "ok")
    return { id: "hall", label: "电梯停运", run: () => c.toast(el.status === "jammed" ? "导轨受损，安全钳已制动" : "电梯已损毁") };
  const here = el.levelFloor() === f;
  return {
    id: "hall",
    label: here ? el.doorState === "open" ? "保持开门" : "电梯开门" : el.hall[f] ? "电梯正赶来" : "呼叫电梯",
    run: () => {
      el.pressHall(f);
      if (!here)
        c.toast(`电梯 ${el.displayFloor() + 1}F → ${f + 1}F`);
    }
  };
}

// src-snap/main.ts
var DT = CONFIG.sim.dt;
var $2 = (id) => document.getElementById(id);
var nextTick = () => new Promise((r) => setTimeout(r, 0));
function pickInitialTier() {
  const q = CONFIG.quality;
  if (q.initial !== "auto")
    return q.initial;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const mobile = ios || /Android|Mobile/i.test(ua) || matchMedia("(pointer: coarse)").matches;
  if (!mobile)
    return q.desktopDefault;
  const mem = navigator.deviceMemory;
  if (mem !== undefined && mem <= 2 || (navigator.hardwareConcurrency || 4) <= 4)
    return q.lowEndDefault;
  return q.mobileDefault;
}
var ui;
var renderer;
var kit;
var vm;
var fx;
var mats;
var physics;
var world;
var input;
var player = new Player;
var perf = new Perf;
var tierName = pickInitialTier();
var tierAuto = CONFIG.quality.initial === "auto";
var tier = CONFIG.tiers[tierName];
var dpr = 1;
var resScale = 1;
var tool = 0;
var delayIdx = 1;
var xray = false;
var started = false;
var nextHammer = 0;
var mood = 0;
var moodShown = 0;
var shake = 0;
var lagging = false;
var simAcc = 0;
var lastT = 0;
var skipFrame = true;
var hoverTick = 0;
var chargeUiT = 0;
var uiT = 0;
var interactT = 0;
var collapseT = 0;
var quiet = 0;
var qFrames = 0;
var qT0 = 0;
var qStrikes = 0;
var graceUntil = 0;
var drFrames = 0;
var drT0 = 0;
var drMs = 0;
var interaction = null;
var ridingBuilding = null;
var rider = new CabinRider;
var riderB = null;
var riderSettle = 0;
var riderWorldPos = [0, 0, 0];
rider.ev.onImpact = (mag) => {
  addShake(player.x, player.y, player.z, Math.min(1.1, mag * 0.085));
  if (mag > 7)
    mood = Math.min(1, mood + 0.12);
};
var camEyeY = 0;
function placeCamera() {
  const amp = shake * shake * 0.16, r = () => (Math.random() - 0.5) * 2, cam = kit.camera;
  camEyeY = player.eyeY();
  cam.position.set(player.x + r() * amp, camEyeY + r() * amp, player.z + r() * amp);
  cam.rotation.set(player.pitch + r() * amp * 0.05, player.yaw + r() * amp * 0.05, r() * amp * 0.08);
}
function updateRider(dt) {
  let b = riderB;
  if (b && !b.cabinAccidentLive(player.x, player.y, player.z)) {
    riderB = null;
    b = null;
  }
  if (!b) {
    for (const bb of world.activation.all())
      if (bb.cabinAccidentLive(player.x, player.y, player.z)) {
        b = bb;
        break;
      }
  }
  if (!b)
    return false;
  const f = b.cabinFrame(dt);
  if (!f) {
    riderB = null;
    return false;
  }
  if (riderB !== b) {
    riderB = b;
    riderSettle = 0;
    const d = qRot2(qInv(f.q), [player.x - f.px, player.y - f.py, player.z - f.pz]);
    rider.enter(d[0], Math.max(0, d[1]), d[2]);
  }
  const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
  let wx = input.move.x * cy - input.move.y * sy, wz = -input.move.x * sy - input.move.y * cy;
  const wl = Math.hypot(wx, wz);
  if (wl > 1) {
    wx /= wl;
    wz /= wl;
  }
  const loc = qRot2(qInv(f.q), [wx, 0, wz]);
  rider.update(dt, f, loc[0], loc[2], CONFIG.player.walk);
  rider.world(f, riderWorldPos);
  player.x = riderWorldPos[0];
  player.y = riderWorldPos[1];
  player.z = riderWorldPos[2];
  player.vy = 0;
  player.grounded = rider.grounded;
  player.riding = true;
  if (f.status !== "falling" && rider.grounded && Math.abs(rider.vy) < 0.05) {
    riderSettle += dt;
    if (riderSettle > 1.2) {
      b.endRiderSession();
      riderB = null;
    }
  } else
    riderSettle = 0;
  return true;
}
var aimO = new THREE17.Vector3;
var aimD = new THREE17.Vector3;
function aimRay() {
  aimO.set(player.x, player.eyeY(), player.z);
  const cp = Math.cos(player.pitch);
  aimD.set(-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp);
}
var activeB = () => {
  let best = null, bd = 1e9;
  for (const b of world.activation.all()) {
    if (b.mode !== "active")
      continue;
    const d = Math.hypot(b.lot.x - player.x, b.lot.z - player.z);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
};
function pickTarget() {
  aimRay();
  let best = null;
  for (const b of world.activation.all()) {
    if (b.mode !== "active")
      continue;
    const p = b.pick(aimO, aimD, CONFIG.tools.reach);
    if (p && (!best || p.dist < best.p.dist))
      best = { b, p };
  }
  return best;
}
function chargeB() {
  let best = null, bd = 1e9;
  for (const b of world.activation.all()) {
    if (b.chargeCount === 0)
      continue;
    const d = Math.hypot(b.lot.x - player.x, b.lot.z - player.z);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}
function sceneryAimName() {
  let bd = 15, name = null;
  const o = [aimO.x, aimO.y, aimO.z], d = [aimD.x, aimD.y, aimD.z];
  for (const l of world.plan.lots) {
    if (l.archetype)
      continue;
    const mins = [l.x - l.w / 2, -2, l.z - l.d / 2], maxs = [l.x + l.w / 2, l.floors * l.storyH + 1, l.z + l.d / 2];
    let tmin = 0, tmax = bd, hit = true;
    for (let i = 0;i < 3 && hit; i++) {
      if (Math.abs(d[i]) < 0.00000001) {
        if (o[i] < mins[i] || o[i] > maxs[i])
          hit = false;
      } else {
        let t1 = (mins[i] - o[i]) / d[i], t2 = (maxs[i] - o[i]) / d[i];
        if (t1 > t2) {
          const tt = t1;
          t1 = t2;
          t2 = tt;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax)
          hit = false;
      }
    }
    if (hit && tmin < bd) {
      bd = tmin;
      name = l.name;
    }
  }
  return name;
}
var sceneryToast = (name) => `「${name}」是远景楼，拆不了；能拆的楼有金色安全线`;
function useTool() {
  if (!started)
    return;
  const T = CONFIG.tools;
  if (tool === 0) {
    const t = performance.now() / 1000;
    if (t < nextHammer)
      return;
    nextHammer = t + T.hammerCooldown;
    vm.swing(() => {
      const hit = pickTarget();
      if (hit)
        hit.b.hammer(hit.p);
      else {
        const sn = sceneryAimName();
        if (sn)
          ui.toast(sceneryToast(sn));
      }
    });
  } else {
    const hit = pickTarget();
    if (!hit) {
      const sn = sceneryAimName();
      ui.toast(sn ? sceneryToast(sn) : "靠近一点，对准柱子、井壁、楼板或墙");
      return;
    }
    const r = hit.b.placeCharge(hit.p, T.delays[delayIdx]);
    if (r === "full")
      ui.toast("装药已满");
    else if (r === "armed")
      ui.toast("引爆序列进行中，不能再布雷");
    else {
      vm.punch();
      refreshChargeUi();
    }
  }
}
function setTool(t) {
  tool = t;
  ui.setTool(t);
  vm.setTool(t);
}
function setXray(on) {
  xray = on;
  for (const b of world.activation.all())
    b.setXray(on && b.mode === "active");
  ui.setXray(on);
}
function cycleDelay() {
  delayIdx = (delayIdx + 1) % CONFIG.tools.delays.length;
  refreshChargeUi();
  ui.toast(`新装药延时 ${CONFIG.tools.delays[delayIdx].toFixed(1)} 秒`);
}
function refreshChargeUi() {
  const b = chargeB() ?? activeB();
  ui.setCharges(b?.chargeCount ?? 0, CONFIG.tools.maxCharges, CONFIG.tools.delays[delayIdx], b?.armed ?? false);
}
function detonate() {
  if (!started)
    return;
  const b = chargeB() ?? activeB();
  if (!b) {
    ui.toast("附近没有可拆的楼");
    return;
  }
  if (CONFIG.tools.requireSafeDistance && !b.isSafe(player.x, player.z)) {
    ui.toast("先退到金色安全线外再引爆");
    return;
  }
  const n = b.detonate();
  if (n === 0)
    ui.toast("还没有布雷");
  else if (n < 0)
    ui.toast("引爆序列进行中");
  else
    ui.toast(`引爆序列启动 · ${n} 枚`);
  refreshChargeUi();
}
function doAction() {
  interaction = computeInteraction();
  interaction?.run();
}
function computeInteraction() {
  aimRay();
  const a = activeB();
  return findInteraction({
    world,
    player,
    aim: aimD,
    eye: aimO,
    canFinish: false,
    onActivate: (b) => {
      const t0 = performance.now(), r = world.activation.activate(b.lot.id);
      if (r === "ok") {
        setTool(0);
        refreshChargeUi();
        ui.toast(`任务开始：${b.lot.name}（激活耗时 ${(performance.now() - t0).toFixed(0)}ms）`, 3200);
      } else
        ui.toast(r === "busy" ? "先完成当前任务" : "这栋楼现在不能激活");
    },
    onFinish: () => {
      if (world.activation.finishActive()) {
        ui.toast("任务完成：废墟已固化，求解器与物理已回收", 3200);
        refreshChargeUi();
      }
    },
    toast: (m) => ui.toast(m)
  });
}
function resetNearest() {
  const a = activeB();
  let id = a?.lot.id ?? null, bd = 160;
  if (!id)
    for (const b of world.activation.all()) {
      const d = Math.hypot(b.lot.x - player.x, b.lot.z - player.z);
      if (d < bd) {
        bd = d;
        id = b.lot.id;
      }
    }
  if (!id) {
    ui.toast("附近没有可重置的地块");
    return;
  }
  world.activation.reset(id);
  perf.collapseActive = false;
  setXray(false);
  refreshChargeUi();
  const s = world.safeSpot(player.x, player.z);
  player.teleport(s.x, s.y, s.z);
  ui.toast("地块已重置");
}
function travel(id) {
  const d = world.destinations.find((x) => x.id === id);
  if (!d)
    return;
  const y = Math.max(0, world.sampleHeight(d.x, d.z));
  player.teleport(d.x, y, d.z);
  player.yaw = 0;
  player.pitch = 0;
  world.activation.update(d.x, d.z, true);
  world.terrain.prewarm(d.x, d.z);
  ui.hideMap();
  ui.toast(`已到达：${d.name}`);
}
function openMap() {
  ui.showMap({
    dest: world.destinations,
    lots: world.plan.lots.map((l) => ({ x: l.x, z: l.z, w: l.w, d: l.d, zone: l.zone })),
    player: { x: player.x, z: player.z, yaw: player.yaw },
    height: (x, z) => world.sampleHeight(x, z)
  });
}
function addShake(x, y, z, s) {
  const d = Math.hypot(x - player.x, y - player.eyeY(), z - player.z);
  shake = Math.max(shake, Math.min(1.2, s / (1 + d * 0.09)));
}
function startCollapse() {
  if (perf.collapseActive)
    return;
  perf.beginCollapse();
  collapseT = 0;
  quiet = 0;
}
var hooks = {
  onBlast: (x, y, z) => {
    addShake(x, y, z, 1.1);
    mood = Math.min(1, mood + 0.45);
    startCollapse();
  },
  onImpact: (x, y, z, s) => addShake(x, y, z, s),
  onFail: (ev) => {
    mood = Math.min(1, mood + 0.35);
    startCollapse();
    ui.toast(ev.mode === 2 /* Overturn */ ? "楼体失稳 · 倾覆" : ev.mode === 3 /* SlabPunch */ ? "楼板被炸穿" : "楼体失稳 · 压溃", 2600);
  },
  onToast: (m) => ui.toast(m),
  onCabinDetached: () => ui.toast("电梯随楼体一起坠落", 2400),
  onCabinCrash: (sp, x, y, z) => {
    addShake(x, y, z, 0.9);
    fx.dust.emit(x, y + 0.6, z, Math.round(40 * (tier.dust / 1400)), { speed: 4, size: 2.4, life: 5 });
    ui.toast(`电梯坠毁（撞击 ${sp.toFixed(0)} m/s）`, 2600);
  }
};
function resize() {
  const c = renderer.domElement, w = Math.max(1, c.clientWidth), h = Math.max(1, c.clientHeight);
  dpr = Math.min(devicePixelRatio || 1, tier.dprMax) * resScale;
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  kit.resize(w, h);
}
function applyTier(name) {
  if (name !== tierName && perf.collapseActive)
    perf.markTierChanged();
  tierName = name;
  tier = CONFIG.tiers[name];
  kit.applyTier(tier);
  mats.setIBL(tier.envMap && !!kit.scene.environment);
  fx.dust.setCapacity(tier.dust);
  fx.bits.setCapacity(tier.bits);
  if (world)
    world.setTier(tier);
  resScale = 1;
  resize();
  ui.setQuality(tier.label, tierAuto);
  graceUntil = performance.now() + CONFIG.quality.graceSec * 1000;
  qFrames = 0;
  qT0 = performance.now();
  qStrikes = 0;
  drFrames = 0;
  drT0 = performance.now();
  drMs = 0;
}
function cycleQuality() {
  const order = ["auto", "high", "mid", "low"];
  const next = order[(order.indexOf(tierAuto ? "auto" : tierName) + 1) % order.length];
  if (next === "auto") {
    tierAuto = true;
    applyTier(tierName);
    ui.toast("画质：自动（只降不升）");
  } else {
    tierAuto = false;
    applyTier(next);
    ui.toast(`画质：${CONFIG.tiers[next].label}`);
  }
}
function autoQuality(now, frameMs) {
  const Q = CONFIG.quality;
  if (perf.collapseActive || now < graceUntil || !started) {
    qFrames = 0;
    qT0 = now;
    drFrames = 0;
    drT0 = now;
    drMs = 0;
    return;
  }
  if (tierAuto && Q.dynRes.enabled) {
    drFrames++;
    drMs += frameMs;
    if ((now - drT0) / 1000 >= Q.dynRes.evalSec) {
      const avg = drMs / drFrames;
      drFrames = 0;
      drMs = 0;
      drT0 = now;
      if (avg > Q.dynRes.downMs && resScale > Q.dynRes.min) {
        resScale = Math.max(Q.dynRes.min, resScale - Q.dynRes.step);
        resize();
      } else if (avg < Q.dynRes.upMs && resScale < 1) {
        resScale = Math.min(1, resScale + Q.dynRes.step);
        resize();
      }
    }
  }
  if (!tierAuto || !Q.autoDown)
    return;
  qFrames++;
  const el = (now - qT0) / 1000;
  if (el < Q.windowSec)
    return;
  const fps = qFrames / el;
  qFrames = 0;
  qT0 = now;
  qStrikes = fps < Q.downFps && resScale <= Q.dynRes.min + 0.000001 ? qStrikes + 1 : 0;
  if (qStrikes >= Q.strikes && tierName !== "low") {
    const next = tierName === "high" ? "mid" : "low";
    applyTier(next);
    ui.toast(`帧率偏低（${fps.toFixed(0)}），自动降到「${CONFIG.tiers[next].label}」档`, 2600);
  }
}
function frame(tNow) {
  requestAnimationFrame(frame);
  const cpu0 = performance.now();
  if (skipFrame) {
    lastT = tNow;
    skipFrame = false;
    return;
  }
  const raw = tNow - lastT;
  lastT = tNow;
  perf.frame(raw);
  const dt = Math.min(raw / 1000, 0.1);
  const i0 = performance.now();
  if (started) {
    input.update();
    const lk = input.takeLook();
    player.look(lk.x, lk.y);
    player.update(dt, riderB ? 0 : input.move.x, riderB ? 0 : input.move.y, input.sprint, world.walk);
    if ((input.useHeld || ui.useHeld) && tool === 0)
      useTool();
  }
  shake = Math.max(0, shake - dt * CONFIG.look.shakeDecay * (0.35 + shake));
  placeCamera();
  perf.setStage("input", performance.now() - i0);
  let acc = simAcc + dt, steps = 0, solverMs = 0, physMs = 0;
  lagging = false;
  while (acc >= DT) {
    if (steps >= tier.maxSubSteps) {
      acc = 0;
      lagging = true;
      break;
    }
    const t = world.stepSim(DT, player.x, player.y, player.z);
    solverMs += t.solver;
    physMs += t.physics;
    if (perf.collapseActive) {
      const a = activeB();
      perf.physSample(t.physics, a?.stats().bodies ?? 0);
      collapseT += DT;
      quiet = a && a.isActive() ? 0 : quiet + DT;
      if (quiet >= CONFIG.sim.settleSeconds && collapseT > 1.5 || collapseT > CONFIG.sim.collapseTimeout) {
        const rep = perf.endCollapse(tier.label);
        if (rep)
          ui.toast(`坍塌结束 · P95 ${rep.p95.toFixed(1)}ms · 最大 ${rep.max.toFixed(1)}ms`, 3600);
      }
    }
    acc -= DT;
    steps++;
  }
  simAcc = acc;
  perf.setStage("solver", solverMs);
  perf.setStage("physics", physMs);
  if (started && updateRider(dt))
    placeCamera();
  const cam = kit.camera;
  const s0 = performance.now();
  world.syncVisuals(dt);
  world.update(player.x, player.z, cam.position.x, cam.position.z, moodShown);
  if (started && !xray && (++hoverTick & 1) === 0) {
    const hit = pickTarget();
    for (const b of world.activation.all())
      b.setHover(hit && hit.b === b ? hit.p.node : -1);
    ui.setCrosshair(!!hit);
  } else if ((++hoverTick & 7) === 0)
    ui.setCrosshair(false);
  fx.dust.update();
  fx.bits.update(dt);
  fx.flash.update(dt);
  perf.setStage("sync", performance.now() - s0);
  mood = Math.min(1, mood + fx.dust.takeLevel() * 0.0007);
  mood = Math.max(0, mood - dt / CONFIG.look.moodDecaySec);
  moodShown += (mood - moodShown) * Math.min(1, dt * 2.5);
  kit.setMood(moodShown);
  kit.follow(player.x, camEyeY, player.z);
  const r0 = performance.now();
  vm.update(dt, cam, player.walkPhase, player.speed);
  renderer.info.reset();
  renderer.clear();
  renderer.render(kit.scene, cam);
  renderer.clearDepth();
  renderer.render(vm.scene, cam);
  perf.setStage("render", performance.now() - r0);
  perf.cpuSample(performance.now() - cpu0);
  interactT -= dt;
  if (started && interactT <= 0) {
    interactT = 0.12;
    interaction = computeInteraction();
    ui.setAction(interaction ? interaction.label : null);
  }
  uiT -= dt;
  if (uiT <= 0) {
    uiT = 0.1;
    updateHud();
  }
  chargeUiT -= dt;
  if (chargeUiT <= 0) {
    refreshChargeUi();
    chargeUiT = 0.25;
  }
  autoQuality(tNow, raw);
  const st = activeB()?.stats() ?? { bodies: 0, awake: 0, charges: 0 }, live = perf.collapseLive();
  const modes = { dormant: 0, active: 0, ruin: 0 };
  for (const b of world.activation.all())
    modes[b.mode]++;
  ui.updateStats({
    tierLabel: tier.label,
    auto: tierAuto,
    dpr,
    res: `${Math.round(renderer.domElement.clientWidth * dpr)}×${Math.round(renderer.domElement.clientHeight * dpr)}`,
    win: perf.window(),
    cpu: { solver: perf.stage.solver, physics: perf.stage.physics, sync: perf.stage.sync, render: perf.stage.render, total: perf.stage.cpu, max: perf.cpuMax },
    bodies: st.bodies,
    cap: tier.activeBodies,
    awake: st.awake,
    draws: renderer.info.render.calls,
    tris: renderer.info.render.triangles,
    live,
    last: perf.lastCollapse,
    phase: `${collapseT.toFixed(1)}s`,
    lag: lagging,
    extra: `世界 地形块 ${world.terrain.chunkCount} · 实景楼 休眠${modes.dormant}/激活${modes.active}/废墟${modes.ruin} · 分辨率×${resScale.toFixed(2)}`
  });
}
function updateHud() {
  ridingBuilding = null;
  for (const b of world.activation.all())
    if (b.isRiding) {
      ridingBuilding = b;
      break;
    }
  if (ridingBuilding) {
    const e = ridingBuilding.elevator;
    ui.updateElevator({ floors: e.floors, car: e.car, current: e.displayFloor(), dir: e.dir, status: e.status, door: e.door });
  } else
    ui.updateElevator(null);
  const a = activeB();
  let text;
  if (a)
    text = !a.failed ? `拆除「${a.lot.name}」 · 布雷/锤击 → 长按引爆` : perf.collapseActive || a.isActive() ? "坍塌中…" : "拆除完成";
  else {
    const o = world.activation.nearestOffer(player.x, player.z, 80);
    text = o ? `附近可拆：「${o.lot.name}」 · 走近就能拆` : "自由探索 · 地图可快速旅行 · 走近可拆建筑直接拆";
  }
  ui.setObjective(text);
}
async function boot() {
  ui = new UI({
    onTool: (t) => setTool(t),
    onUseDown: () => useTool(),
    onUseUp: () => {},
    onXray: (on) => setXray(on),
    onRestart: () => resetNearest(),
    onQuality: () => cycleQuality(),
    onDelay: () => cycleDelay(),
    onDetonate: () => detonate(),
    onHoldProgress: (p) => vm?.setHold(p),
    onStart: () => {
      started = true;
      ui.showStart(false);
      input.requestLock();
      skipFrame = true;
    },
    onAction: () => doAction(),
    onMap: () => openMap(),
    onTravel: (id) => travel(id),
    onElevFloor: (f) => ridingBuilding?.elevator.pressCar(f),
    onElevDoor: (open) => {
      if (open)
        ridingBuilding?.elevator.pressOpen();
      else
        ridingBuilding?.elevator.pressClose();
    },
    onData: () => {
      const gl = renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
      ui.showData(perf.report({
        "档位": `${tier.label}${tierAuto ? "(自动)" : ""}`,
        "DPR上限": tier.dprMax,
        "分辨率缩放": resScale.toFixed(2),
        "实际DPR": dpr.toFixed(2),
        "活跃刚体上限": tier.activeBodies,
        "最大补步数": tier.maxSubSteps,
        "地形可见距离": tier.viewDist,
        IBL: tier.envMap ? "on" : "off",
        "渲染器": ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "n/a",
        "求解器 designSF": CONFIG.solver.designSF
      }));
    }
  });
  window.addEventListener("error", (e) => ui.fatal(`${e.message}
${e.filename ?? ""}:${e.lineno ?? ""}`));
  window.addEventListener("unhandledrejection", (e) => ui.fatal(`未处理的异步错误：${String(e.reason && e.reason.stack || e.reason)}`));
  ui.setLoading("加载物理引擎…");
  await nextTick();
  await RAPIER3.init();
  ui.setLoading("初始化渲染…");
  await nextTick();
  const canvas = $2("gl");
  renderer = new THREE17.WebGLRenderer({ canvas, antialias: tier.antialias, powerPreference: "high-performance", alpha: false, stencil: false });
  renderer.info.autoReset = false;
  renderer.autoClear = false;
  renderer.debug.checkShaderErrors = true;
  renderer.debug.onShaderError = (gl, program) => {
    try {
      localStorage.setItem("ruin.noPatch", "1");
    } catch {}
    ui.fatal(`着色器编译失败，已关闭材质补丁，请刷新重试。
${String(gl.getProgramInfoLog(program)).slice(0, 600)}`);
  };
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    ui.fatal("图形上下文丢失（多半是内存不足）。请刷新页面；在手机上可先把画质降到「低」。");
  });
  kit = createSceneKit(renderer, tier);
  try {
    kit.captureEnv(renderer);
  } catch (e) {
    console.warn("IBL 捕获失败，退回半球光", e);
  }
  mats = new MaterialKit(tier);
  mats.setIBL(tier.envMap && !!kit.scene.environment);
  vm = new ViewModel;
  const maxT = CONFIG.tiers.high;
  fx = { dust: new DustSystem(maxT.dust, tier.dust), bits: new Bits(maxT.bits, tier.bits), flash: new Flashes };
  kit.scene.add(fx.dust.mesh, fx.bits.mesh, fx.flash.group);
  ui.setLoading("生成海岛与城市…");
  await nextTick();
  physics = new PhysicsWorld;
  world = new IslandWorld({ scene: kit.scene, fx, tier, hooks, physics, mats });
  const sp = world.plan.spawn;
  player.teleport(sp.x, Math.max(0, world.sampleHeight(sp.x, sp.z)), sp.z);
  ui.setLoading("铺设地形…");
  await nextTick();
  world.prewarm(sp.x, sp.z);
  input = new Input(canvas, $2("touch-layer"), { base: $2("joy-base"), knob: $2("joy-knob") }, {
    onModeChange: (m) => ui.setMode(m),
    onUse: () => useTool(),
    onTool: (i) => setTool(i),
    onCycleTool: (d) => setTool((tool + d + 2) % 2),
    onXray: () => setXray(!xray),
    onCycleDelay: () => cycleDelay(),
    onDetonate: (down) => down ? ui.startDetonateHold() : ui.stopDetonateHold(),
    onToggleStats: () => ui.toggleStats(),
    onAction: () => doAction(),
    onMap: () => openMap(),
    onLockChange: (locked) => {
      ui.setLocked(locked);
      if (started && !locked && input.mode === "desktop")
        ui.toast("点击画面重新锁定鼠标");
    }
  });
  ui.setMode(input.mode);
  setTool(0);
  refreshChargeUi();
  applyTier(tierName);
  new ResizeObserver(() => resize()).observe(canvas);
  addEventListener("orientationchange", () => setTimeout(resize, 250));
  document.addEventListener("visibilitychange", () => {
    skipFrame = true;
  });
  ui.setLoading(null);
  ui.showStart(true);
  requestAnimationFrame(frame);
}
boot().catch((e) => {
  console.error(e);
  if (ui)
    ui.fatal(`启动失败：${String(e && e.stack ? e.stack : e)}`);
  else
    document.body.textContent = `启动失败：${String(e)}`;
});
