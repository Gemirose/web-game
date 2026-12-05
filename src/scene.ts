/**
 * scene.ts — 场景、光、雾、天空、街道、远景，以及"冷净 ↔ 暖金浑浊"的情绪插值
 * 视觉定调：拆之前冷青蓝、安静、清澈；爆破后尘埃把雾、天空、阳光整体推向暖金褐，几秒后慢慢褪回。
 */
import * as THREE from 'three';
import { CONFIG, type TierCfg } from './config.js';
import type { Rect } from './layout.js';
import { dashTexture, groundTexture, roadTexture, skylineTexture, windowsTexture } from './textures.js';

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
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(PAL.fogCold.clone(), L.fogDensity);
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
  sun.position.copy(sunDir).multiplyScalar(120);
  sun.castShadow = tier.shadows;
  sun.shadow.camera.left = -34; sun.shadow.camera.right = 34; sun.shadow.camera.top = 34; sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 20; sun.shadow.camera.far = 260;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const hemi = new THREE.HemisphereLight(PAL.hemiSkyCold.clone(), PAL.hemiGround.clone(), L.hemiIntensity);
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
  const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 24, 14), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);

  /* ───────── 远景天际线（一张圆柱贴图）+ 近景街区方块 ───────── */
  const skyTex = skylineTexture();
  skyTex.repeat.set(1, 1);
  const skyline = new THREE.Mesh(
    new THREE.CylinderGeometry(400, 400, 120, 48, 1, true),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, transparent: true, depthWrite: false, fog: true }));
  skyline.position.y = 50; skyline.frustumCulled = false; skyline.renderOrder = -9;
  scene.add(skyline);

  const blocks = new THREE.Group();
  const winTex = windowsTexture();
  const rnd = (() => { let a = 99; return () => (a = (a * 16807) % 2147483647) / 2147483647; })();
  const spots: [number, number, number, number][] = [   // x, z, w(=d), h
    [-48, -16, 20, 38], [-46, 14, 16, 26], [-70, -2, 18, 52], [50, -12, 22, 44], [52, 12, 14, 24], [74, 0, 18, 58],
    [-20, -52, 26, 40], [14, -56, 22, 56], [40, -48, 18, 30], [-36, -60, 20, 34], [-86, 30, 20, 40], [88, 34, 20, 36],
  ];
  for (const [x, z, w, h] of spots) {
    const t = winTex.clone(); t.needsUpdate = true; t.repeat.set(w / 6, h / 7);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * (0.8 + rnd() * 0.4)),
      new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, metalness: 0 }));
    m.position.set(x, h / 2, z); m.castShadow = true; m.receiveShadow = true;
    blocks.add(m);
  }
  scene.add(blocks);

  /* ───────── 地面：沥青大地 + 工地硬化场地 + 人行道 + 路 ───────── */
  const gtex = groundTexture(); gtex.repeat.set(120, 120);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ map: gtex, color: '#2f3a42', roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  scene.add(ground);

  const padTex = groundTexture(); padTex.repeat.set(16, 14);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(52, 0.12, 40), new THREE.MeshStandardMaterial({ map: padTex, color: '#5d6d76', roughness: 0.9 }));
  pad.position.set(0, 0.06, -4); pad.receiveShadow = true;
  scene.add(pad);

  const walkTex = groundTexture(); walkTex.repeat.set(60, 2);
  const mkWalk = (z: number) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(160, 0.16, 4), new THREE.MeshStandardMaterial({ map: walkTex, color: '#6f8088', roughness: 0.9 }));
    w.position.set(0, 0.08, z); w.receiveShadow = true; scene.add(w);
  };
  mkWalk(18); mkWalk(36);
  const rtex = roadTexture();
  const road = new THREE.Mesh(new THREE.PlaneGeometry(120, 14), new THREE.MeshStandardMaterial({ map: rtex, roughness: 0.92 }));
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.02, 27); road.receiveShadow = true;
  scene.add(road);

  /* ───────── 路灯（冷白灯头，只做发光体，不投光） ───────── */
  const lampXs = [-48, -24, 0, 24, 48];
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.14, 7, 8), new THREE.MeshStandardMaterial({ color: '#2b3a42', roughness: 0.7 }), lampXs.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 10, 8), new THREE.MeshBasicMaterial({ color: '#cdeff5', fog: false }), lampXs.length);
  const m4 = new THREE.Matrix4();
  lampXs.forEach((x, i) => { poles.setMatrixAt(i, m4.makeTranslation(x, 3.5, 18)); heads.setMatrixAt(i, m4.makeTranslation(x, 7.1, 18)); });
  poles.castShadow = true;
  scene.add(poles, heads);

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
    fog.density = L.fogDensity * (1 + 0.9 * k);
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
    if (t.shadows && t.shadowMap !== sun.shadow.mapSize.x) {
      sun.shadow.mapSize.set(t.shadowMap, t.shadowMap);
      const sh = sun.shadow as unknown as { map: THREE.WebGLRenderTarget | null };
      if (sh.map) { sh.map.dispose(); sh.map = null; }              // 让 three 按新尺寸重建
    }
    playerLight.visible = t.playerLight;
    skyline.visible = t.skyline; blocks.visible = t.skyline;
  }
  applyTier(tier);

  function resize(w: number, h: number): void {
    camera.aspect = w / h;
    camera.fov = h > w ? CONFIG.camera.fovPortrait : CONFIG.camera.fovLandscape;   // 竖屏水平视野会变窄，抬高垂直 FOV 补偿
    camera.updateProjectionMatrix();
  }

  function follow(px: number, py: number, pz: number): void {
    sky.position.copy(camera.position);
    skyline.position.set(camera.position.x, 50, camera.position.z);
    playerLight.position.set(px, py + 0.2, pz);
  }

  setMood(0);
  return { scene, camera, playerLight, setMood, applyTier, resize, follow };
}
