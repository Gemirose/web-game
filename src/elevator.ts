/**
 * elevator.ts — 电梯控制器（纯逻辑，无 three/rapier 依赖，可无头测试）
 *
 * 真实在哪：
 *  · 集选控制（SCAN）：按当前方向服务前方所有请求，前方没有再反向；不会"来一个跑一个"。
 *  · 运动学：梯形速度曲线（加速度受限、距离相关的减速），精确平层（容差 1.5cm），平层后才开门。
 *  · 门：开 → 驻留 → 关；关门时有人挡住（门光幕）会重新开；运行中门必须关到位。
 *  · 安全：井壁（导轨）损毁 → 卡梯(jammed)；屋顶机房（曳引机）损毁 → 坠落(falling) → 撞底(wrecked)；
 *          所在楼层随结构块脱离 → 轿厢跟着刚体块走(detached，由 building.ts 驱动位姿)。
 * 约定：y 为轿厢地板高度，向上为正；楼层 0 是首层。
 */
import { CONFIG } from './config.js';

export type DoorState = 'closed' | 'opening' | 'open' | 'closing';
export type CabinStatus = 'ok' | 'jammed' | 'falling' | 'wrecked' | 'detached';

export interface ElevatorHealth {
  machineOk: boolean;                       // 屋顶机房（曳引机）还在
  shaftOk(floor: number): boolean;          // 该层井壁/导轨完好
}
export interface ElevatorEvents {
  onArrive?(floor: number): void;
  onStatus?(s: CabinStatus): void;
  onCrash?(speed: number): void;
}

export class Elevator {
  readonly floors: number;
  readonly floorY: number[];
  readonly pitY: number;
  y: number; v = 0;
  door = 0;                                 // 0 全关 … 1 全开
  doorState: DoorState = 'closed';
  status: CabinStatus = 'ok';
  dir: -1 | 0 | 1 = 0;
  car: boolean[]; hall: boolean[];          // 轿内选层 / 层站呼梯（单按钮集选）
  crashSpeed = 0;
  ev: ElevatorEvents = {};

  private dwellT = 0;
  private cfg = CONFIG.elevator;

  constructor(floorY: number[], startFloor = 0) {
    this.floors = floorY.length; this.floorY = floorY;
    this.pitY = floorY[0] - this.cfg.pit;
    this.y = floorY[startFloor];
    this.car = new Array(this.floors).fill(false); this.hall = new Array(this.floors).fill(false);
  }

  /** 平层的楼层（容差内且速度≈0），否则 -1 */
  levelFloor(): number {
    if (Math.abs(this.v) > 0.05) return -1;
    for (let f = 0; f < this.floors; f++) if (Math.abs(this.y - this.floorY[f]) <= this.cfg.levelTol) return f;
    return -1;
  }
  /** 显示用楼层：最近的层 */
  displayFloor(): number {
    let best = 0, bd = 1e9;
    for (let f = 0; f < this.floors; f++) { const d = Math.abs(this.y - this.floorY[f]); if (d < bd) { bd = d; best = f; } }
    return best;
  }
  get operational(): boolean { return this.status === 'ok'; }
  private pending(f: number): boolean { return this.car[f] || this.hall[f]; }
  anyPending(): boolean { return this.car.some(Boolean) || this.hall.some(Boolean); }

  /* ───────────── 按键 ───────────── */
  pressCar(f: number): void { this.request(f, true); }
  pressHall(f: number): void { this.request(f, false); }
  private request(f: number, car: boolean): void {
    if (!this.operational || f < 0 || f >= this.floors) return;
    const lvl = this.levelFloor();
    if (f === lvl) {                                        // 本层：不排队，直接开门/重开
      if (this.doorState === 'closed' || this.doorState === 'closing') this.doorState = 'opening';
      else if (this.doorState === 'open') this.dwellT = this.cfg.dwell;
      return;
    }
    (car ? this.car : this.hall)[f] = true;
  }
  pressOpen(): void { if (this.operational && this.levelFloor() >= 0) { if (this.doorState === 'open') this.dwellT = this.cfg.dwell; else if (this.doorState !== 'opening') this.doorState = 'opening'; } }
  pressClose(): void { if (this.operational && this.doorState === 'open') this.dwellT = Math.min(this.dwellT, 0.25); }

  setStatus(s: CabinStatus): void { if (this.status !== s) { this.status = s; this.ev.onStatus?.(s); } }

  /* ───────────── 每个模拟步 ───────────── */
  update(dt: number, health: ElevatorHealth, doorBlocked: boolean): void {
    const C = this.cfg;
    if (this.status === 'detached' || this.status === 'wrecked') return;

    if (this.status === 'falling') {                        // 自由落体到底坑
      this.v -= 9.81 * dt; this.y += this.v * dt;
      if (this.y <= this.pitY) { this.y = this.pitY; this.crashSpeed = -this.v; this.v = 0; this.setStatus('wrecked'); this.ev.onCrash?.(this.crashSpeed); }
      return;
    }
    if (this.status === 'jammed') return;

    if (!health.machineOk) { this.setStatus('falling'); return; }              // 机房没了 → 钢缆失去牵引
    if (!health.shaftOk(this.displayFloor())) { this.v = 0; this.setStatus('jammed'); return; }   // 导轨坏了 → 安全钳卡住

    /* ---- 门 ---- */
    switch (this.doorState) {
      case 'opening':
        this.door = Math.min(1, this.door + dt / C.doorTime);
        if (this.door >= 1) { this.doorState = 'open'; this.dwellT = C.dwell; }
        return;
      case 'open':
        if (doorBlocked) this.dwellT = Math.max(this.dwellT, 1.2);
        this.dwellT -= dt;
        if (this.dwellT <= 0) this.doorState = 'closing';
        return;
      case 'closing':
        if (doorBlocked) { this.doorState = 'opening'; return; }               // 光幕：有人挡门就重开
        this.door = Math.max(0, this.door - dt / C.doorTime);
        if (this.door <= 0) this.doorState = 'closed';
        return;
      case 'closed': break;
    }

    /* ---- 门已关：到站/选目标/运行 ---- */
    const lvl = this.levelFloor();
    if (lvl >= 0 && this.pending(lvl)) {                                       // 平层且本层有请求 → 开门
      this.car[lvl] = false; this.hall[lvl] = false; this.doorState = 'opening'; return;
    }
    const target = this.chooseTarget();
    if (target < 0) { this.v = 0; if (lvl < 0) this.snapToNearest(); return; }  // 无事可做：停靠

    // 运动学：速度受"到目标的剩余距离"限制，保证精确停靠
    const ty = this.floorY[target], dist = ty - this.y, ad = Math.abs(dist);
    const vDes = Math.sign(dist) * Math.min(C.speed, Math.sqrt(2 * C.accel * Math.max(0, ad - 0.002)));
    const dv = vDes - this.v, maxDv = C.accel * dt;
    this.v += Math.max(-maxDv, Math.min(maxDv, dv));
    this.y += this.v * dt;
    if (ad < 0.01 && Math.abs(this.v) < 0.12) {                                // 到站：吸附平层
      this.y = ty; this.v = 0; this.car[target] = false; this.hall[target] = false;
      this.doorState = 'opening'; this.ev.onArrive?.(target);
    }
  }

  /** SCAN：继续当前方向服务前方请求；前方没有则反向；都没有则停靠 */
  private chooseTarget(): number {
    const stopDist = (this.v * this.v) / (2 * this.cfg.accel);                  // 现在刹车需要的距离
    const ahead = (dir: number): number => {
      let best = -1, bd = 1e9;
      for (let f = 0; f < this.floors; f++) {
        if (!this.pending(f)) continue;
        const d = (this.floorY[f] - this.y) * dir;
        if (d < -0.05) continue;                                                // 在身后
        if (Math.abs(this.v) > 0.3 && d < stopDist - 0.05) continue;            // 来不及停：留到下一趟
        if (d < bd) { bd = d; best = f; }
      }
      return best;
    };
    if (this.dir === 0) {
      let best = -1, bd = 1e9;
      for (let f = 0; f < this.floors; f++) if (this.pending(f)) { const d = Math.abs(this.floorY[f] - this.y); if (d < bd) { bd = d; best = f; } }
      if (best >= 0) this.dir = this.floorY[best] >= this.y ? 1 : -1;
      return best;
    }
    let t = ahead(this.dir);
    if (t < 0) { this.dir = (this.dir === 1 ? -1 : 1); t = ahead(this.dir); }
    if (t < 0) this.dir = 0;
    return t;
  }

  private snapToNearest(): void {
    const f = this.displayFloor();
    if (Math.abs(this.y - this.floorY[f]) < 0.2) this.y += (this.floorY[f] - this.y) * 0.2;
  }
}
