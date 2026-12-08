/**
 * world/buildings.ts — 可拆建筑的集合（取代已取消的"激活制"）
 * 所有 archetype 非空的地块在开局就建成"实景 + 求解器 + 刚体"，随时可拆；没有接任务/完成任务/休眠态/距离切换。
 * 对应的远景楼群实例被隐藏。其余地块仍然只是远景楼群里的一个实例（一次 draw call）。
 */
import { Building, type BuildingEnv } from '../building.js';
import type { CityPlan } from './cityplan.js';
import type { Scenery } from './scenery.js';

export class Buildings {
  private list: Building[] = [];
  private byId = new Map<string, Building>();

  constructor(private env: BuildingEnv, plan: CityPlan, private scenery: Scenery) {
    for (const l of plan.lots) if (l.archetype) this.add(l.id, l.x, l.z, l.archetype, l.name);
  }
  private add(id: string, x: number, z: number, archetype: NonNullable<import('./cityplan.js').Lot['archetype']>, name: string): void {
    const b = new Building(this.env, { id, x, z, archetype, name });
    this.list.push(b); this.byId.set(id, b); this.scenery.setLotVisible(id, false);
  }
  all(): Building[] { return this.list; }
  get(id: string): Building | undefined { return this.byId.get(id); }
  /** 重置一栋：丢掉当前状态，按原样重建 */
  reset(id: string): Building | null {
    const old = this.byId.get(id); if (!old) return null;
    const { x, z, archetype, name } = old.lot; old.dispose();
    this.list = this.list.filter(b => b !== old); this.byId.delete(id);
    this.add(id, x, z, archetype, name);
    return this.byId.get(id)!;
  }
  dispose(): void { for (const b of this.list) b.dispose(); this.list = []; this.byId.clear(); }
}
