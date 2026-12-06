/**
 * main.ts — 启动、主循环、工具接线、画质分档、坍塌期性能采集
 *
 * 每帧顺序：
 *   输入 → 玩家/相机 → 固定步长模拟（定时雷 → solver.update → 事件分发/转刚体 → Rapier 步进）
 *   → 刚体位姿同步到网格 → 粒子 → 情绪(冷净↔暖金) → 渲染（场景一遍 + 手持模型一遍）→ 面板
 * 固定步长 1/60：一帧里补的步数有上限（画质档里配置），补不动时模拟变慢而不是死循环（面板会亮"⚠模拟变慢"）。
 */
import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG, type TierName } from './config.js';
import { FailMode } from './structure-solver.js';
import { buildLayout } from './layout.js';
import { createSceneKit, type SceneKit } from './scene.js';
import { ViewModel } from './viewmodel.js';
import { Bits, DustSystem, Flashes, type Fx } from './dust.js';
import { Building, type BuildingHooks } from './building.js';
import { Player } from './player.js';
import { heightAt } from './world/island.js';
import { IslandWorld } from './world/world.js';
import { PhysicsWorld } from './physics.js';
import { Input } from './input.js';
import { UI, type ToolId } from './ui.js';
import { Perf } from './perf.js';
import { MaterialKit } from './materials.js';

const DT = CONFIG.sim.dt;
const $ = (id: string) => document.getElementById(id)!;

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
let ui: UI;
let renderer: THREE.WebGLRenderer;
let kit: SceneKit;
let vm: ViewModel;
let fx: Fx;
let world: IslandWorld;
let physics: PhysicsWorld;
let mats: MaterialKit;
const player = new Player();
let input: Input;
const perf = new Perf();

let tierName: TierName = pickInitialTier();
let tierAuto = CONFIG.quality.initial === 'auto';
let tier = CONFIG.tiers[tierName];
let dpr = 1;

let tool: ToolId = 0;
let delayIdx = 1;
let xray = false;
let started = false;
let nextHammer = 0;
let mood = 0, moodShown = 0, shake = 0;
let lagging = false;
let simAcc = 0;                       // 固定步长累加器

let lastT = 0, skipFrame = true;
let hoverTick = 0, chargeUiT = 0;
let collapseT = 0, quiet = 0;
let qFrames = 0, qT0 = 0, qStrikes = 0, graceUntil = 0;

const aimO = new THREE.Vector3(), aimD = new THREE.Vector3();

/* ───────────────────────── 瞄准 / 工具 ───────────────────────── */
function aimRay(): void {
  aimO.set(player.x, player.eyeY(), player.z);
  const cp = Math.cos(player.pitch);
  aimD.set(-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp);
}

const activeBuilding = (): Building | null => world.activation.active();
const targetBuilding = (): Building | null => activeBuilding() ?? world.activation.nearestOffer(player.x, player.z);

function useTool(): void {
  if (!started) return;
  const T = CONFIG.tools;
  if (tool === 0) {
    const t = performance.now() / 1000;
    if (t < nextHammer) return;
    nextHammer = t + T.hammerCooldown;
    vm.swing(() => {                                         // 砸下瞬间才取射线，命中与画面同步
      aimRay();
      const b = activeBuilding(); if (!b) { ui.toast('先靠近一栋楼接拆除任务'); return; }
      const p = b.pick(aimO, aimD, T.reach);
      if (p) b.hammer(p);
    });
  } else {
    aimRay();
    const b = activeBuilding(); if (!b) { ui.toast('先靠近一栋楼接拆除任务'); return; }
    const p = b.pick(aimO, aimD, T.reach);
    if (!p) { ui.toast('靠近一点，对准柱子、楼板或墙'); return; }
    const r = b.placeCharge(p, T.delays[delayIdx]);
    if (r === 'full') ui.toast('装药已满'); else if (r === 'armed') ui.toast('引爆序列进行中，不能再布雷');
    else { vm.punch(); refreshChargeUi(); }
  }
}

function setTool(t: ToolId): void { tool = t; ui.setTool(t); vm.setTool(t); }
function setXray(on: boolean): void { xray = on; activeBuilding()?.setXray(on); ui.setXray(on); }
function cycleDelay(): void { delayIdx = (delayIdx + 1) % CONFIG.tools.delays.length; refreshChargeUi(); ui.toast(`新装药延时 ${CONFIG.tools.delays[delayIdx].toFixed(1)} 秒`); }
function refreshChargeUi(): void { const b = activeBuilding(); ui.setCharges(b?.chargeCount ?? 0, CONFIG.tools.maxCharges, CONFIG.tools.delays[delayIdx], b?.armed ?? false); }

function detonate(): void {
  if (!started) return;
  const b = activeBuilding(); if (!b) { ui.toast('还没有接拆除任务'); return; }
  if (CONFIG.tools.requireSafeDistance && !b.isSafe(player.x, player.z)) { ui.toast('先退到金色安全线外再引爆'); return; }
  const n = b.detonate();
  if (n === 0) ui.toast('还没有布雷'); else if (n < 0) ui.toast('引爆序列进行中'); else ui.toast(`引爆序列启动 · ${n} 枚`);
  refreshChargeUi();
}

/* ───────────────────────── 建筑钩子（相机抖动 / 情绪 / 坍塌计时） ───────────────────────── */
function addShake(x: number, y: number, z: number, s: number): void {
  const d = Math.hypot(x - player.x, y - player.eyeY(), z - player.z);
  shake = Math.max(shake, Math.min(1.2, s / (1 + d * 0.09)));
}
function startCollapse(): void {
  if (perf.collapseActive) return;
  perf.beginCollapse(); collapseT = 0; quiet = 0;
}
const hooks: BuildingHooks = {
  onBlast: (x, y, z) => { addShake(x, y, z, 1.1); mood = Math.min(1, mood + 0.45); startCollapse(); },
  onImpact: (x, y, z, s) => addShake(x, y, z, s),
  onFail: ev => {
    mood = Math.min(1, mood + 0.35); startCollapse();
    ui.toast(ev.mode === FailMode.Overturn ? '楼体失稳 · 倾覆' : ev.mode === FailMode.SlabPunch ? '楼板被炸穿' : '楼体失稳 · 压溃', 2600);
  },
  onToast: m => ui.toast(m),
  onCabinDetached: () => world?.requestEvac('电梯随楼体脱离，已把你撤离到安全区'),
  onCabinCrash: (sp, x, y, z) => { addShake(x, y, z, Math.min(1.2, sp * 0.05)); ui.toast('电梯坠毁'); },
};



/* ───────────────────────── 电梯面板 + 拆除任务（DOM 在 index.html 的 lift-panel） ───────────────────────── */
let liftPanel: HTMLElement, liftStatus: HTMLElement, liftCall: HTMLButtonElement, liftTask: HTMLButtonElement;
let liftFloorBtns: HTMLButtonElement[] = [];
let liftKey = '';
function liftBuilding(): Building | null { return world.buildingAt(player.x, player.z, 6); }
function initLiftPanel(): void {
  liftPanel = document.getElementById('lift-panel')!;
  liftStatus = document.getElementById('lift-status')!;
  liftCall = document.getElementById('lift-call') as HTMLButtonElement;
  liftTask = document.createElement('button');
  liftTask.id = 'lift-task'; liftTask.textContent = '接拆除任务';
  liftPanel.appendChild(liftTask);
  liftCall.addEventListener('pointerdown', e => {
    e.preventDefault(); const b = liftBuilding(); if (!b) return;
    b.elevator.pressHall(b.playerFloor(player.y)); ui.toast(`已呼梯 · ${b.playerFloor(player.y) + 1} 层`);
  });
  liftTask.addEventListener('pointerdown', e => {
    e.preventDefault();
    const act = activeBuilding();
    if (act) { // 已激活：完成任务 → 废墟固化
      if (world.activation.finishActive()) { ui.toast('任务完成 · 废墟留在原地'); refreshChargeUi(); }
      return;
    }
    const offer = world.activation.nearestOffer(player.x, player.z);
    if (!offer) return;
    const r = world.activation.activate(offer.lot.id);
    if (r === 'ok') { ui.toast(`已接任务 · ${offer.lot.name}（可锤可布雷）`, 3000); refreshChargeUi(); }
    else if (r === 'busy') ui.toast('已有进行中的拆除任务');
  });
  const floorsEl = document.getElementById('lift-floors')!;
  floorsEl.innerHTML = ''; liftFloorBtns = [];
  for (let f = 0; f < 14; f++) {
    const btn = document.createElement('button');
    btn.className = 'lift-floor'; btn.textContent = String(f + 1);
    btn.addEventListener('pointerdown', e => {
      e.preventDefault(); const b = liftBuilding(); if (!b) return;
      if (b.isRiding) { b.elevator.pressCar(f); ui.toast(`电梯去 ${f + 1} 层`); }
      else { b.elevator.pressHall(b.playerFloor(player.y)); ui.toast('先呼梯，进轿厢再选层'); }
    });
    floorsEl.appendChild(btn); liftFloorBtns.push(btn);
  }
  liftPanel.classList.add('hide');
}
function refreshLiftPanel(force = false): void {
  if (!liftPanel) return;
  const b = liftBuilding();
  const offer = activeBuilding() ? null : world.activation.nearestOffer(player.x, player.z);
  const nearLift = !!b && (b.isRiding || (Math.hypot(player.x - b.panelPos.x, player.z - b.panelPos.z) < 2.6 && Math.abs(player.y - b.elevator.y) < 2.2));
  const show = nearLift || !!offer || !!activeBuilding();
  const el = b?.elevator;
  const key = `${show}|${nearLift}|${b?.lot.id ?? ''}|${b?.mode ?? ''}|${offer?.lot.id ?? ''}|${el?.displayFloor() ?? -1}|${el?.status ?? ''}|${el?.doorState ?? ''}|${b?.isRiding ?? false}|${b ? b.playerFloor(player.y) : -1}`;
  if (!force && key === liftKey) return;
  liftKey = key;
  liftPanel.classList.toggle('hide', !show);
  if (!show) return;
  if (b && el) {
    const st = el.status !== 'ok' ? (el.status === 'jammed' ? '卡梯' : el.status === 'falling' ? '坠落中' : el.status === 'detached' ? '随楼脱离' : '已坠毁')
      : el.doorState === 'open' ? '门开' : el.doorState === 'closed' && el.v !== 0 ? '运行中' : '待命';
    liftStatus.textContent = `${b.lot.name} · 电梯 ${el.displayFloor() + 1} 层 · ${st}`;
    liftCall.style.display = nearLift && !b.isRiding ? '' : 'none';
    liftFloorBtns.forEach((btn, f) => {
      btn.style.display = b.isRiding && f < b.layout.stories ? '' : 'none';
      btn.classList.toggle('active', !!(el.car[f] || el.hall[f]));
    });
  } else if (offer) {
    liftStatus.textContent = offer.lot.name;
    liftCall.style.display = 'none';
    liftFloorBtns.forEach(btn => { btn.style.display = 'none'; });
  }
  const act = activeBuilding();
  liftTask.style.display = (act || offer) ? '' : 'none';
  liftTask.textContent = act ? '完成任务' : '接拆除任务';
}

/* ───────────────────────── 局生命周期 ───────────────────────── */
function newGame(): void {
  const sp = CONFIG.world.spawn;
  player.teleport(sp.x, heightAt(sp.x, sp.z), sp.z);
  player.yaw = 0; player.pitch = 0;
  world.prewarm(player.x, player.z);
  setXray(false); setTool(0);
  mood = moodShown = shake = 0; simAcc = 0; kit.setMood(0);
  perf.collapseActive = false;
  refreshChargeUi();
  refreshLiftPanel(true);
}
function restart(): void {
  for (const l of world.plan.lots) if (l.archetype) world.activation.reset(l.id);
  newGame();
  ui.toast('已重开');
}

/* ───────────────────────── 画质：应用 / 自动降档 ───────────────────────── */
function resize(): void {
  const c = renderer.domElement;
  const w = Math.max(1, c.clientWidth), h = Math.max(1, c.clientHeight);     // 以画布实际 CSS 尺寸为准，避免 iOS 地址栏伸缩造成拉伸
  dpr = Math.min(devicePixelRatio || 1, tier.dprMax);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  kit.resize(w, h);
}
function applyTier(name: TierName): void {
  if (name !== tierName && perf.collapseActive) perf.markTierChanged();
  tierName = name; tier = CONFIG.tiers[name];
  kit.applyTier(tier); kit.setIBL(tier.envMap); mats.setIBL(tier.envMap); fx.dust.setCapacity(tier.dust); fx.bits.setCapacity(tier.bits);
  if (world) world.setTier(tier);
  resize();
  ui.setQuality(tier.label, tierAuto);
  graceUntil = performance.now() + CONFIG.quality.graceSec * 1000; qFrames = 0; qT0 = performance.now(); qStrikes = 0;
}
function cycleQuality(): void {
  const order: (TierName | 'auto')[] = ['auto', 'high', 'mid', 'low'];
  const cur = tierAuto ? 'auto' : tierName;
  const next = order[(order.indexOf(cur) + 1) % order.length];
  if (next === 'auto') { tierAuto = true; applyTier(tierName); ui.toast('画质：自动（只降不升）'); }
  else { tierAuto = false; applyTier(next); ui.toast(`画质：${CONFIG.tiers[next].label}`); }
}
function autoQuality(now: number): void {
  const Q = CONFIG.quality;
  if (!tierAuto || !Q.autoDown) return;
  if (perf.collapseActive || now < graceUntil || !started) { qFrames = 0; qT0 = now; return; }   // 坍塌测量期间与开局/切档后不评估
  qFrames++;
  const el = (now - qT0) / 1000;
  if (el < Q.windowSec) return;
  const fps = qFrames / el;
  qFrames = 0; qT0 = now;
  qStrikes = fps < Q.downFps ? qStrikes + 1 : 0;
  if (qStrikes >= Q.strikes && tierName !== 'low') {
    const next: TierName = tierName === 'high' ? 'mid' : 'low';
    applyTier(next); ui.toast(`帧率偏低（${fps.toFixed(0)}），自动降到「${CONFIG.tiers[next].label}」档`, 2600);
  }
}

/* ───────────────────────── 主循环 ───────────────────────── */
function frame(tNow: number): void {
  requestAnimationFrame(frame);
  const cpu0 = performance.now();
  if (skipFrame) { lastT = tNow; skipFrame = false; return; }          // 切回标签页后的第一帧不计入统计
  const raw = tNow - lastT; lastT = tNow;
  perf.frame(raw);
  const dt = Math.min(raw / 1000, 0.1);

  /* 1) 输入 → 玩家 → 相机 */
  const i0 = performance.now();
  if (started) {
    input.update();
    const lk = input.takeLook(); player.look(lk.x, lk.y);
    player.update(dt, input.move.x, input.move.y, input.sprint, world.walk);
    const evac = world.evacuateCheck(player.x, player.z);
    if (evac) { const s = world.safeSpot(player.x, player.z); player.teleport(s.x, s.y, s.z); ui.toast(evac, 3000); }
    refreshLiftPanel();
    if ((input.useHeld || ui.useHeld) && tool === 0) useTool();          // 按住连击锤
  }
  shake = Math.max(0, shake - dt * CONFIG.look.shakeDecay * (0.35 + shake));
  const amp = shake * shake * 0.16, r = () => (Math.random() - 0.5) * 2;
  const cam = kit.camera;
  cam.position.set(player.x + r() * amp, player.eyeY() + r() * amp, player.z + r() * amp);
  cam.rotation.set(player.pitch + r() * amp * 0.05, player.yaw + r() * amp * 0.05, r() * amp * 0.08);
  perf.setStage('input', performance.now() - i0);

  /* 2) 固定步长模拟 */
  let acc = simAcc + dt;
  let steps = 0, solverMs = 0, physMs = 0; lagging = false;
  while (acc >= DT) {
    if (steps >= tier.maxSubSteps) { acc = 0; lagging = true; break; }   // 补不动：放弃积压，模拟变慢
    const t = world.stepSim(DT, player.x, player.y, player.z);
    solverMs += t.solver; physMs += t.physics;
    if (perf.collapseActive) {
      perf.physSample(t.physics, activeBuilding()?.stats().bodies ?? 0);
      collapseT += DT; quiet = activeBuilding()?.isActive() ? 0 : quiet + DT;
      if ((quiet >= CONFIG.sim.settleSeconds && collapseT > 1.5) || collapseT > CONFIG.sim.collapseTimeout) {
        const rep = perf.endCollapse(tier.label);
        if (rep) ui.toast(`坍塌结束 · P95 ${rep.p95.toFixed(1)}ms · 最大 ${rep.max.toFixed(1)}ms`, 3600);
      }
    }
    acc -= DT; steps++;
  }
  simAcc = acc;
  perf.setStage('solver', solverMs); perf.setStage('physics', physMs);

  /* 3) 刚体 → 网格；悬停瞄准 */
  const s0 = performance.now();
  world.update(player.x, player.z, cam.position.x, cam.position.z, moodShown);
  world.syncVisuals(dt);
  if (started && !xray && (++hoverTick & 1) === 0) {
    aimRay(); const b = activeBuilding(); const p = b?.pick(aimO, aimD, CONFIG.tools.reach) ?? null;
    b?.setHover(p ? p.node : -1); ui.setCrosshair(!!p);
  }
  fx.dust.update(); fx.bits.update(dt); fx.flash.update(dt);
  perf.setStage('sync', performance.now() - s0);

  /* 4) 情绪：尘埃越多越"暖金浑浊"，之后慢慢褪回冷净 */
  mood = Math.min(1, mood + fx.dust.takeLevel() * 0.0007);
  mood = Math.max(0, mood - dt / CONFIG.look.moodDecaySec);
  moodShown += (mood - moodShown) * Math.min(1, dt * 2.5);
  kit.setMood(moodShown);
  kit.follow(player.x, player.eyeY(), player.z);

  /* 5) 渲染：场景 + 手持模型（第二遍先清深度，贴墙不穿模） */
  const r0 = performance.now();
  vm.update(dt, cam, player.walkPhase, player.speed);
  renderer.info.reset();
  renderer.clear();
  renderer.render(kit.scene, cam);
  renderer.clearDepth();
  renderer.render(vm.scene, cam);
  perf.setStage('render', performance.now() - r0);
  perf.cpuSample(performance.now() - cpu0);

  /* 6) 面板与自动降档 */
  chargeUiT -= dt;
  if (chargeUiT <= 0) { refreshChargeUi(); chargeUiT = 0.25; }
  autoQuality(tNow);
  const st = activeBuilding()?.stats() ?? { bodies: 0, awake: 0, charges: 0 }, live = perf.collapseLive();
  ui.updateStats({
    tierLabel: tier.label, auto: tierAuto, dpr, res: `${Math.round(renderer.domElement.clientWidth * dpr)}×${Math.round(renderer.domElement.clientHeight * dpr)}`,
    win: perf.window(),
    cpu: { solver: perf.stage.solver, physics: perf.stage.physics, sync: perf.stage.sync, render: perf.stage.render, total: perf.stage.cpu, max: perf.cpuMax },
    bodies: st.bodies, cap: tier.activeBodies, awake: st.awake,
    draws: renderer.info.render.calls, tris: renderer.info.render.triangles,
    live, last: perf.lastCollapse, phase: `${collapseT.toFixed(1)}s`, lag: lagging,
  });
}

/* ───────────────────────── 启动 ───────────────────────── */
async function boot(): Promise<void> {
  ui = new UI({
    onTool: t => setTool(t),
    onUseDown: () => useTool(),
    onUseUp: () => { /* 按住状态由 ui.useHeld 读取 */ },
    onXray: on => setXray(on),
    onRestart: () => restart(),
    onQuality: () => cycleQuality(),
    onDelay: () => cycleDelay(),
    onDetonate: () => detonate(),
    onHoldProgress: p => vm?.setHold(p),
    onStart: () => { started = true; ui.showStart(false); input.requestLock(); skipFrame = true; },
    onData: () => {
      const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      ui.showData(perf.report({
        '档位': `${tier.label}${tierAuto ? '(自动)' : ''}`, 'DPR上限': tier.dprMax, '实际DPR': dpr.toFixed(2),
        '活跃刚体上限': tier.activeBodies, '最大补步数': tier.maxSubSteps,
        '渲染器': ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'n/a',
        '求解器 designSF': CONFIG.solver.designSF,
      }));
    },
  });
  window.addEventListener('error', e => ui.fatal(`${e.message}\n${e.filename ?? ''}:${e.lineno ?? ''}`));
  window.addEventListener('unhandledrejection', e => ui.fatal(`未处理的异步错误：${String((e.reason && e.reason.stack) || e.reason)}`));

  ui.setLoading('加载物理引擎…');
  await RAPIER.init();

  ui.setLoading('构建场景…');
  const canvas = $('gl') as HTMLCanvasElement;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: tier.antialias, powerPreference: 'high-performance', alpha: false, stencil: false });
  renderer.info.autoReset = false;
  renderer.autoClear = false;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ui.fatal('图形上下文丢失（多半是内存不足）。请刷新页面；在手机上可先把画质降到「低」。'); });

  const foot = buildLayout().footprint;
  kit = createSceneKit(renderer, tier, foot);
  kit.captureEnv(renderer);   // 天空 IBL：玻璃/金属反射这片天（低档自动跳过）
  mats = new MaterialKit(tier);
  vm = new ViewModel();
  const maxT = CONFIG.tiers.high;
  fx = { dust: new DustSystem(maxT.dust, tier.dust), bits: new Bits(maxT.bits, tier.bits), flash: new Flashes() };
  kit.scene.add(fx.dust.mesh, fx.bits.mesh, fx.flash.group);
  physics = new PhysicsWorld();
  world = new IslandWorld({ scene: kit.scene, fx, tier, hooks, physics, mats });   // 地形/海水/楼群/激活制/扶梯连廊
  initLiftPanel();

  input = new Input(canvas, $('touch-layer'), { base: $('joy-base'), knob: $('joy-knob') }, {
    onModeChange: m => ui.setMode(m),
    onUse: () => useTool(),
    onTool: i => setTool(i as ToolId),
    onCycleTool: d => setTool(((tool + d + 2) % 2) as ToolId),
    onXray: () => setXray(!xray),
    onCycleDelay: () => cycleDelay(),
    onDetonate: down => (down ? ui.startDetonateHold() : ui.stopDetonateHold()),
    onToggleStats: () => ui.toggleStats(),
    onLockChange: locked => { ui.setLocked(locked); if (started && !locked && input.mode === 'desktop') ui.toast('点击画面重新锁定鼠标'); },
  });
  ui.setMode(input.mode);

  newGame();
  applyTier(tierName);
  new ResizeObserver(() => resize()).observe(canvas);
  addEventListener('orientationchange', () => setTimeout(resize, 250));
  document.addEventListener('visibilitychange', () => { skipFrame = true; });

  (window as unknown as { __ruin: unknown }).__ruin = { player, world: () => world, building: () => activeBuilding() };
  ui.setLoading(null);
  ui.showStart(true);
  requestAnimationFrame(frame);
}

boot().catch(e => {
  console.error(e);
  if (ui) ui.fatal(`启动失败：${String(e && e.stack ? e.stack : e)}`);
  else document.body.textContent = `启动失败：${String(e)}`;
});
