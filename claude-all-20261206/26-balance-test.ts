/**
 * balance-test.ts — 无头平衡测试：用和游戏完全相同的 layout + 求解器配置，模拟"玩家怎么拆会怎样"。
 * 运行：npm run test:balance
 * 调 config.ts 里的 designSF / hp / chargeEnergy 后先跑这个，再进浏览器。
 */
import { BuildingGraph, StructureSolver, calibrate, makeConfig, FailMode, StoryStatus, type StructEvent } from '../src/structure-solver.js';
import { buildLayout } from '../src/layout.js';
import { CONFIG } from '../src/config.js';

function make() {
  const L = buildLayout();
  const g = new BuildingGraph(L.specs, L.stories);
  const cfg = makeConfig(CONFIG.solver.designSF, { rStable: CONFIG.solver.rStable, uWarn: CONFIG.solver.uWarn, uCreep: CONFIG.solver.uCreep, crushHold: CONFIG.solver.crushHold });
  calibrate(g, cfg);
  for (const i of L.preDamaged) g.hp[i] *= CONFIG.building.preDamagedHp;
  const sv = new StructureSolver(g, cfg);
  return { L, g, sv };
}

type Act = { t: number; fn: () => void };
function run(title: string, plan: (m: ReturnType<typeof make>) => Act[], seconds = 12) {
  console.log(`\n=== ${title} ===`);
  const m = make(); const { g, sv, L } = m;
  const acts = plan(m); let t = 0, n = 0, failed = false;
  const log = (e: StructEvent) => {
    if (e.t === 'fail') { console.log(`t=${t.toFixed(2)}s FAIL story ${e.story} ${FailMode[e.mode]}${e.mode === FailMode.Overturn ? ` toward (${e.tx.toFixed(2)},${e.tz.toFixed(2)}) margin ${e.margin.toFixed(2)}m` : ''}`); failed = true; sv.detachBlock(e.story, 1); }
    else if (e.t === 'gone' && e.cause === 'crush') console.log(`t=${t.toFixed(2)}s  column ${e.node} crushed`);
  };
  while (t < seconds && !failed) {
    while (acts.length && acts[0].t <= t) acts.shift()!.fn();
    sv.update(1 / 60); for (const e of sv.drain()) log(e);
    t += 1 / 60; n++;
    if (n % 120 === 0) { const s0 = g.stories[0]; console.log(`t=${t.toFixed(0)}s story0 ratio=${s0.ratio.toFixed(2)} maxUtil=${s0.maxUtil.toFixed(2)} ${StoryStatus[s0.status]}`); }
  }
  if (!failed) console.log('(未坍塌)');
  void L;
}

const T = CONFIG.tools;
const blast = (m: ReturnType<typeof make>, ix: number, iz: number, y = 1.2) => () => {
  const i = m.L.colId[0][ix][iz]; m.sv.applyBlast(m.g.pos[3 * i], y, m.g.pos[3 * i + 2], T.chargeRadius, T.chargeEnergy);
};
const hammer = (m: ReturnType<typeof make>, ix: number, iz: number, hits: number) => () => {
  const i = m.L.colId[0][ix][iz]; for (let k = 0; k < hits; k++) m.sv.applyDamage(i, T.hammerDamage);
};

run('完好', () => [], 3);
run('锤：预蚀西侧一列（x 序号 0）4 根各砸 1 下', m => [0, 1, 2, 3].map(iz => ({ t: 0, fn: hammer(m, 0, iz, 1) })), 8);
run('雷：西侧一列 4 根', m => [0, 1, 2, 3].map(iz => ({ t: 0, fn: blast(m, 0, iz) })), 12);
run('雷：西侧两列 8 根', m => [0, 1].flatMap(ix => [0, 1, 2, 3].map(iz => ({ t: 0, fn: blast(m, ix, iz) }))), 12);
run('雷：西侧三列 12 根', m => [0, 1, 2].flatMap(ix => [0, 1, 2, 3].map(iz => ({ t: 0, fn: blast(m, ix, iz) }))), 12);
run('差速：西列 0s、第二列 0.4s、第三列 0.8s', m => [0, 1, 2].flatMap(ix => [0, 1, 2, 3].map(iz => ({ t: ix * 0.4, fn: blast(m, ix, iz) }))), 12);
run('雷：对角 6 根（无方向性，看会不会乱倒）', m => [[0, 0], [1, 1], [2, 2], [3, 3], [4, 0], [2, 0]].map(([ix, iz]) => ({ t: 0, fn: blast(m, ix, iz) })), 14);
run('雷：只炸西侧外墙一列的 2 根角柱', m => [0, 3].map(iz => ({ t: 0, fn: blast(m, 0, iz) })), 8);
