/**
 * config.ts — 全部可调参数集中在这里。改完 `npm run build` 即可。
 * 单位：米 / 千克 / 牛顿 / 秒。  世界坐标：+x 东，-z 北，y 向上；海平面 y=world.seaLevel，CBD 台地 y=0。
 */
export type TierName = 'high' | 'mid' | 'low';

export interface TierCfg {
  label: string;
  dprMax: number;          // 设备像素比上限（手机最大的性能杠杆）
  antialias: boolean;      // 只在启动时生效
  shadows: boolean;
  shadowMap: number;       // 阴影贴图边长
  shadowExtent: number;    // 阴影覆盖半径（米，跟随玩家）；越小越清晰越省
  dust: number;            // 扬尘粒子容量
  bits: number;            // 碎块粒子容量
  activeBodies: number;    // 活跃刚体上限
  maxSubSteps: number;     // 单帧最多补几个物理步
  playerLight: boolean;
  viewDist: number;        // 地形可见距离（米）
  envMap: boolean;         // 天空 IBL 环境反射（玻璃/金属的"高级感"主要来源）
  patches: boolean;        // 材质着色器补丁（污渍、幕墙窗格），出问题时可关
  props: boolean;          // 树/路灯/集装箱
  proxyDist: number;       // 远景楼群可见距离
}

export const CONFIG = {
  /* ───────── 画质分档 ───────── */
  tiers: {
    high: { label: '高', dprMax: 2.0, antialias: true,  shadows: true,  shadowMap: 2048, shadowExtent: 90,  dust: 2600, bits: 460, activeBodies: 400, maxSubSteps: 4, playerLight: true,  viewDist: 760, envMap: true,  patches: true, props: true,  proxyDist: 1100 },
    mid:  { label: '中', dprMax: 1.5, antialias: false, shadows: true,  shadowMap: 1024, shadowExtent: 70,  dust: 1400, bits: 240, activeBodies: 280, maxSubSteps: 3, playerLight: true,  viewDist: 560, envMap: true,  patches: true, props: true,  proxyDist: 800 },
    low:  { label: '低', dprMax: 1.0, antialias: false, shadows: false, shadowMap: 0,    shadowExtent: 50,  dust: 650,  bits: 100, activeBodies: 160, maxSubSteps: 2, playerLight: false, viewDist: 380, envMap: false, patches: true, props: false, proxyDist: 520 },
  } as Record<TierName, TierCfg>,

  quality: {
    initial: 'auto' as 'auto' | TierName,
    desktopDefault: 'high' as TierName,
    mobileDefault: 'mid' as TierName,
    lowEndDefault: 'low' as TierName,
    autoDown: true,
    downFps: 38,
    windowSec: 2,
    strikes: 2,
    graceSec: 6,
    /** 动态分辨率：在档位之内再微调 DPR（0.65~1.0 倍），比直接降档平滑 */
    dynRes: { enabled: true, min: 0.65, step: 0.05, downMs: 24, upMs: 15, evalSec: 1.0 },
  },

  /* ───────── 模拟 ───────── */
  sim: { dt: 1 / 60, gravity: -9.81, solverIterations: 8, settleSeconds: 1.0, collapseTimeout: 45 },

  /* ───────── 求解器 ───────── */
  solver: { designSF: 2.2, rStable: 0.8, uWarn: 0.7, uCreep: 0.9, crushHold: 0.35 },

  /* ───────── 桥接层 ───────── */
  bridge: {
    crushDrop: 0.25, omegaBase: 0.05, omegaK: 4, omegaMax: 0.4, cell: 6,
    toughK: [6, 4, 2.5] as [number, number, number], eventThreshK: 1.5,
    impactK: 0.002, impactMinForce: 2e5, scatter: 2.5,
  },

  /* ───────── 建筑通用参数；各原型在 archetypes 里覆盖 ───────── */
  building: {
    stories: 8, nx: 5, nz: 4, bay: 6, storyH: 3.6,
    slabT: 0.3, colSize: 0.7, wallT: 0.3, sillH: 1.0, headerH: 0.9,
    doorBays: [1, 2],
    density: { concrete: 2500, wall: 1800, glass: 25 /* kg/m² */ },
    hp: { column: 3000, slab: 6000, wall: 450, core: 5000, pane: 45, light: 40 },
    preDamagedLines: [0],
    preDamagedHp: 0.4,
    style: 'brick' as 'brick' | 'curtain',
    coreCell: [2, 1] as [number, number],     // 核心筒所在的开间格（bx, bz）
  },

  /** 可激活（可拆）建筑原型。新增原型 = 在这里加一项 + layout.ts 里已有的参数化生成器 */
  archetypes: {
    oldtown8: { name: '老城 8 层砖混楼', stories: 8, storyH: 3.6, style: 'brick' as const, preDamagedLines: [0] },
    tower14:  { name: 'CBD 14 层玻璃塔', stories: 14, storyH: 3.8, style: 'curtain' as const, preDamagedLines: [0, 4] },
  },

  /* ───────── 开放世界（海岛） ───────── */
  world: {
    seed: 20260,
    seaLevel: -1.6,
    island: { cx: 20, cz: -120, rx: 640, rz: 520 },
    plateau: { x0: -300, x1: 300, z0: -400, z1: 170, blend: 90 },    // CBD 台地：y=0 的平地，物理地面也是它
    grid: { pitch: 110, street: 18, blockHalf: 46 },                  // 街区间距 / 路宽 / 街区半宽
    terrain: { chunk: 96, res: [36, 18, 8] as [number, number, number], lodDist: [170, 360] as [number, number], perFrame: 1, skirt: 4 },
    lod: { dormantIn: 300, dormantOut: 380, interactRange: 36, maxActive: 99 },
    spawn: { x: 0, z: 34 },
    waterTexRes: 512,
    bounds: 760,
    wadeDepth: 1.0,                      // 比海平面再深多少就走不进去
    maxSlope: 1.0,                       // 可攀爬坡度（高度/水平距离）
  },

  /* ───────── 电梯（真实逻辑） ───────── */
  elevator: {
    speed: 2.6, accel: 1.15, doorTime: 1.2, dwell: 3.4, levelTol: 0.015,
    hw: 1.15, hd: 1.3, wallT: 0.25,      // 井道内半宽/半深、井壁厚
    doorW: 1.1, cabinHW: 0.95, cabinHD: 1.05, cabinH: 2.3,
    pit: 1.2,
  },
  /** 扶梯：沿斜面速度（米/秒）；站在上面的玩家被带着走 */
  escalator: { speed: 0.55, width: 1.1, rise: 3.8, run: 6.6, steps: 30 },

  /* ───────── 工具 ───────── */
  tools: {
    reach: 5.0, hammerDamage: 1250, hammerCooldown: 0.38, maxCharges: 16,
    chargeRadius: 3.6, chargeEnergy: 5200, delays: [0, 0.4, 0.8, 1.2, 2.0],
    holdToDetonate: 0.7, requireSafeDistance: false, safeMargin: 7,
  },

  /* ───────── 玩家 / 相机 ───────── */
  player: { eye: 1.65, radius: 0.32, walk: 3.4, sprint: 5.8, accel: 16, step: 0.45, evacSeconds: 1.4 },
  camera: { fovLandscape: 68, fovPortrait: 84, near: 0.08, far: 2200 },

  /* ───────── 输入 ───────── */
  input: { lookSensTouch: 0.0042, lookSensMouse: 0.0022, joyRadius: 58, joyDead: 0.1, joySprintAt: 0.92, touchLeftFrac: 0.45, pitchLimit: 1.45 },

  /* ───────── 视觉 ───────── */
  look: {
    exposure: 1.0, sunIntensity: 3.0, hemiIntensity: 0.55, envIntensity: 1.0,
    fogDensity: 0.0042, moodDecaySec: 9, shakeDecay: 3.2,
    dustWave: true,
  },

  perf: { window: 600, panelHz: 4 },
};

export type ArchName = keyof typeof CONFIG.archetypes;
