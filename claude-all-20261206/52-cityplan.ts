/**
 * world/cityplan.ts — 城市规划（纯数据，确定性，可无头测试）
 * 台地上铺 5×5 的街区网格（间距 pitch，路宽 street）；每个街区按分区规则切成 1~6 个地块（Lot）。
 * Lot.archetype 非空 = 可激活拆除的"实景建筑"；为空 = 只做景（走远景实例化楼群，一次 draw call）。
 */
import { CONFIG, type ArchName } from '../config.js';

export type Zone = 'oldtown' | 'cbd' | 'mall' | 'residential' | 'port' | 'plaza' | 'park';
export type FacadeStyle = 'glass' | 'brick' | 'concrete' | 'resi';

export interface Lot {
  id: string;
  zone: Zone;
  x: number; z: number;            // 中心
  w: number; d: number;            // 占地
  floors: number; storyH: number;
  style: FacadeStyle;
  seed: number;
  archetype: ArchName | null;      // 可激活原型
  name: string;
}
export interface Block { ix: number; iz: number; x: number; z: number; zone: Zone }
export interface CityPlan { lots: Lot[]; blocks: Block[]; roads: { x0: number; z0: number; x1: number; z1: number; horizontal: boolean }[]; spawn: { x: number; z: number } }

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** 街区分区表：key = `${ix},${iz}`，ix∈[-2,2]（东西），iz∈[-3,1]（z=110*iz，北为负） */
const ZONES: Record<string, Zone> = {
  '0,0': 'oldtown', '-1,0': 'oldtown', '1,0': 'plaza', '2,0': 'residential', '-2,0': 'residential',
  '0,-1': 'cbd', '-1,-1': 'cbd', '1,-1': 'cbd', '2,-1': 'mall', '-2,-1': 'residential',
  '0,-2': 'cbd', '-1,-2': 'cbd', '1,-2': 'cbd', '2,-2': 'residential', '-2,-2': 'residential',
  '0,-3': 'cbd', '-1,-3': 'cbd', '1,-3': 'cbd', '2,-3': 'park', '-2,-3': 'park',
  '0,1': 'park', '-1,1': 'park', '1,1': 'port', '2,1': 'port', '-2,1': 'port',
};

export function buildCityPlan(): CityPlan {
  const G = CONFIG.world.grid, A = CONFIG.archetypes;
  const lots: Lot[] = [], blocks: Block[] = [];
  const roads: CityPlan['roads'] = [];
  let n = 0;
  const add = (l: Omit<Lot, 'id'>) => lots.push({ id: `L${n++}`, ...l });

  for (let ix = -2; ix <= 2; ix++) for (let iz = -3; iz <= 1; iz++) {
    const zone = ZONES[`${ix},${iz}`] ?? 'park';
    const cx = ix * G.pitch, cz = iz * G.pitch;
    blocks.push({ ix, iz, x: cx, z: cz, zone });
    const r = rng(CONFIG.world.seed + ix * 97 + iz * 211);
    const H = G.blockHalf - 4;          // 地块可用半宽（留出人行道）

    if (ix === 0 && iz === 0) {
      // 老城街区：中间是可激活的 8 层楼（玩家出生后的第一栋），四周是矮旧楼
      add({ zone, x: 0, z: 0, w: 25, d: 19, floors: 8, storyH: A.oldtown8.storyH, style: 'brick', seed: 1, archetype: 'oldtown8', name: A.oldtown8.name });
      for (const [dx, dz, w, d] of [[-34, -26, 22, 20], [34, -26, 22, 20], [-34, 28, 22, 18], [34, 28, 22, 18]] as const)
        add({ zone, x: dx, z: dz, w, d, floors: 3 + Math.floor(r() * 3), storyH: 3.4, style: 'brick', seed: Math.floor(r() * 1e6), archetype: null, name: '老城临街楼' });
      continue;
    }
    if (ix === 0 && iz === -1) {
      add({ zone, x: cx, z: cz, w: 25, d: 19, floors: 14, storyH: A.tower14.storyH, style: 'glass', seed: 2, archetype: 'tower14', name: A.tower14.name });
      for (const [dx, dz] of [[-32, -28], [32, -28], [-32, 28], [32, 28]] as const)
        add({ zone, x: cx + dx, z: cz + dz, w: 20, d: 18, floors: 6 + Math.floor(r() * 6), storyH: 3.8, style: 'glass', seed: Math.floor(r() * 1e6), archetype: null, name: '写字楼' });
      continue;
    }
    switch (zone) {
      case 'cbd': {            // 高层写字楼：2×2 或 2×3，高度错落，中心街区最高
        const core = 1 - (Math.abs(ix) * 0.35 + Math.abs(iz + 2) * 0.25);
        for (const [dx, dz] of [[-26, -26], [26, -26], [-26, 26], [26, 26]] as const) {
          const fl = Math.round(16 + 34 * core * r() + 8 * r());
          add({ zone, x: cx + dx, z: cz + dz, w: 30 + r() * 8, d: 30 + r() * 8, floors: fl, storyH: 3.9, style: 'glass', seed: Math.floor(r() * 1e6), archetype: null, name: `写字楼 ${fl}F` });
        }
        break;
      }
      case 'mall':             // 大型购物中心：一整块 5 层，大体量（后续做成可激活原型）
        add({ zone, x: cx, z: cz, w: 78, d: 62, floors: 5, storyH: 6.0, style: 'concrete', seed: 5, archetype: null, name: '海港购物中心' });
        break;
      case 'residential':      // 住宅塔楼：板楼 + 点式塔
        for (const [dx, dz] of [[-24, -22], [24, -22], [-24, 24], [24, 24]] as const)
          add({ zone, x: cx + dx, z: cz + dz, w: 16 + r() * 8, d: 22 + r() * 10, floors: 10 + Math.floor(r() * 10), storyH: 3.0, style: 'resi', seed: Math.floor(r() * 1e6), archetype: null, name: '住宅楼' });
        break;
      case 'port':             // 港口：低矮仓库（集装箱堆场由 scenery 另行生成）
        add({ zone, x: cx - 24, z: cz - 20, w: 52, d: 26, floors: 2, storyH: 7, style: 'concrete', seed: Math.floor(r() * 1e6), archetype: null, name: '仓库' });
        break;
      case 'plaza': case 'park': case 'oldtown': default:
        if (zone === 'oldtown') for (const [dx, dz] of [[-24, -24], [24, -24], [-24, 24], [24, 24]] as const)
          add({ zone, x: cx + dx, z: cz + dz, w: 24, d: 20, floors: 3 + Math.floor(r() * 3), storyH: 3.4, style: 'brick', seed: Math.floor(r() * 1e6), archetype: null, name: '老城临街楼' });
    }
    void H;
  }
  // 街道（中线）：每相邻街区之间一条
  const P = CONFIG.world.plateau;
  for (let k = -2.5; k <= 2.5; k++) roads.push({ x0: k * G.pitch, z0: P.z0, x1: k * G.pitch, z1: P.z1, horizontal: false });
  for (let k = -3.5; k <= 1.5; k++) roads.push({ x0: P.x0, z0: k * G.pitch, x1: P.x1, z1: k * G.pitch, horizontal: true });
  return { lots, blocks, roads, spawn: { ...CONFIG.world.spawn } };
}
