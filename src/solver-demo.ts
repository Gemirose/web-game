/**
 * solver-demo.ts — 无头验证：程序化生成一栋框架楼，跑几种拆法，打印求解器行为。
 * 运行：
 *   cd ruin && tsc --target es2022 --module commonjs --strict --outDir out structure-solver.ts solver-demo.ts && node out/solver-demo.js
 * 也是"塌法回归测试"的雏形：固定参数 → 固定拆法 → 断言事件序列（Rapier 也能在 Node 里跑，可扩展到刚体层）。
 */
import {
  BuildingGraph, Kind, NodeSpec, StructureSolver, StructEvent, FailMode,
  calibrate, makeConfig, StoryStatus,
} from './structure-solver';

/** 规则柱网框架楼：S 层，nx × nz 根柱，柱距 bay 米，层高 h 米 */
function gridBuilding(S = 8, nx = 5, nz = 4, bay = 6, h = 3.6) {
  const specs: NodeSpec[] = [];
  const colId: number[][][] = [];                       // [story][ix][iz] → node id
  for (let s = 0; s < S; s++) {
    colId.push([]);
    for (let ix = 0; ix < nx; ix++) {
      colId[s].push([]);
      for (let iz = 0; iz < nz; iz++) {
        colId[s][ix].push(specs.length);
        specs.push({ kind: Kind.Column, story: s, x: ix * bay, y: s * h + h / 2, z: iz * bay,
          hx: 0.4, hy: h / 2, hz: 0.4, mass: 0.64 * h * 2400, hp: 4000 });
      }
    }
    for (let ix = 0; ix < nx - 1; ix++) for (let iz = 0; iz < nz - 1; iz++) {   // 楼板：每个柱跨一块
      const area = bay * bay;
      specs.push({ kind: Kind.Slab, story: s, x: (ix + 0.5) * bay, y: (s + 1) * h - 0.125, z: (iz + 0.5) * bay,
        hx: bay / 2, hy: 0.125, hz: bay / 2, mass: area * 0.25 * 2400, hp: 1500 });
      specs.push({ kind: Kind.Fixture, story: s, x: (ix + 0.5) * bay, y: s * h + 1.5, z: (iz + 0.5) * bay,
        hx: 0.1, hy: 0.1, hz: 0.1, mass: area * 250, hp: 300 });                   // 隔墙/幕墙/设备的等效质量
    }
  }
  const g = new BuildingGraph(specs, S);
  return { g, colId };
}

type B = ReturnType<typeof gridBuilding>;
type Act = { t: number; fn: () => void };
function run(title: string, setup: (b: B, sv: StructureSolver) => Act[] | void, seconds = 6) {
  console.log(`\n=== ${title} ===`);
  const b = gridBuilding();
  const cfg = makeConfig(3.33);
  calibrate(b.g, cfg);
  const sv = new StructureSolver(b.g, cfg);
  const acts = (setup(b, sv) ?? []).slice();
  let t = 0, tickN = 0;
  const log = (e: StructEvent) => {
    if (e.t === 'fail') console.log(`t=${t.toFixed(2)}s  FAIL story ${e.story} mode=${FailMode[e.mode]} margin=${Number.isFinite(e.margin) ? e.margin.toFixed(2) + 'm' : 'n/a'} topple=(${e.tx.toFixed(2)},${e.tz.toFixed(2)}) pivot=(${e.px.toFixed(1)},${e.pz.toFixed(1)})`);
    else if (e.t === 'gone' && e.cause === 'crush') console.log(`t=${t.toFixed(2)}s  member ${e.node} crushed`);
  };
  for (const e of sv.drain()) log(e);
  while (t < seconds) {
    while (acts.length && acts[0].t <= t) acts.shift()!.fn();
    sv.update(1 / 60);
    for (const e of sv.drain()) { log(e); if (e.t === 'fail') { const nodes = sv.detachBlock(e.story, 1); console.log(`        → detachBlock: ${nodes.length} 个节点转刚体`); } }
    t += 1 / 60; tickN++;
    if (tickN % 30 === 0) { const s0 = b.g.stories[0]; console.log(`t=${t.toFixed(1)}s  story0: ratio=${s0.ratio.toFixed(2)} maxUtil=${s0.maxUtil.toFixed(2)} status=${StoryStatus[s0.status]}`); }
  }
}

run('A. 完好状态（应 ratio≈1，稳定）', (_b, sv) => { sv.markDirty(0); });
run('B. 拆掉 1 根内部底层柱（应稳定，邻柱分担）', (b, sv) => { sv.destroyNode(b.colId[0][2][1], 'damage'); });
run('C. 拆掉底层左侧 3 排柱（12/20）→ 质心出界，应倾覆向 -x', (b, sv) => {
  for (const ix of [0, 1, 2]) for (let iz = 0; iz < 4; iz++) sv.destroyNode(b.colId[0][ix][iz], 'damage');
});
run('D. 差速起爆：t=0 拆最左一排，t=0.5 拆第二排，t=1.0 拆第三排', (b, sv) => {
  const col = (ix: number) => () => { for (let iz = 0; iz < 4; iz++) sv.destroyNode(b.colId[0][ix][iz], 'damage'); };
  return [{ t: 0, fn: col(0) }, { t: 0.5, fn: col(1) }, { t: 1.0, fn: col(2) }];
}, 3);
run('E. 底层拆 13/20 根（棋盘式 + 3 根内部柱）→ 超载计时、刚度软化、逐根压溃的连锁', (b, sv) => {
  for (let ix = 0; ix < 5; ix++) for (let iz = 0; iz < 4; iz++) if ((ix + iz) % 2 === 0) sv.destroyNode(b.colId[0][ix][iz], 'damage');
  for (const [ix, iz] of [[1, 2], [3, 2], [2, 3]]) sv.destroyNode(b.colId[0][ix][iz], 'damage');
}, 8);
run('F. 底层全拆（应立即 Crush）', (b, sv) => {
  for (let ix = 0; ix < 5; ix++) for (let iz = 0; iz < 4; iz++) sv.destroyNode(b.colId[0][ix][iz], 'damage');
}, 2);
run('G. 炸穿 3 层楼板（球形爆破）→ SlabPunch', (b, sv) => {
  sv.applyBlast(12, 3 * 3.6, 9, 14, 6000);
}, 3);

// 性能：8 层 5x4 柱网下，一次完整 update 的耗时
{
  const b = gridBuilding(40, 8, 6); calibrate(b.g, makeConfig());
  const sv = new StructureSolver(b.g, makeConfig());
  for (let s = 0; s < 40; s++) sv.markDirty(s);
  const t0 = performance.now(); for (let i = 0; i < 200; i++) { for (let s = 0; s < 40; s++) sv.markDirty(s); sv.update(1 / 60); }
  console.log(`\n[perf] 40 层 × 48 柱，全部层每帧都脏：${((performance.now() - t0) / 200).toFixed(3)} ms/帧（Node，单线程）`);
}
