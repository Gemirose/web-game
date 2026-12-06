/**
 * world/activation.ts — "激活制"：谁跑完整结构求解，谁只是实景
 *
 *   proxy   远景楼群里的一个实例（一次 draw call 画全城）                       —— 距离 > dormantOut
 *   dormant 休眠的实景建筑：真实外观+室内+电梯逻辑，没有求解器/刚体            —— 距离 < dormantIn（每帧最多切换一栋，避免卡顿）
 *   active  激活：挂求解器 + 刚体桥接（共享物理世界）；全世界同时最多 maxActive 栋 —— 玩家"接任务"
 *   ruin    废墟：固化最终位姿，拆掉求解器与物理，永久留在原地                  —— 玩家"完成任务"
 * 只有 archetype 非空的地块参与这套状态机；其余地块永远是 proxy。
 * 扩展到几十栋可激活楼时：这里的距离 LOD 不用改，dormant 的创建成本（~1000 节点的 InstancedMesh）按需分帧即可。
 */
import { CONFIG } from '../config.js';
import { Building, type BuildingEnv } from '../building.js';
import type { CityPlan, Lot } from './cityplan.js';
import type { Scenery } from './scenery.js';

export type LotState = 'proxy' | 'dormant' | 'active' | 'ruin';

export class Activation {
  readonly buildings = new Map<string, Building>();
  readonly states = new Map<string, LotState>();
  activeId: string | null = null;
  private lots: Lot[];

  constructor(private env: BuildingEnv, plan: CityPlan, private scenery: Scenery) {
    this.lots = plan.lots.filter(l => l.archetype);
    for (const l of this.lots) this.states.set(l.id, 'proxy');
  }

  /** 每帧：按距离在 proxy ↔ dormant 之间切换（每帧最多一栋） */
  update(px: number, pz: number, force = false): void {
    const L = CONFIG.world.lod;
    for (const l of this.lots) {
      const st = this.states.get(l.id)!, d = Math.hypot(l.x - px, l.z - pz);
      if (st === 'proxy' && d < L.dormantIn) { this.makeDormant(l); if (!force) return; }
      else if (st === 'dormant' && d > L.dormantOut) { this.makeProxy(l); if (!force) return; }
    }
  }
  private makeDormant(l: Lot): void {
    const b = new Building(this.env, { id: l.id, x: l.x, z: l.z, archetype: l.archetype!, name: l.name });
    this.buildings.set(l.id, b); b.activate(); this.states.set(l.id, 'active'); this.activeId = l.id; this.scenery.setLotVisible(l.id, false); // 无激活制：实景楼默认可拆
  }
  private makeProxy(l: Lot): void {
    this.buildings.get(l.id)?.dispose(); this.buildings.delete(l.id);
    this.states.set(l.id, 'proxy'); this.scenery.setLotVisible(l.id, true);
  }

  /** 离玩家最近、可接任务的休眠建筑（range 为到楼体投影边缘的距离） */
  nearestOffer(px: number, pz: number, range = CONFIG.world.lod.interactRange): Building | null {
    let best: Building | null = null, bd = range;
    for (const [id, b] of this.buildings) {
      if (this.states.get(id) !== 'dormant') continue;
      const f = b.layout.footprint, dx = Math.max(f.minX - px, 0, px - f.maxX), dz = Math.max(f.minZ - pz, 0, pz - f.maxZ), d = Math.hypot(dx, dz);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  /** 接任务：休眠 → 激活。已有激活中的楼则拒绝 */
  activate(id: string): 'ok' | 'busy' | 'missing' {
    const b = this.buildings.get(id);
    if (!b || this.states.get(id) !== 'dormant') return 'missing';
    const act = [...this.states.values()].filter(s => s === 'active').length;
    if (act >= CONFIG.world.lod.maxActive) return 'busy';
    b.activate(); this.states.set(id, 'active'); this.activeId = id;
    return 'ok';
  }
  /** 完成任务：激活 → 废墟 */
  finishActive(): boolean {
    if (!this.activeId) return false;
    const b = this.buildings.get(this.activeId)!;
    b.finish(); this.states.set(this.activeId, 'ruin'); this.activeId = null;
    return true;
  }
  /** 重置地块：丢掉当前状态（含废墟），重新生成一栋全新的休眠建筑 */
  reset(id: string): void {
    const l = this.lots.find(x => x.id === id); if (!l) return;
    this.buildings.get(id)?.dispose(); this.buildings.delete(id);
    if (this.activeId === id) this.activeId = null;
    this.makeDormant(l);
  }

  nearest(px: number, pz: number): Building | null {
    let best: Building | null = null, bd = 1e9;
    for (const b of this.buildings.values()) { const f = b.layout.footprint, dx = Math.max(f.minX - px, 0, px - f.maxX), dz = Math.max(f.minZ - pz, 0, pz - f.maxZ), d = Math.hypot(dx, dz); if (d < bd) { bd = d; best = b; } }
    return best;
  }
  active(): Building | null { return this.activeId ? this.buildings.get(this.activeId) ?? null : null; }
  all(): Building[] { return [...this.buildings.values()]; }
  lotOf(id: string): Lot | undefined { return this.lots.find(l => l.id === id); }
  dispose(): void { for (const b of this.buildings.values()) b.dispose(); this.buildings.clear(); }
}
