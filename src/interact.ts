/**
 * interact.ts — 电梯情境交互：只有一个上下文按钮，手机点按 / 桌面按 E。
 * 只处理电梯层门呼梯与开门；选层在进入轿厢后由 ui.ts 的独立面板处理。
 * 不包含接任务、完成任务或任何激活制入口：实景楼默认可拆。
 */
import * as THREE from 'three';
import type { IslandWorld } from './world/world.js';
import type { Player } from './player.js';

export interface Interaction { id: string; label: string; run(): void }

export interface InteractCtx {
  world: IslandWorld; player: Player; aim: THREE.Vector3; eye: THREE.Vector3;
  toast(msg: string): void;
}

export function findInteraction(c: InteractCtx): Interaction | null {
  const { world, player: p } = c;
  const b = world.buildingAt(p.x, p.z, 4);
  if (!b || b.isRiding) return null;

  const f = b.nearHallPanel(p.x, p.y, p.z);
  if (f < 0) return null;
  const pp = b.panelPos;
  const to = new THREE.Vector3(pp.x - c.eye.x, b.layout.elevator.floorY[f] + 1.2 - c.eye.y, pp.z - c.eye.z).normalize();
  if (to.dot(c.aim) <= 0.55) return null;

  const el = b.elevator;
  if (el.status !== 'ok') {
    return { id: 'hall', label: '电梯故障', run: () => c.toast(el.status === 'jammed' ? '电梯卡住了（井壁受损）' : '电梯已损毁') };
  }
  const here = el.levelFloor() === f;
  return {
    id: 'hall',
    label: here ? (el.doorState === 'open' ? '电梯已开门' : '开门') : '呼叫电梯',
    run: () => { el.pressHall(f); if (!here) c.toast(`电梯 ${el.displayFloor() + 1}F → ${f + 1}F，请稍候`); },
  };
}
