/**
 * physics.ts — 共享的 Rapier 世界（开放世界里只有一个世界，多栋被激活的楼共用）
 *
 * 为什么单独一个文件：原型里每栋楼自己 new World / world.free()，开放世界里会出现
 *   · 两栋同时被激活时各自 step 一次 → 物理时间翻倍；
 *   · 楼与楼之间（倒塌的块砸到邻楼）根本碰不到。
 * 这里统一：一次 world.step、一个事件队列，接触力事件按碰撞体句柄分发给各个 RigidBridge。
 * 物理地面 = CBD 台地（y=0 的平地，略外扩）+ 一块深水下的"接住一切"的底板；地形网格只用于显示与玩家行走，不进物理（省性能）。
 */
import * as RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from './config.js';
import type { RigidBridge } from './rigid-bridge.js';

export class PhysicsWorld {
  readonly world: RAPIER.World;
  readonly eq: RAPIER.EventQueue;
  private bridges = new Set<RigidBridge>();
  stepMs = 0;

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: CONFIG.sim.gravity, z: 0 });
    this.world.timestep = CONFIG.sim.dt;
    const ip = this.world.integrationParameters as unknown as Record<string, number>;
    if ('numSolverIterations' in ip) ip.numSolverIterations = CONFIG.sim.solverIterations;
    this.eq = new RAPIER.EventQueue(true);

    const P = CONFIG.world.plateau, m = 40;
    const w = (P.x1 - P.x0) / 2 + m, d = (P.z1 - P.z0) / 2 + m;
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(w, 1, d).setTranslation((P.x0 + P.x1) / 2, -1, (P.z0 + P.z1) / 2).setFriction(0.9));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -41, 0).setFriction(0.9));   // 兜底底板
  }

  attach(b: RigidBridge): void { this.bridges.add(b); }
  detach(b: RigidBridge): void { this.bridges.delete(b); }

  /** 每个固定步调用一次：步进 → 事件分发 → 各桥接层处理拆块/预算 */
  step(): void {
    const t0 = performance.now();
    this.world.step(this.eq);
    this.eq.drainContactForceEvents(ev => {
      const a = ev.collider1(), b = ev.collider2(), f = ev.totalForceMagnitude();
      for (const br of this.bridges) br.onForce(a, b, f);
    });
    for (const br of this.bridges) br.flush();
    this.stepMs = performance.now() - t0;
  }

  dispose(): void { this.world.free(); }
}
