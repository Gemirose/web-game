/**
 * escalator-view.ts — 扶梯的画面：循环运动的踏步（与 Escalator.phase 同步 → 看到的速度=带人的速度）、
 * 两侧玻璃护栏、扶手带、梯口梳齿板。踏步用一个 InstancedMesh，逐帧只更新位置矩阵。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import type { Escalator } from './escalator.js';
import type { MaterialKit } from './materials.js';

export class EscalatorView {
  readonly group = new THREE.Group();
  private steps: THREE.InstancedMesh;
  private owned: { dispose(): void }[] = [];
  private m4 = new THREE.Matrix4(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);
  private q = new THREE.Quaternion();

  constructor(private esc: Escalator, mats: MaterialKit) {
    const S = esc.s, N = CONFIG.escalator.steps, tread = S.run / N, riser = S.rise / N;
    const sin = S.rise / esc.len, cos = esc.cosT;
    // 沿斜面的坐标系：z 轴=沿坡向上，y 轴=垂直坡面向上
    const f = new THREE.Vector3(S.dx * cos, sin, S.dz * cos), up = new THREE.Vector3(-S.dx * sin, cos, -S.dz * sin), side = new THREE.Vector3().crossVectors(up, f);
    this.q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, f));

    const dark = new THREE.MeshStandardMaterial({ color: '#202a2e', roughness: 0.55, metalness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({ color: '#7fb8c4', roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.32, depthWrite: false });
    this.owned.push(dark, glass);
    const geoStep = new THREE.BoxGeometry(S.width - 0.1, riser * 1.5, tread * 1.06); this.owned.push(geoStep);
    this.steps = new THREE.InstancedMesh(geoStep, mats.metal, N);
    this.steps.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.steps.frustumCulled = false; this.steps.castShadow = true;
    this.group.add(this.steps);

    const anchor = (t: number, u: number, h: number) => {            // 沿坡 t、横向 u、离斜面高 h 的世界点
      const base = new THREE.Vector3(S.x0 + S.dx * t, S.y0 + t * (S.rise / S.run), S.z0 + S.dz * t);
      return base.addScaledVector(side, u).addScaledVector(up, h);
    };
    const place = (geo: THREE.BufferGeometry, mat: THREE.Material, t: number, u: number, h: number) => {
      this.owned.push(geo); const m = new THREE.Mesh(geo, mat); m.position.copy(anchor(t, u, h)); m.quaternion.copy(this.q); m.castShadow = true; this.group.add(m); return m;
    };
    const mid = S.run / 2 * (esc.len / S.run);                        // 沿斜面的中点距离（用于长度）
    void mid;
    for (const sd of [-1, 1]) {
      const u = sd * (S.width / 2 + 0.06);
      place(new THREE.BoxGeometry(0.06, 0.95, esc.len), glass, S.run / 2, u, 0.5);        // 玻璃护栏
      place(new THREE.BoxGeometry(0.1, 0.08, esc.len), dark, S.run / 2, u, 1.0);          // 扶手带
      place(new THREE.BoxGeometry(0.14, 0.32, esc.len), dark, S.run / 2, u, -0.1);        // 裙板/桁架
    }
    for (const t of [0.15, S.run - 0.15]) place(new THREE.BoxGeometry(S.width, 0.04, 0.3), mats.metal, t, 0, 0.02);   // 梳齿板
    this.update();
  }

  update(): void {
    const S = this.esc.s, N = CONFIG.escalator.steps, tread = S.run / N, riser = S.rise / N, ph = this.esc.phase, dirSign = S.up ? 1 : -1;
    for (let i = 0; i < N; i++) {
      let t = (((i + dirSign * ph) % N) + N) % N * tread + tread / 2;        // 踏步沿运行方向循环，两端消失/出现在梳齿板下
      t = Math.min(S.run, Math.max(0, t));
      this.p.set(S.x0 + S.dx * t, S.y0 + t * (S.rise / S.run) - riser * 0.45, S.z0 + S.dz * t);
      this.steps.setMatrixAt(i, this.m4.compose(this.p, this.q, this.one));
    }
    this.steps.instanceMatrix.needsUpdate = true;
  }

  dispose(): void { this.steps.dispose(); this.owned.forEach(o => o.dispose()); }
}
