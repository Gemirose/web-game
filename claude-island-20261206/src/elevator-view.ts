/**
 * elevator-view.ts — 电梯的画面：轿厢（地板/顶灯/三面拉丝金属壁/两扇门/楼层显示）、各层层门与呼梯按钮、导轨与对重。
 * 只读 Elevator 状态，不含逻辑。轿厢随 el.y 在井道里运行；楼体失稳时 building.ts 传入刚体块的位姿让轿厢跟着走。
 * 层门/按钮/导轨不是求解器节点：它们依附的井壁一旦被炸/脱离（floorAlive[f]=false）就隐藏，避免悬空。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import type { Elevator } from './elevator.js';
import type { ElevatorLayout } from './layout.js';
import type { MaterialKit } from './materials.js';
import { makeFloorDisplay } from './textures.js';

export interface CabinPose { pos: THREE.Vector3; quat: THREE.Quaternion }

export class ElevatorView {
  readonly group = new THREE.Group();
  floorAlive: boolean[];
  private cabin = new THREE.Group();
  private leaf: THREE.Mesh[] = [];
  private landing: THREE.InstancedMesh;
  private panels: THREE.InstancedMesh;
  private rails = new THREE.Group();
  private cw: THREE.Mesh;
  private disp = makeFloorDisplay();
  private lastDisp = ''; private lastLanding = ''; private lastHall = '';
  private owned: { dispose(): void }[] = [];
  private m4 = new THREE.Matrix4(); private p = new THREE.Vector3(); private q = new THREE.Quaternion(); private one = new THREE.Vector3(1, 1, 1);
  private col = new THREE.Color();

  constructor(private L: ElevatorLayout, mats: MaterialKit) {
    const E = CONFIG.elevator, n = L.floors;
    this.floorAlive = new Array(n).fill(true);
    const box = (w: number, h: number, d: number) => { const g = new THREE.BoxGeometry(w, h, d); this.owned.push(g); return g; };
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = false; this.cabin.add(o); return o; };

    /* ---- 轿厢（局部坐标：原点在地板中心，y 向上） ---- */
    const hw = E.cabinHW, hd = E.cabinHD, H = E.cabinH, dark = new THREE.MeshStandardMaterial({ color: '#1b2326', roughness: 0.6 });
    this.owned.push(dark);
    mesh(box(hw * 2, 0.06, hd * 2), dark, 0, -0.03, 0);                                   // 地板
    mesh(box(hw * 2, 0.05, hd * 2), mats.metal, 0, H, 0);                                 // 吊顶
    mesh(box(hw * 1.4, 0.02, hd * 1.5), mats.light, 0, H - 0.03, 0);                      // 顶灯
    mesh(box(hw * 2, H, 0.05), mats.metal, 0, H / 2, -hd);                                // 后壁
    mesh(box(0.05, H, hd * 2), mats.metal, -hw, H / 2, 0);                                // 左壁
    mesh(box(0.05, H, hd * 2), mats.metal, hw, H / 2, 0);                                 // 右壁
    for (const s of [-1, 1]) { const l = mesh(box(0.55, 2.1, 0.04), mats.metal, s * 0.275, 1.05, hd); this.leaf.push(l); }   // 轿门
    mesh(box(hw * 2, H - 2.1, 0.05), mats.metal, 0, 2.1 + (H - 2.1) / 2, hd);            // 门头
    const dm = new THREE.MeshBasicMaterial({ map: this.disp.tex }); this.owned.push(dm);
    const dsp = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), dm); this.owned.push(dsp.geometry);
    dsp.position.set(hw - 0.03, 1.95, 0.35); dsp.rotation.y = -Math.PI / 2; this.cabin.add(dsp);   // 楼层显示（右壁上）
    this.group.add(this.cabin);

    /* ---- 层门（每层两扇，InstancedMesh）与呼梯按钮 ---- */
    this.landing = new THREE.InstancedMesh(box(0.55, 2.1, 0.05), mats.metal, n * 2);
    this.landing.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.landing.frustumCulled = false;
    this.panels = new THREE.InstancedMesh(box(0.13, 0.26, 0.04), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.0 }), n);
    this.owned.push(this.panels.material as THREE.Material);
    this.panels.frustumCulled = false;
    for (let f = 0; f < n; f++) { this.panels.setMatrixAt(f, this.m4.makeTranslation(L.panel.x, L.floorY[f] + 1.2, L.panel.z)); this.panels.setColorAt(f, this.col.set('#40525a')); }
    this.group.add(this.landing, this.panels);

    /* ---- 导轨与对重（井壁被毁、门打开时能看到它们在动） ---- */
    const top = L.floorY[n - 1] + E.cabinH + 1.2, bot = L.floorY[0] - E.pit;
    const railM = new THREE.MeshStandardMaterial({ color: '#59666b', roughness: 0.5, metalness: 0.7 }); this.owned.push(railM);
    for (const sx of [-1, 1]) { const r = new THREE.Mesh(box(0.06, top - bot, 0.08), railM); r.position.set(L.cx + sx * (L.hw - 0.06), (top + bot) / 2, L.cz); this.rails.add(r); }
    this.cw = new THREE.Mesh(box(0.7, 1.7, 0.22), dark); this.cw.position.set(L.cx, 0, L.cz - L.hd + 0.3);
    this.rails.add(this.cw); this.group.add(this.rails);
    this.update(null as unknown as Elevator, null);
  }

  setFloorAlive(alive: boolean[]): void { this.floorAlive = alive; this.lastLanding = ''; this.lastHall = ''; }
  hideCabin(): void { this.cabin.visible = false; }

  update(el: Elevator | null, pose: CabinPose | null): void {
    if (!el) return;
    const L = this.L, E = CONFIG.elevator, n = L.floors, intact = el.status === 'ok' || el.status === 'jammed';
    /* 轿厢位姿 */
    if (pose) { this.cabin.position.copy(pose.pos); this.cabin.quaternion.copy(pose.quat); }
    else { this.cabin.position.set(L.cx, el.y, L.cz); this.cabin.quaternion.identity(); }
    for (let i = 0; i < 2; i++) this.leaf[i].position.x = (i === 0 ? -1 : 1) * (0.275 + el.door * 0.55);
    this.rails.visible = intact;
    this.cw.position.y = (L.floorY[n - 1] + E.cabinH + 0.9) - el.y + L.floorY[0];

    /* 楼层显示（变化时才重绘） */
    const key = `${el.displayFloor()}|${el.dir}|${el.status}`;
    if (key !== this.lastDisp) { this.lastDisp = key; this.disp.draw(el.displayFloor(), el.dir, el.status !== 'ok'); }

    /* 层门：轿厢所在层随门开度滑动，其余层关闭；被毁的层隐藏 */
    let lvl = -1;
    if (intact) for (let f = 0; f < n; f++) if (Math.abs(el.y - L.floorY[f]) < 0.05) { lvl = f; break; }
    const lk = `${lvl}|${el.door.toFixed(3)}|${this.floorAlive.join('')}`;
    if (lk !== this.lastLanding) {
      this.lastLanding = lk;
      for (let f = 0; f < n; f++) for (let i = 0; i < 2; i++) {
        const d = f === lvl ? el.door : 0, s = i === 0 ? -1 : 1;
        if (!this.floorAlive[f]) { this.landing.setMatrixAt(f * 2 + i, this.m4.makeScale(0, 0, 0)); continue; }
        this.p.set(L.cx + s * (0.275 + d * 0.55), L.floorY[f] + 1.05, L.frontZ);
        this.landing.setMatrixAt(f * 2 + i, this.m4.compose(this.p, this.q.identity(), this.one));
      }
      this.landing.instanceMatrix.needsUpdate = true;
    }
    /* 呼梯按钮灯：已呼叫=琥珀，故障=红，否则暗 */
    const hk = el.hall.map(Number).join('') + el.status + this.floorAlive.join('');
    if (hk !== this.lastHall) {
      this.lastHall = hk;
      for (let f = 0; f < n; f++) {
        if (!this.floorAlive[f]) { this.panels.setMatrixAt(f, this.m4.makeScale(0, 0, 0)); continue; }
        this.panels.setMatrixAt(f, this.m4.makeTranslation(L.panel.x, L.floorY[f] + 1.2, L.panel.z));
        this.panels.setColorAt(f, this.col.set(el.status !== 'ok' && el.status !== 'detached' ? '#ff4a2a' : el.hall[f] ? '#ffb347' : '#40525a'));
      }
      this.panels.instanceMatrix.needsUpdate = true; if (this.panels.instanceColor) this.panels.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void { this.landing.dispose(); this.panels.dispose(); this.owned.forEach(o => o.dispose()); this.disp.tex.dispose(); }
}
