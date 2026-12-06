/**
 * viewmodel.ts — 第一人称手持物（锤 / 雷 / 引爆器）。
 * 单独一个 Scene、第二遍渲染（先 clearDepth），所以贴着墙也不会穿模。
 * 挥锤是三段式：抬起 → 砸下 → 回位；命中回调在"砸下"瞬间触发，让伤害与画面同步。
 */
import * as THREE from 'three';

const ease = (t: number) => t * t * (3 - 2 * t);

export class ViewModel {
  readonly scene = new THREE.Scene();
  private root = new THREE.Group();
  private tools: THREE.Group[] = [];
  private swingT = -1; private pending: (() => void) | null = null;
  private punchT = -1;
  private holdShake = 0;
  private time = 0;
  private current = 0;

  constructor() {
    const key = new THREE.DirectionalLight('#ffd9a0', 2.2); key.position.set(-1, 1.4, 1);
    const fill = new THREE.HemisphereLight('#7cc4d6', '#1b2a30', 0.9);
    this.scene.add(key, fill, this.root);

    const wood = new THREE.MeshStandardMaterial({ color: '#5a4630', roughness: 0.85 });
    const steel = new THREE.MeshStandardMaterial({ color: '#9db0ba', roughness: 0.45, metalness: 0.25 });
    const dark = new THREE.MeshStandardMaterial({ color: '#27343b', roughness: 0.7 });
    const gold = new THREE.MeshStandardMaterial({ color: '#f0c15a', emissive: '#f0a830', emissiveIntensity: 0.9, roughness: 0.5 });

    // 0 锤：长柄 + 方头
    const hammer = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.62, 10), wood); handle.position.y = 0.0;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.1), steel); head.position.y = 0.33;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.11), gold); band.position.y = 0.33;
    hammer.add(handle, head, band); hammer.position.set(0.3, -0.34, -0.55); hammer.rotation.set(-0.35, 0.25, -0.15);

    // 1 雷：手里托着一块带金色指示灯的装药
    const charge = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), dark);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), gold); led.position.set(0.07, 0.04, 0.045);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.085), gold); stripe.position.y = -0.03;
    charge.add(body, led, stripe); charge.position.set(0.25, -0.26, -0.5); charge.rotation.set(0.2, -0.4, 0.1);

    this.tools = [hammer, charge];
    this.tools.forEach((t, i) => { t.visible = i === 0; this.root.add(t); });
  }

  setTool(i: number): void { this.current = i; this.tools.forEach((t, k) => (t.visible = k === i)); }

  /** 开始挥锤；onHit 在砸下瞬间被调用 */
  swing(onHit: () => void): void { if (this.swingT >= 0) return; this.swingT = 0; this.pending = onHit; }
  isSwinging(): boolean { return this.swingT >= 0; }
  /** 布雷时手往前一送 */
  punch(): void { this.punchT = 0; }

  update(dt: number, camera: THREE.Camera, walkPhase: number, speed: number): void {
    this.time += dt;
    this.root.position.copy(camera.position); this.root.quaternion.copy(camera.quaternion);

    const t = this.tools[this.current];
    const bobX = Math.sin(walkPhase) * 0.012 * Math.min(1, speed / 3), bobY = Math.abs(Math.cos(walkPhase)) * 0.014 * Math.min(1, speed / 3);
    const idle = Math.sin(this.time * 1.6) * 0.004;
    let rx = 0, py = 0, pz = 0;

    if (this.swingT >= 0) {
      const dur = 0.34; this.swingT += dt; const p = Math.min(1, this.swingT / dur);
      if (p < 0.3) rx = 0.9 * ease(p / 0.3);                                   // 抬起（锤头向自己一侧仰）
      else if (p < 0.5) { rx = 0.9 - 2.3 * ease((p - 0.3) / 0.2); if (this.pending && p >= 0.46) { const f = this.pending; this.pending = null; f(); } }   // 砸下
      else rx = -1.4 * (1 - ease((p - 0.5) / 0.5));                            // 回位
      if (p >= 1) { this.swingT = -1; this.pending = null; }
    }
    if (this.punchT >= 0) { this.punchT += dt; const p = Math.min(1, this.punchT / 0.25); pz = -0.14 * Math.sin(p * Math.PI); if (p >= 1) this.punchT = -1; }

    if (this.current === 0) {
      t.position.set(0.3 + bobX, -0.34 + bobY + idle, -0.55);
      t.rotation.set(-0.35 + rx, 0.25, -0.15);
    } else {
      const sh = this.holdShake * (Math.random() - 0.5) * 0.01;
      t.position.set(0.25 + bobX + sh, -0.26 + bobY + idle + sh, -0.5 + pz);
    }
  }

  /** 长按引爆时手部抖动强度 0..1 */
  setHold(p: number): void { this.holdShake = p; }
}
