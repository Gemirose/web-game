/**
 * mech-test.ts — 电梯与扶梯的无头验证。运行：npm run test:mech
 * 断言失败会 process.exit(1)，可接 CI。
 */
import { Elevator, type ElevatorHealth } from '../src/elevator.js';
import { Escalator } from '../src/escalator.js';
import { CONFIG } from '../src/config.js';

let fails = 0;
const ok = (c: boolean, msg: string) => { console.log(`${c ? '✔' : '✘'} ${msg}`); if (!c) fails++; };
const floorY = Array.from({ length: 8 }, (_, k) => k * 3.6);
const healthy: ElevatorHealth = { machineOk: true, shaftOk: () => true };
const run = (e: Elevator, sec: number, h: ElevatorHealth = healthy, blocked = () => false, onTick?: (t: number) => void) => {
  for (let t = 0; t < sec; t += 1 / 60) { e.update(1 / 60, h, blocked()); onTick?.(t); }
};

// 1) 单次呼叫：0→5，精确平层、到站开门、门关好后才动
{
  const e = new Elevator(floorY, 0); let arrive = -1, maxV = 0, movedWithOpenDoor = false;
  e.ev.onArrive = f => (arrive = f);
  e.pressCar(5);
  run(e, 20, healthy, () => false, () => { maxV = Math.max(maxV, Math.abs(e.v)); if (Math.abs(e.v) > 0.01 && e.door > 0.01) movedWithOpenDoor = true; });
  ok(arrive === 5, `0→5 到站 (arrive=${arrive})`);
  ok(Math.abs(e.y - floorY[5]) < 0.02, `平层误差 ${(e.y - floorY[5]).toFixed(4)} m`);
  ok(maxV <= CONFIG.elevator.speed + 1e-6 && maxV > 2.0, `最高速度 ${maxV.toFixed(2)} m/s（上限 ${CONFIG.elevator.speed}）`);
  ok(!movedWithOpenDoor, '运行中门始终关闭');
  ok(e.doorState === 'closed' || e.doorState === 'open', `到站后门状态 ${e.doorState}`);
}
// 2) SCAN：上行途中，前方 3 层有人呼叫 → 先停 3 再去 6；身后的 1 层要等回程
{
  const e = new Elevator(floorY, 0); const order: number[] = [];
  e.ev.onArrive = f => order.push(f);
  e.pressCar(6); run(e, 3.5); e.pressHall(3); e.pressHall(1);   // 3.5s 时轿厢约在 6.2m：已过 1 层(3.6m)、未到 2 层，3 层在前方
  run(e, 60);
  ok(JSON.stringify(order) === '[3,6,1]', `SCAN 停靠顺序 ${JSON.stringify(order)}（期望 [3,6,1]）`);
}
// 3) 来不及停的呼叫要留到下一趟：高速经过 2 层时再按 2
{
  const e = new Elevator(floorY, 0); const order: number[] = [];
  e.ev.onArrive = f => order.push(f);
  e.pressCar(7);
  run(e, 6.5); // 此时轿厢已高速过 y≈10m（~第 3 层）
  const yNow = e.y; e.pressHall(Math.round(yNow / 3.6) - 0); // 刚好在身后/脚下的层
  run(e, 80);
  ok(order[0] === 7, `高速途中新按的"身后/脚下"层不会急停，先到 7（order=${JSON.stringify(order)}）`);
}
// 4) 门光幕：关门时有人挡住 → 重新开；放开后才关
{
  const e = new Elevator(floorY, 2); let blocked = false;
  e.pressOpen(); run(e, 2.5);
  ok(e.doorState === 'open' || e.doorState === 'closing', `已开门/驻留 (${e.doorState})`);
  blocked = true; run(e, 10, healthy, () => blocked);
  ok(e.door > 0.9, `有人挡门时 10s 内门保持开着 (door=${e.door.toFixed(2)})`);
  blocked = false; run(e, 8, healthy, () => blocked);
  ok(e.doorState === 'closed', `放开后门关闭 (${e.doorState})`);
}
// 5) 井壁损毁 → 卡梯
{
  const e = new Elevator(floorY, 0); let shaftBad = false;
  e.pressCar(7); run(e, 3);
  shaftBad = true; const y0 = e.y;
  run(e, 2, { machineOk: true, shaftOk: () => !shaftBad });
  ok(e.status === 'jammed' && Math.abs(e.v) === 0, `井壁损毁 → 卡梯 (${e.status})，停在 y=${e.y.toFixed(2)}（${y0.toFixed(2)} 附近）`);
  e.pressCar(0); run(e, 5);
  ok(Math.abs(e.y - y0) < 0.5, '卡梯后不再响应按键');
}
// 6) 机房损毁 → 坠落 → 撞底，记录撞击速度
{
  const e = new Elevator(floorY, 7); let crash = 0; e.ev.onCrash = s => (crash = s);
  run(e, 1, { machineOk: false, shaftOk: () => true });
  run(e, 6, { machineOk: false, shaftOk: () => true });
  const expect = Math.sqrt(2 * 9.81 * (floorY[7] - e.pitY));
  ok(e.status === 'wrecked' && e.y === e.pitY, `坠落后撞底 (${e.status})`);
  ok(Math.abs(crash - expect) / expect < 0.08, `撞击速度 ${crash.toFixed(1)} m/s（自由落体理论 ${expect.toFixed(1)}）`);
}
// 7) 扶梯：站立不动被送到顶；下行梯反向；侧面不在覆盖区
{
  const S = CONFIG.escalator;
  const up = new Escalator({ x0: 0, z0: 0, y0: 0, dx: 0, dz: -1, run: S.run, rise: S.rise, width: S.width, speed: S.speed, up: true });
  const down = new Escalator({ x0: 2, z0: -S.run, y0: S.rise, dx: 0, dz: 1, run: S.run, rise: S.rise, width: S.width, speed: S.speed, up: false });
  const p = { x: 0, z: -0.3 }, v = { x: 0, z: 0 }; let t = 0;
  while (up.contains(p.x, p.z) && t < 60) { v.x = 0; v.z = 0; up.conveyor(p.x, p.z, v); p.x += v.x / 60; p.z += v.z / 60; t += 1 / 60; }
  const expectT = (S.run - 0.3) / (S.speed * (S.run / Math.hypot(S.run, S.rise)));
  ok(Math.abs(t - expectT) < 0.5, `站着不动被送到顶用时 ${t.toFixed(1)}s（理论 ${expectT.toFixed(1)}s），出口处高度 ${up.surfaceY(0, -S.run + 0.01).toFixed(2)} m`);
  ok(Math.abs(up.surfaceY(0, -S.run / 2) - S.rise / 2) < 1e-9, '斜面高度线性');
  const vd = { x: 0, z: 0 }; down.conveyor(2, -S.run + 1, vd);
  ok(vd.z < 0, `下行梯带人向 -t 方向反向 (vz=${vd.z.toFixed(2)})`);
  ok(!up.contains(1.5, -3), '扶梯覆盖区之外不受影响');
  const r = up.rails(); ok(r.length === 2 && r[0].maxZ > r[0].minZ, '两侧扶手矩形有效');
  const ph0 = up.phase; up.update(1); ok(up.phase !== ph0, '踏步相位随时间推进');
}
if (fails) throw new Error(`${fails} 项失败`); else console.log('\n全部通过');
