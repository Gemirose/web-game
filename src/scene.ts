/**
 * scene.ts — 场景、光、雾、天空、安全线，以及"冷净 ↔ 暖金浑浊"的情绪插值（地形/城市在 world/world-view.ts）
 * 视觉定调：拆之前冷青蓝、安静、清澈；爆破后尘埃把雾、天空、阳光整体推向暖金褐，几秒后慢慢褪回。
 */
import * as THREE from 'three';
import { CONFIG, type TierCfg } from './config.js';
import type { Rect } from './layout.js';
import { dashTexture } from './textures.js';

const C = (hex: string) => new THREE.Color(hex);
const PAL = {
  fogCold: C('#4a7888'), fogGold: C('#b58a54'),
  skyTopCold: C('#0c3446'), skyMidCold: C('#2a7a90'), skyHorCold: C('#bfd8cf'),
  skyTopGold: C('#4a3a2c'), skyMidGold: C('#9a7448'), skyHorGold: C('#e2b570'),
  sunCold: C('#ffd9a0'), sunGold: C('#ffa650'),
  hemiSkyCold: C('#6fb4c8'), hemiSkyGold: C('#c49a62'), hemiGround: C('#1b2a30'),
  rimCold: C('#6fb8d0'),
};

export interface SceneKit {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  playerLight: THREE.PointLight;
  /** mood: 0=冷净  1=暖金浑浊 */
  setMood(m: number): void;
  applyTier(t: TierCfg): void;
  resize(w: number, h: number): void;
  /** 每帧：让天空/远景跟随相机，玩家补光跟随玩家 */
  follow(px: number, py: number, pz: number): void;
}

export function createSceneKit(renderer: THREE.WebGLRenderer, tier: TierCfg, foot: Rect): SceneKit {
  const L = CONFIG.look;
  const FOG = L.fogDensity * 0.38;   // 海岛尺度：原密度在 300m 外就糊成一片，按岛的可见距离调淡
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(PAL.fogCold.clone(), FOG);
  scene.background = PAL.fogCold.clone();

  const camera = new THREE.PerspectiveCamera(CONFIG.camera.fovLandscape, 1, CONFIG.camera.near, CONFIG.camera.far);
  camera.rotation.order = 'YXZ';

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = L.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  /* ───────── 光：黄金时刻侧光 + 冷色天光 + 冷色轮廓补光 ───────── */
  const sunDir = new THREE.Vector3(-0.75, 0.42, 0.5).normalize();     // 从左前低角度打来 → 立柱拉出长影
  const sun = new THREE.DirectionalLight(PAL.sunCold.clone(), L.sunIntensity);
  sun.position.copy(sunDir).multiplyScalar(180);
  sun.castShadow = tier.shadows;
  sun.shadow.camera.left = -tier.shadowExtent; sun.shadow.camera.right = tier.shadowExtent; sun.shadow.camera.top = tier.shadowExtent; sun.shadow.camera.bottom = -tier.shadowExtent;
  sun.shadow.camera.near = 20; sun.shadow.camera.far = 420;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const hemi = new THREE.HemisphereLight(PAL.hemiSkyCold.clone(), PAL.hemiGround.clone(), L.hemiIntensity * 1.6);   // v2 的 0.55 是配 envMap IBL 的，未接 IBL 前先补回旧版亮度
  const rim = new THREE.DirectionalLight(PAL.rimCold.clone(), 0.55);
  rim.position.set(60, 30, -70);
  scene.add(hemi, rim);

  const playerLight = new THREE.PointLight('#9fd8e6', 16, 11, 2);      // 楼内勘察用的冷色补光
  scene.add(playerLight);

  /* ───────── 天空穹顶（渐变 + 太阳辉光，尘埃把它染暖） ───────── */
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTop: { value: PAL.skyTopCold.clone() }, uMid: { value: PAL.skyMidCold.clone() }, uHor: { value: PAL.skyHorCold.clone() },
      uSun: { value: new THREE.Color('#ffcf8a') }, uSunDir: { value: sunDir.clone() }, uGold: { value: PAL.skyHorGold.clone() }, uMood: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uMid, uHor, uSun, uSunDir, uGold; uniform float uMood; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); float h = clamp(d.y, -0.25, 1.0);
        vec3 col = mix(uHor, uMid, smoothstep(0.0, 0.32, h));
        col = mix(col, uTop, smoothstep(0.22, 0.95, h));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSun * (pow(sd, 5.0) * 0.30 + pow(sd, 70.0) * 0.9);
        col = mix(col, uHor * 0.7, smoothstep(0.0, -0.25, d.y));
        col = mix(col, uGold, uMood * 0.6 * (1.0 - smoothstep(0.0, 0.7, h) * 0.55));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 24, 14), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);

  /* 地形/海面/城市/道路由 world/world-view.ts 提供，这里只管光、天空、安全线 */

  /* ───────── 安全线：金色虚线框（离楼体投影 safeMargin 米），引爆前玩家必须在线外 ───────── */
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

  /* ───────── 情绪：冷净 ↔ 暖金浑浊 ───────── */
  const tmp = new THREE.Color();
  const fog = scene.fog as THREE.FogExp2;
  const u = skyMat.uniforms;
  function setMood(k: number): void {
    k = Math.max(0, Math.min(1, k));
    (scene.background as THREE.Color).copy(PAL.fogCold).lerp(PAL.fogGold, k);
    fog.color.copy(PAL.fogCold).lerp(PAL.fogGold, k);
    fog.density = FOG * (1 + 0.9 * k);
    sun.color.copy(PAL.sunCold).lerp(PAL.sunGold, k); sun.intensity = L.sunIntensity * (1 - 0.25 * k);
    hemi.color.copy(PAL.hemiSkyCold).lerp(PAL.hemiSkyGold, k);
    renderer.toneMappingExposure = L.exposure * (1 - 0.08 * k);
    u.uTop.value.copy(PAL.skyTopCold).lerp(PAL.skyTopGold, k);
    u.uMid.value.copy(PAL.skyMidCold).lerp(PAL.skyMidGold, k);
    u.uHor.value.copy(PAL.skyHorCold).lerp(PAL.skyHorGold, k * 0.7);
    u.uMood.value = k;
    void tmp;
  }

  function applyTier(t: TierCfg): void {
    sun.castShadow = t.shadows;
    const sc = sun.shadow.camera;
    if (sc.right !== t.shadowExtent) { sc.left = -t.shadowExtent; sc.right = t.shadowExtent; sc.top = t.shadowExtent; sc.bottom = -t.shadowExtent; sc.updateProjectionMatrix(); }
    if (t.shadows && t.shadowMap !== sun.shadow.mapSize.x) {
      sun.shadow.mapSize.set(t.shadowMap, t.shadowMap);
      const sh = sun.shadow as unknown as { map: THREE.WebGLRenderTarget | null };
      if (sh.map) { sh.map.dispose(); sh.map = null; }              // 让 three 按新尺寸重建
    }
    playerLight.visible = t.playerLight;
  }
  applyTier(tier);

  function resize(w: number, h: number): void {
    camera.aspect = w / h;
    camera.fov = h > w ? CONFIG.camera.fovPortrait : CONFIG.camera.fovLandscape;   // 竖屏水平视野会变窄，抬高垂直 FOV 补偿
    camera.updateProjectionMatrix();
  }

  function follow(px: number, py: number, pz: number): void {
    sky.position.copy(camera.position);
    sun.position.set(px + sunDir.x * 180, py + sunDir.y * 180, pz + sunDir.z * 180);   // 阴影覆盖跟随玩家
    sun.target.position.set(px, 0, pz);
    playerLight.position.set(px, py + 0.2, pz);
  }

  setMood(0);
  return { scene, camera, playerLight, setMood, applyTier, resize, follow };
}
