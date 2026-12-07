/**
 * world-smoke.mjs — 开放世界逻辑的无头冒烟测试（Node，不需要浏览器）。
 * 用 tools/make-mocks.mjs 生成的"宽松 three / rapier 替身"把整条逻辑链真跑一遍：
 *   世界构造 → 地形流式 → 休眠实景 → 走进楼/墙体碰撞 → 呼梯/乘梯/出梯 → 接任务/布雷/引爆/倾覆/轿厢随块脱离
 *   → 完成任务固化成废墟 → proxy↔dormant 切换 → 扶梯带人 → 护栏 → 海岸边界 → 横穿全岛的流式耗时。
 * 渲染与真实物理不在此验证（替身不画任何东西）；它验证的是"逻辑接线"和"玩家能不能真的完成这些事"。
 * 运行：npm run test:world
 */
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, {
  get: (t, p) => p === 'createImageData' || p === 'getImageData' ? (...a) => ({ data: new Uint8ClampedArray((a.length === 2 ? a[0] * a[1] : a[2] * a[3]) * 4) }) : p === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {},
  set: () => true }) }) };
const THREE = await import('three');
const { CONFIG } = await import('./out/config.js');
const { PhysicsWorld } = await import('./out/physics.js');
const { IslandWorld } = await import('./out/world/world.js');
const { MaterialKit } = await import('./out/materials.js');
const { Player } = await import('./out/player.js');
const { findInteraction } = await import('./out/interact.js');
const { FailMode } = await import('./out/structure-solver.js');
let ok = 0, bad = 0; const T = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); c ? ok++ : bad++; };

const log = []; let failEv = null, cabinDet = 0, cabinCrash = 0;
const fx = { dust: { emit() {}, emitRing() {}, takeLevel: () => 0 }, bits: { emit() {} }, flash: { fire() {} } };
const hooks = { onBlast() {}, onImpact() {}, onFail: ev => (failEv = ev), onToast: m => log.push(m), onCabinDetached: () => cabinDet++, onCabinCrash: () => cabinCrash++ };
const tier = CONFIG.tiers.mid;
const scene = { add() {}, remove() {} };
const mats = new MaterialKit(tier), physics = new PhysicsWorld();

let t0 = performance.now();
const world = new IslandWorld({ scene, fx, tier, hooks, physics, mats });
console.log(`世界构造 ${(performance.now() - t0).toFixed(0)}ms：地块 ${world.plan.lots.length}，目的地 ${world.destinations.length}`);
t0 = performance.now(); world.prewarm(0, 34);
console.log(`prewarm（地形块+休眠楼）${(performance.now() - t0).toFixed(0)}ms，地形块 ${world.terrain.chunkCount}`);
const states = Object.fromEntries([...world.activation.states]);
T(states.L42 === 'dormant' && states.L37 === 'dormant', `出生点附近的两栋可拆楼自动休眠成实景：${JSON.stringify(states)}`);

const B = world.activation.buildings.get('L42');          // 老城 8 层楼，原点
const E = B.layout.elevator;
const pl = new Player(); pl.teleport(3.8, 0, 3.2); pl.yaw = 0;
const dt = 1 / 60, step = (n, inp = [0, 0]) => { for (let i = 0; i < n; i++) { world.stepSim(dt, pl.x, pl.y, pl.z); pl.update(dt, inp[0], inp[1], false, world.walk); } };
const walkTo = (tx, tz, maxS = 600) => { for (let i = 0; i < maxS; i++) { const dx = tx - pl.x, dz = tz - pl.z; if (Math.hypot(dx, dz) < 0.12) return true; pl.yaw = Math.atan2(-dx, -dz); step(1, [0, 1]); } return false; };

// 1) 墙：从街上往楼里冲，侧面外墙挡得住；正面门洞进得去
pl.teleport(-12, 0, 14); pl.yaw = Math.PI; step(1);
walkTo(-12, 0, 200);
T(pl.z > 8.6, `西北角柱列外墙挡住玩家 (z=${pl.z.toFixed(2)} ≥ 8.6)`);
pl.teleport(3, 0, 14); const reached = walkTo(3, 5, 800);
T(reached && pl.z < 6, `从正面门洞走进大堂 (z=${pl.z.toFixed(2)})`);

// 2) 呼梯：看着按钮，交互键应为"开门"（轿厢就在首层）
pl.teleport(E.panel.x, 0, E.panel.z + 1.4); pl.yaw = 0; pl.pitch = 0; pl.grounded = true;
const aim = new THREE.Vector3(0, 0, -1), eye = new THREE.Vector3(pl.x, pl.eyeY(), pl.z);
const mk = (canFinish = false) => findInteraction({ world, player: pl, aim, eye, canFinish, onActivate: b => world.activation.activate(b.lot.id), onFinish() {}, toast: m => log.push(m) });
let it = mk();
T(it && /开门|呼叫/.test(it.label), `呼梯交互可用：「${it && it.label}」`);
it.run(); step(150);
T(B.elevator.door > 0.95, `轿厢在首层，按开门后门全开 (door=${B.elevator.door.toFixed(2)})`);

// 3) 进轿厢 → 选 6 层 → 乘坐 → 出轿厢
pl.teleport(3, 0, 3.4); T(walkTo(3, 0.1, 400), '走进轿厢');
step(2);
T(B.isRiding && world.walk.ride(pl.x, pl.z, pl.y) === 0, '玩家被识别为"在轿厢内"');
B.elevator.pressCar(5);
let maxV = 0; for (let i = 0; i < 60 * 40 && B.elevator.doorState !== 'open' || B.elevator.levelFloor() !== 5; i++) { step(1); maxV = Math.max(maxV, Math.abs(B.elevator.v)); if (i > 60 * 40) break; }
T(B.elevator.levelFloor() === 5, `电梯到达 6 层 (y=${B.elevator.y.toFixed(3)}，最高速 ${maxV.toFixed(2)} m/s)`);
T(Math.abs(pl.y - 5 * 3.6) < 0.02, `乘坐中玩家脚下高度跟随轿厢 (y=${pl.y.toFixed(3)})`);
step(100);
T(walkTo(3, 3.6, 300), '门开后走出轿厢');
T(Math.abs(pl.y - 18) < 0.02 && pl.grounded, `站在 6 层楼板上 (y=${pl.y.toFixed(3)})`);
const solid = world.walk.groundY(pl.x, pl.z, pl.y); T(Math.abs(solid - 18) < 0.01, '楼板高度查询正确');
// 外墙在上层也挡人
pl.teleport(0, 18, 8); walkTo(0, 14, 200); T(pl.z < 9.4, `6 层外墙挡住（不会走出窗外）(z=${pl.z.toFixed(2)})`);

// 4) 接任务 → 布雷 → 引爆 → 轿厢在 6 层，随结构块脱离
pl.teleport(3, 18, 3.6);
const res = world.activation.activate('L42'); T(res === 'ok' && B.mode === 'active', `接任务：休眠→激活 (${res})`);
T(world.activation.activate('L37') === 'busy', '同时只允许一栋激活（第二栋被拒绝：busy）');
const gp = B.graph.pos;
let placed = 0;
for (const ix of [0, 1]) for (let iz = 0; iz < 4; iz++) { const id = B.layout.colId[0][ix][iz]; if (B.graph.state[id] > 1) continue; if (B.placeCharge({ node: id, point: new THREE.Vector3(gp[3 * id], 1.2, gp[3 * id + 2]), normal: new THREE.Vector3(0, 0, 1), dist: 1 }, ix * 0.4) === 'ok') placed++; }
B.detonate(); pl.teleport(0, 0, 40);
for (let i = 0; i < 60 * 15; i++) { world.stepSim(dt, pl.x, pl.y, pl.z); world.syncVisuals(dt); if (failEv && !B.isActive() && i > 120) break; }
T(failEv && failEv.mode === FailMode.Overturn, `楼体失稳 · ${failEv ? FailMode[failEv.mode] : '无'}（${placed} 枚雷）`);
T(cabinDet === 1 && B.elevator.status === 'detached', `轿厢所在层随结构块脱离，电梯状态=${B.elevator.status}，hook 触发 ${cabinDet} 次`);
T(world.evacuateCheck(0, 0) !== null, '玩家若还在楼里，会被撤离');

// 5) 完成任务：固化成废墟，物理与求解器被回收
const bodiesBefore = physics.world.bodies.size;
world.activation.finishActive();
T(B.mode === 'ruin' && B.solver === null && B.bridge === null, `完成任务后 → 废墟，求解器/桥接已释放（刚体 ${bodiesBefore} → ${physics.world.bodies.size}）`);
T(world.walk.groundY(0, 0, 0) === 0 && world.walk.walls(0, 0, 0, []) === undefined, '废墟不再挡人，地形照常');

// 6) 休眠 ↔ 远景切换：走远后塔楼回到 proxy（这里把玩家传到海边）
world.activation.update(0, 500); world.activation.update(0, 500);
T(world.activation.states.get('L37') === 'proxy' && world.activation.states.get('L42') === 'ruin', `走远：塔楼回到远景实例，老城废墟保留 → ${JSON.stringify(Object.fromEntries(world.activation.states))}`);
world.activation.update(0, -80, true); T(world.activation.states.get('L37') === 'dormant', '走近：塔楼重新生成为实景');

// 7) 扶梯：站着不动被送到连廊
const up = new Player(); up.teleport(104, 0, 13.6); let t = 0; const stepU = () => { world.stepSim(dt, up.x, up.y, up.z); up.update(dt, 0, 0, false, world.walk); t += dt; };
for (let i = 0; i < 60 * 30; i++) stepU();
T(up.z < 7.5 && Math.abs(up.y - 3.8) < 0.05, `上行扶梯：站着不动被送到连廊 (z=${up.z.toFixed(2)}, y=${up.y.toFixed(2)})`);
const dn = new Player(); dn.teleport(106.2, 3.57, 7.8);          // 站在下行扶梯的上端（z>7.4 才是扶梯，<7.4 是连廊平台）
for (let i = 0; i < 60 * 30; i++) { world.stepSim(dt, dn.x, dn.y, dn.z); dn.update(dt, 0, 0, false, world.walk); }
T(dn.z > 13.5 && dn.y < 0.1, `下行扶梯：把人送回地面 (z=${dn.z.toFixed(2)}, y=${dn.y.toFixed(2)})`);
const fall = new Player(); fall.teleport(100, 3.8, 0); for (let i = 0; i < 120; i++) fall.update(dt, 0, -1, false, world.walk);
T(fall.y > 3.7, `连廊三面有护栏，走不出去 (y=${fall.y.toFixed(2)})`);

// 8) 海岸：走进深水会被挡回
const sw = new Player(); sw.teleport(0, 0, 200); sw.yaw = 0; let minH = 99; for (let i = 0; i < 60 * 60; i++) { sw.yaw = Math.PI; sw.update(dt, 0, 1, true, world.walk); minH = Math.min(minH, world.sampleHeight(sw.x, sw.z)); }
T(minH > CONFIG.world.seaLevel - CONFIG.world.wadeDepth - 0.5, `一直往南走：停在岸边，不会走进深海 (最低地面 ${minH.toFixed(2)}m)`);

// 9) 流式地形：横穿全岛，计时
t0 = performance.now(); let maxFrame = 0;
for (let x = -450; x <= 450; x += 3) { const a = performance.now(); world.update(x, -150, x, -150, 0); maxFrame = Math.max(maxFrame, performance.now() - a); }
console.log(`横穿全岛 300 次 update：总 ${(performance.now() - t0).toFixed(0)}ms，单次最大 ${maxFrame.toFixed(1)}ms，地形块 ${world.terrain.chunkCount}`);
T(maxFrame < 40, `地形流式单次 update 最大 ${maxFrame.toFixed(1)}ms（含每帧最多 1 块的建块）`);

world.dispose(); physics.dispose();
console.log(`\n${ok} 通过 / ${bad} 失败`); if (bad) process.exit(1);
