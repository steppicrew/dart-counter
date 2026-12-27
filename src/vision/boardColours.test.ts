import { expect, it } from 'vitest';
import { scoreAt } from '../board/geometry.ts';
import type { DartPose } from './testing/render.ts';
import { CAMERAS, Rig } from './testing/rig.ts';

const camera = CAMERAS['from the right, 45°'];
const dart = (x: number, y: number): DartPose => ({ x, y, leanX: 5, leanY: 20, body: [150, 150, 155], flight: [200, 40, 40], roll: 0.3 });
const score = (rig: Rig, ...darts: DartPose[]) =>
  rig.show(darts).events.map((e) => (e.type === 'dart' ? scoreAt(e.xMm, e.yMm).score : e.type));

it('scores a double by the wire of this board, not by the rules', { timeout: 60_000 }, () => {
  if (!camera) throw new Error('no camera');
  // This board's double ends at about 171.3 mm, and in the rules at 170.
  const spot = dart(-170.6, -0.5);
  expect(score(new Rig({ ...camera, bold: true }), spot)).toEqual([22]);
  expect(score(new Rig(camera), dart(-172.5, -0.5))).toEqual([0]);
});

it('does not count darts that were in the board from the start when they are pulled out', { timeout: 60_000 }, () => {
  if (!camera) throw new Error('no camera');
  const rig = new Rig(camera);
  rig.detector.reset();
  const [first, second] = [dart(-40, 130), dart(50, -80)];
  rig.show([first, second]);
  expect(score(rig, first)).toEqual([]);
  expect(score(rig)).toEqual([]);
  // Where they were, a new one counts.
  expect(score(rig, second)).toEqual([2]);
});
