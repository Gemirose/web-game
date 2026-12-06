/**
 * dust.ts — 扬尘（billboard 粒子，不做体积渲染）、碎块（CPU 弹道小方块）、爆闪（加色 sprite）
 *
 * 扬尘的运动全部在顶点着色器里按"出生时间"解析计算：CPU 只在发射时写一个环形缓冲槽，
 * 之后每帧只更新一个 uTime uniform —— 几千个粒子的每帧 CPU 成本≈0，手机上最友好的写法。
 * 颜色随年龄从"暖金（被阳光照亮的新鲜扬尘）"漂向"冷灰青（沉降的陈尘）"。
 */
import * as THREE from 'three';
import { concreteTexture, radialTexture } from './textures.js';

export interface DustOpts { speed?: number; up?: number; size?: number; growth?: number; life?: number; spread?: number }

export class DustSystem {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private aOrigin: THREE.InstancedBufferAttribute; private aVel: THREE.InstancedBufferAttribute;
  private aTime: THREE.InstancedBufferAttribute; private aParams: THREE.InstancedBufferAttribute;
  private mat: THREE.ShaderMaterial;
  private cap: number; private max: number; private head = 0; private dirty = false;
  private t0 = performance.now();
  /** 近期发射量累计，main 取走后换算成"浑浊度"情绪 */
  private level = 0;

  constructor(maxCap: number, cap: number) {
    this.max = maxCap; this.cap = Math.min(cap, maxCap);
    const base = new THREE.PlaneGeometry(1, 1);
    this.geo.index = base.index;
    this.geo.setAttribute('position', base.getAttribute('position'));
    this.geo.setAttribute('uv', base.getAttribute('uv'));
    const mk = (n: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(maxCap * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aOrigin = mk(3); this.aVel = mk(3); this.aTime = mk(2); this.aParams = mk(3);
    this.geo.setAttribute('aOrigin', this.aOrigin); this.geo.setAttribute('aVel', this.aVel);
    this.geo.setAttribute('aTime', this.aTime); this.geo.setAttribute('aParams', this.aParams);
    this.geo.instanceCount = this.cap;

    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true,
      uniforms: { uTime: { value: 0 }, uGold: { value: new THREE.Color('#f2c070') }, uCool: { value: new THREE.Color('#7fa1ab') } },
      vertexShader: /* glsl */`
        attribute vec3 aOrigin; attribute vec3 aVel; attribute vec2 aTime; attribute vec3 aParams;
        uniform float uTime; varying vec2 vUv; varying float vT; varying float vSeed;
        void main(){
          float age = uTime - aTime.x;
          float t = age / max(aTime.y, 0.001);
          if (aTime.y <= 0.0 || age < 0.0 || t > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float k = 1.7;
          vec3 p = aOrigin + aVel * (1.0 - exp(-k * age)) / k;                 // 指数阻尼的位移解析解
          p.y += 0.22 * age;                                                    // 浮力
          p.x += sin(age * 1.3 + aParams.z * 6.2831) * 0.18 * age;            // 轻微涡旋
          p.z += cos(age * 1.1 + aParams.z * 9.0) * 0.18 * age;
          float size = aParams.x * (1.0 + aParams.y * (1.0 - exp(-1.4 * age)));
          vec4 mv = viewMatrix * vec4(p, 1.0);
          mv.xy += position.xy * size;                                          // 视空间 billboard
          gl_Position = projectionMatrix * mv;
          vUv = uv; vT = t; vSeed = aParams.z;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uGold; uniform vec3 uCool; varying vec2 vUv; varying float vT; varying float vSeed;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
        void main(){
          float d = length(vUv - 0.5) * 2.0;
          float n = vnoise(vUv * 3.5 + vSeed * 17.0);
          float a = smoothstep(1.0, 0.12, d + (n - 0.5) * 0.55);
          float fade = smoothstep(0.0, 0.05, vT) * pow(1.0 - vT, 1.5);
          vec3 col = mix(uGold, uCool, smoothstep(0.12, 0.85, vT)) * (0.72 + 0.4 * n);
          gl_FragColor = vec4(col, a * fade * 0.5);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }

  now(): number { return (performance.now() - this.t0) / 1000; }
  setCapacity(n: number): void { this.cap = Math.min(n, this.max); this.geo.instanceCount = this.cap; this.head %= this.cap; }
  takeLevel(): number { const l = this.level; this.level = 0; return l; }

  /** 在 (x,y,z) 发射 count 个粒子 */
  emit(x: number, y: number, z: number, count: number, o: DustOpts = {}): void {
    const speed = o.speed ?? 2.2, up = o.up ?? 0.5, size = o.size ?? 2.2, growth = o.growth ?? 1.6, life = o.life ?? 4.5, spread = o.spread ?? 0.5;
    const t = this.now();
    for (let i = 0; i < count; i++) {
      const k = this.head; this.head = (this.head + 1) % this.cap;
      const th = Math.random() * 6.2832, ph = Math.acos(2 * Math.random() - 1), sp = speed * (0.3 + Math.random());
      this.aOrigin.setXYZ(k, x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * spread * 0.6, z + (Math.random() - 0.5) * spread);
      this.aVel.setXYZ(k, Math.sin(ph) * Math.cos(th) * sp, Math.abs(Math.cos(ph)) * sp * up + sp * 0.2, Math.sin(ph) * Math.sin(th) * sp);
      this.aTime.setXY(k, t, life * (0.65 + Math.random() * 0.7));
      this.aParams.setXYZ(k, size * (0.6 + Math.random() * 0.8), growth, Math.random());
    }
    this.level += count; this.dirty = true;
  }

  /**
   * 地面冲击波：沿圆环向外高速扩散、贴地、长寿命的大团扬尘。初速很大但被指数阻尼（位移 = v/k），
   * 所以前沿一开始很快、随后迅速减速——和真实楼体落地时"一圈尘浪滚出去"的样子一致。
   */
  emitRing(x: number, y: number, z: number, radius: number, count: number, speed = 50, size = 5.5, life = 8): void {
    const t = this.now();
    for (let i = 0; i < count; i++) {
      const k = this.head; this.head = (this.head + 1) % this.cap;
      const a = (i / count) * 6.2832 + Math.random() * 0.3, sp = speed * (0.6 + Math.random() * 0.5);
      this.aOrigin.setXYZ(k, x + Math.cos(a) * radius, y + 0.4 + Math.random() * 0.8, z + Math.sin(a) * radius);
      this.aVel.setXYZ(k, Math.cos(a) * sp, 1 + Math.random() * 2, Math.sin(a) * sp);
      this.aTime.setXY(k, t, life * (0.7 + Math.random() * 0.6));
      this.aParams.setXYZ(k, size * (0.7 + Math.random() * 0.7), 1.8, Math.random());
    }
    this.level += count * 0.6; this.dirty = true;
  }

  update(): void {
    this.mat.uniforms.uTime.value = this.now();
    if (this.dirty) {
      this.aOrigin.needsUpdate = this.aVel.needsUpdate = this.aTime.needsUpdate = this.aParams.needsUpdate = true;
      this.dirty = false;
    }
  }

  dispose(): void { this.geo.dispose(); this.mat.dispose(); }
}

/** 碎块：小方块弹道（重力 + 地面反弹 + 摩擦），不进 Rapier，纯视觉 */
export class Bits {
  readonly mesh: THREE.InstancedMesh;
  private max: number; private cap: number; private head = 0;
  private px: Float32Array; private py: Float32Array; private pz: Float32Array;
  private vx: Float32Array; private vy: Float32Array; private vz: Float32Array;
  private rx: Float32Array; private ry: Float32Array; private rz: Float32Array;
  private wx: Float32Array; private wy: Float32Array; private wz: Float32Array;
  private sz: Float32Array; private life: Float32Array;
  private m = new THREE.Matrix4(); private e = new THREE.Euler(); private q = new THREE.Quaternion();
  private p = new THREE.Vector3(); private s = new THREE.Vector3(); private col = new THREE.Color();
  private mapTex: THREE.Texture;

  constructor(maxCap: number, cap: number) {
    this.max = maxCap; this.cap = Math.min(cap, maxCap);
    const f = () => new Float32Array(maxCap);
    [this.px, this.py, this.pz, this.vx, this.vy, this.vz, this.rx, this.ry, this.rz, this.wx, this.wy, this.wz, this.sz, this.life] =
      [f(), f(), f(), f(), f(), f(), f(), f(), f(), f(), f(), f(), f(), f()];
    this.mapTex = concreteTexture(128);
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: this.mapTex, roughness: 0.95 }), maxCap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = this.cap;
    this.s.set(0, 0, 0);
    for (let i = 0; i < maxCap; i++) { this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0)); this.mesh.setColorAt(i, this.col.setRGB(1, 1, 1)); }
  }

  setCapacity(n: number): void { this.cap = Math.min(n, this.max); this.mesh.count = this.cap; this.head %= this.cap; }

  emit(x: number, y: number, z: number, n: number, speed = 5, size = 0.22, glass = false): void {
    for (let i = 0; i < n; i++) {
      const k = this.head; this.head = (this.head + 1) % this.cap;
      const a = Math.random() * 6.2832, sp = speed * (0.3 + Math.random() * 0.9);
      this.px[k] = x; this.py[k] = y; this.pz[k] = z;
      this.vx[k] = Math.cos(a) * sp; this.vz[k] = Math.sin(a) * sp; this.vy[k] = sp * (0.3 + Math.random() * 0.9);
      this.rx[k] = Math.random() * 6; this.ry[k] = Math.random() * 6; this.rz[k] = Math.random() * 6;
      this.wx[k] = (Math.random() - 0.5) * 14; this.wy[k] = (Math.random() - 0.5) * 14; this.wz[k] = (Math.random() - 0.5) * 14;
      this.sz[k] = size * (0.4 + Math.random() * 1.2); this.life[k] = 5 + Math.random() * 4;
      const v = 0.55 + Math.random() * 0.6;
      if (glass) this.col.setRGB(v * 0.55, v * 1.05, v * 1.1); else this.col.setRGB(v, v * 0.98, v * 0.94);   // 玻璃碎片偏青白
      this.mesh.setColorAt(k, this.col);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    let any = false;
    for (let k = 0; k < this.cap; k++) {
      if (this.life[k] <= 0) continue;
      any = true;
      this.life[k] -= dt;
      const sz = this.sz[k];
      if (this.life[k] <= 0) { this.mesh.setMatrixAt(k, this.m.makeScale(0, 0, 0)); continue; }
      this.vy[k] -= 9.81 * dt;
      this.px[k] += this.vx[k] * dt; this.py[k] += this.vy[k] * dt; this.pz[k] += this.vz[k] * dt;
      if (this.py[k] < sz * 0.5) {                                              // 地面反弹
        this.py[k] = sz * 0.5; this.vy[k] *= -0.3; this.vx[k] *= 0.6; this.vz[k] *= 0.6;
        this.wx[k] *= 0.5; this.wy[k] *= 0.5; this.wz[k] *= 0.5;
        if (Math.abs(this.vy[k]) < 0.6) this.vy[k] = 0;
      }
      this.rx[k] += this.wx[k] * dt; this.ry[k] += this.wy[k] * dt; this.rz[k] += this.wz[k] * dt;
      const shrink = Math.min(1, this.life[k] / 1.0);                            // 最后 1 秒缩小消失
      this.e.set(this.rx[k], this.ry[k], this.rz[k]); this.q.setFromEuler(this.e);
      this.p.set(this.px[k], this.py[k], this.pz[k]); this.s.setScalar(sz * shrink);
      this.mesh.setMatrixAt(k, this.m.compose(this.p, this.q, this.s));
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mapTex.dispose(); }
}

/** 爆闪：池化的加色 sprite，0.2 秒内放大并熄灭 */
export class Flashes {
  readonly group = new THREE.Group();
  private items: { s: THREE.Sprite; t: number; size: number }[] = [];
  private tex = radialTexture();
  constructor(n = 6) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, color: '#ffd28a', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
      s.visible = false; this.group.add(s); this.items.push({ s, t: 1, size: 1 });
    }
  }
  fire(x: number, y: number, z: number, size = 6): void {
    const it = this.items.find(i => i.t >= 1) ?? this.items[0];
    it.t = 0; it.size = size; it.s.position.set(x, y, z); it.s.visible = true;
  }
  update(dt: number): void {
    for (const it of this.items) {
      if (it.t >= 1) continue;
      it.t = Math.min(1, it.t + dt / 0.22);
      it.s.scale.setScalar(it.size * (0.5 + it.t * 1.4));
      (it.s.material as THREE.SpriteMaterial).opacity = (1 - it.t) * (1 - it.t);
      if (it.t >= 1) it.s.visible = false;
    }
  }
  dispose(): void { this.tex.dispose(); this.items.forEach(i => (i.s.material as THREE.Material).dispose()); }
}

export interface Fx { dust: DustSystem; bits: Bits; flash: Flashes }
