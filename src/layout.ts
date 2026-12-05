/**
 * layout.ts — 8 层框架楼的纯数据生成（无 three / rapier 依赖，可在 Node 里无头测试）
 * 柱：Kind.Column（承重）  楼板：Kind.Slab（每柱跨一块）  窗下/窗上墙：Kind.Facade（只有质量与外观，无碰撞体）
 */
import { Kind, type NodeSpec } from './structure-solver.js';
import { CONFIG } from './config.js';

export interface FacadeInfo {
  node: number; story: number; side: 'n' | 's' | 'e' | 'w'; part: 'sill' | 'header';
  colA: number; colB: number;            // 两端的柱；两端都没了，墙板就掉
}
/** 玩家碰撞用的平面障碍。底层柱与外墙；nodes 里任一仍在结构上就算存在 */
export interface Blocker { minX: number; maxX: number; minZ: number; maxZ: number; nodes: number[] }
export interface Rect { minX: number; maxX: number; minZ: number; maxZ: number }

export interface Layout {
  specs: NodeSpec[];
  stories: number;
  colId: number[][][];                   // [story][ix][iz] → 节点 id
  facade: FacadeInfo[];
  blockers: Blocker[];
  footprint: Rect;
  height: number;
  preDamaged: number[];
}

type P = typeof CONFIG.building;

export function buildLayout(b: P = CONFIG.building): Layout {
  const { stories, nx, nz, bay, storyH: h, slabT, colSize: cs, wallT, sillH, headerH } = b;
  const xs = (i: number) => (i - (nx - 1) / 2) * bay;
  const zs = (i: number) => (i - (nz - 1) / 2) * bay;
  const colH = h - slabT;
  const specs: NodeSpec[] = [];
  const colId: number[][][] = [];
  const facade: FacadeInfo[] = [];
  const blockers: Blocker[] = [];
  const wallLen = bay - cs;

  for (let s = 0; s < stories; s++) {
    const y0 = s * h;
    colId.push([]);
    for (let ix = 0; ix < nx; ix++) {
      colId[s].push([]);
      for (let iz = 0; iz < nz; iz++) {
        colId[s][ix].push(specs.length);
        specs.push({ kind: Kind.Column, story: s, x: xs(ix), y: y0 + colH / 2, z: zs(iz),
          hx: cs / 2, hy: colH / 2, hz: cs / 2, mass: cs * cs * colH * b.density.concrete, hp: b.hp.column });
        if (s === 0) blockers.push({ minX: xs(ix) - cs / 2, maxX: xs(ix) + cs / 2, minZ: zs(iz) - cs / 2, maxZ: zs(iz) + cs / 2, nodes: [colId[0][ix][iz]] });
      }
    }
    for (let ix = 0; ix < nx - 1; ix++) for (let iz = 0; iz < nz - 1; iz++) {
      specs.push({ kind: Kind.Slab, story: s, x: (xs(ix) + xs(ix + 1)) / 2, y: y0 + h - slabT / 2, z: (zs(iz) + zs(iz + 1)) / 2,
        hx: bay / 2, hy: slabT / 2, hz: bay / 2, mass: bay * bay * slabT * b.density.concrete, hp: b.hp.slab });
    }
    // 外墙：每个外围开间一块窗下墙 + 一块窗上墙，中间是敞开的窗洞（不做玻璃）
    const addWall = (side: FacadeInfo['side'], k: number) => {
      const alongX = side === 'n' || side === 's';
      const ca = alongX ? colId[s][k][side === 'n' ? nz - 1 : 0] : colId[s][side === 'e' ? nx - 1 : 0][k];
      const cb = alongX ? colId[s][k + 1][side === 'n' ? nz - 1 : 0] : colId[s][side === 'e' ? nx - 1 : 0][k + 1];
      const cx = alongX ? (xs(k) + xs(k + 1)) / 2 : (side === 'e' ? xs(nx - 1) : xs(0));
      const cz = alongX ? (side === 'n' ? zs(nz - 1) : zs(0)) : (zs(k) + zs(k + 1)) / 2;
      const hx = alongX ? wallLen / 2 : wallT / 2, hz = alongX ? wallT / 2 : wallLen / 2;
      const door = s === 0 && side === 'n' && b.doorBays.includes(k);
      const ids: number[] = [];
      const part = (p: 'sill' | 'header', hgt: number, yc: number) => {
        const id = specs.length; ids.push(id);
        specs.push({ kind: Kind.Facade, story: s, x: cx, y: yc, z: cz, hx, hy: hgt / 2, hz,
          mass: wallLen * hgt * wallT * b.density.wall, hp: b.hp.wall });
        facade.push({ node: id, story: s, side, part: p, colA: ca, colB: cb });
      };
      if (!door) part('sill', sillH, y0 + sillH / 2);
      part('header', headerH, y0 + colH - headerH / 2);
      if (s === 0 && !door) blockers.push({ minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz, nodes: ids });
    };
    for (let k = 0; k < nx - 1; k++) { addWall('n', k); addWall('s', k); }
    for (let k = 0; k < nz - 1; k++) { addWall('e', k); addWall('w', k); }
  }

  const preDamaged: number[] = [];
  for (const ix of b.preDamagedLines) for (let iz = 0; iz < nz; iz++) preDamaged.push(colId[0][ix][iz]);

  return {
    specs, stories, colId, facade, blockers, preDamaged, height: stories * h,
    footprint: { minX: xs(0) - cs / 2, maxX: xs(nx - 1) + cs / 2, minZ: zs(0) - cs / 2, maxZ: zs(nz - 1) + cs / 2 },
  };
}
