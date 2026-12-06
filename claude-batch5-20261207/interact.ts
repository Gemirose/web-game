/**
 * interact.ts — 情境交互：屏幕上只有一个"交互键"（手机大按钮 / 桌面 E），它的文字随所处情境变化。
 *   优先级：呼梯按钮 > 完成任务 > 接任务。每 ~0.12s 检测一次，不逐帧。
 *   乘电梯时的选层面板是独立的 DOM（ui.ts），不走这里。
 */
import * as THREE from 'three';
import type { Building } from './building.js';
import type { IslandWorld } from './world/world.js';
import type { Player } from './player.js';

export interface Interaction { id: string; label: string; run(): void }

export interface InteractCtx {
  world: IslandWorld; player: Player; aim: THREE.Vector3; eye: THREE.Vector3;
  canFinish: boolean;
  onActivate(b: Building): void;
  onFinish(): void;
  toast(msg: string): void;
}

export function findInteraction(c: InteractCtx): Interaction | null {
  const { world, player: p } = c;

  /* 1) 呼梯：在某层、离按钮 <2.4m、且大致朝向按钮 */
  const b = world.buildingAt(p.x, p.z, 4);
  if (b && !b.isRiding) {
    const f = b.nearHallPanel(p.x, p.y, p.z);
    if (f >= 0) {
      const pp = b.panelPos, to = new THREE.Vector3(pp.x - c.eye.x, b.layout.elevator.floorY[f] + 1.2 - c.eye.y, pp.z - c.eye.z).normalize();
      if (to.dot(c.aim) > 0.55) {
        const el = b.elevator;
        if (el.status !== 'ok') return { id: 'hall', label: '电梯故障', run: () => c.toast(el.status === 'jammed' ? '电梯卡住了（井壁受损）' : '电梯已损毁') };
        const here = el.levelFloor() === f;
        return { id: 'hall', label: here ? (el.doorState === 'open' ? '电梯已开门' : '开门') : '呼叫电梯', run: () => { el.pressHall(f); if (!here) c.toast(`电梯 ${el.displayFloor() + 1}F → ${f + 1}F，请稍候`); } };
      }
    }
  }

  /* 2) 完成任务（楼塌完且静止后） */
  const act = world.active();
  if (act && c.canFinish) return { id: 'finish', label: '完成任务 · 清理场地', run: () => c.onFinish() };

  /* 3) 接任务：走近休眠的可拆建筑，且当前没有激活中的 */
  if (!act) {
    const offer = world.activation.nearestOffer(p.x, p.z);
    if (offer) return { id: 'accept', label: `接任务 · 拆除${offer.lot.name}`, run: () => c.onActivate(offer) };
  }
  return null;
}
