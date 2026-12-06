/**
 * ui.ts — HUD 的 DOM 绑定：工具栏、使用键、透视/画质/数据/重开、长按引爆、数据面板、提示与致命错误。
 * DOM 结构与样式全部在 index.html 里（含安全区与横竖屏），这里只做行为。
 * 所有按钮用 pointerdown 而不是 click：触屏上更跟手，并且多指（左手摇杆 + 右手按钮）互不抢占。
 */
import { CONFIG } from './config.js';
import type { CollapseReport, Pctl } from './perf.js';

export type ToolId = 0 | 1;

export interface UICallbacks {
  onTool(t: ToolId): void;
  onUseDown(): void;
  onUseUp(): void;
  onXray(on: boolean): void;
  onRestart(): void;
  onQuality(): void;
  onDelay(): void;
  onDetonate(): void;
  onHoldProgress(p: number): void;
  onStart(): void;
  onData(): void;
  onAction(): void;
  onMap(): void;
  onTravel(id: string): void;
  onElevFloor(f: number): void;
  onElevDoor(open: boolean): void;
}

export interface MapData {
  dest: { id: string; name: string; x: number; z: number }[];
  lots: { x: number; z: number; w: number; d: number; zone: string }[];
  player: { x: number; z: number; yaw: number };
  height(x: number, z: number): number;
}
export interface ElevView { floors: number; car: boolean[]; current: number; dir: number; status: string; door: number }

export interface StatsView {
  tierLabel: string; auto: boolean; dpr: number; res: string;
  win: Pctl;
  cpu: { solver: number; physics: number; sync: number; render: number; total: number; max: number };
  bodies: number; cap: number; awake: number; draws: number; tris: number;
  live: Pctl | null; last: CollapseReport | null; phase: string; lag: boolean;
  extra: string;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`index.html 缺少元素 #${id}`);
  return e as T;
};

const f1 = (x: number) => x.toFixed(1).padStart(5);

export class UI {
  /** 触摸"使用"大按钮是否按住（和鼠标左键并列，main 里取或） */
  useHeld = false;

  private toastEl = $('toast'); private toastTimer = 0;
  private statsEl = $('stats'); private statsText = $('stats-text');
  private lastStats = 0;
  private holdRaf = 0; private holdStart = 0; private holding = false;
  private tools: HTMLElement[] = [$('tool-0'), $('tool-1')];
  private boom = $('tool-boom');
  private mapCanvas = $<HTMLCanvasElement>('map-canvas');
  private mapData: MapData | null = null; private mapBg: HTMLCanvasElement | null = null;
  private elevBuilt = 0; private elevBtns: HTMLElement[] = [];

  constructor(private cb: UICallbacks) {
    /* 工具栏 */
    this.tools.forEach((el, i) => el.addEventListener('pointerdown', e => { e.preventDefault(); cb.onTool(i as ToolId); }));

    /* 长按引爆：防误触，按住期间圆环填满，松手/移出取消 */
    const b = this.boom;
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.startDetonateHold(); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => this.stopDetonateHold());

    /* 使用（挥锤/布雷）大按钮：按住可连击 */
    const use = $('btn-use');
    use.addEventListener('pointerdown', e => { e.preventDefault(); use.setPointerCapture(e.pointerId); this.useHeld = true; use.classList.add('down'); cb.onUseDown(); });
    const up = () => { if (!this.useHeld) return; this.useHeld = false; use.classList.remove('down'); cb.onUseUp(); };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) use.addEventListener(ev, up);

    /* 顶部小按钮 */
    const xr = $('btn-xray');
    xr.addEventListener('pointerdown', e => { e.preventDefault(); const on = !xr.classList.contains('active'); cb.onXray(on); });
    $('btn-quality').addEventListener('pointerdown', e => { e.preventDefault(); cb.onQuality(); });
    $('btn-delay').addEventListener('pointerdown', e => { e.preventDefault(); cb.onDelay(); });
    $('btn-restart').addEventListener('pointerdown', e => { e.preventDefault(); cb.onRestart(); });
    $('btn-data').addEventListener('pointerdown', e => { e.preventDefault(); cb.onData(); });
    $('btn-stats').addEventListener('pointerdown', e => { e.preventDefault(); this.toggleStats(); });
    $('btn-data-close').addEventListener('pointerdown', () => $('overlay-data').classList.remove('show'));
    $('btn-copy').addEventListener('pointerdown', async () => {
      const ta = $<HTMLTextAreaElement>('data-text');
      ta.select(); ta.setSelectionRange(0, ta.value.length);
      try { await navigator.clipboard.writeText(ta.value); this.toast('已复制'); }
      catch { try { document.execCommand('copy'); this.toast('已复制'); } catch { this.toast('请长按文本手动复制'); } }
    });
    $('btn-start').addEventListener('pointerup', e => { e.preventDefault(); cb.onStart(); });
    $('btn-act').addEventListener('pointerdown', e => { e.preventDefault(); cb.onAction(); });
    $('btn-map').addEventListener('pointerdown', e => { e.preventDefault(); cb.onMap(); });
    $('btn-map-close').addEventListener('pointerdown', () => $('overlay-map').classList.remove('show'));
    $('elev-open').addEventListener('pointerdown', e => { e.preventDefault(); cb.onElevDoor(true); });
    $('elev-close').addEventListener('pointerdown', e => { e.preventDefault(); cb.onElevDoor(false); });
    this.mapCanvas.addEventListener('pointerdown', e => this.onMapTap(e));
  }

  /* ───────────── 状态显示 ───────────── */
  setTool(t: ToolId): void { this.tools.forEach((el, i) => el.classList.toggle('active', i === t)); }
  setXray(on: boolean): void { $('btn-xray').classList.toggle('active', on); }
  setCharges(n: number, max: number, delay: number, armed: boolean): void {
    $('chip-charges').textContent = armed ? `引爆序列中 · ${n}` : `雷 ${n}/${max}`;
    $('btn-delay').textContent = `延时 ${delay.toFixed(1)}s`;
    $('chip-charges').classList.toggle('armed', armed);
  }
  setQuality(label: string, auto: boolean): void { $('btn-quality').textContent = `画质 ${label}${auto ? '·自动' : ''}`; }
  setCrosshair(hit: boolean): void { $('crosshair').classList.toggle('hit', hit); }
  setMode(m: 'desktop' | 'touch'): void { document.body.dataset.input = m; }
  setLocked(locked: boolean): void { document.body.classList.toggle('locked', locked); }

  toast(msg: string, ms = 1900): void {
    this.toastEl.textContent = msg; this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }

  setLoading(msg: string | null): void {
    const el = $('loading');
    if (msg === null) { el.classList.add('hide'); return; }
    el.classList.remove('hide'); $('loading-text').textContent = msg;
  }
  showStart(show: boolean): void { $('overlay-start').classList.toggle('hide', !show); }
  fatal(msg: string): void { $('fatal-text').textContent = msg; $('fatal').classList.add('show'); }
  showData(text: string): void { $<HTMLTextAreaElement>('data-text').value = text; $('overlay-data').classList.add('show'); }
  toggleStats(): void { this.statsEl.classList.toggle('collapsed'); }

  /* ───────────── 情境交互键 / 任务提示 ───────────── */
  setAction(label: string | null): void {
    const b = $('btn-act');
    if (label === null) { b.classList.add('hide'); return; }
    b.classList.remove('hide'); if (b.dataset.l !== label) { b.dataset.l = label; $('act-label').textContent = label; }
  }
  setObjective(text: string): void { const o = $('objective'); if (o.textContent !== text) o.textContent = text; }

  /* ───────────── 电梯选层面板（玩家在轿厢里时显示） ───────────── */
  updateElevator(v: ElevView | null): void {
    const p = $('elev-panel');
    if (!v) { p.classList.remove('show'); return; }
    if (this.elevBuilt !== v.floors) {                       // 楼层数变了（换了一栋楼）才重建按钮
      const grid = $('elev-grid'); grid.textContent = ''; this.elevBtns = [];
      for (let f = v.floors - 1; f >= 0; f--) {              // 高层在上，和真实面板一致
        const b = document.createElement('button'); b.textContent = String(f + 1); b.className = 'ebtn';
        b.addEventListener('pointerdown', e => { e.preventDefault(); this.cb.onElevFloor(f); });
        grid.appendChild(b); this.elevBtns[f] = b;
      }
      this.elevBuilt = v.floors;
    }
    p.classList.add('show');
    this.elevBtns.forEach((b, f) => { b.classList.toggle('lit', v.car[f]); b.classList.toggle('here', f === v.current); });
    $('elev-disp').textContent = v.status === 'ok' ? `${v.current + 1}${v.dir > 0 ? ' ▲' : v.dir < 0 ? ' ▼' : ''}` : '故障';
    $('elev-disp').classList.toggle('bad', v.status !== 'ok');
  }

  /* ───────────── 地图 / 快速旅行 ───────────── */
  showMap(d: MapData): void {
    this.mapData = d;
    const c = this.mapCanvas, W = c.width, H = c.height;
    if (!this.mapBg) {                                       // 底图（海/沙/草/台地）只画一次
      const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
      const x = bg.getContext('2d')!, img = x.createImageData(W, H);
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const wx = -700 + (i / W) * 1400, wz = -700 + (j / H) * 1200, h = d.height(wx, wz), k = (j * W + i) * 4;
        let r = 14, g = 54, b = 82;                                                  // 深海
        if (h > -14) { r = 30; g = 98; b = 118; }                                    // 浅海
        if (h > -1.6) { r = 202; g = 186; b = 140; }                                 // 沙滩
        if (h > 1.8) { r = 86 + h * 1.2; g = 122 + h; b = 84; }                      // 草地/丘陵
        if (h === 0 && Math.abs(wx) < 300 && wz > -400 && wz < 170) { r = 52; g = 62; b = 70; }   // CBD 台地
        img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
      }
      x.putImageData(img, 0, 0); this.mapBg = bg;
    }
    this.drawMap();
    const list = $('map-list'); list.textContent = '';
    for (const t of d.dest) {
      const b = document.createElement('button'); b.className = 'chipbtn'; b.textContent = t.name;
      b.addEventListener('pointerdown', e => { e.preventDefault(); this.cb.onTravel(t.id); });
      list.appendChild(b);
    }
    $('overlay-map').classList.add('show');
  }
  private drawMap(): void {
    const d = this.mapData!, c = this.mapCanvas, x = c.getContext('2d')!, W = c.width, H = c.height;
    const sx = (wx: number) => ((wx + 700) / 1400) * W, sz = (wz: number) => ((wz + 700) / 1200) * H;
    x.drawImage(this.mapBg!, 0, 0);
    for (const l of d.lots) { x.fillStyle = l.zone === 'cbd' ? '#b9dce6' : l.zone === 'residential' ? '#d8cfc0' : l.zone === 'mall' ? '#e6c88a' : l.zone === 'port' ? '#9aa6ab' : '#cdb59b'; x.fillRect(sx(l.x - l.w / 2), sz(l.z - l.d / 2), Math.max(1.5, (l.w / 1400) * W), Math.max(1.5, (l.d / 1200) * H)); }
    x.fillStyle = '#f0c15a'; for (const t of d.dest) { x.beginPath(); x.arc(sx(t.x), sz(t.z), 4, 0, 6.283); x.fill(); }
    x.save(); x.translate(sx(d.player.x), sz(d.player.z)); x.rotate(-d.player.yaw); x.fillStyle = '#7fd6e0'; x.strokeStyle = '#06141a'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(0, -8); x.lineTo(6, 7); x.lineTo(0, 3); x.lineTo(-6, 7); x.closePath(); x.stroke(); x.fill(); x.restore();
  }
  private onMapTap(e: PointerEvent): void {
    if (!this.mapData) return;
    const r = this.mapCanvas.getBoundingClientRect(), W = this.mapCanvas.width, H = this.mapCanvas.height;
    const px = ((e.clientX - r.left) / r.width) * W, pz = ((e.clientY - r.top) / r.height) * H;
    let best: string | null = null, bd = 28 * (W / r.width);
    for (const t of this.mapData.dest) { const dx = ((t.x + 700) / 1400) * W - px, dz = ((t.z + 700) / 1200) * H - pz, d = Math.hypot(dx, dz); if (d < bd) { bd = d; best = t.id; } }
    if (best) this.cb.onTravel(best);
  }
  hideMap(): void { $('overlay-map').classList.remove('show'); }

  /* ───────────── 长按引爆 ───────────── */
  startDetonateHold(): void {
    if (this.holding) return;
    this.holding = true; this.holdStart = performance.now();
    this.boom.classList.add('down');
    const total = CONFIG.tools.holdToDetonate * 1000;
    const loop = () => {
      if (!this.holding) return;
      const p = Math.min(1, (performance.now() - this.holdStart) / total);
      this.boom.style.setProperty('--p', String(p)); this.cb.onHoldProgress(p);
      if (p >= 1) { this.stopDetonateHold(); this.cb.onDetonate(); return; }
      this.holdRaf = requestAnimationFrame(loop);
    };
    this.holdRaf = requestAnimationFrame(loop);
  }
  stopDetonateHold(): void {
    this.holding = false; cancelAnimationFrame(this.holdRaf);
    this.boom.classList.remove('down'); this.boom.style.setProperty('--p', '0'); this.cb.onHoldProgress(0);
  }

  /* ───────────── 性能面板（4Hz 刷新） ───────────── */
  updateStats(v: StatsView): void {
    const now = performance.now();
    if (now - this.lastStats < 1000 / CONFIG.perf.panelHz) return;
    this.lastStats = now;
    const w = v.win, c = v.cpu;
    const L: string[] = [
      `FPS ${w.fps.toFixed(0).padStart(3)}  画质 ${v.tierLabel}${v.auto ? '·自动' : ''}  ${v.res} @${v.dpr.toFixed(2)}x${v.lag ? '  ⚠模拟变慢' : ''}`,
      `帧间隔  avg ${f1(w.avg)}  P95 ${f1(w.p95)}  max ${f1(w.max)} ms`,
      `CPU  求解 ${c.solver.toFixed(2)} 物理 ${c.physics.toFixed(2)} 同步 ${c.sync.toFixed(2)} 渲染 ${c.render.toFixed(2)} = ${c.total.toFixed(1)} (max ${c.max.toFixed(0)})`,
      `刚体 ${v.bodies}/${v.cap}  活动 ${v.awake}  draw ${v.draws}  tri ${(v.tris / 1000).toFixed(0)}k`,
    ];
    if (v.live) L.push(`▶ 坍塌中 ${v.phase}  avg ${f1(v.live.avg)}  P95 ${f1(v.live.p95)}  max ${f1(v.live.max)} ms  (${v.live.n} 帧)`);
    if (v.last) {
      const k = v.last;
      L.push(`■ 上次坍塌 ${k.seconds.toFixed(1)}s  间隔 avg ${f1(k.avg)}  P95 ${f1(k.p95)}  max ${f1(k.max)} ms`);
      L.push(`   物理步 P95 ${f1(k.physP95)}  max ${f1(k.physMax)} ms  峰值刚体 ${k.peakBodies}  档位 ${k.tier}${k.tierChanged ? ' ⚠期间换档' : ''}`);
    } else if (!v.live) L.push('□ 还没有坍塌数据：接任务 → 布雷 → 长按引爆');
    L.push(v.extra);
    this.statsText.textContent = L.join('\n');
  }
}
