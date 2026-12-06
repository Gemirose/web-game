/**
 * world/water.ts — 海水：一张跟随相机的大平面 + 自定义着色器（无反射渲染通道，手机友好）
 *
 *  · 深度着色：从一张低分辨率半浮点"高度图"采样海床高度 → 浅处青绿、深处靛蓝；
 *  · 海岸线泡沫：水深 <1.2m 处有随时间涌动的白沫（同一张高度图，所以泡沫线和真实岸线严丝合缝）；
 *  · 反射：直接用解析天空渐变（与天空穹顶同公式、同雾色）+ 太阳高光，Fresnel 掠射角更亮；
 *  · 波浪：顶点着色器里 3 层正弦 + 片元里的解析法线 + 噪声涟漪；
 *  · 雾：用 three 内置雾片段，远处海面与天空地平线无缝融合。
 */
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { SUN_DIR } from '../scene.js';
import { heightAt } from './island.js';

const EXTENT = 1600;                                  // 高度图覆盖 [-800,800]²

export class Water {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private tex: THREE.DataTexture;
  private t0 = performance.now();

  constructor() {
    const R = CONFIG.world.waterTexRes, data = new Uint16Array(R * R);
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const x = -EXTENT / 2 + (i + 0.5) * EXTENT / R, z = -EXTENT / 2 + (j + 0.5) * EXTENT / R;
      data[j * R + i] = THREE.DataUtils.toHalfFloat(Math.max(-40, Math.min(40, heightAt(x, z))));
    }
    this.tex = new THREE.DataTexture(data, R, R, THREE.RedFormat, THREE.HalfFloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping; this.tex.needsUpdate = true;

    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uTime: { value: 0 }, uDepthTex: { value: this.tex }, uMapOrigin: { value: new THREE.Vector2(-EXTENT / 2, -EXTENT / 2) }, uMapSize: { value: EXTENT },
        uSea: { value: CONFIG.world.seaLevel },
        uShallow: { value: new THREE.Color('#46b8ad') }, uDeep: { value: new THREE.Color('#0b3550') },
        uSkyMid: { value: new THREE.Color('#2a7a90') }, uSkyTop: { value: new THREE.Color('#0c3446') }, uSun: { value: new THREE.Color('#ffcf8a') },
        uSunDir: { value: SUN_DIR.clone() }, uMood: { value: 0 },
      }]),
      vertexShader: /* glsl */`
        uniform float uTime; varying vec3 vWorld;
        #include <fog_pars_vertex>
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w = sin(wp.x * 0.08 + uTime * 0.9) * 0.12 + sin(wp.z * 0.11 - uTime * 0.7) * 0.10 + sin((wp.x + wp.z) * 0.05 + uTime * 0.5) * 0.15;
          wp.y += w * 0.35; vWorld = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        uniform float uTime, uSea, uMapSize, uMood; uniform vec2 uMapOrigin; uniform sampler2D uDepthTex;
        uniform vec3 uShallow, uDeep, uSkyMid, uSkyTop, uSun, uSunDir; varying vec3 vWorld;
        #include <common>
        #include <fog_pars_fragment>
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
        vec3 sky(vec3 d){
          float h = clamp(d.y, 0.0, 1.0);
          vec3 c = mix(uSkyMid, uSkyTop, smoothstep(0.18, 0.95, h));
          c = mix(fogColor, c, smoothstep(0.0, 0.32, h));
          float sd = max(dot(d, normalize(uSunDir)), 0.0);
          return c + uSun * (pow(sd, 5.0) * 0.30 + pow(sd, 70.0) * 0.9);
        }
        void main(){
          vec2 p = vWorld.xz;
          float h = texture2D(uDepthTex, (p - uMapOrigin) / uMapSize).r;
          float depth = uSea - h;
          // 解析波浪法线 + 噪声涟漪
          float dx = cos(p.x * 0.08 + uTime * 0.9) * 0.0096 + cos((p.x + p.y) * 0.05 + uTime * 0.5) * 0.0075;
          float dz = cos(p.y * 0.11 - uTime * 0.7) * 0.011 + cos((p.x + p.y) * 0.05 + uTime * 0.5) * 0.0075;
          float r1 = vnoise(p * 0.8 + uTime * 0.35) - 0.5, r2 = vnoise(p * 1.7 - uTime * 0.5) - 0.5;
          vec3 N = normalize(vec3(-(dx * 6.0 + r1 * 0.18), 1.0, -(dz * 6.0 + r2 * 0.18)));
          vec3 V = normalize(cameraPosition - vWorld);
          float fres = 0.04 + 0.9 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          vec3 refl = sky(R);
          float dd = clamp(depth, 0.0, 30.0);
          vec3 shallow = mix(uShallow, vec3(0.62, 0.5, 0.3), uMood * 0.35), deep = mix(uDeep, vec3(0.2, 0.17, 0.12), uMood * 0.4);
          vec3 body = mix(shallow, deep, 1.0 - exp(-dd * 0.16));
          vec3 col = mix(body, refl, fres);
          col += uSun * pow(max(dot(R, normalize(uSunDir)), 0.0), 220.0) * 1.4;
          float band = smoothstep(1.2, 0.0, depth);
          float foam = band * smoothstep(0.35, 0.75, vnoise(p * 0.9 + uTime * 0.4) + sin(depth * 5.0 - uTime * 1.6) * 0.25);
          col = mix(col, vec3(0.92, 0.96, 0.95), foam * 0.8);
          float alpha = smoothstep(-0.12, 0.35, depth) * mix(0.62, 1.0, 1.0 - exp(-dd * 0.25));
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600, 64, 64), this.mat);
    this.mesh.rotation.x = -Math.PI / 2; this.mesh.position.y = CONFIG.world.seaLevel; this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
    // 平面 y 位置已含海平面；uSea 用于深度计算（海床高度 vs 海平面）
  }

  /** 每帧：平面跟随相机（按 24m 对齐，波浪用世界坐标所以不会"游泳"）；颜色随情绪微调 */
  update(camX: number, camZ: number, mood: number): void {
    this.mesh.position.x = Math.round(camX / 24) * 24; this.mesh.position.z = Math.round(camZ / 24) * 24;
    this.mat.uniforms.uTime.value = (performance.now() - this.t0) / 1000;
    this.mat.uniforms.uMood.value = mood;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mat.dispose(); this.tex.dispose(); }
}
