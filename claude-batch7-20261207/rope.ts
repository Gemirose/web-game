/**
 * rope.ts — 钢缆（Verlet 链，纯数值，无 three 依赖，可无头测试）
 * 完好时：一根从曳引轮到轿厢顶的直线，由 setStraight 每帧摆直；
 * 断裂后：上端自由（带一个横向甩动冲量），下端钉在坠落的轿厢顶上 —— 于是上半段像鞭子一样抽打，
 * 整条缆随后散落在底坑。段长约束保证缆不会被拉长（测试里检查长度守恒）。
 */
export class Rope {
  readonly n: number;
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array;
  private px: Float32Array; private py: Float32Array; private pz: Float32Array;
  free = false;
  seg = 1;
  constructor(n: number) {
    this.n = n;
    const m = n + 1;
    this.x = new Float32Array(m); this.y = new Float32Array(m); this.z = new Float32Array(m);
    this.px = new Float32Array(m); this.py = new Float32Array(m); this.pz = new Float32Array(m);
  }
  /** 把缆摆成 (x,yTop,z) → (x,yBot,z) 的竖直线（完好状态） */
  setStraight(x: number, z: number, yTop: number, yBot: number): void {
    this.seg = Math.max(0.05, (yTop - yBot) / this.n);
    for (let i = 0; i <= this.n; i++) {
      const y = yTop + (yBot - yTop) * (i / this.n);
      this.x[i] = this.px[i] = x; this.y[i] = this.py[i] = y; this.z[i] = this.pz[i] = z;
    }
  }
  /** 断裂：上端自由；按 whip（m/s）给越靠上越大的横向速度 */
  snap(whipX: number, whipZ: number): void {
    this.free = true;
    for (let i = 0; i <= this.n; i++) {
      const w = Math.pow(1 - i / this.n, 1.5), dt = 1 / 60;
      this.px[i] = this.x[i] - whipX * w * dt; this.pz[i] = this.z[i] - whipZ * w * dt;
    }
  }
  /** pin：下端（i=n）跟随的位置（轿厢顶）；floor：底坑地面高度 */
  step(dt: number, pin: { x: number; y: number; z: number } | null, floor: number): void {
    if (!this.free) return;
    const n = this.n, g = -9.81 * dt * dt, damp = 0.995;
    for (let i = 0; i <= n; i++) {
      const vx = (this.x[i] - this.px[i]) * damp, vy = (this.y[i] - this.py[i]) * damp, vz = (this.z[i] - this.pz[i]) * damp;
      this.px[i] = this.x[i]; this.py[i] = this.y[i]; this.pz[i] = this.z[i];
      this.x[i] += vx; this.y[i] += vy + g; this.z[i] += vz;
    }
    for (let it = 0; it < 8; it++) {
      if (pin) { this.x[n] = pin.x; this.y[n] = pin.y; this.z[n] = pin.z; }
      for (let i = 0; i < n; i++) {
        const dx = this.x[i + 1] - this.x[i], dy = this.y[i + 1] - this.y[i], dz = this.z[i + 1] - this.z[i];
        const d = Math.hypot(dx, dy, dz) || 1e-6, k = (d - this.seg) / d;
        const wA = 0.5, wB = pin && i + 1 === n ? 0 : 0.5, sum = wA + wB, a = wA / sum, b = wB / sum;
        this.x[i] += dx * k * a; this.y[i] += dy * k * a; this.z[i] += dz * k * a;
        this.x[i + 1] -= dx * k * b; this.y[i + 1] -= dy * k * b; this.z[i + 1] -= dz * k * b;
      }
      for (let i = 0; i <= n; i++) if (this.y[i] < floor) { this.y[i] = floor; this.py[i] = floor; }
    }
  }
  length(): number {
    let L = 0;
    for (let i = 0; i < this.n; i++) L += Math.hypot(this.x[i + 1] - this.x[i], this.y[i + 1] - this.y[i], this.z[i + 1] - this.z[i]);
    return L;
  }
}
