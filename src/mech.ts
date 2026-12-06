/**
 * mech.ts — 电梯与扶梯的场景接线（Claude 逻辑/视图 + 本地整合）。
 * 电梯装在出生点可拆楼核心筒里：呼梯/选层面板、轿厢乘坐、门光幕、井壁/机房损毁联动。
 * 扶梯放在楼前广场东侧，顶部有平台；站上去被传送带带走。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Elevator } from './elevator.js';
import { ElevatorView } from './elevator-view.js';
import { Escalator } from './escalator.js';
import { EscalatorView } from './escalator-view.js';
import type { MaterialKit } from './materials.js';
import type { Building } from './building.js';
import type { Player, Wall } from './player.js';

const ESC = { x0: 16, z0: 20, y0: 0, dx: 0, dz: -1, run: CONFIG.escalator.run, rise: CONFIG.escalator.rise, width: CONFIG.escalator.width, speed: CONFIG.escalator.speed, up: true };
const PLAT = { minX: 14.4, maxX: 17.6, minZ: 9.8, maxZ: ESC.z0 - ESC.run, y: ESC.rise };   // 扶梯顶部平台

export class Mech {
  readonly group = new THREE.Group();
  elevator!: Elevator;
  private elView: ElevatorView | null = null;
  private esc = new Escalator(ESC);
  private escView: EscalatorView;
  private panel: HTMLElement;
  private statusEl: HTMLElement;
  private callBtn: HTMLButtonElement;
  private floorBtns: HTMLButtonElement[] = [];
  private lastPanelKey = '';

  constructor(private mats: MaterialKit, private toast: (m: string) => void) {
    this.escView = new EscalatorView(this.esc, mats);
    this.group.add(this.escView.group);
    /* 扶梯顶部平台 + 支柱 */
    const pw = PLAT.maxX - PLAT.minX, pd = PLAT.maxZ - PLAT.minZ;
    const plat = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.25, pd), mats.concrete);
    plat.position.set((PLAT.minX + PLAT.maxX) / 2, PLAT.y - 0.125, (PLAT.minZ + PLAT.maxZ) / 2);
    plat.castShadow = true; plat.receiveShadow = true;
    this.group.add(plat);
    for (const [px, pz] of [[PLAT.minX + 0.3, PLAT.minZ + 0.3], [PLAT.maxX - 0.3, PLAT.minZ + 0.3]] as const) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, PLAT.y, 0.35), mats.metal);
      post.position.set(px, PLAT.y / 2, pz); post.castShadow = true;
      this.group.add(post);
    }
    /* 呼梯/选层面板（DOM 在 index.html） */
    this.panel = document.getElementById('lift-panel')!;
    this.statusEl = document.getElementById('lift-status')!;
    this.callBtn = document.getElementById('lift-call') as HTMLButtonElement;
    this.callBtn.addEventListener('pointerdown', e => { e.preventDefault(); this.onCall(); });
    const floorsEl = document.getElementById('lift-floors')!;
    floorsEl.innerHTML = '';
    for (let f = 0; f < 8; f++) {
      const b = document.createElement('button');
      b.className = 'lift-floor'; b.textContent = String(f + 1);
      b.addEventListener('pointerdown', e => { e.preventDefault(); this.onFloor(f); });
      floorsEl.appendChild(b); this.floorBtns.push(b);
    }
    this.panel.classList.add('hide');
  }

  private playerFloor = 0;
  private inside = false;

  private onCall(): void {
    if (!this.elevator) return;
    this.elevator.pressHall(this.playerFloor);
    this.toast(`已呼梯 · ${this.playerFloor + 1} 层`);
  }
  private onFloor(f: number): void {
    if (!this.elevator) return;
    if (this.inside) { this.elevator.pressCar(f); this.toast(`电梯去 ${f + 1} 层`); }
    else { this.elevator.pressHall(this.playerFloor); this.toast('先呼梯，进轿厢再选层'); }
  }

  /** 每局重开：按新楼的布局重建电梯 */
  reset(building: Building): void {
    if (this.elView) { this.group.remove(this.elView.group); this.elView.dispose(); }
    const L = building.layout.elevator;
    this.elevator = new Elevator(L.floorY, 0);
    this.elevator.ev = {
      onArrive: f => this.toast(`电梯到达 ${f + 1} 层`),
      onStatus: s => { if (s === 'jammed') this.toast('电梯卡梯了（井道损毁）'); else if (s === 'falling') this.toast('电梯失去牵引，正在坠落！'); else if (s === 'wrecked') this.toast('电梯坠毁'); },
    };
    this.elView = new ElevatorView(L, this.mats);
    this.group.add(this.elView.group);
    this.lastPanelKey = '';
  }

  private inCabin(x: number, z: number, building: Building): boolean {
    const L = building.layout.elevator, E = CONFIG.elevator;
    return Math.abs(x - L.cx) < E.cabinHW && Math.abs(z - L.cz) < E.cabinHD;
  }

  update(dt: number, player: Player, building: Building): void {
    const L = building.layout.elevator;
    const el = this.elevator;
    this.inside = this.inCabin(player.x, player.z, building) && Math.abs(player.y - el.y) < 1.2;
    this.playerFloor = Math.max(0, Math.min(L.floors - 1, Math.round(player.y / building.layout.storyH)));
    /* 门光幕：玩家站在门洞里就挡门 */
    const doorBlocked = Math.abs(player.x - L.cx) < L.doorW / 2 + 0.2 && Math.abs(player.z - L.frontZ) < 0.55 && Math.abs(player.y - el.y) < 1.2;
    el.update(dt, {
      machineOk: building.nodeAlive(L.machineNode),
      shaftOk: f => building.nodeAlive(L.anchor[Math.max(0, Math.min(L.floors - 1, f))]),
    }, doorBlocked);
    this.elView?.setFloorAlive(L.anchor.map(n => building.nodeAlive(n)));
    this.elView?.update(el, null);
    this.esc.update(dt);
    this.escView.update();
    this.refreshPanel(player, building);
  }

  private refreshPanel(player: Player, building: Building): void {
    const L = building.layout.elevator, el = this.elevator;
    const nearFront = Math.hypot(player.x - L.cx, player.z - (L.frontZ + 0.8)) < 3.2 && Math.abs(player.y - this.playerFloor * building.layout.storyH) < 1.6;
    const show = this.inside || nearFront;
    const key = `${show}|${this.inside}|${el.displayFloor()}|${el.status}|${el.doorState}|${this.playerFloor}`;
    if (key === this.lastPanelKey) return;
    this.lastPanelKey = key;
    this.panel.classList.toggle('hide', !show);
    if (!show) return;
    const st = el.status !== 'ok' ? (el.status === 'jammed' ? '卡梯' : el.status === 'falling' ? '坠落中' : '已坠毁')
      : el.doorState === 'open' ? '门开' : el.doorState === 'closed' && el.v !== 0 ? '运行中' : '待命';
    this.statusEl.textContent = `电梯 ${el.displayFloor() + 1} 层 · ${st}`;
    this.callBtn.style.display = this.inside ? 'none' : '';
    this.floorBtns.forEach((b, f) => b.classList.toggle('active', el.car[f] || el.hall[f]));
  }

  /* ───────── WalkEnv 接线 ───────── */
  walls(x: number, z: number, feetY: number, out: Wall[], building: Building): void {
    const L = building.layout.elevator, E = CONFIG.elevator, el = this.elevator;
    const sameLevel = Math.abs(feetY - el.y) < 1.8;
    if (sameLevel && (el.status === 'ok' || el.status === 'jammed')) {
      const hw = E.cabinHW, hd = E.cabinHD, t = 0.09;
      out.push({ minX: L.cx - hw - t, maxX: L.cx + hw + t, minZ: L.cz - hd - t, maxZ: L.cz - hd + t });          // 轿厢后壁
      out.push({ minX: L.cx - hw - t, maxX: L.cx - hw + t, minZ: L.cz - hd, maxZ: L.cz + hd });                  // 左壁
      out.push({ minX: L.cx + hw - t, maxX: L.cx + hw + t, minZ: L.cz - hd, maxZ: L.cz + hd });                  // 右壁
      const open = (el.door * L.doorW) / 2;                                                                          // 轿门两扇，中间留开口
      out.push({ minX: L.cx - hw, maxX: L.cx - open, minZ: L.cz + hd - t, maxZ: L.cz + hd + t });
      out.push({ minX: L.cx + open, maxX: L.cx + hw, minZ: L.cz + hd - t, maxZ: L.cz + hd + t });
    }
    /* 层门：轿厢不在本层或门没开够，门洞堵死（防走进空井道） */
    const lvl = el.levelFloor();
    const myFloor = Math.round(feetY / building.layout.storyH);
    const doorUsable = lvl === myFloor && el.door > 0.65 && el.status === 'ok';
    if (!doorUsable && Math.abs(feetY - myFloor * building.layout.storyH) < 1.8) {
      out.push({ minX: L.cx - L.doorW / 2, maxX: L.cx + L.doorW / 2, minZ: L.frontZ - 0.16, maxZ: L.frontZ + 0.16 });
    }
    /* 扶梯扶手 */
    if (feetY < PLAT.y + 0.6) for (const r of this.esc.rails()) out.push(r);
    void x; void z;
  }

  groundY(x: number, z: number, feetY: number): number {
    let g = -Infinity;
    const sy = this.esc.surfaceY(x, z);
    if (sy > -Infinity && sy <= feetY + CONFIG.player.step + 0.05) g = Math.max(g, sy);
    if (x >= PLAT.minX && x <= PLAT.maxX && z >= PLAT.minZ && z <= PLAT.maxZ && PLAT.y <= feetY + CONFIG.player.step + 0.05) g = Math.max(g, PLAT.y);
    return g;
  }

  conveyor(x: number, z: number, feetY: number, out: { x: number; z: number }): void {
    const sy = this.esc.surfaceY(x, z);
    if (sy > -Infinity && Math.abs(feetY - sy) < 0.4) this.esc.conveyor(x, z, out);
  }

  ride(x: number, z: number, feetY: number, building: Building): number | null {
    const el = this.elevator;
    if (el.status === 'wrecked' || el.status === 'detached') return null;
    if (!this.inCabin(x, z, building)) return null;
    if (Math.abs(feetY - el.y) > 1.0) return null;
    return el.y;
  }
}
