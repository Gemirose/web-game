/**
 * input.ts — 桌面与手机合一的输入层
 *
 * 桌面：WASD/方向键移动，Shift 奔跑，点击画布锁定鼠标后鼠标看，左键/空格使用工具，
 *       1/2 切换工具，滚轮循环，长按 F 引爆，X 结构透视，T 切延时，G 显示/隐藏数据面板，E 电梯交互，M 地图。
 * 手机：屏幕左侧任意位置按下 = 浮动摇杆（推到底自动奔跑）；屏幕右侧拖动 = 视角；
 *       大按钮（使用/工具栏/引爆）是 ui.ts 里的 DOM 按钮，与这里互不干扰（多指同时操作）。
 *
 * 触摸全部走 Pointer Events + setPointerCapture：手指滑出元素也不丢；
 * touch-action:none 在 CSS 里设置，浏览器不会把拖动当成滚动/缩放。
 */
import { CONFIG } from './config.js';

export type InputMode = 'desktop' | 'touch';

export interface InputHooks {
  onModeChange(m: InputMode): void;
  onUse(): void;
  onTool(index: number): void;
  onCycleTool(dir: number): void;
  onXray(): void;
  onCycleDelay(): void;
  onDetonate(down: boolean): void;
  onToggleStats(): void;
  onAction(): void;
  onMap(): void;
  onLockChange(locked: boolean): void;
}

export class Input {
  mode: InputMode;
  /** 移动向量：x 右为正，y 前为正，长度 0..1 */
  move = { x: 0, y: 0 };
  sprint = false;
  /** 鼠标左键/空格按住（锤可连击） */
  useHeld = false;
  locked = false;

  private keys = new Set<string>();
  private lookX = 0; private lookY = 0;
  private joyId = -1; private joyOx = 0; private joyOy = 0;
  private lookId = -1; private lastX = 0; private lastY = 0;

  /* 外壳在竖屏时把整个画面旋转 90°（默认横屏，用户自然把手机横过来）；
     触摸的原始坐标是竖屏坐标系，这里统一换算回画面坐标系。
     是否旋转只认外壳脚本开关的 html.rot，避免 CSS 与输入各判一次、偶尔不一致。 */
  private lastRot = document.documentElement.classList.contains('rot');
  private rotated(): boolean { return document.documentElement.classList.contains('rot'); }
  private mapPt(e: PointerEvent): { x: number; y: number } {
    const vw = document.documentElement.clientWidth || innerWidth;
    return this.rotated() ? { x: e.clientY, y: vw - e.clientX } : { x: e.clientX, y: e.clientY };
  }
  private mapDelta(rdx: number, rdy: number): { x: number; y: number } {
    return this.rotated() ? { x: rdy, y: -rdx } : { x: rdx, y: rdy };
  }
  private resetTouch(): void {
    this.joyId = this.lookId = -1;
    this.move.x = this.move.y = 0;
    this.sprint = false;
    this.joy.base.classList.remove('on');
  }

  constructor(
    private canvas: HTMLCanvasElement,
    private layer: HTMLElement,
    private joy: { base: HTMLElement; knob: HTMLElement },
    private hooks: InputHooks,
  ) {
    this.mode = matchMedia('(pointer: coarse)').matches ? 'touch' : 'desktop';
    const I = CONFIG.input;

    /* ---------- 防止 iOS Safari 的缩放/橡皮筋/长按菜单 ---------- */
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault());
    document.addEventListener('touchmove', e => { if (!(e.target as HTMLElement).closest('.scroll-ok')) e.preventDefault(); }, { passive: false });
    document.addEventListener('contextmenu', e => e.preventDefault());
    /* 旋转状态切换时清掉进行中的触摸，避免旧坐标系的摇杆/视角残留造成乱飘 */
    addEventListener('resize', () => {
      const r = this.rotated();
      if (r !== this.lastRot) { this.lastRot = r; this.resetTouch(); }
    });

    /* ---------- 触摸 / 鼠标指针（统一走 layer） ---------- */
    layer.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') {
        this.setMode('desktop');
        if (!this.locked) { canvas.requestPointerLock?.(); return; }       // 第一次点击只负责锁定鼠标
        if (e.button === 0) { this.useHeld = true; hooks.onUse(); }
        return;
      }
      this.setMode('touch');
      layer.setPointerCapture(e.pointerId);
      const p = this.mapPt(e);
      if (p.x < this.layer.clientWidth * I.touchLeftFrac && this.joyId < 0) {
        this.joyId = e.pointerId; this.joyOx = e.clientX; this.joyOy = e.clientY;
        joy.base.style.transform = `translate(${p.x}px, ${p.y}px)`;
        joy.knob.style.transform = 'translate(0px, 0px)';
        joy.base.classList.add('on');
      } else if (this.lookId < 0) {
        this.lookId = e.pointerId; this.lastX = e.clientX; this.lastY = e.clientY;
      }
    });
    layer.addEventListener('pointermove', e => {
      if (e.pointerId === this.joyId) {
        const jd = this.mapDelta(e.clientX - this.joyOx, e.clientY - this.joyOy);
        let dx = jd.x, dy = jd.y;
        const len = Math.hypot(dx, dy);
        if (len > I.joyRadius) { dx *= I.joyRadius / len; dy *= I.joyRadius / len; }
        joy.knob.style.transform = `translate(${dx}px, ${dy}px)`;
        const mag = Math.min(1, len / I.joyRadius);
        const k = mag < I.joyDead ? 0 : (mag - I.joyDead) / (1 - I.joyDead);          // 死区重映射，起步平滑
        this.move.x = (dx / Math.max(1, len)) * k; this.move.y = (-dy / Math.max(1, len)) * k;
        this.sprint = mag >= I.joySprintAt;
      } else if (e.pointerId === this.lookId) {
        const ld = this.mapDelta(e.clientX - this.lastX, e.clientY - this.lastY);
        this.lookX += ld.x * I.lookSensTouch; this.lookY += ld.y * I.lookSensTouch;
        this.lastX = e.clientX; this.lastY = e.clientY;
      }
    });
    const release = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') { if (e.button === 0) this.useHeld = false; return; }
      if (e.pointerId === this.joyId) { this.joyId = -1; this.move.x = this.move.y = 0; this.sprint = false; joy.base.classList.remove('on'); }
      if (e.pointerId === this.lookId) this.lookId = -1;
    };
    layer.addEventListener('pointerup', release);
    layer.addEventListener('pointercancel', release);
    layer.addEventListener('lostpointercapture', release);

    /* ---------- 桌面：鼠标锁定与视角 ---------- */
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) this.useHeld = false;
      hooks.onLockChange(this.locked);
    });
    document.addEventListener('mousemove', e => {
      if (!this.locked) return;
      this.lookX += e.movementX * I.lookSensMouse; this.lookY += e.movementY * I.lookSensMouse;
    });
    layer.addEventListener('wheel', e => { e.preventDefault(); hooks.onCycleTool(e.deltaY > 0 ? 1 : -1); }, { passive: false });

    /* ---------- 键盘 ---------- */
    addEventListener('keydown', e => {
      if ((e.target as HTMLElement).tagName === 'TEXTAREA') return;
      if (e.repeat) return;
      this.keys.add(e.code);
      switch (e.code) {
        case 'Digit1': hooks.onTool(0); break;
        case 'Digit2': hooks.onTool(1); break;
        case 'KeyX': hooks.onXray(); break;
        case 'KeyT': hooks.onCycleDelay(); break;
        case 'KeyG': hooks.onToggleStats(); break;
        case 'KeyE': hooks.onAction(); break;
        case 'KeyM': hooks.onMap(); break;
        case 'KeyF': hooks.onDetonate(true); break;
        case 'Space': this.useHeld = true; hooks.onUse(); e.preventDefault(); break;
      }
      if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) this.setMode('desktop');
    });
    addEventListener('keyup', e => {
      this.keys.delete(e.code);
      if (e.code === 'KeyF') hooks.onDetonate(false);
      if (e.code === 'Space') this.useHeld = false;
    });
    addEventListener('blur', () => { this.keys.clear(); this.useHeld = false; hooks.onDetonate(false); });
  }

  private setMode(m: InputMode): void {
    if (m === this.mode) return;
    this.mode = m;
    if (m === 'desktop') { this.move.x = this.move.y = 0; this.sprint = false; this.joy.base.classList.remove('on'); this.joyId = this.lookId = -1; }
    this.hooks.onModeChange(m);
  }

  /** 键盘移动向量合成（每帧调用一次）；触摸移动由摇杆事件直接写入 */
  update(): void {
    if (this.mode !== 'desktop') return;
    const k = this.keys;
    const x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const l = Math.hypot(x, y) || 1;
    this.move.x = x / l; this.move.y = y / l;
    this.sprint = k.has('ShiftLeft') || k.has('ShiftRight');
  }

  /** 取走自上次以来累计的视角增量（弧度） */
  takeLook(): { x: number; y: number } {
    const r = { x: this.lookX, y: this.lookY };
    this.lookX = this.lookY = 0;
    return r;
  }

  requestLock(): void { if (this.mode === 'desktop') this.canvas.requestPointerLock?.(); }
}
