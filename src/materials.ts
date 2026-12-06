/**
 * materials.ts — 全部建筑材质的唯一来源（真实感的主要杠杆在这里）
 *
 *  · 混凝土 / 砖 / 拉丝金属：程序化颜色贴图 + 法线贴图（UV 烘焙成"米"，任意尺寸的面纹理密度一致）；
 *  · 玻璃：老楼窗玻璃 = 半透明深青；幕墙 = 不透明镜面（metalness≈0.9、roughness≈0.07，反射天空 IBL，Fresnel 掠射角更亮）；
 *  · 污渍补丁（可关）：近地面发暗 + 竖向雨痕，用世界坐标，所以对倒下的块也自然（离地越近越脏）；
 *  · 透视材质：柱/井壁按受力着色，楼板/外墙变线框。
 * 着色器补丁用的是 three 内置的 #include 片段名；若某个版本没有这些片段，replace 不会命中 → 只是没有污渍，不会报错。
 * 万一补丁导致编译失败，main.ts 会置 localStorage 'ruin.noPatch' 并在下次加载时跳过补丁。
 */
import * as THREE from 'three';
import type { TierCfg } from './config.js';
import { MAT } from './layout.js';
import { brickNormal, brickTexture, concreteNormal, concreteTexture, metalTexture } from './textures.js';

export interface MatPair { normal: THREE.Material; xray: THREE.Material; dynColor: boolean }

export function patchesDisabled(): boolean {
  try { return localStorage.getItem('ruin.noPatch') === '1'; } catch { return false; }
}

function installGrime(m: THREE.MeshStandardMaterial): void {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vWY; varying vec2 vWXZ;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 gw = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 gw = modelMatrix * vec4(position, 1.0);
        #endif
        vWY = gw.y; vWXZ = gw.xz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWY; varying vec2 vWXZ;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float g = 1.0 - 0.34 * smoothstep(2.4, 0.0, vWY);
          float st = 0.5 + 0.5 * sin(vWXZ.x * 2.9 + vWXZ.y * 2.1 + sin(vWXZ.y * 0.7) * 2.0);
          g *= 1.0 - 0.07 * st * smoothstep(14.0, 0.0, vWY);
          diffuseColor.rgb *= g; }`);
  };
  m.customProgramCacheKey = () => 'ruin-grime-v1';
}

export class MaterialKit {
  readonly concrete: THREE.MeshStandardMaterial; readonly brick: THREE.MeshStandardMaterial; readonly metal: THREE.MeshStandardMaterial;
  readonly glassWindow: THREE.MeshStandardMaterial; readonly glassCurtain: THREE.MeshStandardMaterial; readonly light: THREE.MeshStandardMaterial;
  readonly xrayCol = new THREE.MeshBasicMaterial({ color: 0xffffff });
  readonly xraySlab = new THREE.MeshBasicMaterial({ color: '#3a93a8', wireframe: true, transparent: true, opacity: 0.2, depthWrite: false });
  readonly xrayWall = new THREE.MeshBasicMaterial({ color: '#c9a45e', wireframe: true, transparent: true, opacity: 0.1, depthWrite: false });
  private tex: THREE.Texture[] = [];
  private lit: THREE.MeshStandardMaterial[];

  constructor(tier: TierCfg) {
    const ct = concreteTexture(256), cn = concreteNormal(256), bt = brickTexture(256), bn = brickNormal(256), mt = metalTexture();
    this.tex.push(ct, cn, bt, bn, mt);
    const ns = new THREE.Vector2(0.75, 0.75);
    this.concrete = new THREE.MeshStandardMaterial({ map: ct, normalMap: cn, normalScale: ns, roughness: 0.92, metalness: 0 });
    this.brick = new THREE.MeshStandardMaterial({ map: bt, normalMap: bn, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.95, metalness: 0 });
    this.metal = new THREE.MeshStandardMaterial({ map: mt, roughness: 0.34, metalness: 0.85 });
    this.glassWindow = new THREE.MeshStandardMaterial({ color: '#1d3c46', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false });
    this.glassCurtain = new THREE.MeshStandardMaterial({ color: '#2b6677', roughness: 0.07, metalness: 0.92 });
    this.light = new THREE.MeshStandardMaterial({ color: '#222a2e', emissive: new THREE.Color('#ffe3ad'), emissiveIntensity: 2.4 });
    this.lit = [this.concrete, this.brick, this.metal, this.glassWindow, this.glassCurtain];
    if (tier.patches && !patchesDisabled()) { installGrime(this.concrete); installGrime(this.brick); }
    this.setIBL(tier.envMap);
  }

  /** 有 IBL 时反射强度拉高；没有（低档）则靠半球光，反射强度无意义 */
  setIBL(on: boolean): void {
    const k = on ? 1 : 0;
    this.concrete.envMapIntensity = 0.45 * k; this.brick.envMapIntensity = 0.3 * k; this.metal.envMapIntensity = 1.3 * k;
    this.glassWindow.envMapIntensity = 1.5 * k; this.glassCurtain.envMapIntensity = 1.9 * k;
    for (const m of this.lit) m.needsUpdate = true;
  }

  /** 材质类 → (正常材质, 透视材质)。幕墙塔的玻璃用镜面，老楼的玻璃用半透明 */
  pair(mat: number, style: 'brick' | 'curtain'): MatPair {
    switch (mat) {
      case MAT.BRICK: return { normal: this.brick, xray: this.xrayWall, dynColor: true };
      case MAT.GLASS: return { normal: style === 'curtain' ? this.glassCurtain : this.glassWindow, xray: this.xrayWall, dynColor: false };
      case MAT.METAL: return { normal: this.metal, xray: this.xrayWall, dynColor: true };
      case MAT.LIGHT: return { normal: this.light, xray: this.xraySlab, dynColor: false };
      default: return { normal: this.concrete, xray: this.xraySlab, dynColor: true };
    }
  }

  dispose(): void {
    for (const m of [...this.lit, this.light, this.xrayCol, this.xraySlab, this.xrayWall]) m.dispose();
    this.tex.forEach(t => t.dispose());
  }
}
