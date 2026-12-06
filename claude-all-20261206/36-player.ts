/**
 * player.ts — 第一人称移动（v2：三维）
 * 脚下高度来自 WalkEnv：地形 / 楼板 / 扶梯斜面 / 电梯轿厢地板 取"不高于脚+台阶高"的最高面。
 * 水平碰撞：圆 vs 矩形（柱/墙/井壁/电梯门/扶手…），由 WalkEnv 按脚下高度筛选。
 * 玩家对刚体碎块是"幽灵"：不被推、不被砸；楼塌时若脚下楼层被带走，由 world 负责把人撤离到安全点。
 * 约定：yaw=0 面向 -Z（与 three 相机默认一致）。
 */
import { CONFIG } from './config.js';

export interface Wall { minX: number; maxX: number; minZ: number; maxZ: number }

export interface WalkEnv {
  /** 把 (x,z) 附近、与脚下高度相关的障碍矩形追加到 out */
  walls(x: number, z: number, feetY: number, out: Wall[]): void;
  /** 不高于 feetY+台阶 的最高可站面高度（至少有地形） */
  groundY(x: number, z: number, feetY: number): number;
  /** 传送带速度叠加到 out（扶梯） */
  conveyor(x: number, z: number, feetY: number, out: { x: number; z: number }): void;
  /** 玩家在电梯轿厢内 → 返回轿厢地板高度，否则 null */
  ride(x: number, z: number, feetY: number): number | null;
  /** 该点能否站立（不是深水、没出界） */
  passable(x: number, z: number): boolean;
}

export class Player {
  x = 0; y = 0; z = 0;                 // y = 脚下高度
  yaw = 0; pitch = 0;
  vy = 0; grounded = true; riding = false;
  walkPhase = 0; speed = 0;
  private vx = 0; private vz = 0;
  private walls: Wall[] = [];
  private conv = { x: 0, z: 0 };

  teleport(x: number, y: number, z: number): void { this.x = x; this.y = y; this.z = z; this.vx = this.vz = this.vy = 0; this.riding = false; this.grounded = true; }

  look(dx: number, dy: number): void {
    this.yaw -= dx;
    this.pitch = Math.max(-CONFIG.input.pitchLimit, Math.min(CONFIG.input.pitchLimit, this.pitch - dy));
  }

  update(dt: number, mx: number, my: number, sprint: boolean, env: WalkEnv): void {
    const P = CONFIG.player, M = CONFIG.world;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const want = sprint && !this.riding ? P.sprint : P.walk;
    const len = Math.hypot(mx, my), k = len > 1 ? 1 / len : 1;
    const tx = (mx * cy - my * sy) * k * want, tz = (-mx * sy - my * cy) * k * want;
    const a = Math.min(1, P.accel * dt);
    this.vx += (tx - this.vx) * a; this.vz += (tz - this.vz) * a;

    // 传送带（只在站稳时生效）
    this.conv.x = 0; this.conv.z = 0;
    if (this.grounded) env.conveyor(this.x, this.z, this.y, this.conv);

    const ox = this.x, oz = this.z, oy = this.y;
    this.x += (this.vx + this.conv.x) * dt; this.z += (this.vz + this.conv.z) * dt;

    // 水平碰撞：圆 vs 矩形，推出 3 轮
    const r = P.radius;
    this.walls.length = 0; env.walls(this.x, this.z, this.y, this.walls);
    for (let it = 0; it < 3; it++) for (const b of this.walls) {
      const cx = Math.max(b.minX, Math.min(this.x, b.maxX)), cz = Math.max(b.minZ, Math.min(this.z, b.maxZ));
      const dx = this.x - cx, dz = this.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), push = (r - d) / d; this.x += dx * push; this.z += dz * push; }
      else {
        const l = this.x - b.minX, rr = b.maxX - this.x, t = this.z - b.minZ, bt = b.maxZ - this.z, m = Math.min(l, rr, t, bt);
        if (m === l) this.x = b.minX - r; else if (m === rr) this.x = b.maxX + r; else if (m === t) this.z = b.minZ - r; else this.z = b.maxZ + r;
      }
    }

    // 水/边界/过陡的坡：退回
    const hd = Math.hypot(this.x - ox, this.z - oz);
    let g = env.groundY(this.x, this.z, this.y);
    if (!env.passable(this.x, this.z) || (this.grounded && g - this.y > P.step * 0.6 + M.maxSlope * hd)) {
      this.x = ox; this.z = oz; this.vx = this.vz = 0; g = env.groundY(this.x, this.z, this.y);
    }

    // 竖直：电梯 → 贴地 → 自由落体
    const ride = env.ride(this.x, this.z, this.y);
    if (ride !== null) { this.y = ride; this.vy = 0; this.grounded = true; this.riding = true; }
    else {
      this.riding = false;
      if (this.grounded && this.y - g <= 0.35 && this.y - g >= -P.step) { this.y = g; this.vy = 0; }   // 上下台阶/坡：贴地
      else {
        this.grounded = false; this.vy -= 9.81 * dt; this.y += this.vy * dt;
        if (this.y <= g) { this.y = g; this.vy = 0; this.grounded = true; }
      }
    }
    if (this.y < -60) { this.y = oy; this.vy = 0; }                     // 兜底：掉出世界

    this.speed = Math.hypot(this.vx, this.vz);
    this.walkPhase += this.speed * dt * 2.1;
  }

  eyeY(): number { return this.y + CONFIG.player.eye + Math.sin(this.walkPhase * 2) * 0.035 * Math.min(1, this.speed / 3); }
}
