/**
 * world/island.ts — 海岛的"数学定义"：纯函数，无 three/rapier 依赖，可无头测试。
 * heightAt(x,z) 是世界的唯一真相：地形网格、水面深度贴图、玩家脚下高度、建筑落位都从它来。
 *
 * 形状：椭圆岛 + 噪声扰动海岸线 + 内陆丘陵；CBD 台地被压平到 y=0（有平滑过渡带）。
 * 台地之外：沙滩（缓坡入海）、草地、岩坡。
 */
import { CONFIG } from '../config.js';

const W = CONFIG.world;

/* ---------- 可复现的值噪声（整数哈希，跨平台一致） ---------- */
function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const sm = (t: number) => t * t * (3 - 2 * t);
export function vnoise(x: number, z: number, seed = W.seed): number {
  const ix = Math.floor(x), iz = Math.floor(z), fx = sm(x - ix), fz = sm(z - iz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}
export function fbm(x: number, z: number, oct = 4, seed = W.seed): number {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += vnoise(x * f, z * f, seed + i * 31) * a; n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
export const smoothstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** 台地遮罩：矩形内 1，向外在 blend 米内平滑降到 0 */
export function plateauMask(x: number, z: number): number {
  const P = W.plateau;
  const dx = Math.max(P.x0 - x, 0, x - P.x1), dz = Math.max(P.z0 - z, 0, z - P.z1);
  return 1 - smoothstep(0, P.blend, Math.hypot(dx, dz));
}
export const inPlateau = (x: number, z: number) => x >= W.plateau.x0 && x <= W.plateau.x1 && z >= W.plateau.z0 && z <= W.plateau.z1;

export const SEA_FLOOR = -30;

export function heightAt(x: number, z: number): number {
  const I = W.island;
  // 海岸线扰动：沿角度/位置加噪声，避免规整的椭圆
  const warp = (fbm(x * 0.0035, z * 0.0035, 3, W.seed + 7) - 0.5) * 0.16;
  const t = Math.hypot((x - I.cx) / I.rx, (z - I.cz) / I.rz) + warp;
  const shore = smoothstep(0.7, 0.96, t);
  // 内陆：缓起伏 + 西北丘陵（住宅坡地）
  const hill = Math.pow(fbm(x * 0.0065, z * 0.0065, 4, W.seed + 3), 2.2) * 34;
  const westNorth = smoothstep(0.1, 0.9, (-(x - I.cx) * 0.6 - (z - I.cz) * 0.4) / 420 + 0.5);
  const inland = 2.6 + hill * (0.35 + 0.65 * westNorth);
  let h = mix(inland, SEA_FLOOR, shore);
  h += (fbm(x * 0.03, z * 0.03, 2, W.seed + 11) - 0.5) * 0.8 * (1 - shore);   // 细微起伏，沙滩不会像塑料板
  const m = plateauMask(x, z);
  return mix(h, 0, m);
}

export const isLand = (x: number, z: number) => heightAt(x, z) > W.seaLevel;

/** 地面材质分类（顶点着色用）：0 沙 1 草 2 岩 3 台地硬化地面 */
export function surfaceAt(x: number, z: number, h: number, slope: number): number {
  if (plateauMask(x, z) > 0.98) return 3;
  if (slope > 0.75) return 2;
  if (h < 1.6) return 0;
  if (h > 24 && slope > 0.45) return 2;
  return 1;
}

export function slopeAt(x: number, z: number, e = 2): number {
  const dx = heightAt(x + e, z) - heightAt(x - e, z), dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

/** 离岸足够远且在陆地上的"安全出生点"检查 */
export function isWalkable(x: number, z: number): boolean {
  return heightAt(x, z) > W.seaLevel - W.wadeDepth && Math.abs(x) < W.bounds && Math.abs(z) < W.bounds;
}
