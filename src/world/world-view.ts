/**
 * world/world-view.ts — 海岛世界渲染（最小可用版）
 * 地形：heightAt 采样网格 + surfaceAt 顶点色；海面：一张大平面；
 * 城市：cityplan 的 lots 按 facade 风格分 4 组 InstancedMesh（每组一次 draw call），
 *       起点处的可拆楼（oldtown8 @ 原点）不在这里画，由 Building 真结构负责；
 * 道路：深色带 + 中央虚线，均为实例化。全部静态，手机性能优先。
 */
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { heightAt, surfaceAt } from './island.js';
import { buildCityPlan, type CityPlan, type FacadeStyle, type Lot } from './cityplan.js';
import { windowsTexture } from '../textures.js';

export interface WorldView { group: THREE.Group; plan: CityPlan }

const SURFACE_COLORS = ['#c4b28e', '#4f7358', '#6d787e', '#5d6a72'].map(c => new THREE.Color(c)); // 沙 / 草 / 岩 / 台地

function terrain(): THREE.Mesh {
  const I = CONFIG.world.island;
  const W = 1750, D = 1550, SX = 196, SZ = 174;               // ~9m 网格，约 34k 顶点
  const geo = new THREE.PlaneGeometry(W, D, SX, SZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const heights = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + I.cx, z = pos.getZ(i) + I.cz;
    heights[i] = heightAt(x, z);
    pos.setXYZ(i, x, heights[i], z);
  }
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const stepX = W / SX, stepZ = D / SZ, row = SX + 1;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heights[i];
    const ix = i % row, iz = Math.floor(i / row);
    const dx = heights[iz * row + Math.min(SX, ix + 1)] - heights[iz * row + Math.max(0, ix - 1)];
    const dz = heights[Math.min(SZ, iz + 1) * row + ix] - heights[Math.max(0, iz - 1) * row + ix];
    const slope = Math.hypot(dx / (2 * stepX), dz / (2 * stepZ));
    c.copy(SURFACE_COLORS[surfaceAt(x, z, h, slope)]);
    if (h < CONFIG.world.seaLevel) c.multiplyScalar(Math.max(0.25, 1 + (h - CONFIG.world.seaLevel) * 0.06)); // 水下渐暗
    const jitter = 0.94 + ((i * 2654435761) % 1000) / 1000 * 0.12;
    colors[i * 3] = c.r * jitter; colors[i * 3 + 1] = c.g * jitter; colors[i * 3 + 2] = c.b * jitter;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
  mesh.receiveShadow = true;
  return mesh;
}

function sea(): THREE.Mesh {
  const I = CONFIG.world.island;
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(2400, 48),
    new THREE.MeshStandardMaterial({ color: '#1c4a5c', roughness: 0.22, metalness: 0.35, transparent: true, opacity: 0.9 }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(I.cx, CONFIG.world.seaLevel, I.cz);
  return mesh;
}

const STYLE_MAT: Record<FacadeStyle, { color: string; repeat: [number, number]; roughness: number; metalness: number }> = {
  glass:    { color: '#86aebc', repeat: [8, 26], roughness: 0.32, metalness: 0.4 },
  brick:    { color: '#a0715c', repeat: [5, 4],  roughness: 0.95, metalness: 0 },
  concrete: { color: '#939da4', repeat: [7, 6],  roughness: 0.9,  metalness: 0.05 },
  resi:     { color: '#aca69c', repeat: [6, 14], roughness: 0.92, metalness: 0 },
};

function cityLots(plan: CityPlan): THREE.Group {
  const group = new THREE.Group();
  const lots = plan.lots.filter(l => !(l.archetype === 'oldtown8' && l.x === 0 && l.z === 0));   // 真结构那栋不画景
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const col = new THREE.Color();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  for (const style of Object.keys(STYLE_MAT) as FacadeStyle[]) {
    const list = lots.filter(l => l.style === style);
    if (!list.length) continue;
    const spec = STYLE_MAT[style];
    const tex = windowsTexture(); tex.repeat.set(spec.repeat[0], spec.repeat[1]);
    const mat = new THREE.MeshStandardMaterial({ map: tex, color: spec.color, roughness: spec.roughness, metalness: spec.metalness });
    const mesh = new THREE.InstancedMesh(unitBox, mat, list.length);
    list.forEach((l: Lot, i: number) => {
      const h = l.floors * l.storyH;
      p.set(l.x, h / 2 + 0.04, l.z); s.set(l.w, h, l.d);
      mesh.setMatrixAt(i, m4.compose(p, q, s));
      const t = 0.82 + ((l.seed * 2654435761) % 1000) / 1000 * 0.3;
      mesh.setColorAt(i, col.setRGB(t, t, t));
    });
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
  }

  // 屋顶板（所有楼共用一组，深色，压住盒子顶面的拉伸贴图）
  const roofs = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({ color: '#39434a', roughness: 0.95 }), lots.length);
  lots.forEach((l, i) => {
    p.set(l.x, l.floors * l.storyH + 0.3, l.z); s.set(l.w + 0.6, 0.55, l.d + 0.6);
    roofs.setMatrixAt(i, m4.compose(p, q, s));
  });
  roofs.castShadow = true;
  group.add(roofs);

  // 街区垫层（人行道色），把楼群和台地地面分开
  const pads = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({ color: '#68757d', roughness: 0.95 }), plan.blocks.length);
  plan.blocks.forEach((b, i) => {
    p.set(b.x, 0.02, b.z); s.set(CONFIG.world.grid.blockHalf * 2, 0.08, CONFIG.world.grid.blockHalf * 2);
    pads.setMatrixAt(i, m4.compose(p, q, s));
  });
  pads.receiveShadow = true;
  group.add(pads);
  return group;
}

function roads(plan: CityPlan): THREE.Group {
  const group = new THREE.Group();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const street = CONFIG.world.grid.street;

  const bands = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({ color: '#343e46', roughness: 0.94 }), plan.roads.length);
  plan.roads.forEach((r, i) => {
    const len = Math.hypot(r.x1 - r.x0, r.z1 - r.z0);
    p.set((r.x0 + r.x1) / 2, 0.035, (r.z0 + r.z1) / 2);
    s.set(r.horizontal ? len : street, 0.07, r.horizontal ? street : len);
    bands.setMatrixAt(i, m4.compose(p, q, s));
  });
  bands.receiveShadow = true;
  group.add(bands);

  // 中央虚线
  const dashes: { x: number; z: number; horizontal: boolean }[] = [];
  for (const r of plan.roads) {
    const len = Math.hypot(r.x1 - r.x0, r.z1 - r.z0);
    for (let d = 6; d < len - 3; d += 12) dashes.push({ x: r.x0 + (r.x1 - r.x0) * d / len, z: r.z0 + (r.z1 - r.z0) * d / len, horizontal: r.horizontal });
  }
  const dashMesh = new THREE.InstancedMesh(unitBox, new THREE.MeshBasicMaterial({ color: '#b9c6c0' }), dashes.length);
  dashes.forEach((d, i) => {
    p.set(d.x, 0.08, d.z); s.set(d.horizontal ? 3 : 0.28, 0.02, d.horizontal ? 0.28 : 3);
    dashMesh.setMatrixAt(i, m4.compose(p, q, s));
  });
  group.add(dashMesh);
  return group;
}

/** 公园/广场街区的树：一组实例化锥体，确定性散布 */
function trees(plan: CityPlan): THREE.InstancedMesh {
  const spots: [number, number][] = [];
  let a = CONFIG.world.seed;
  const rnd = () => (a = (a * 16807) % 2147483647) / 2147483647;
  for (const b of plan.blocks) {
    if (b.zone !== 'park' && b.zone !== 'plaza') continue;
    for (let i = 0; i < 42; i++) spots.push([b.x + (rnd() - 0.5) * 84, b.z + (rnd() - 0.5) * 84]);
  }
  const mesh = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.6, 5.2, 7),
    new THREE.MeshStandardMaterial({ color: '#33503f', roughness: 1 }), spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  spots.forEach(([x, z], i) => {
    const k = 0.8 + rnd() * 0.7;
    p.set(x, heightAt(x, z) + 2.6 * k, z); s.set(k, k, k);
    mesh.setMatrixAt(i, m4.compose(p, q, s));
  });
  mesh.castShadow = true;
  return mesh;
}

export function createWorldView(): WorldView {
  const plan = buildCityPlan();
  const group = new THREE.Group();
  group.add(terrain(), sea(), cityLots(plan), roads(plan), trees(plan));
  return { group, plan };
}
