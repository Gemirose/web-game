/**
 * main.ts — 启动、主循环、工具接线、画质分档（含动态分辨率）、坍塌期性能采集（v2：开放世界海岛）
 *
 * 每帧顺序：
 *   输入 → 玩家（三维行走：地形/楼板/扶梯/电梯）→ 撤离检查 → 固定步长模拟（激活楼：定时雷→solver→事件→共享 Rapier 步进；
 *   所有非废墟楼：电梯控制器；扶梯踏步）→ 网格同步 → 世界流式（地形块/海面/楼群 LOD）→ 粒子 → 情绪 → 渲染（场景 + 手持模型）→ 面板
 * 固定步长 1/60：一帧里补的步数有上限（画质档），补不动时模拟变慢而不是死循环（面板亮"⚠模拟变慢"）。
 */
import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG, type TierName } from './config.js';
import { FailMode } from './structure-solver.js';
import { createSceneKit, type SceneKit } from './scene.js';
import { MaterialKit } from './materials.js';
import { ViewModel } from './viewmodel.js';
import { Bits, DustSystem, Flashes, type Fx } from './dust.js';
import type { Building, BuildingHooks, Pick } from './building.js';
import { PhysicsWorld } from './physics.js';
import { IslandWorld } from './world/world.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { UI, type ToolId } from './ui.js';
import { Perf } from './perf.js';
import { findInteraction, type Interaction } from './interact.js';

const DT = CONFIG.sim.dt;
const $ = (id: string) => document.getElementById(id)!;
const nextTick = () => new Promise<void>(r => setTimeout(r, 0));

/* ───────────────────────── 画质档位 ───────────────────────── */
function pickInitialTier(): TierName {
  const q = CONFIG.quality;
  if (q.initial !== 'auto') return q.initial;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const mobile = ios || /Android|Mobile/i.test(ua) || matchMedia('(pointer: coarse)').matches;
  if (!mobile) return q.desktopDefault;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  if ((mem !== undefined && mem <= 2) || (navigator.hardwareConcurrency || 4) <= 4) return q.lowEndDefault;
  return q.mobileDefault;
}

/* ───────────────────────── 全局状态 ───────────────────────── */
let ui: UI; let renderer: THREE.WebGLRenderer; let kit: SceneKit; let vm: ViewModel; let fx: Fx;
let mats: MaterialKit; let physics: PhysicsWorld; let world: IslandWorld; let input: Input;
const player = new Player();
const perf = new Perf();

let tierName: TierName = pickInitialTier();
let tierAuto = CONFIG.quality.initial === 'auto';
let tier = CONFIG.tiers[tierName];
let dpr = 1, resScale = 1;

let tool: ToolId = 0, delayIdx = 1, xray = false, started = false, nextHammer = 0;
let mood = 0, moodShown = 0, shake = 0, lagging = false, simAcc = 0;
let lastT = 0, skipFrame = true, hoverTick = 0, chargeUiT = 0, uiT = 0, interactT = 0;
let collapseT = 0, quiet = 0;
let qFrames = 0, qT0 = 0, qStrikes = 0, graceUntil = 0;
let drFrames = 0, drT0 = 0, drMs = 0;
let interaction: Interaction | null = null;
let ridingBuilding: Building | null = null;

const aimO = new THREE.Vector3(), aimD = new THREE.Vector3();
function aimRay(): void {
  aimO.set(player.x, player.eyeY(), player.z);
  const cp = Math.cos(player.pitch);
  aimD.set(-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp);
}
const activeB = (): Building | null => { let best: Building | null = null, bd = 1e9; for (const b of world.activation.all()) { if (b.mode !== 'active') continue; const d = Math.hypot(b.lot.x - player.x, b.lot.z - player.z); if (d < bd) { bd = d; best = b; } } return best; };

/** 瞄准命中：在所有已激活的楼里取最近的命中（不再只认"离玩家最近"的那栋，避免对着 A 楼布雷却打到 B 楼的判定上） */
function pickTarget(): { b: Building; p: Pick } | null {
  aimRay();
  let best: { b: Building; p: Pick } | null = null;
  for (const b of world.activation.all()) {
    if (b.mode !== 'active') continue;
    const p = b.pick(aimO, aimD, CONFIG.tools.reach);
    if (p && (!best || p.dist < best.p.dist)) best = { b, p };
  }
  return best;
}

/** 有未爆装药的楼（引爆/计数显示以它为准，避免雷布在 A 楼、引爆却作用到 B 楼） */
function chargeB(): Building | null {
  let best: Building | null = null, bd = 1e9;
  for (const b of world.activation.all()) { if (b.chargeCount === 0) continue; const d = Math.hypot(b.lot.x - player.x, b.lot.z - player.z); if (d < bd) { bd = d; best = b; } }
  return best;
}

/** 瞄准方向上有没有远景楼（archetype 为空、没有实体的楼）：有则返回楼名，用于明确提示"拆不了" */
function sceneryAimName(): string | null {
  let bd = 15, name: string | null = null;
  const o = [aimO.x, aimO.y, aimO.z], d = [aimD.x, aimD.y, aimD.z];
  for (const l of world.plan.lots) {
    if (l.archetype) continue;
    const mins = [l.x - l.w / 2, -2, l.z - l.d / 2], maxs = [l.x + l.w / 2, l.floors * l.storyH + 1, l.z + l.d / 2];
    let tmin = 0, tmax = bd, hit = true;
    for (let i = 0; i < 3 && hit; i++) {
      if (Math.abs(d[i]) < 1e-8) { if (o[i] < mins[i] || o[i] > maxs[i]) hit = false; }
      else { let t1 = (mins[i] - o[i]) / d[i], t2 = (maxs[i] - o[i]) / d[i]; if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) hit = false; }
    }
    if (hit && tmin < bd) { bd = tmin; name = l.name; }
  }
  return name;
}
const sceneryToast = (name: string): string => `「${name}」是远景楼，拆不了；能拆的楼有金色安全线`;

/* ───────────────────────── 工具 ───────────────────────── */
function useTool(): void {
  if (!started) return;
  const T = CONFIG.tools;
  if (tool === 0) {
    const t = performance.now() / 1000;
    if (t < nextHammer) return;
    nextHammer = t + T.hammerCooldown;
    vm.swing(() => { const hit = pickTarget(); if (hit) hit.b.hammer(hit.p); else { const sn = sceneryAimName(); if (sn) ui.toast(sceneryToast(sn)); } });
  } else {
    const hit = pickTarget();
    if (!hit) { const sn = sceneryAimName(); ui.toast(sn ? sceneryToast(sn) : '靠近一点，对准柱子、井壁、楼板或墙'); return; }
    const r = hit.b.placeCharge(hit.p, T.delays[delayIdx]);
    if (r === 'full') ui.toast('装药已满'); else if (r === 'armed') ui.toast('引爆序列进行中，不能再布雷');
    else { vm.punch(); refreshChargeUi(); }
  }
}
function setTool(t: ToolId): void { tool = t; ui.setTool(t); vm.setTool(t); }
function setXray(on: boolean): void { xray = on; for (const b of world.activation.all()) b.setXray(on && b.mode === 'active'); ui.setXray(on); }
function cycleDelay(): void { delayIdx = (delayIdx + 1) % CONFIG.tools.delays.length; refreshChargeUi(); ui.toast(`新装药延时 ${CONFIG.tools.delays[delayIdx].toFixed(1)} 秒`); }
function refreshChargeUi(): void { const b = chargeB() ?? activeB(); ui.setCharges(b?.chargeCount ?? 0, CONFIG.tools.maxCharges, CONFIG.tools.delays[delayIdx], b?.armed ?? false); }

function detonate(): void {
  if (!started) return;
  const b = chargeB() ?? activeB();
  if (!b) { ui.toast('附近没有可拆的楼'); return; }
  if (CONFIG.tools.requireSafeDistance && !b.isSafe(player.x, player.z)) { ui.toast('先退到金色安全线外再引爆'); return; }
  const n = b.detonate();
  if (n === 0) ui.toast('还没有布雷'); else if (n < 0) ui.toast('引爆序列进行中'); else ui.toast(`引爆序列启动 · ${n} 枚`);
  refreshChargeUi();
}

/* ───────────────────────── 任务：接 / 完成 / 重置 / 旅行 ───────────────────────── */
function doAction(): void { interaction = computeInteraction(); interaction?.run(); }
function computeInteraction(): Interaction | null {
  aimRay();
  const a = activeB();
  return findInteraction({
    world, player, aim: aimD, eye: aimO,
    canFinish: false,
    onActivate: b => {
      const t0 = performance.now(), r = world.activation.activate(b.lot.id);
      if (r === 'ok') { setTool(0); refreshChargeUi(); ui.toast(`任务开始：${b.lot.name}（激活耗时 ${(performance.now() - t0).toFixed(0)}ms）`, 3200); }
      else ui.toast(r === 'busy' ? '先完成当前任务' : '这栋楼现在不能激活');
    },
    onFinish: () => { if (world.activation.finishActive()) { ui.toast('任务完成：废墟已固化，求解器与物理已回收', 3200); refreshChargeUi(); } },
    toast: m => ui.toast(m),
  });
}
function resetNearest(): void {
  const a = activeB();
  let id = a?.lot.id ?? null, bd = 160;
  if (!id) for (const b of world.activation.all()) { const d = Math.hypot(b.lot.x - player.x, b.lot.z - player.z); if (d < bd) { bd = d; id = b.lot.id; } }
  if (!id) { ui.toast('附近没有可重置的地块'); return; }
  world.activation.reset(id); perf.collapseActive = false; setXray(false); refreshChargeUi();
  const s = world.safeSpot(player.x, player.z); player.teleport(s.x, s.y, s.z);
  ui.toast('地块已重置');
}
function travel(id: string): void {
  const d = world.destinations.find(x => x.id === id); if (!d) return;
  const y = Math.max(0, world.sampleHeight(d.x, d.z));
  player.teleport(d.x, y, d.z); player.yaw = 0; player.pitch = 0;
  world.activation.update(d.x, d.z, true); world.terrain.prewarm(d.x, d.z);
  ui.hideMap(); ui.toast(`已到达：${d.name}`);
}
function openMap(): void {
  ui.showMap({
    dest: world.destinations, lots: world.plan.lots.map(l => ({ x: l.x, z: l.z, w: l.w, d: l.d, zone: l.zone })),
    player: { x: player.x, z: player.z, yaw: player.yaw }, height: (x, z) => world.sampleHeight(x, z),
  });
}

/* ───────────────────────── 建筑钩子 ───────────────────────── */
function addShake(x: number, y: number, z: number, s: number): void {
  const d = Math.hypot(x - player.x, y - player.eyeY(), z - player.z);
  shake = Math.max(shake, Math.min(1.2, s / (1 + d * 0.09)));
}
function startCollapse(): void { if (perf.collapseActive) return; perf.beginCollapse(); collapseT = 0; quiet = 0; }
const hooks: BuildingHooks = {
  onBlast: (x, y, z) => { addShake(x, y, z, 1.1); mood = Math.min(1, mood + 0.45); startCollapse(); },
  onImpact: (x, y, z, s) => addShake(x, y, z, s),
  onFail: ev => {
    mood = Math.min(1, mood + 0.35); startCollapse();
    ui.toast(ev.mode === FailMode.Overturn ? '楼体失稳 · 倾覆' : ev.mode === FailMode.SlabPunch ? '楼板被炸穿' : '楼体失稳 · 压溃', 2600);
  },
  onToast: m => ui.toast(m),
  onCabinDetached: () => ui.toast('电梯随楼体一起坠落', 2400),
  onCabinCrash: (sp, x, y, z) => { addShake(x, y, z, 0.9); fx.dust.emit(x, y + 0.6, z, Math.round(40 * (tier.dust / 1400)), { speed: 4, size: 2.4, life: 5 }); ui.toast(`电梯坠毁（撞击 ${sp.toFixed(0)} m/s）`, 2600); },
};

/* ───────────────────────── 画质：应用 / 自动降档 / 动态分辨率 ───────────────────────── */
function resize(): void {
  const c = renderer.domElement, w = Math.max(1, c.clientWidth), h = Math.max(1, c.clientHeight);
  dpr = Math.min(devicePixelRatio || 1, tier.dprMax) * resScale;
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); kit.resize(w, h);
}
function applyTier(name: TierName): void {
  if (name !== tierName && perf.collapseActive) perf.markTierChanged();
  tierName = name; tier = CONFIG.tiers[name];
  kit.applyTier(tier); mats.setIBL(tier.envMap && !!kit.scene.environment);
  fx.dust.setCapacity(tier.dust); fx.bits.setCapacity(tier.bits);
  if (world) world.setTier(tier);
  resScale = 1; resize(); ui.setQuality(tier.label, tierAuto);
  graceUntil = performance.now() + CONFIG.quality.graceSec * 1000; qFrames = 0; qT0 = performance.now(); qStrikes = 0; drFrames = 0; drT0 = performance.now(); drMs = 0;
}
function cycleQuality(): void {
  const order: (TierName | 'auto')[] = ['auto', 'high', 'mid', 'low'];
  const next = order[(order.indexOf(tierAuto ? 'auto' : tierName) + 1) % order.length];
  if (next === 'auto') { tierAuto = true; applyTier(tierName); ui.toast('画质：自动（只降不升）'); }
  else { tierAuto = false; applyTier(next); ui.toast(`画质：${CONFIG.tiers[next].label}`); }
}
function autoQuality(now: number, frameMs: number): void {
  const Q = CONFIG.quality;
  if (perf.collapseActive || now < graceUntil || !started) { qFrames = 0; qT0 = now; drFrames = 0; drT0 = now; drMs = 0; return; }
  // 动态分辨率：先用 DPR 缩放吸收波动（每秒评估一次，±0.05），比换档平滑
  if (tierAuto && Q.dynRes.enabled) {
    drFrames++; drMs += frameMs;
    if ((now - drT0) / 1000 >= Q.dynRes.evalSec) {
      const avg = drMs / drFrames; drFrames = 0; drMs = 0; drT0 = now;
      if (avg > Q.dynRes.downMs && resScale > Q.dynRes.min) { resScale = Math.max(Q.dynRes.min, resScale - Q.dynRes.step); resize(); }
      else if (avg < Q.dynRes.upMs && resScale < 1) { resScale = Math.min(1, resScale + Q.dynRes.step); resize(); }
    }
  }
  if (!tierAuto || !Q.autoDown) return;
  qFrames++;
  const el = (now - qT0) / 1000;
  if (el < Q.windowSec) return;
  const fps = qFrames / el; qFrames = 0; qT0 = now;
  qStrikes = fps < Q.downFps && resScale <= Q.dynRes.min + 1e-6 ? qStrikes + 1 : 0;       // 分辨率已降到底仍不够，才降档
  if (qStrikes >= Q.strikes && tierName !== 'low') {
    const next: TierName = tierName === 'high' ? 'mid' : 'low';
    applyTier(next); ui.toast(`帧率偏低（${fps.toFixed(0)}），自动降到「${CONFIG.tiers[next].label}」档`, 2600);
  }
}

/* ───────────────────────── 主循环 ───────────────────────── */
function frame(tNow: number): void {
  requestAnimationFrame(frame);
  const cpu0 = performance.now();
  if (skipFrame) { lastT = tNow; skipFrame = false; return; }
  const raw = tNow - lastT; lastT = tNow;
  perf.frame(raw);
  const dt = Math.min(raw / 1000, 0.1);

  /* 1) 输入 → 玩家 → 撤离 → 相机 */
  const i0 = performance.now();
  if (started) {
    input.update();
    const lk = input.takeLook(); player.look(lk.x, lk.y);
    player.update(dt, input.move.x, input.move.y, input.sprint, world.walk);
    if ((input.useHeld || ui.useHeld) && tool === 0) useTool();
  }
  shake = Math.max(0, shake - dt * CONFIG.look.shakeDecay * (0.35 + shake));
  const amp = shake * shake * 0.16, r = () => (Math.random() - 0.5) * 2, cam = kit.camera, ey = player.eyeY();
  cam.position.set(player.x + r() * amp, ey + r() * amp, player.z + r() * amp);
  cam.rotation.set(player.pitch + r() * amp * 0.05, player.yaw + r() * amp * 0.05, r() * amp * 0.08);
  perf.setStage('input', performance.now() - i0);

  /* 2) 固定步长模拟 */
  let acc = simAcc + dt, steps = 0, solverMs = 0, physMs = 0; lagging = false;
  while (acc >= DT) {
    if (steps >= tier.maxSubSteps) { acc = 0; lagging = true; break; }
    const t = world.stepSim(DT, player.x, player.y, player.z);
    solverMs += t.solver; physMs += t.physics;
    if (perf.collapseActive) {
      const a = activeB();
      perf.physSample(t.physics, a?.stats().bodies ?? 0);
      collapseT += DT; quiet = a && a.isActive() ? 0 : quiet + DT;
      if ((quiet >= CONFIG.sim.settleSeconds && collapseT > 1.5) || collapseT > CONFIG.sim.collapseTimeout) {
        const rep = perf.endCollapse(tier.label);
        if (rep) ui.toast(`坍塌结束 · P95 ${rep.p95.toFixed(1)}ms · 最大 ${rep.max.toFixed(1)}ms`, 3600);
      }
    }
    acc -= DT; steps++;
  }
  simAcc = acc;
  perf.setStage('solver', solverMs); perf.setStage('physics', physMs);

  /* 3) 网格同步 · 世界流式 · 瞄准 */
  const s0 = performance.now();
  world.syncVisuals(dt);
  world.update(player.x, player.z, cam.position.x, cam.position.z, moodShown);
  if (started && !xray && (++hoverTick & 1) === 0) { const hit = pickTarget(); for (const b of world.activation.all()) b.setHover(hit && hit.b === b ? hit.p.node : -1); ui.setCrosshair(!!hit); }
  else if ((++hoverTick & 7) === 0) ui.setCrosshair(false);
  fx.dust.update(); fx.bits.update(dt); fx.flash.update(dt);
  perf.setStage('sync', performance.now() - s0);

  /* 4) 情绪 */
  mood = Math.min(1, mood + fx.dust.takeLevel() * 0.0007);
  mood = Math.max(0, mood - dt / CONFIG.look.moodDecaySec);
  moodShown += (mood - moodShown) * Math.min(1, dt * 2.5);
  kit.setMood(moodShown); kit.follow(player.x, ey, player.z);

  /* 5) 渲染 */
  const r0 = performance.now();
  vm.update(dt, cam, player.walkPhase, player.speed);
  renderer.info.reset(); renderer.clear();
  renderer.render(kit.scene, cam);
  renderer.clearDepth(); renderer.render(vm.scene, cam);
  perf.setStage('render', performance.now() - r0);
  perf.cpuSample(performance.now() - cpu0);

  /* 6) 低频 UI：交互键 / 目标 / 电梯面板 / 装药数 / 面板 / 自动降档 */
  interactT -= dt;
  if (started && interactT <= 0) { interactT = 0.12; interaction = computeInteraction(); ui.setAction(interaction ? interaction.label : null); }
  uiT -= dt;
  if (uiT <= 0) { uiT = 0.1; updateHud(); }
  chargeUiT -= dt;
  if (chargeUiT <= 0) { refreshChargeUi(); chargeUiT = 0.25; }
  autoQuality(tNow, raw);
  const st = activeB()?.stats() ?? { bodies: 0, awake: 0, charges: 0 }, live = perf.collapseLive();
  const modes = { dormant: 0, active: 0, ruin: 0 }; for (const b of world.activation.all()) modes[b.mode]++;
  ui.updateStats({
    tierLabel: tier.label, auto: tierAuto, dpr, res: `${Math.round(renderer.domElement.clientWidth * dpr)}×${Math.round(renderer.domElement.clientHeight * dpr)}`,
    win: perf.window(), cpu: { solver: perf.stage.solver, physics: perf.stage.physics, sync: perf.stage.sync, render: perf.stage.render, total: perf.stage.cpu, max: perf.cpuMax },
    bodies: st.bodies, cap: tier.activeBodies, awake: st.awake, draws: renderer.info.render.calls, tris: renderer.info.render.triangles,
    live, last: perf.lastCollapse, phase: `${collapseT.toFixed(1)}s`, lag: lagging,
    extra: `世界 地形块 ${world.terrain.chunkCount} · 实景楼 休眠${modes.dormant}/激活${modes.active}/废墟${modes.ruin} · 分辨率×${resScale.toFixed(2)}`,
  });
}

function updateHud(): void {
  // 电梯面板
  ridingBuilding = null;
  for (const b of world.activation.all()) if (b.isRiding) { ridingBuilding = b; break; }
  if (ridingBuilding) { const e = ridingBuilding.elevator; ui.updateElevator({ floors: e.floors, car: e.car, current: e.displayFloor(), dir: e.dir, status: e.status, door: e.door }); }
  else ui.updateElevator(null);
  // 任务提示
  const a = activeB();
  let text: string;
  if (a) text = !a.failed ? `拆除「${a.lot.name}」 · 布雷/锤击 → 长按引爆` : (perf.collapseActive || a.isActive()) ? '坍塌中…' : '拆除完成';
  else { const o = world.activation.nearestOffer(player.x, player.z, 80); text = o ? `附近可拆：「${o.lot.name}」 · 走近就能拆` : '自由探索 · 地图可快速旅行 · 走近可拆建筑直接拆'; }
  ui.setObjective(text);
}

/* ───────────────────────── 启动 ───────────────────────── */
async function boot(): Promise<void> {
  ui = new UI({
    onTool: t => setTool(t), onUseDown: () => useTool(), onUseUp: () => {},
    onXray: on => setXray(on), onRestart: () => resetNearest(), onQuality: () => cycleQuality(), onDelay: () => cycleDelay(),
    onDetonate: () => detonate(), onHoldProgress: p => vm?.setHold(p),
    onStart: () => { started = true; ui.showStart(false); input.requestLock(); skipFrame = true; },
    onAction: () => doAction(), onMap: () => openMap(), onTravel: id => travel(id),
    onElevFloor: f => ridingBuilding?.elevator.pressCar(f),
    onElevDoor: open => { if (open) ridingBuilding?.elevator.pressOpen(); else ridingBuilding?.elevator.pressClose(); },
    onData: () => {
      const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      ui.showData(perf.report({
        '档位': `${tier.label}${tierAuto ? '(自动)' : ''}`, 'DPR上限': tier.dprMax, '分辨率缩放': resScale.toFixed(2), '实际DPR': dpr.toFixed(2),
        '活跃刚体上限': tier.activeBodies, '最大补步数': tier.maxSubSteps, '地形可见距离': tier.viewDist, 'IBL': tier.envMap ? 'on' : 'off',
        '渲染器': ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'n/a', '求解器 designSF': CONFIG.solver.designSF,
      }));
    },
  });
  window.addEventListener('error', e => ui.fatal(`${e.message}\n${e.filename ?? ''}:${e.lineno ?? ''}`));
  window.addEventListener('unhandledrejection', e => ui.fatal(`未处理的异步错误：${String((e.reason && e.reason.stack) || e.reason)}`));

  ui.setLoading('加载物理引擎…'); await nextTick();
  await RAPIER.init();

  ui.setLoading('初始化渲染…'); await nextTick();
  const canvas = $('gl') as HTMLCanvasElement;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: tier.antialias, powerPreference: 'high-performance', alpha: false, stencil: false });
  renderer.info.autoReset = false; renderer.autoClear = false;
  renderer.debug.checkShaderErrors = true;
  renderer.debug.onShaderError = (gl, program) => {                       // 着色器补丁万一在某台设备上编译失败：记下来，下次加载自动关闭补丁
    try { localStorage.setItem('ruin.noPatch', '1'); } catch { /* ignore */ }
    ui.fatal(`着色器编译失败，已关闭材质补丁，请刷新重试。\n${String(gl.getProgramInfoLog(program)).slice(0, 600)}`);
  };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ui.fatal('图形上下文丢失（多半是内存不足）。请刷新页面；在手机上可先把画质降到「低」。'); });

  kit = createSceneKit(renderer, tier);
  try { kit.captureEnv(renderer); } catch (e) { console.warn('IBL 捕获失败，退回半球光', e); }
  mats = new MaterialKit(tier); mats.setIBL(tier.envMap && !!kit.scene.environment);
  vm = new ViewModel();
  const maxT = CONFIG.tiers.high;
  fx = { dust: new DustSystem(maxT.dust, tier.dust), bits: new Bits(maxT.bits, tier.bits), flash: new Flashes() };
  kit.scene.add(fx.dust.mesh, fx.bits.mesh, fx.flash.group);

  ui.setLoading('生成海岛与城市…'); await nextTick();
  physics = new PhysicsWorld();
  world = new IslandWorld({ scene: kit.scene, fx, tier, hooks, physics, mats });
  const sp = world.plan.spawn;
  player.teleport(sp.x, Math.max(0, world.sampleHeight(sp.x, sp.z)), sp.z);

  ui.setLoading('铺设地形…'); await nextTick();
  world.prewarm(sp.x, sp.z);

  input = new Input(canvas, $('touch-layer'), { base: $('joy-base'), knob: $('joy-knob') }, {
    onModeChange: m => ui.setMode(m), onUse: () => useTool(), onTool: i => setTool(i as ToolId),
    onCycleTool: d => setTool(((tool + d + 2) % 2) as ToolId), onXray: () => setXray(!xray), onCycleDelay: () => cycleDelay(),
    onDetonate: down => (down ? ui.startDetonateHold() : ui.stopDetonateHold()), onToggleStats: () => ui.toggleStats(),
    onAction: () => doAction(), onMap: () => openMap(),
    onLockChange: locked => { ui.setLocked(locked); if (started && !locked && input.mode === 'desktop') ui.toast('点击画面重新锁定鼠标'); },
  });
  ui.setMode(input.mode);
  setTool(0); refreshChargeUi();
  applyTier(tierName);
  new ResizeObserver(() => resize()).observe(canvas);
  addEventListener('orientationchange', () => setTimeout(resize, 250));
  document.addEventListener('visibilitychange', () => { skipFrame = true; });

  ui.setLoading(null); ui.showStart(true);
  requestAnimationFrame(frame);
}

boot().catch(e => {
  console.error(e);
  if (ui) ui.fatal(`启动失败：${String(e && e.stack ? e.stack : e)}`);
  else document.body.textContent = `启动失败：${String(e)}`;
});
