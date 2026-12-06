/**
 * escalator.ts — 扶梯的物理与逻辑（纯数据，无 three 依赖，可无头测试）
 *
 * "站在上面被带着走"的实现：
 *  · groundY：扶梯覆盖区内脚下高度是一张连续斜面 y0 + t·slope（t 为沿运行方向的水平投影），所以人是"站在斜面上"，不是一级级爬；
 *  · conveyor：站在斜面上时，给玩家叠加一个传送带速度（沿斜面速度的水平分量），与玩家自己的行走速度矢量相加；
 *    上行梯带着人往高处走，下行梯反向；不动手也会被送到头，走下梯口脱离传送带。
 *  · 梯级的视觉是循环排列的踏步（见 escalator-view.ts），与这里共用 phase，所以看到的运动与带人的速度一致。
 * 方向约定：(dx,dz) 是"上行方向"的水平单位向量；(x0,z0) 是下端起点，y0 是下端地面高度。
 */
import { CONFIG } from './config.js';

export interface EscalatorSpec {
  x0: number; z0: number; y0: number;
  dx: number; dz: number;               // 上行方向（水平单位向量）
  run: number; rise: number; width: number;
  speed: number;                        // 沿斜面速度 m/s
  up: boolean;                          // true=带人向上；false=向下
}

export class Escalator {
  readonly slope: number; readonly cosT: number; readonly len: number;
  phase = 0;                            // 0..1：踏步循环相位（一个踏步间距为 1/steps）
  constructor(readonly s: EscalatorSpec) {
    this.slope = s.rise / s.run; this.len = Math.hypot(s.run, s.rise); this.cosT = s.run / this.len;
  }
  /** 世界点 → 沿运行方向 t∈[0,run]、横向偏移 u */
  local(x: number, z: number, out: { t: number; u: number }): void {
    const px = x - this.s.x0, pz = z - this.s.z0;
    out.t = px * this.s.dx + pz * this.s.dz; out.u = -px * this.s.dz + pz * this.s.dx;
  }
  private tmp = { t: 0, u: 0 };
  contains(x: number, z: number): boolean {
    this.local(x, z, this.tmp);
    return this.tmp.t >= 0 && this.tmp.t <= this.s.run && Math.abs(this.tmp.u) <= this.s.width / 2;
  }
  /** 斜面高度；不在覆盖区返回 -Infinity */
  surfaceY(x: number, z: number): number {
    this.local(x, z, this.tmp);
    if (this.tmp.t < 0 || this.tmp.t > this.s.run || Math.abs(this.tmp.u) > this.s.width / 2) return -Infinity;
    return this.s.y0 + this.tmp.t * this.slope;
  }
  /** 传送带给站立者的水平速度（写入 out） */
  conveyor(x: number, z: number, out: { x: number; z: number }): void {
    if (!this.contains(x, z)) return;
    const v = this.s.speed * this.cosT * (this.s.up ? 1 : -1);
    out.x += this.s.dx * v; out.z += this.s.dz * v;
  }
  update(dt: number): void {
    const stepLen = this.len / CONFIG.escalator.steps;
    this.phase = (this.phase + (this.s.speed * dt) / stepLen) % 1;
  }
  /** 两侧扶手（挡板）矩形：沿运行方向的长条，用轴对齐包围盒近似（扶梯沿 x 或 z 轴摆放时精确） */
  rails(): { minX: number; maxX: number; minZ: number; maxZ: number }[] {
    const { x0, z0, dx, dz, run, width } = this.s, h = width / 2 + 0.12, o = 0.12;
    const out: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
    for (const side of [-1, 1]) {
      const cx = x0 + dx * run / 2 - dz * side * h, cz = z0 + dz * run / 2 + dx * side * h;
      const hx = Math.abs(dx) * run / 2 + Math.abs(dz) * o, hz = Math.abs(dz) * run / 2 + Math.abs(dx) * o;
      out.push({ minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz });
    }
    return out;
  }
}
