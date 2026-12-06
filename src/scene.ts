/**
 * scene.ts — 场景骨架：相机、光、雾、天空穹顶、IBL 环境、"冷净 ↔ 暖金浑浊"情绪插值。
 * v2：地面/街道/远景不再写死在这里，由 world/ 下的海岛世界负责；这里只管"天与光"。
 *
 * 光：黄金时刻低角度暖金侧光（跟随玩家的单级阴影）+ 冷青蓝天光（IBL + 半球光）+ 冷色轮廓补光。
 * 雾：指数雾，颜色与天空地平线同色，远处地形/海面/楼群自然融入雾中，不会有"世界边缘"。
 * IBL：用天空穹顶本身渲染一次 PMREM 作为 scene.environment —— 玻璃幕墙与金属反射的就是"这片天"。
 */
import * as THREE from 'three';
import { CONFIG, type TierCfg } from './config.js';
import type { Rect } from './layout.js';
import { dashTexture } from './textures.js';

const C = (hex: string) => new THREE.Color(hex);
export const PAL = {
  fogCold: C('#4f7d8c'), fogGold: C('#b58a54'),
  skyTopCold: C('#0c3446'), skyMidCold: C('#2a7a90'), skyTopGold: C('#4a3a2c'), skyMidGold: C('#9a7448'),
  sunCold: C('#ffd9a0'), sunGold: C('#ffa650'),
  hemiSkyCold: C('#6fb4c8'), hemiSkyGold: C('#c49a62'), hemiGround: C('#1b2a30'), rimCold: C('#6fb8d0'),
};
export const SUN_DIR = new THREE.Vector3(-0.75, 0.42, 0.5).normalize();   // 从左前低角度打来 → 立柱拉出长影

export interface SceneKit {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  playerLight: THREE.PointLight;
  setMood(m: number): void;
  applyTier(t: TierCfg): void;
  resize(w: number, h: number): void;
  /** 每帧：阴影与天空跟随玩家 */
  follow(px: number, py: number, pz: number): void;
  /** 用天空穹顶渲染 PMREM 环境贴图并设为 scene.environment（只做一次） */
  captureEnv(renderer: THREE.WebGLRenderer): void;
  setIBL(on: boolean): void;
}

export function createSceneKit(renderer: THREE.WebGLRenderer, tier: TierCfg, foot?: Rect): SceneKit {
  const L = CONFIG.look;
  const FOG = L.fogDensity * 0.38;   // 海岛尺度调淡（沿用 v4 实测值），否则 300m 外糊成一片
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(PAL.fogCold.clone(), FOG);
  scene.background = PAL.fogCold.clone();
  const camera = new THREE.PerspectiveCamera(CONFIG.camera.fovLandscape, 1, CONFIG.camera.near, CONFIG.camera.far);
  camera.rotation.order = 'YXZ';

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = L.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const sun = new THREE.DirectionalLight(PAL.sunCold.clone(), L.sunIntensity);
  sun.castShadow = tier.shadows;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 520;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(PAL.hemiSkyCold.clone(), PAL.hemiGround.clone(), L.hemiIntensity);
  const rim = new THREE.DirectionalLight(PAL.rimCold.clone(), 0.5); rim.position.set(60, 30, -70);
  scene.add(hemi, rim);
  const playerLight = new THREE.PointLight('#9fd8e6', 14, 10, 2); scene.add(playerLight);

  /* ---- 天空穹顶：渐变 + 太阳辉光；地平线与雾同色 ---- */
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: PAL.skyTopCold.clone() }, uMid: { value: PAL.skyMidCold.clone() }, uFog: { value: PAL.fogCold.clone() },
      uSun: { value: new THREE.Color('#ffcf8a') }, uSunDir: { value: SUN_DIR.clone() }, uGold: { value: C('#e2b570') }, uMood: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uMid, uFog, uSun, uSunDir, uGold; uniform float uMood; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); float h = clamp(d.y, -0.3, 1.0);
        vec3 col = mix(uMid, uTop, smoothstep(0.18, 0.95, h));
        col = mix(uFog, col, smoothstep(0.0, 0.32, h));                       // 地平线 = 雾色
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSun * (pow(sd, 5.0) * 0.30 + pow(sd, 70.0) * 0.9);
        col = mix(col, uGold, uMood * 0.55 * (1.0 - smoothstep(0.0, 0.7, h) * 0.55));
        col = mix(col, uFog, smoothstep(0.02, -0.18, d.y));                   // 地平线以下 = 雾色
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const skyGeo = new THREE.SphereGeometry(450, 24, 14);
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);

  let iblOn = tier.envMap;
  function setIBL(on: boolean): void { iblOn = on; hemi.intensity = on ? 0.2 : L.hemiIntensity * 1.6;   /* 无 IBL 时补回亮度 */ if (scene.environment) (scene as unknown as { environmentIntensity?: number }).environmentIntensity = L.envIntensity; }
  function captureEnv(r: THREE.WebGLRenderer): void {
    if (!tier.envMap) return;
    const pm = new THREE.PMREMGenerator(r);
    const es = new THREE.Scene(); es.add(new THREE.Mesh(skyGeo, skyMat));
    const rt = pm.fromScene(es, 0, 0.5, 1500);
    scene.environment = rt.texture; pm.dispose();
    setIBL(true);
  }

  /* ---- 安全线：金色虚线框（引爆前玩家必须在线外，沿用 v4） ---- */
  if (foot) {
    const m = CONFIG.tools.safeMargin;
    const sx0 = foot.minX - m, sx1 = foot.maxX + m, sz0 = foot.minZ - m, sz1 = foot.maxZ + m;
    const dash = dashTexture();
    const ribbon = (cx: number, cz: number, len: number, rotY: number) => {
      const t = dash.clone(); t.needsUpdate = true; t.repeat.set(len / 1.6, 1);
      const r = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.22), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.85, depthWrite: false }));
      r.rotation.set(-Math.PI / 2, 0, rotY); r.position.set(cx, 0.15, cz); scene.add(r);
    };
    ribbon((sx0 + sx1) / 2, sz0, sx1 - sx0, 0); ribbon((sx0 + sx1) / 2, sz1, sx1 - sx0, 0);
    ribbon(sx0, (sz0 + sz1) / 2, sz1 - sz0, Math.PI / 2); ribbon(sx1, (sz0 + sz1) / 2, sz1 - sz0, Math.PI / 2);
  }

  /* ---- 情绪 ---- */
  const fog = scene.fog as THREE.FogExp2, u = skyMat.uniforms;
  function setMood(k: number): void {
    k = Math.max(0, Math.min(1, k));
    (scene.background as THREE.Color).copy(PAL.fogCold).lerp(PAL.fogGold, k);
    fog.color.copy(PAL.fogCold).lerp(PAL.fogGold, k); fog.density = FOG * (1 + 1.1 * k);
    u.uFog.value.copy(fog.color);
    sun.color.copy(PAL.sunCold).lerp(PAL.sunGold, k); sun.intensity = L.sunIntensity * (1 - 0.25 * k);
    hemi.color.copy(PAL.hemiSkyCold).lerp(PAL.hemiSkyGold, k);
    renderer.toneMappingExposure = L.exposure * (1 - 0.08 * k);
    u.uTop.value.copy(PAL.skyTopCold).lerp(PAL.skyTopGold, k); u.uMid.value.copy(PAL.skyMidCold).lerp(PAL.skyMidGold, k); u.uMood.value = k;
  }

  function applyTier(t: TierCfg): void {
    tier = t;
    sun.castShadow = t.shadows;
    const e = t.shadowExtent;
    sun.shadow.camera.left = -e; sun.shadow.camera.right = e; sun.shadow.camera.top = e; sun.shadow.camera.bottom = -e;
    sun.shadow.camera.updateProjectionMatrix();
    if (t.shadows && t.shadowMap !== sun.shadow.mapSize.x) {
      sun.shadow.mapSize.set(t.shadowMap, t.shadowMap);
      const sh = sun.shadow as unknown as { map: THREE.WebGLRenderTarget | null };
      if (sh.map) { sh.map.dispose(); sh.map = null; }
    }
    playerLight.visible = t.playerLight;
    setIBL(iblOn && t.envMap);
  }

  function resize(w: number, h: number): void {
    camera.aspect = w / h;
    camera.fov = h > w ? CONFIG.camera.fovPortrait : CONFIG.camera.fovLandscape;
    camera.updateProjectionMatrix();
  }

  function follow(px: number, py: number, pz: number): void {
    sky.position.copy(camera.position);
    // 阴影相机跟随玩家并对齐到阴影贴图的世界单位格，避免走动时阴影边缘"游泳"
    const e = tier.shadowExtent, texel = tier.shadowMap > 0 ? (2 * e) / tier.shadowMap : 1;
    const tx = Math.round(px / texel) * texel, tz = Math.round(pz / texel) * texel;
    sun.target.position.set(tx, 0, tz);
    sun.position.set(tx + SUN_DIR.x * 220, SUN_DIR.y * 220, tz + SUN_DIR.z * 220);
    playerLight.position.set(px, py + 1.8, pz);
  }

  applyTier(tier); setMood(0); setIBL(tier.envMap);
  return { scene, camera, sun, playerLight, setMood, applyTier, resize, follow, captureEnv, setIBL };
}
