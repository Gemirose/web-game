/**
 * layout.ts — 框架楼的纯数据生成（无 three / rapier 依赖，可在 Node 里无头测试）
 *
 * v2：参数化原型（老城砖混 / 玻璃幕墙塔）+ 核心筒与电梯井 + 窗玻璃 + 室内灯带 + 屋顶机房 + 逐层障碍物。
 * 节点种类（影响求解器与物理）：
 *   Column/Core = 承重（求解器的竖向构件，进支撑多边形）   Slab/Beam/Facade/Fixture = 被承载（随块一起落）
 *   Facade/Fixture 没有碰撞体，只有质量与外观。
 * 材质类（只影响外观，见 materials.ts）：MAT.*
 */
import { Kind, type NodeSpec } from './structure-solver.js';
import { CONFIG, type ArchName } from './config.js';

export const MAT = { CONCRETE: 0, BRICK: 1, GLASS: 2, METAL: 3, LIGHT: 4 } as const;

export interface FacadeInfo {
  node: number; story: number; side: 'n' | 's' | 'e' | 'w'; part: 'sill' | 'header' | 'pane' | 'spandrel';
  colA: number; colB: number;            // 两端的柱；两端都没了，这块外墙/玻璃也掉
}
/** 玩家碰撞用的平面障碍；nodes 里任一仍在结构上就算存在 */
export interface Blocker { minX: number; maxX: number; minZ: number; maxZ: number; nodes: number[]; story: number }
export interface Rect { minX: number; maxX: number; minZ: number; maxZ: number }

export interface ElevatorLayout {
  cx: number; cz: number;                // 井道中心
  hw: number; hd: number; wallT: number; // 井道内半宽/半深、井壁厚
  doorW: number;
  floors: number; floorY: number[];      // 各停靠层地面高度
  frontZ: number;                        // 层门所在平面 z
  panel: { x: number; z: number };       // 呼梯按钮位置（地面层高度 1.2m）
  anchor: number[];                      // 每层的井壁节点（轿厢随它所在的刚体块走）
  machineNode: number;                   // 屋顶机房节点（它掉了，轿厢失去曳引）
  coreNodes: number[];
}

export interface Layout {
  arch: ArchName; style: 'brick' | 'curtain';
  origin: { x: number; z: number };
  specs: NodeSpec[]; matOf: number[];
  stories: number; storyH: number; slabT: number;
  colId: number[][][];
  slabsByStory: number[][];              // 第 s 层顶部楼板（= 第 s+1 层的地面）
  slabLights: [number, number][];        // [楼板节点, 灯带节点]
  facade: FacadeInfo[];
  blockersByStory: Blocker[][];
  footprint: Rect;
  height: number;
  preDamaged: number[];
  elevator: ElevatorLayout;
  /** 楼层 k 的地面高度（k=0 为室外地面） */
  floorY(k: number): number;
}

export function buildLayout(arch: ArchName = 'oldtown8', origin = { x: 0, z: 0 }): Layout {
  const b = { ...CONFIG.building, ...CONFIG.archetypes[arch] };
  const E = CONFIG.elevator;
  const { stories, nx, nz, bay, storyH: h, slabT, colSize: cs, wallT, sillH, headerH } = b;
  const xs = (i: number) => origin.x + (i - (nx - 1) / 2) * bay;
  const zs = (i: number) => origin.z + (i - (nz - 1) / 2) * bay;
  const colH = h - slabT;
  const specs: NodeSpec[] = [], matOf: number[] = [];
  const push = (s: NodeSpec, m: number): number => { specs.push(s); matOf.push(m); return specs.length - 1; };
  const colId: number[][][] = [], slabsByStory: number[][] = [], facade: FacadeInfo[] = [], blockersByStory: Blocker[][] = [];
  const slabLights: [number, number][] = [];
  const wallLen = bay - cs;
  const [bx, bz] = b.coreCell;
  const cellX0 = xs(bx), cellX1 = xs(bx + 1), cellZ0 = zs(bz), cellZ1 = zs(bz + 1);
  const ecx = (cellX0 + cellX1) / 2, ecz = (cellZ0 + cellZ1) / 2;
  const wt = E.wallT, hw = E.hw, hd = E.hd, dw = E.doorW / 2;
  const jw = (hw + wt - dw) / 2;                          // 门垛宽的一半
  const frontZ = ecz + hd + wt / 2;
  const anchor: number[] = [], coreNodes: number[] = [];
  let machineNode = -1;

  for (let s = 0; s < stories; s++) {
    const y0 = s * h, cy = y0 + colH / 2;
    colId.push([]); slabsByStory.push([]); blockersByStory.push([]);
    const bl = blockersByStory[s];

    /* ---- 柱 ---- */
    for (let ix = 0; ix < nx; ix++) {
      colId[s].push([]);
      for (let iz = 0; iz < nz; iz++) {
        const id = push({ kind: Kind.Column, story: s, x: xs(ix), y: cy, z: zs(iz), hx: cs / 2, hy: colH / 2, hz: cs / 2, mass: cs * cs * colH * b.density.concrete, hp: b.hp.column }, MAT.CONCRETE);
        colId[s][ix].push(id);
        bl.push({ minX: xs(ix) - cs / 2, maxX: xs(ix) + cs / 2, minZ: zs(iz) - cs / 2, maxZ: zs(iz) + cs / 2, nodes: [id], story: s });
      }
    }

    /* ---- 楼板（核心筒所在开间留洞，拆成四条）+ 室内灯带 ---- */
    const slabRect = (x0: number, x1: number, z0: number, z1: number): number => {
      const id = push({ kind: Kind.Slab, story: s, x: (x0 + x1) / 2, y: y0 + h - slabT / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hy: slabT / 2, hz: (z1 - z0) / 2,
        mass: (x1 - x0) * (z1 - z0) * slabT * b.density.concrete, hp: b.hp.slab }, MAT.CONCRETE);
      slabsByStory[s].push(id); return id;
    };
    for (let ix = 0; ix < nx - 1; ix++) for (let iz = 0; iz < nz - 1; iz++) {
      const x0 = xs(ix), x1 = xs(ix + 1), z0 = zs(iz), z1 = zs(iz + 1);
      if (ix === bx && iz === bz) {
        const ox0 = ecx - hw - wt, ox1 = ecx + hw + wt, oz0 = ecz - hd - wt, oz1 = ecz + hd + wt;   // 洞 = 井壁外轮廓
        slabRect(x0, ox0, z0, z1); slabRect(ox1, x1, z0, z1); slabRect(ox0, ox1, z0, oz0); slabRect(ox0, ox1, oz1, z1);
      } else {
        const sid = slabRect(x0, x1, z0, z1);
        const lid = push({ kind: Kind.Fixture, story: s, x: (x0 + x1) / 2, y: y0 + h - slabT - 0.05, z: (z0 + z1) / 2, hx: 1.6, hy: 0.03, hz: 0.07, mass: 12, hp: b.hp.light }, MAT.LIGHT);
        slabLights.push([sid, lid]);
      }
    }

    /* ---- 核心筒：三面实墙 + 前面两个门垛 + 门头梁（开口 doorW 宽） ---- */
    const core = (x: number, z: number, hx: number, hz: number): number => {
      const id = push({ kind: Kind.Core, story: s, x, y: cy, z, hx, hy: colH / 2, hz, mass: 4 * hx * hz * colH * b.density.concrete, hp: b.hp.core }, MAT.CONCRETE);
      coreNodes.push(id); bl.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, nodes: [id], story: s });
      return id;
    };
    anchor.push(core(ecx, ecz - hd - wt / 2, hw + wt, wt / 2));                    // 后墙（兼作锚点）
    core(ecx - hw - wt / 2, ecz, wt / 2, hd); core(ecx + hw + wt / 2, ecz, wt / 2, hd);
    core(ecx - dw - jw, frontZ, jw, wt / 2); core(ecx + dw + jw, frontZ, jw, wt / 2);
    const headTop = y0 + colH, headBot = y0 + 2.1;
    coreNodes.push(push({ kind: Kind.Beam, story: s, x: ecx, y: (headTop + headBot) / 2, z: frontZ, hx: dw, hy: (headTop - headBot) / 2, hz: wt / 2, mass: 2 * dw * (headTop - headBot) * wt * b.density.concrete, hp: b.hp.core }, MAT.CONCRETE));

    /* ---- 外围：砖墙+窗洞+窗玻璃（老城）/ 窗下金属板+整层玻璃（幕墙） ---- */
    const addWall = (side: FacadeInfo['side'], k: number) => {
      const alongX = side === 'n' || side === 's';
      const ca = alongX ? colId[s][k][side === 'n' ? nz - 1 : 0] : colId[s][side === 'e' ? nx - 1 : 0][k];
      const cb = alongX ? colId[s][k + 1][side === 'n' ? nz - 1 : 0] : colId[s][side === 'e' ? nx - 1 : 0][k + 1];
      const cx = alongX ? (xs(k) + xs(k + 1)) / 2 : (side === 'e' ? xs(nx - 1) : xs(0));
      const cz = alongX ? (side === 'n' ? zs(nz - 1) : zs(0)) : (zs(k) + zs(k + 1)) / 2;
      const door = s === 0 && side === 'n' && b.doorBays.includes(k);
      const hx = alongX ? wallLen / 2 : wallT / 2, hz = alongX ? wallT / 2 : wallLen / 2;
      const phx = alongX ? wallLen / 2 : 0.03, phz = alongX ? 0.03 : wallLen / 2;     // 玻璃很薄
      const ids: number[] = [];
      const part = (p: FacadeInfo['part'], kind: Kind, hgt: number, yc: number, mat: number, ex: number, ez: number, mass: number, hp: number) => {
        const id = push({ kind, story: s, x: cx, y: yc, z: cz, hx: ex, hy: hgt / 2, hz: ez, mass, hp }, mat);
        ids.push(id); facade.push({ node: id, story: s, side, part: p, colA: ca, colB: cb });
      };
      const wmass = (hgt: number) => wallLen * hgt * wallT * b.density.wall;
      if (b.style === 'brick') {
        const gap = colH - sillH - headerH;
        if (!door) { part('sill', Kind.Facade, sillH, y0 + sillH / 2, MAT.BRICK, hx, hz, wmass(sillH), b.hp.wall);
          part('pane', Kind.Fixture, gap, y0 + sillH + gap / 2, MAT.GLASS, phx, phz, wallLen * gap * b.density.glass, b.hp.pane); }
        part('header', Kind.Facade, headerH, y0 + colH - headerH / 2, MAT.BRICK, hx, hz, wmass(headerH), b.hp.wall);
      } else if (!door) {
        const sp = 0.9, gh = colH - sp;
        part('spandrel', Kind.Facade, sp, y0 + sp / 2, MAT.METAL, hx, hz, wallLen * sp * 0.3 * 400, b.hp.wall);
        part('pane', Kind.Fixture, gh, y0 + sp + gh / 2, MAT.GLASS, phx, phz, wallLen * gh * b.density.glass, b.hp.pane);
      }
      if (!door) bl.push({ minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz, nodes: ids, story: s });
    };
    for (let k = 0; k < nx - 1; k++) { addWall('n', k); addWall('s', k); }
    for (let k = 0; k < nz - 1; k++) { addWall('e', k); addWall('w', k); }
  }

  /* ---- 屋顶机房（曳引机在这里；它没了，电梯就失去牵引） ---- */
  machineNode = push({ kind: Kind.Facade, story: stories - 1, x: ecx, y: stories * h + 1.3, z: ecz, hx: hw + wt, hy: 1.3, hz: hd + wt, mass: 6000, hp: 900 }, MAT.CONCRETE);

  const preDamaged: number[] = [];
  for (const ix of b.preDamagedLines) for (let iz = 0; iz < nz; iz++) preDamaged.push(colId[0][ix][iz]);

  return {
    arch, style: b.style, origin, specs, matOf, stories, storyH: h, slabT, colId, slabsByStory, slabLights, facade, blockersByStory, preDamaged,
    height: stories * h,
    footprint: { minX: xs(0) - cs / 2, maxX: xs(nx - 1) + cs / 2, minZ: zs(0) - cs / 2, maxZ: zs(nz - 1) + cs / 2 },
    elevator: {
      cx: ecx, cz: ecz, hw, hd, wallT: wt, doorW: E.doorW, floors: stories, floorY: Array.from({ length: stories }, (_, k) => k * h),
      frontZ, panel: { x: ecx + dw + jw * 0.55, z: ecz + hd + wt + 0.03 }, anchor, machineNode, coreNodes,
    },
    floorY: (k: number) => k * h,
  };
}
