/**
 * cabinrider.ts — 玩家在"非惯性系"轿厢里的运动（纯数值，无 three 依赖，可无头测试）
 *
 * 为什么需要它：电梯坠落/撞底/随楼体倾覆时，轿厢本身在加速、翻转。玩家在里面看到的"重力"是
 *     g_rel = Rᵀ · (g_world − a_cabin)
 * · 自由落体（a_cabin ≈ g）→ g_rel ≈ 0 → 失重：玩家离地漂浮；
 * · 安全钳急刹（a_cabin 向上很大）→ g_rel 很大 → 被压在地板上；
 * · 撞底（轿厢速度瞬间归零）→ 玩家相对速度 = −撞击速度 → 撞地板，产生撞击事件；
 * · 轿厢翻转 → Rᵀ 把重力转到墙/顶上 → 玩家被"甩"到轿厢的另一面。
 * 玩家被当作轿厢盒内的一个点质量（水平半径 radius，竖直高度 height）；盒内壁有弹性与摩擦。
 * 局部坐标：原点 = 轿厢地板中心，+y 向上，+z 朝门。
 */
export interface Q { x: number; y: number; z: number; w: number }

export interface CabinFrame {
  px: number; py: number; pz: number;      // 轿厢地板中心（世界）
  q: Q;                                    // 轿厢姿态（世界）
  ax: number; ay: number; az: number;      // 轿厢世界加速度
  dvY: number;                             // 本步轿厢速度的一次性突变（撞底时 = +撞击速度）
  hw: number; hd: number; H: number;       // 轿厢内半宽/半深/净高
  status: string;                          // falling / wrecked / detached
}

/** 向量 v 被四元数 q 旋转 */
export function qRot(q: Q, v: [number, number, number]): [number, number, number] {
  const [x, y, z] = v, ux = q.x, uy = q.y, uz = q.z, w = q.w;
  const tx = uy * z - uz * y + w * x, ty = uz * x - ux * z + w * y, tz = ux * y - uy * x + w * z;
  return [x + 2 * (uy * tz - uz * ty), y + 2 * (uz * tx - ux * tz), z + 2 * (ux * ty - uy * tx)];
}
export const qInv = (q: Q): Q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

export interface RiderEvents { onImpact?(mag: number, where: 'floor' | 'ceiling' | 'wall'): void }

export class CabinRider {
  lx = 0; ly = 0; lz = 0;                  // 脚底在轿厢局部系的位置
  vx = 0; vy = 0; vz = 0;                  // 相对轿厢的速度
  grounded = true;
  /** 0 = 正常重量，1 = 完全失重（给镜头/字幕用） */
  weightless = 0;
  /** 此刻玩家感受到的"重力倍数"（1 = 正常，>2 = 被压得喘不过气） */
  gFeel = 1;
  ev: RiderEvents = {};
  constructor(private radius = 0.3, private height = 1.75) {}

  enter(lx: number, ly: number, lz: number, vy = 0): void {
    this.lx = lx; this.ly = ly; this.lz = lz; this.vx = 0; this.vy = vy; this.vz = 0; this.grounded = ly < 0.02;
  }

  /** mx,mz：玩家想沿轿厢局部 x/z 方向走的输入（-1..1），仅在着地时有效 */
  update(dt: number, f: CabinFrame, mx: number, mz: number, walk: number): void {
    // 视重力：把 (g - a_cabin) 转到轿厢局部系
    const gl = qRot(qInv(f.q), [-f.ax, -9.81 - f.ay, -f.az]);
    const gmag = Math.hypot(gl[0], gl[1], gl[2]);
    this.gFeel = gmag / 9.81;
    this.weightless = Math.max(0, Math.min(1, 1 - gmag / 4));
    // 撞底等一次性速度突变：轿厢速度 +dv，相对速度 −dv
    if (f.dvY) { this.vy -= f.dvY; this.grounded = false; }

    const r = this.radius, top = f.H - this.height;
    const standing = this.grounded && gl[1] < -3;                          // 地板方向有足够的"重量"压住
    if (standing) {
      const ax = mx * walk * 6, az = mz * walk * 6;
      this.vx += (ax - this.vx) * Math.min(1, 10 * dt); this.vz += (az - this.vz) * Math.min(1, 10 * dt);
      this.vy = Math.min(this.vy, 0);
    } else { this.vx += gl[0] * dt; this.vy += gl[1] * dt; this.vz += gl[2] * dt; this.vx *= 1 - 0.1 * dt; this.vz *= 1 - 0.1 * dt; }
    if (!standing && this.grounded) { this.vx += gl[0] * dt; this.vz += gl[2] * dt; }
    this.vy += (standing ? 0 : 0);

    this.lx += this.vx * dt; this.ly += this.vy * dt; this.lz += this.vz * dt;

    // 轿厢盒碰撞：地板 / 顶 / 四壁（弹性 0.2，撞击速度超过阈值才报告）
    const hit = (v: number, where: 'floor' | 'ceiling' | 'wall') => { const m = Math.abs(v); if (m > 3) this.ev.onImpact?.(m, where); };
    if (this.ly < 0) { this.ly = 0; if (this.vy < 0) { hit(this.vy, 'floor'); this.vy = -this.vy * 0.2; if (this.vy < 0.4) { this.vy = 0; } } this.vx *= 0.8; this.vz *= 0.8; }
    if (this.ly > top) { this.ly = top; if (this.vy > 0) { hit(this.vy, 'ceiling'); this.vy = -this.vy * 0.2; } }
    const wx = f.hw - r, wz = f.hd - r;
    if (this.lx > wx) { this.lx = wx; if (this.vx > 0) { hit(this.vx, 'wall'); this.vx = -this.vx * 0.2; } }
    if (this.lx < -wx) { this.lx = -wx; if (this.vx < 0) { hit(this.vx, 'wall'); this.vx = -this.vx * 0.2; } }
    if (this.lz > wz) { this.lz = wz; if (this.vz > 0) { hit(this.vz, 'wall'); this.vz = -this.vz * 0.2; } }
    if (this.lz < -wz) { this.lz = -wz; if (this.vz < 0) { hit(this.vz, 'wall'); this.vz = -this.vz * 0.2; } }
    this.grounded = this.ly <= 0.001 && gl[1] < -1;
  }

  /** 脚底世界坐标 */
  world(f: CabinFrame, out: [number, number, number]): void {
    const r = qRot(f.q, [this.lx, this.ly, this.lz]);
    out[0] = f.px + r[0]; out[1] = f.py + r[1]; out[2] = f.pz + r[2];
  }
}
