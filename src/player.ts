/**
 * player.ts — 第一人称移动 + 对底层柱/外墙的 2D 圆-矩形碰撞（纯逻辑，无 three 依赖）
 * 玩家对刚体碎块是"幽灵"（不被推、不被砸），所以只和静态障碍交互；起爆前由 main 检查安全距离。
 * 约定：yaw=0 面向 -Z（与 three 相机默认一致）。
 */
import { CONFIG } from './config.js';
import type { Blocker } from './layout.js';

export class Player {
  x = 0; z = CONFIG.player.spawnZ; y = CONFIG.player.eye;
  yaw = 0; pitch = 0;
  private vx = 0; private vz = 0;
  /** 行走相位与速度，给视角晃动和手持模型用 */
  walkPhase = 0; speed = 0;

  reset(): void { this.x = 0; this.z = CONFIG.player.spawnZ; this.yaw = 0; this.pitch = 0; this.vx = this.vz = 0; this.speed = 0; }

  look(dx: number, dy: number): void {
    this.yaw -= dx;
    this.pitch = Math.max(-CONFIG.input.pitchLimit, Math.min(CONFIG.input.pitchLimit, this.pitch - dy));
  }

  update(dt: number, mx: number, my: number, sprint: boolean, blockers: Blocker[]): void {
    const P = CONFIG.player;
    // 输入向量（右、前）→ 世界速度
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const wantSpeed = (sprint ? P.sprint : P.walk);
    const len = Math.hypot(mx, my);
    const k = len > 1 ? 1 / len : 1;
    const tx = (mx * cy - my * sy) * k * wantSpeed;       // 右向量 (cos, -sin)·mx + 前向量 (-sin, -cos)·my
    const tz = (-mx * sy - my * cy) * k * wantSpeed;
    const a = Math.min(1, P.accel * dt);
    this.vx += (tx - this.vx) * a; this.vz += (tz - this.vz) * a;
    this.x += this.vx * dt; this.z += this.vz * dt;

    // 碰撞：圆 vs AABB，推出 3 轮
    const r = P.radius;
    for (let it = 0; it < 3; it++) for (const b of blockers) {
      const cx = Math.max(b.minX, Math.min(this.x, b.maxX)), cz = Math.max(b.minZ, Math.min(this.z, b.maxZ));
      let dx = this.x - cx, dz = this.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), push = (r - d) / d; this.x += dx * push; this.z += dz * push; }
      else {                                              // 圆心在矩形内部：沿最小穿透轴推出
        const l = this.x - b.minX, rr = b.maxX - this.x, t = this.z - b.minZ, bt = b.maxZ - this.z;
        const m = Math.min(l, rr, t, bt);
        if (m === l) this.x = b.minX - r; else if (m === rr) this.x = b.maxX + r; else if (m === t) this.z = b.minZ - r; else this.z = b.maxZ + r;
      }
      dx = 0; dz = 0;
    }
    const B = P.bounds;
    this.x = Math.max(-B, Math.min(B, this.x)); this.z = Math.max(-B, Math.min(B, this.z));

    this.speed = Math.hypot(this.vx, this.vz);
    this.walkPhase += this.speed * dt * 2.1;
  }

  /** 视角晃动后的眼睛高度 */
  eyeY(): number { return this.y + Math.sin(this.walkPhase * 2) * 0.035 * Math.min(1, this.speed / 3); }
}
