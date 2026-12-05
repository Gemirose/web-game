/**
 * config.ts — 全部可调参数集中在这里。改完 `npm run build` 即可。
 * 单位：米 / 千克 / 牛顿 / 秒。
 */
export type TierName = 'high' | 'mid' | 'low';

export interface TierCfg {
  label: string;
  dprMax: number;          // 设备像素比上限（手机最大的性能杠杆）
  antialias: boolean;      // 只在启动时生效（改它需要重建 WebGL 上下文）
  shadows: boolean;
  shadowMap: number;       // 阴影贴图边长
  dust: number;            // 扬尘粒子容量
  bits: number;            // 碎块粒子容量
  activeBodies: number;    // 活跃刚体上限（传给 RigidBridge）
  maxSubSteps: number;     // 单帧最多补几个物理步，超过就让模拟变慢而不是卡死
  playerLight: boolean;    // 玩家身上的冷色补光（楼内太暗时用）
  skyline: boolean;        // 远景街区方块
}

export const CONFIG = {
  /* ───────── 画质分档 ───────── */
  tiers: {
    high: { label: '高', dprMax: 2.0, antialias: true,  shadows: true,  shadowMap: 2048, dust: 2400, bits: 420, activeBodies: 400, maxSubSteps: 4, playerLight: true,  skyline: true  },
    mid:  { label: '中', dprMax: 1.5, antialias: false, shadows: true,  shadowMap: 1024, dust: 1300, bits: 220, activeBodies: 280, maxSubSteps: 3, playerLight: true,  skyline: true  },
    low:  { label: '低', dprMax: 1.0, antialias: false, shadows: false, shadowMap: 0,    dust: 600,  bits: 90,  activeBodies: 160, maxSubSteps: 2, playerLight: false, skyline: false },
  } as Record<TierName, TierCfg>,

  quality: {
    initial: 'auto' as 'auto' | TierName,
    desktopDefault: 'high' as TierName,
    mobileDefault: 'mid' as TierName,
    lowEndDefault: 'low' as TierName,    // 手机且 deviceMemory<=2 或 CPU 核数<=4
    /** 自动降档：滑动窗口内平均 FPS 低于阈值，连续 strikes 次 → 降一档（只降不升；坍塌测量期间不动） */
    autoDown: true,
    downFps: 38,
    windowSec: 2,
    strikes: 2,
    graceSec: 5,                         // 开局/切档后多久内不评估（着色器编译会卡）
  },

  /* ───────── 模拟 ───────── */
  sim: {
    dt: 1 / 60,
    gravity: -9.81,
    solverIterations: 8,                 // Rapier numSolverIterations；越大越稳越贵
    settleSeconds: 1.0,                  // 全部睡眠后再等多久才算"坍塌结束"
    collapseTimeout: 45,
  },

  /* ───────── 求解器（structure-solver.ts） ───────── */
  solver: {
    designSF: 2.2,                       // 设计安全系数：越小楼越脆
    rStable: 0.8,                        // makeConfig 默认的 rStable 在 SF<3 时 >1，必须显式给
    uWarn: 0.7,
    uCreep: 0.9,
    crushHold: 0.35,
  },

  /* ───────── 桥接层（rigid-bridge.ts）；activeBodies 由画质档覆盖 ───────── */
  bridge: {
    crushDrop: 0.25,
    omegaBase: 0.05, omegaK: 4, omegaMax: 0.4,
    cell: 6,
    toughK: [6, 4, 2.5] as [number, number, number],
    eventThreshK: 1.5,
    impactK: 0.002, impactMinForce: 2e5,
    scatter: 2.5,
  },

  /* ───────── 建筑（layout.ts） ───────── */
  building: {
    stories: 8, nx: 5, nz: 4, bay: 6, storyH: 3.6,
    slabT: 0.3, colSize: 0.7, wallT: 0.3, sillH: 1.0, headerH: 0.9,
    doorBays: [1, 2],                    // 正面（+z）底层留门的开间序号
    density: { concrete: 2500, wall: 1800 },
    hp: { column: 3000, slab: 6000, wall: 450 },
    preDamagedLines: [0],                // 底层这些柱列（x 方向序号）开局就被侵蚀 → 最近的"弱点"
    preDamagedHp: 0.4,
  },

  /* ───────── 工具 ───────── */
  tools: {
    reach: 5.0,
    hammerDamage: 1250,
    hammerCooldown: 0.38,
    maxCharges: 16,
    chargeRadius: 3.6,
    chargeEnergy: 5200,
    delays: [0, 0.4, 0.8, 1.2, 2.0],     // 差速起爆可选延时（秒）
    holdToDetonate: 0.7,                 // 长按多久才引爆（防误触）
    requireSafeDistance: true,
    safeMargin: 7,                       // 离楼体投影多远算安全
  },

  /* ───────── 玩家 / 相机 ───────── */
  player: { eye: 1.65, radius: 0.32, walk: 3.4, sprint: 5.6, accel: 16, bounds: 62, spawnZ: 24 },
  camera: { fovLandscape: 68, fovPortrait: 84, near: 0.06, far: 520 },

  /* ───────── 输入 ───────── */
  input: {
    lookSensTouch: 0.0042,               // 弧度 / 像素
    lookSensMouse: 0.0022,
    joyRadius: 58,                       // 虚拟摇杆最大位移(px)
    joyDead: 0.1,
    joySprintAt: 0.92,                   // 推到这个比例以上自动奔跑
    touchLeftFrac: 0.45,                 // 屏幕左侧多大比例归摇杆
    pitchLimit: 1.45,
  },

  /* ───────── 视觉 ───────── */
  look: {
    exposure: 1.0,
    sunIntensity: 3.0,
    hemiIntensity: 0.85,
    fogDensity: 0.0105,
    moodDecaySec: 9,                     // 爆破后"暖金浑浊"褪回冷净的时间
    shakeDecay: 3.2,
  },

  /* ───────── 性能面板 ───────── */
  perf: { window: 600, panelHz: 4 },
};
