/**
 * rigid-bridge.ts — 求解器 ↔ Rapier 的衔接层（只在房主/单机跑）
 *
 * 分工（谁负责哪类"断裂判定"）：
 *   · "还连在结构上"的节点 → 求解器：工具伤害 hp、受力超载、质心出界、楼板打穿
 *   · "已经是刚体"的块     → 本文件：撞击力超过自身韧性就按层级拆小（块→层→碎块→粒子）
 *   · 刚体块砸到"还连着"的静态节点 → 接触力折算成 hp 伤害，回灌给求解器 → 触发新的脏层 → 连锁
 *
 * 每个固定步长的调用顺序（顺序很重要）：
 *   1. 工具/玩家输入 → solver.applyBlast / applyDamage
 *   2. solver.update(DT)
 *   3. for (ev of solver.drain()) bridge.onSolverEvent(ev)   // 同一 tick 内完成 detach，再 step
 *   4. bridge.step()                                          // world.step + 接触力事件 → 拆块/伤害
 */
// 命名空间导入而不是默认导入：CDN 上的 rapier.es.js 在原生 ESM（import map）下一定有具名导出，
// 默认导出则取决于打包产物，不能假设。类型（RAPIER.World 等）两种写法都可用。
import * as RAPIER from '@dimforge/rapier3d-compat';
import { FailMode, G, StructureSolver, hasCollider, isSupport, type StructEvent } from './structure-solver.js';

type V3 = { x: number; y: number; z: number };
type Q4 = { x: number; y: number; z: number; w: number };
const ZERO: V3 = { x: 0, y: 0, z: 0 };
const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
/** 四元数旋转向量：v + 2 q×(q×v + w v) */
const qRot = (q: Q4, v: V3): V3 => {
  const u = { x: q.x, y: q.y, z: q.z };
  const t = add(cross(u, v), scale(v, q.w));
  return add(v, scale(cross(u, t), 2));
};

export interface BridgeConfig {
  maxActiveBodies: number;               // 活跃动态块上限（桌面 400；低档 150）
  crushDrop: number;                     // 压溃/打穿：块"已下沉"的高度(m)，初始下落速度 = √(2·g·h)
  omegaBase: number; omegaK: number; omegaMax: number;   // 倾覆初始角速度 = base + K·偏心/力臂，封顶（rad/s）
  cell: number;                          // 合并碰撞体的网格边长(m)
  toughK: [number, number, number];      // 块/层块/碎块 的断裂阈值 = K × 质量 × g（自重的几倍冲击力会碎）
  eventThreshK: number;                  // 接触力事件阈值 = K × 质量 × g，滤掉静置噪声
  impactK: number;                       // 接触力(N) → 静态节点 hp 伤害 的系数（焦耳/牛顿，需标定）
  impactMinForce: number;                // 低于它不伤害静态节点
  scatter: number;                       // 碎裂时的随机散射速度(m/s)
}
export const DEFAULT_BRIDGE: BridgeConfig = {
  maxActiveBodies: 400, crushDrop: 0.25,
  omegaBase: 0.05, omegaK: 4, omegaMax: 0.4,
  cell: 6, toughK: [6, 4, 2.5], eventThreshK: 1.5,
  impactK: 0.002, impactMinForce: 2e5, scatter: 2.5,
};

export interface Chunk {
  id: number;
  level: 0 | 1 | 2;              // 0=整块(跨多层)  1=单层块  2=碎块(~3m 网格)
  body: RAPIER.RigidBody;
  nodes: number[];
  mass: number;
  com0: V3;                      // 创建时（未移动坐标系）的质心，拆分子块算相对位置用
  handles: number[];
}

type FailEvent = Extract<StructEvent, { t: 'fail' }>;

export class RigidBridge {
  readonly eq = new RAPIER.EventQueue(true);
  /** 粒子/尘埃特效钩子：节点永久消失时调用（渲染层在这里生成碎玻璃、扬尘） */
  onDebris?: (node: number) => void;
  /** 新刚体块诞生（整块脱离 / 拆分出子块）时调用；parent 为 null 表示整块首次脱离。电梯轿厢靠它跟着结构块走 */
  onChunk?: (c: Chunk, parent: Chunk | null) => void;

  private fixed: RAPIER.RigidBody;
  private nodeCol = new Map<number, RAPIER.Collider>();       // 节点 → 静态碰撞体
  private handleNode = new Map<number, number>();             // 碰撞体句柄 → 节点
  private chunks = new Map<number, Chunk>();                  // 活跃动态块
  private frozen = new Map<number, Chunk>();                  // 已冻结成静态碎石的块
  private handleChunk = new Map<number, Chunk>();
  private pendingFracture = new Map<number, number>();        // chunkId → 本步最大接触力
  private nextId = 1;

  constructor(readonly world: RAPIER.World, readonly solver: StructureSolver, readonly cfg: BridgeConfig = DEFAULT_BRIDGE,
    /** 注入带种子的 PRNG，才能做可复现的塌法回归测试（默认 Math.random 仅用于线上） */
    readonly rng: () => number = Math.random) {
    const g = solver.g;
    this.fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    for (let i = 0; i < g.n; i++) {
      if (!hasCollider(g.kind[i])) continue;                  // 幕墙/杂物只有质量，没有碰撞体
      const d = RAPIER.ColliderDesc.cuboid(g.half[3 * i], g.half[3 * i + 1], g.half[3 * i + 2])
        .setTranslation(g.pos[3 * i], g.pos[3 * i + 1], g.pos[3 * i + 2]).setFriction(0.8);
      const c = world.createCollider(d, this.fixed);
      this.nodeCol.set(i, c); this.handleNode.set(c.handle, i);
    }
  }

  /* ───────── 入口 1：消费求解器事件 ───────── */
  onSolverEvent(ev: StructEvent): void {
    if (ev.t === 'gone') { this.removeStatic(ev.node); this.onDebris?.(ev.node); }
    else if (ev.t === 'fail') this.spawnBlock(ev);
    // 'stress' 事件给音频/透视/裂纹用，不在这里处理
  }

  /* ───────── 转刚体：何时转、转什么、给什么初速度 ───────── */
  private spawnBlock(ev: FailEvent): void {
    const id = this.nextId++;
    const nodes = this.solver.detachBlock(ev.story, id);     // 求解器改状态、扣聚合，返回脱离节点
    if (nodes.length === 0) return;
    for (const i of nodes) this.removeStatic(i);             // 先拆静态碰撞体，再建动态块，避免重叠爆开
    const com = this.com(nodes);
    const { lin, ang } = this.handoverVelocity(ev, com);
    this.makeChunk(0, nodes, id, null, lin, ang);
  }

  /**
   * 初始速度 —— 让块"从求解器的判定自然接上物理"，而不是静止后再被重力慢慢拽下去：
   *   · Crush / SlabPunch：整块竖直下落，v = √(2 g · crushDrop)（相当于已经塌陷了一小段）
   *   · Overturn：绕铰点（支撑多边形上离质心最近的边）转动。
   *       ω 方向 = up × 倾倒方向 d；大小 = base + K·(偏心距/力臂)，偏心越大起转越快；
   *       质心线速度 = ω × (质心 − 铰点)，再叠加 30% 的下落速度防止"停在刀口上"。
   */
  private handoverVelocity(ev: FailEvent, com: V3): { lin: V3; ang: V3 } {
    const c = this.cfg, vDrop = Math.sqrt(2 * G * c.crushDrop);
    if (ev.mode !== FailMode.Overturn) return { lin: { x: 0, y: -vDrop, z: 0 }, ang: ZERO };
    const hy = this.solver.g.stories[ev.story].y1;            // 铰点高度 = 失稳层顶面
    const arm = Math.max(1, com.y - hy);
    const ecc = Math.max(0, -ev.margin) / arm;                // ≈ tan(初始偏角)
    const w = Math.min(c.omegaMax, c.omegaBase + c.omegaK * ecc);
    const ang = scale(cross({ x: 0, y: 1, z: 0 }, { x: ev.tx, y: 0, z: ev.tz }), w);
    const r = { x: com.x - ev.px, y: com.y - hy, z: com.z - ev.pz };
    return { lin: add(cross(ang, r), { x: 0, y: -0.3 * vDrop, z: 0 }), ang };
  }

  /* ───────── 建块：节点 → 少量复合碰撞体 ───────── */
  private makeChunk(level: 0 | 1 | 2, nodes: number[], id: number, parent: Chunk | null, lin: V3, ang: V3): Chunk {
    const g = this.solver.g, cfg = this.cfg;
    const com0 = this.com(nodes);
    let pos = com0, rot: Q4 = { x: 0, y: 0, z: 0, w: 1 };
    if (parent) {                                             // 子块继承父块当前姿态
      rot = parent.body.rotation();
      pos = add(parent.body.translation(), qRot(rot, sub(com0, parent.com0)));
    }
    let mass = 0;
    for (const i of nodes) mass += g.mass[i];
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation(rot)
        .setLinvel(lin.x, lin.y, lin.z).setAngvel(ang)
        .setLinearDamping(0.02).setAngularDamping(0.15)
        .setCcdEnabled(level === 2).setCanSleep(true));
    const chunk: Chunk = { id, level, body, nodes, mass, com0, handles: [] };
    // 接触力事件阈值：Rapier 对一对碰撞体怎样合并两边各自的阈值（取大/取小/相加），文档没有明说；
    // 这里的逻辑对三种语义都成立 —— onForce 里还会用"自重倍数"二次过滤，所以最坏情况只是事件量变多、不会误判。
    const thr = cfg.eventThreshK * mass * G;
    for (const d of this.colliderDescs(nodes, com0)) {
      const col = this.world.createCollider(
        d.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(thr), body);
      chunk.handles.push(col.handle); this.handleChunk.set(col.handle, chunk);
    }
    this.chunks.set(id, chunk);
    this.onChunk?.(chunk, parent);
    return chunk;
  }

  /**
   * 碰撞体合并：按 (层, 楼板类/竖向构件类, cell 网格) 分组，每组一个长方体，质量 = 组内节点质量和。
   * 一个 20 层整块通常 < 60 个碰撞体，而不是几千个。幕墙/杂物只加质量，不扩张包围盒。
   */
  private colliderDescs(nodes: number[], com0: V3): RAPIER.ColliderDesc[] {
    const g = this.solver.g, cell = this.cfg.cell;
    type Box = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number };
    const grow = (b: Box | undefined, i: number): Box => {
      const x = g.pos[3 * i], y = g.pos[3 * i + 1], z = g.pos[3 * i + 2];
      const hx = g.half[3 * i], hy = g.half[3 * i + 1], hz = g.half[3 * i + 2];
      if (!b) return { x0: x - hx, y0: y - hy, z0: z - hz, x1: x + hx, y1: y + hy, z1: z + hz };
      b.x0 = Math.min(b.x0, x - hx); b.y0 = Math.min(b.y0, y - hy); b.z0 = Math.min(b.z0, z - hz);
      b.x1 = Math.max(b.x1, x + hx); b.y1 = Math.max(b.y1, y + hy); b.z1 = Math.max(b.z1, z + hz);
      return b;
    };
    const groups = new Map<string, { m: number; box?: Box; any?: Box }>();
    for (const i of nodes) {
      const key = `${g.story[i]}:${isSupport(g.kind[i]) ? 'c' : 's'}:${Math.floor(g.pos[3 * i] / cell)}:${Math.floor(g.pos[3 * i + 2] / cell)}`;
      let grp = groups.get(key);
      if (!grp) { grp = { m: 0 }; groups.set(key, grp); }
      grp.m += g.mass[i];
      grp.any = grow(grp.any, i);
      if (hasCollider(g.kind[i])) grp.box = grow(grp.box, i);
    }
    const out: RAPIER.ColliderDesc[] = [];
    for (const { m, box, any } of groups.values()) {
      const b = (box ?? any)!;
      out.push(RAPIER.ColliderDesc.cuboid(
        Math.max(0.05, (b.x1 - b.x0) / 2), Math.max(0.05, (b.y1 - b.y0) / 2), Math.max(0.05, (b.z1 - b.z0) / 2))
        .setTranslation((b.x0 + b.x1) / 2 - com0.x, (b.y0 + b.y1) / 2 - com0.y, (b.z0 + b.z1) / 2 - com0.z)
        .setMass(m).setFriction(0.8).setRestitution(0.05));
    }
    return out;
  }

  /* ───────── 入口 2：每步物理 + 接触力事件 ───────── */
  /** 单楼独立运行时用；开放世界里改用 PhysicsWorld.step()（共享一次 world.step） */
  step(): void {
    this.world.step(this.eq);
    this.eq.drainContactForceEvents((ev) => {
      this.onForce(ev.collider1(), ev.collider2(), ev.totalForceMagnitude());
    });
    this.flush();
  }

  /** 处理本步累积的拆块请求与刚体预算回收 */
  flush(): void {
    for (const [id, F] of this.pendingFracture) { const c = this.chunks.get(id); if (c) this.fracture(c, F); }
    this.pendingFracture.clear();
    this.reclaim();
  }

  /** 由 PhysicsWorld 在事件分发时调用（多栋楼共享一个世界时，每个桥接层只认自己的碰撞体句柄） */
  onForce(a: number, b: number, F: number): void {
    const cfg = this.cfg;
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const ch = this.handleChunk.get(x);                     // x 是刚体块 → 够大的力就拆它（延迟到事件处理完）
      if (ch && this.chunks.has(ch.id) && F > cfg.toughK[ch.level] * ch.mass * G)
        this.pendingFracture.set(ch.id, Math.max(F, this.pendingFracture.get(ch.id) ?? 0));
      const node = this.handleNode.get(y);                    // y 是仍连着的静态节点 → 折算伤害回灌求解器
      if (node !== undefined && F > cfg.impactMinForce)
        this.solver.applyDamage(node, (F - cfg.impactMinForce) * cfg.impactK);
    }
  }

  /**
   * 拆块：0 整块 → 按层拆；1 层块 → 按 ~3m 网格拆；2 碎块 → 溶解成粒子。
   * 子块速度 = 父块线速度 + ω × r（保持整体运动）+ 随机散射（撞击越狠散得越开）。
   * 名额不够时：质量大的子块优先保留刚体身份，其余直接溶解成粒子（视觉保留、物理放弃）。
   */
  private fracture(c: Chunk, F: number): void {
    const g = this.solver.g, cfg = this.cfg;
    if (c.level === 2) { this.dissolve(c); return; }
    const groups = new Map<string, number[]>();
    for (const i of c.nodes) {
      const key = c.level === 0 ? `${g.story[i]}` : `${g.story[i]}:${Math.floor(g.pos[3 * i] / 3)}:${Math.floor(g.pos[3 * i + 2] / 3)}`;
      (groups.get(key) ?? groups.set(key, []).get(key)!).push(i);
    }
    const mass = (ns: number[]) => ns.reduce((s, i) => s + g.mass[i], 0);
    const list = [...groups.values()].sort((a, b) => mass(b) - mass(a));
    const room = Math.max(1, cfg.maxActiveBodies - this.chunks.size + 1);     // +1：父块自己腾出的名额
    const keep = list.slice(0, room), dust = list.slice(room).flat();

    const q = c.body.rotation(), v = c.body.linvel(), w = c.body.angvel();
    const spread = cfg.scatter * Math.min(1, F / (cfg.toughK[c.level] * c.mass * G * 4));
    for (const grp of keep) {
      const id = this.nextId++;
      this.solver.reassign(grp, id);
      const r = qRot(q, sub(this.com(grp), c.com0));
      const rnd = { x: this.rng() - 0.5, y: this.rng() * 0.3, z: this.rng() - 0.5 };
      this.makeChunk((c.level + 1) as 1 | 2, grp, id, c, add(add(v, cross(w, r)), scale(rnd, 2 * spread)), w);
    }
    if (dust.length) { this.solver.retire(dust); dust.forEach(i => this.onDebris?.(i)); }
    this.removeChunk(c);
  }

  private dissolve(c: Chunk): void {
    this.solver.retire(c.nodes); c.nodes.forEach(i => this.onDebris?.(i)); this.removeChunk(c);
  }

  /** 预算回收：超过 maxActiveBodies 时，先冻结睡眠/慢速块（变静态碎石，仍有碰撞），再溶解最小的碎块 */
  private reclaim(): void {
    if (this.chunks.size <= this.cfg.maxActiveBodies) return;
    const cand = [...this.chunks.values()].filter(c => c.level > 0).map(c => {
      const v = c.body.linvel(); return { c, speed: Math.hypot(v.x, v.y, v.z), sleep: c.body.isSleeping() };
    }).sort((a, b) => Number(b.sleep) - Number(a.sleep) || a.speed - b.speed);
    for (const { c, speed, sleep } of cand) {
      if (this.chunks.size <= this.cfg.maxActiveBodies) break;
      if (sleep || speed < 0.5) this.freeze(c);
      else if (c.level === 2) this.dissolve(c);
    }
  }

  private freeze(c: Chunk): void {
    c.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
    this.chunks.delete(c.id); this.frozen.set(c.id, c);
  }

  /* ───────── 小工具 ───────── */
  private removeStatic(i: number): void {
    const c = this.nodeCol.get(i);
    if (!c) return;
    this.world.removeCollider(c, true);                        // true：唤醒压在上面的块
    this.nodeCol.delete(i); this.handleNode.delete(c.handle);
  }
  private removeChunk(c: Chunk): void {
    for (const h of c.handles) this.handleChunk.delete(h);
    this.world.removeRigidBody(c.body);
    this.chunks.delete(c.id);
  }
  private com(nodes: number[]): V3 {
    const g = this.solver.g;
    let m = 0, x = 0, y = 0, z = 0;
    for (const i of nodes) { const w = g.mass[i]; m += w; x += w * g.pos[3 * i]; y += w * g.pos[3 * i + 1]; z += w * g.pos[3 * i + 2]; }
    return m > 0 ? { x: x / m, y: y / m, z: z / m } : ZERO;
  }

  /** 渲染同步 / 联机快照：只遍历活跃块；睡眠块 isSleeping() 为 true 时不必发送 */
  forEachChunk(cb: (c: Chunk, pos: V3, rot: Q4, sleeping: boolean) => void): void {
    for (const c of this.chunks.values()) cb(c, c.body.translation(), c.body.rotation(), c.body.isSleeping());
  }
  /** 含已冻结的碎石块：烘焙成"废墟"时需要全部最终位姿 */
  forEachChunkAll(cb: (c: Chunk, pos: V3, rot: Q4) => void): void {
    for (const c of this.chunks.values()) cb(c, c.body.translation(), c.body.rotation());
    for (const c of this.frozen.values()) cb(c, c.body.translation(), c.body.rotation());
  }
  getChunk(id: number): Chunk | undefined { return this.chunks.get(id) ?? this.frozen.get(id); }
  get activeBodies(): number { return this.chunks.size; }

  /** 移除本楼在物理世界里的全部东西（静态碰撞体、动态/冻结块、固定刚体），用于"完成任务/重置" */
  dispose(): void {
    for (const c of this.nodeCol.values()) this.world.removeCollider(c, false);
    this.nodeCol.clear(); this.handleNode.clear();
    for (const c of this.chunks.values()) this.world.removeRigidBody(c.body);
    for (const c of this.frozen.values()) this.world.removeRigidBody(c.body);
    this.chunks.clear(); this.frozen.clear(); this.handleChunk.clear(); this.pendingFracture.clear();
    this.world.removeRigidBody(this.fixed);
  }
}
