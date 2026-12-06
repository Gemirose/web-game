/**
 * perf.ts — 帧时间统计（第 0 阶段要测的数）
 * 记录两类：
 *   · 滚动窗口：最近 N 帧的 rAF 间隔（含 vsync 等待，卡顿看这个）+ 各阶段 CPU 耗时（EMA）
 *   · 坍塌期：从首次爆破/失稳到全部静止，期间每一帧的间隔与每个物理步的耗时 → P95 / 最大值
 * GPU 耗时浏览器测不到（iOS 没有 timer query），所以"间隔"才是真实体验指标，"CPU"只用来定位瓶颈。
 */
import { CONFIG } from './config.js';

export interface Pctl { n: number; avg: number; p95: number; p99: number; max: number; fps: number }
export interface CollapseReport {
  seconds: number; frames: number; avg: number; p95: number; p99: number; max: number;
  physP95: number; physMax: number; peakBodies: number; tier: string; tierChanged: boolean;
}

function pctl(src: ArrayLike<number>, n: number): Pctl {
  if (n === 0) return { n: 0, avg: 0, p95: 0, p99: 0, max: 0, fps: 0 };
  const a = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) { a[i] = src[i]; sum += a[i]; }
  a.sort();
  const q = (p: number) => a[Math.min(n - 1, Math.floor(p * (n - 1)))];
  const avg = sum / n;
  return { n, avg, p95: q(0.95), p99: q(0.99), max: a[n - 1], fps: avg > 0 ? 1000 / avg : 0 };
}

export class Perf {
  private ring = new Float32Array(CONFIG.perf.window);
  private head = 0; private count = 0;
  /** 各阶段 CPU 耗时（毫秒，指数滑动平均） */
  stage = { input: 0, solver: 0, physics: 0, sync: 0, render: 0, cpu: 0 };
  cpuMax = 0;

  private cFrames: number[] = []; private cPhys: number[] = [];
  collapseActive = false; private cStart = 0; private cPeak = 0; private cTierChanged = false;
  lastCollapse: CollapseReport | null = null;

  frame(ms: number): void {
    this.ring[this.head] = ms;
    this.head = (this.head + 1) % this.ring.length;
    this.count = Math.min(this.count + 1, this.ring.length);
    if (this.collapseActive) this.cFrames.push(ms);
  }

  setStage(k: keyof Perf['stage'], ms: number): void { this.stage[k] += (ms - this.stage[k]) * 0.1; }
  cpuSample(ms: number): void { this.setStage('cpu', ms); if (ms > this.cpuMax) this.cpuMax = ms; }

  physSample(ms: number, bodies: number): void {
    if (!this.collapseActive) return;
    this.cPhys.push(ms);
    if (bodies > this.cPeak) this.cPeak = bodies;
  }

  window(): Pctl { return pctl(this.ring, this.count); }
  collapseLive(): Pctl | null { return this.collapseActive ? pctl(this.cFrames, this.cFrames.length) : null; }

  beginCollapse(): void {
    if (this.collapseActive) return;
    this.collapseActive = true; this.cFrames = []; this.cPhys = []; this.cPeak = 0; this.cTierChanged = false;
    this.cStart = performance.now();
  }
  markTierChanged(): void { this.cTierChanged = true; }

  endCollapse(tier: string): CollapseReport | null {
    if (!this.collapseActive) return null;
    this.collapseActive = false;
    const f = pctl(this.cFrames, this.cFrames.length), p = pctl(this.cPhys, this.cPhys.length);
    this.lastCollapse = {
      seconds: (performance.now() - this.cStart) / 1000, frames: f.n, avg: f.avg, p95: f.p95, p99: f.p99, max: f.max,
      physP95: p.p95, physMax: p.max, peakBodies: this.cPeak, tier, tierChanged: this.cTierChanged,
    };
    return this.lastCollapse;
  }

  /** 设备与结果的文本报告，给"复制数据"用 */
  report(extra: Record<string, string | number>): string {
    const w = this.window(), c = this.lastCollapse, f = (x: number) => x.toFixed(1);
    const lines = [
      'RUIN 第0阶段原型 · 性能报告',
      ...Object.entries(extra).map(([k, v]) => `${k}: ${v}`),
      `UA: ${navigator.userAgent}`,
      `screen: ${screen.width}x${screen.height} @dpr ${devicePixelRatio} · viewport ${innerWidth}x${innerHeight}`,
      `cores: ${navigator.hardwareConcurrency ?? '?'} · memory(GB): ${(navigator as unknown as { deviceMemory?: number }).deviceMemory ?? '?'}`,
      `[滚动窗口 ${w.n} 帧] 间隔 avg ${f(w.avg)} · P95 ${f(w.p95)} · P99 ${f(w.p99)} · max ${f(w.max)} ms · ${f(w.fps)} fps`,
      `[CPU 平均] solver ${this.stage.solver.toFixed(2)} · physics ${this.stage.physics.toFixed(2)} · sync ${this.stage.sync.toFixed(2)} · render ${this.stage.render.toFixed(2)} · 总 ${this.stage.cpu.toFixed(2)} ms（最大 ${f(this.cpuMax)}）`,
    ];
    if (c) lines.push(`[上次坍塌 ${f(c.seconds)}s / ${c.frames} 帧 / 档位 ${c.tier}${c.tierChanged ? '（期间换档，数据不可靠）' : ''}] 间隔 avg ${f(c.avg)} · P95 ${f(c.p95)} · P99 ${f(c.p99)} · max ${f(c.max)} ms；物理步 P95 ${f(c.physP95)} · max ${f(c.physMax)} ms；活跃刚体峰值 ${c.peakBodies}`);
    else lines.push('[上次坍塌] 尚无');
    return lines.join('\n');
  }
}
