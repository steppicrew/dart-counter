import { expect, it } from 'vitest';
import { polarToBoard, scoreAt } from '../board/geometry.ts';
import type { Tip } from '../vision/detector.ts';
import { random, randomDart, type CameraSetup } from '../vision/testing/render.ts';
import { Rig } from '../vision/testing/rig.ts';
import { combine } from './combine.ts';

const DARTS = import.meta.env.VITE_VISION_DARTS ? 60 : 8;

const view = (x: number, y: number): CameraSetup => ({ width: 1280, height: 720, focal: 1150, position: [x, y, 850] });

it('more cameras score better on synthetic frames', { timeout: 300_000 }, () => {
  // Right, left and below: about 120° apart.
  const rigs = [view(800, 250), view(-800, 250), view(50, -850)].map((c) => new Rig(c));
  const rnd = random(77);
  const sets = [[0], [0, 1], [0, 2], [0, 1, 2]].map((cams) => ({ cams, right: 0, wrongUnflagged: 0, unsure: 0, sum: 0 }));
  for (let i = 0; i < DARTS; i++) {
    const spot = polarToBoard(Math.sqrt(rnd()) * 175, rnd() * 360);
    const dart = randomDart(spot.x, spot.y, rnd);
    const tips = rigs.map((rig) => rig.show([dart], {}, 5).events.find((e) => e.type === 'dart'));
    for (const rig of rigs) rig.show([]);
    for (const set of sets) {
      const seen = set.cams.map((c) => tips[c]).filter((t): t is { type: 'dart' } & Tip => t !== undefined);
      if (seen.length === 0) continue;
      const p = combine(seen);
      const right = scoreAt(p.xMm, p.yMm).score === scoreAt(spot.x, spot.y).score;
      if (right) set.right++;
      else if (!p.unsure) set.wrongUnflagged++;
      if (p.unsure) set.unsure++;
      set.sum += Math.hypot(p.xMm - spot.x, p.yMm - spot.y);
    }
  }
  if (import.meta.env.VITE_VISION_DARTS) {
    for (const s of sets) {
      console.log(
        `cameras ${s.cams.join('+')}: ${DARTS} darts, right score ${((100 * s.right) / DARTS).toFixed(1)} %, ` +
          `mean error ${(s.sum / DARTS).toFixed(2)} mm, flagged ${s.unsure}, wrong without a flag ${s.wrongUnflagged}`,
      );
    }
  }
  const three = sets[3];
  expect((three?.right ?? 0) / DARTS).toBeGreaterThanOrEqual(DARTS >= 50 ? 0.93 : 0.85);
});
