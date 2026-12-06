/**
 * world/scenery.ts — "只做景"的城市：整座 CBD 的楼群 + 街区地台 + 车道线 + 路灯 + 树 + 集装箱。
 *
 * 手机上的关键：整个远景楼群是 **一个 InstancedMesh、一次 draw call**。
 * 每栋楼只是一个单位立方体 + 实例矩阵（缩放=体量），外立面（玻璃幕墙窗格/砖墙小窗/住宅阳台线/亮灯窗）
 * 全部由着色器按"楼内米制坐标"程序化生成：不需要任何贴图，也不需要每栋楼的几何体。
 * 着色器补丁挂在 MeshStandardMaterial 上，所以仍然吃光照、阴影、雾和 IBL 反射（玻璃反射天空靠 metalness/roughness 覆盖）。
 * 可激活的地块（archetype 非空）在休眠/激活后由 Building 的真实细节接管，这里对应实例缩放为 0。
 */
import * as THREE from 'three';
import { CONFIG, type TierCfg } from '../config.js';
import type { CityPlan, FacadeStyle, Lot } from './cityplan.js';
import { patchesDisabled } from '../materials.js';
import { heightAt } from './island.js';

const STYLE_ID: Record<FacadeStyle, number> = { glass: 0, concrete: 1, brick: 2, resi: 3 };

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** 外立面程序化着色：挂在 MeshStandardMaterial 的 onBeforeCompile 上（命中不了的 #include 会被安全跳过） */
function patchFacade(m: THREE.MeshStandardMaterial): void {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aStyle; varying vec3 vStyle; varying vec3 vLocal; varying vec3 vScale; varying vec3 vNrm;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vStyle = aStyle; vLocal = position; vNrm = normal;
        vScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vStyle; varying vec3 vLocal; varying vec3 vScale; varying vec3 vNrm;
        float fh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <map_fragment>', `
        int st = int(vStyle.x + 0.5);
        vec3 mpos = vLocal * vScale;
        bool side = abs(vNrm.y) < 0.5;
        float u = abs(vNrm.x) > 0.5 ? mpos.z : mpos.x;
        float v = mpos.y + vScale.y * 0.5;
        float floorH = vStyle.y;
        float fy = floor(v / floorH), cv = fract(v / floorH);
        float bayW = st == 3 ? 3.2 : (st == 2 ? 3.0 : (st == 1 ? 6.0 : 1.8));
        float cu = fract(u / bayW), cid = floor(u / bayW);
        float win = 0.0;
        if (st == 0) win = step(0.10, cv) * step(cv, 0.92) * step(0.035, cu) * step(cu, 0.965);
        else if (st == 1) win = step(0.28, cv) * step(cv, 0.78) * step(0.04, cu) * step(cu, 0.96);
        else if (st == 2) win = step(0.34, cv) * step(cv, 0.80) * step(0.22, cu) * step(cu, 0.78);
        else win = step(0.30, cv) * step(cv, 0.88) * step(0.14, cu) * step(cu, 0.86);
        if (!side) win = 0.0;
        float rnd = fh(vec2(cid + vStyle.z * 13.0, fy + vStyle.z * 7.0));
        float lit = step(0.92, rnd) * win;
        vec3 wall = st == 0 ? vec3(0.13, 0.30, 0.36) : st == 2 ? vec3(0.52, 0.37, 0.28) : st == 3 ? vec3(0.62, 0.60, 0.56) : vec3(0.50, 0.54, 0.56);
        vec3 glassC = st == 0 ? vec3(0.07, 0.26, 0.34) : vec3(0.04, 0.12, 0.16);
        vec3 base = mix(wall, glassC, win);
        base *= 1.0 - 0.30 * smoothstep(8.0, 0.0, v);
        if (!side && vNrm.y > 0.5) base = vec3(0.30, 0.32, 0.33);
        diffuseColor.rgb = base;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.86, st == 0 ? 0.07 : 0.16, win);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = win * (st == 0 ? 0.92 : 0.25);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.0, 0.78, 0.45) * lit * 0.85;');
  };
  m.customProgramCacheKey = () => 'ruin-facade-v1';
}

export class Scenery {
  readonly group = new THREE.Group();
  private proxy: THREE.InstancedMesh;
  private owned: { dispose(): void }[] = [];
  private byLot = new Map<string, { idx: number[]; mats: THREE.Matrix4[] }>();
  private props: THREE.Object3D[] = [];

  constructor(private plan: CityPlan, tier: TierCfg) {
    const lots = plan.lots;
    /* ---- 楼群：每个地块 1 个主体 + 高楼 1 个收分塔冠 ---- */
    const inst: { lot: Lot; x: number; z: number; w: number; d: number; h: number; style: number; fh: number; seed: number }[] = [];
    for (const l of lots) {
      const H = l.floors * l.storyH, st = STYLE_ID[l.style];
      inst.push({ lot: l, x: l.x, z: l.z, w: l.w, d: l.d, h: H, style: st, fh: l.storyH, seed: (l.seed % 997) / 997 });
      if (l.floors > 24) inst.push({ lot: l, x: l.x, z: l.z, w: l.w * 0.62, d: l.d * 0.62, h: H + l.storyH * 5, style: st, fh: l.storyH, seed: (l.seed % 991) / 991 });
      else if (l.floors > 12 && l.style === 'glass') inst.push({ lot: l, x: l.x, z: l.z, w: l.w * 0.7, d: l.d * 0.7, h: H + l.storyH * 2, style: st, fh: l.storyH, seed: (l.seed % 983) / 983 });
    }
    const geo = new THREE.BoxGeometry(1, 1, 1); this.owned.push(geo);
    const aStyle = new Float32Array(inst.length * 3);
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0 });
    this.owned.push(mat);
    this.proxy = new THREE.InstancedMesh(geo, mat, inst.length);
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    inst.forEach((b, i) => {
      m4.compose(new THREE.Vector3(b.x, b.h / 2, b.z), new THREE.Quaternion(), new THREE.Vector3(b.w, b.h, b.d));
      this.proxy.setMatrixAt(i, m4);
      aStyle[i * 3] = b.style; aStyle[i * 3 + 1] = b.fh; aStyle[i * 3 + 2] = b.seed;
      this.proxy.setColorAt(i, col.set(b.style === 0 ? '#3d7f90' : b.style === 2 ? '#8a6248' : b.style === 3 ? '#a09c92' : '#808a8e'));   // 补丁失效时的纯色兜底
      const e = this.byLot.get(b.lot.id) ?? { idx: [], mats: [] }; e.idx.push(i); e.mats.push(m4.clone()); this.byLot.set(b.lot.id, e);
    });
    geo.setAttribute('aStyle', new THREE.InstancedBufferAttribute(aStyle, 3));
    if (tier.patches && !patchesDisabled()) { patchFacade(mat); this.proxy.instanceColor!.array.fill(1); }     // 补丁生效：实例色置白，外观全由着色器决定
    this.proxy.castShadow = true; this.proxy.frustumCulled = false;
    this.group.add(this.proxy);

    /* ---- 街区地台、车道线 ---- */
    const G = CONFIG.world.grid, blocks = plan.blocks;
    const padGeo = new THREE.BoxGeometry(G.blockHalf * 2, 0.14, G.blockHalf * 2); this.owned.push(padGeo);
    const padMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.93 }); this.owned.push(padMat);
    const pads = new THREE.InstancedMesh(padGeo, padMat, blocks.length);
    blocks.forEach((b, i) => {
      pads.setMatrixAt(i, m4.makeTranslation(b.x, 0.07, b.z));
      pads.setColorAt(i, col.set(b.zone === 'park' ? '#4a6a4b' : b.zone === 'plaza' ? '#7d8a90' : b.zone === 'port' ? '#4b555a' : '#66767e'));
    });
    pads.receiveShadow = true; this.group.add(pads);

    const dashes: { x: number; z: number; horiz: boolean }[] = [];
    for (const r of plan.roads) {
      const len = Math.hypot(r.x1 - r.x0, r.z1 - r.z0), n = Math.floor(len / 6);
      for (let k = 0; k < n; k++) { const t = (k * 6 + 1.5) / len; dashes.push({ x: r.x0 + (r.x1 - r.x0) * t, z: r.z0 + (r.z1 - r.z0) * t, horiz: r.horizontal }); }
    }
    const dg = new THREE.BoxGeometry(3, 0.02, 0.16); this.owned.push(dg);
    const dm = new THREE.MeshBasicMaterial({ color: '#d9c58b', fog: true }); this.owned.push(dm);
    const dash = new THREE.InstancedMesh(dg, dm, dashes.length);
    dashes.forEach((d, i) => { m4.compose(new THREE.Vector3(d.x, 0.02, d.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.horiz ? 0 : Math.PI / 2), new THREE.Vector3(1, 1, 1)); dash.setMatrixAt(i, m4); });
    this.group.add(dash);

    /* ---- 路灯 / 树 / 集装箱（tier.props 控制；低档不生成） ---- */
    if (tier.props) this.buildProps(plan);
  }

  private buildProps(plan: CityPlan): void {
    const G = CONFIG.world.grid, m4 = new THREE.Matrix4(), col = new THREE.Color(), r = rng(CONFIG.world.seed);
    // 路灯：沿每条街两侧每 48m 一盏
    const lamps: [number, number][] = [];
    for (const rd of plan.roads) {
      const len = Math.hypot(rd.x1 - rd.x0, rd.z1 - rd.z0), n = Math.floor(len / 48);
      for (let k = 0; k <= n; k++) for (const s of [-1, 1]) {
        const t = (k * 48 + 8) / len, x = rd.x0 + (rd.x1 - rd.x0) * t + (rd.horizontal ? 0 : s * (G.street / 2 + 1.2)), z = rd.z0 + (rd.z1 - rd.z0) * t + (rd.horizontal ? s * (G.street / 2 + 1.2) : 0);
        if (Math.abs(x) < 290 && z > -390 && z < 165) lamps.push([x, z]);
      }
    }
    const pg = new THREE.CylinderGeometry(0.09, 0.13, 7, 6), hg = new THREE.SphereGeometry(0.32, 8, 6); this.owned.push(pg, hg);
    const pm = new THREE.MeshStandardMaterial({ color: '#2b3a42', roughness: 0.7 }), hm = new THREE.MeshBasicMaterial({ color: '#cdeff5', fog: true }); this.owned.push(pm, hm);
    const poles = new THREE.InstancedMesh(pg, pm, lamps.length), heads = new THREE.InstancedMesh(hg, hm, lamps.length);
    lamps.forEach(([x, z], i) => { poles.setMatrixAt(i, m4.makeTranslation(x, 3.5, z)); heads.setMatrixAt(i, m4.makeTranslation(x, 7.1, z)); });
    poles.castShadow = true; poles.frustumCulled = false; heads.frustumCulled = false; this.group.add(poles, heads);

    // 树：公园街区 + 沿岸缓坡；颜色逐棵抖动
    const trees: [number, number, number][] = [];
    for (const b of plan.blocks) if (b.zone === 'park') for (let k = 0; k < 70; k++) trees.push([b.x + (r() - 0.5) * 84, b.z + (r() - 0.5) * 84, 0.8 + r() * 0.9]);
    for (let k = 0; k < 160; k++) { const x = (r() - 0.5) * 1000, z = -520 + r() * 760, h = heightAt(x, z); if (h > 1.8 && h < 16 && Math.abs(x) > 300 || (h > 1.8 && h < 16 && (z < -410 || z > 175))) trees.push([x, z, 0.9 + r() * 0.9]); }
    const tg = new THREE.CylinderGeometry(0.14, 0.2, 2.2, 5), cg = new THREE.IcosahedronGeometry(1.5, 0); this.owned.push(tg, cg);
    const tm = new THREE.MeshStandardMaterial({ color: '#5b4632', roughness: 1 }), cm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true }); this.owned.push(tm, cm);
    const trunks = new THREE.InstancedMesh(tg, tm, trees.length), crowns = new THREE.InstancedMesh(cg, cm, trees.length);
    trees.forEach(([x, z, s], i) => {
      const y = Math.max(0, heightAt(x, z));
      trunks.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y + 1.1 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)));
      crowns.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y + 3.1 * s, z), new THREE.Quaternion(), new THREE.Vector3(s * 1.1, s, s * 1.1)));
      crowns.setColorAt(i, col.setHSL(0.27 + r() * 0.06, 0.32, 0.26 + r() * 0.1));
    });
    trunks.castShadow = crowns.castShadow = true; trunks.frustumCulled = crowns.frustumCulled = false; this.group.add(trunks, crowns);

    // 集装箱：港口街区的堆场
    const boxes: [number, number, number, number][] = [];
    for (const b of plan.blocks) if (b.zone === 'port') for (let i = -3; i <= 3; i++) for (let j = -1; j <= 3; j++) for (let k = 0; k < 1 + Math.floor(r() * 3); k++) boxes.push([b.x + i * 11 + 4, b.z + 8 + j * 5, k, r()]);
    const bg = new THREE.BoxGeometry(10.8, 2.5, 2.4); this.owned.push(bg);
    const bm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, metalness: 0.3 }); this.owned.push(bm);
    const cont = new THREE.InstancedMesh(bg, bm, Math.max(1, boxes.length));
    const pal = ['#2d6f7a', '#a85b3a', '#c0a04a', '#6d7a80', '#3a5f8a'];
    boxes.forEach(([x, z, k, c], i) => { cont.setMatrixAt(i, m4.makeTranslation(x, 1.25 + k * 2.5, z)); cont.setColorAt(i, col.set(pal[Math.floor(c * pal.length) % pal.length])); });
    cont.count = boxes.length; cont.castShadow = true; cont.frustumCulled = false; this.group.add(cont);
  }

  /** 可激活地块的细节实景接管后，隐藏对应远景实例；回收后再显示 */
  setLotVisible(lotId: string, visible: boolean): void {
    const e = this.byLot.get(lotId); if (!e) return;
    e.idx.forEach((i, k) => this.proxy.setMatrixAt(i, visible ? e.mats[k] : new THREE.Matrix4().makeScale(0, 0, 0)));
    this.proxy.instanceMatrix.needsUpdate = true;
  }

  dispose(): void { this.group.traverse(o => { const m = o as THREE.InstancedMesh; if (m.isInstancedMesh) m.dispose(); }); this.owned.forEach(o => o.dispose()); }
}
