import { expect, it } from 'vitest';
import { toStandard } from '../board/electronic.ts';
import { polarToBoard, scoreAt } from '../board/geometry.ts';
import { random, randomDart, type CameraSetup, type DartPose } from '../vision/testing/render.ts';
import { Rig } from '../vision/testing/rig.ts';
import { Fusion, type FusionEvent } from './fusion.ts';

const TURNS = import.meta.env.VITE_VISION_DARTS ? 20 : 4;

const view = (x: number, y: number): CameraSetup => ({ width: 1280, height: 720, focal: 1150, position: [x, y, 1040], grey: true });

it('two phones at an electronic board count each of three darts once', { timeout: 300_000 }, () => {
  const rigs = [new Rig(view(600, -260)), new Rig(view(-600, -260))];
  const rnd = random(5);
  let right = 0;
  for (let turn = 0; turn < TURNS; turn++) {
    const fusion = new Fusion();
    for (const i of rigs.keys()) fusion.setCamera(`cam${i}`, true);
    const darts: DartPose[] = [];
    const seen: FusionEvent[] = [];
    for (let k = 0; k < 3; k++) {
      const spot = polarToBoard(Math.sqrt(rnd()) * 165, rnd() * 360);
      darts.push(randomDart(spot.x, spot.y, rnd));
      const now = k * 6000;
      // The second phone is always a bit later.
      const events = rigs.flatMap((rig, i) =>
        rig.show(darts).events.flatMap((e) => fusion.report(`cam${i}`, e, now + i * 700)));
      events.push(...fusion.tick(now + 5000));
      seen.push(...events);
      const [e] = events;
      const truth = toStandard('electronic', spot.x, spot.y);
      if (e?.type === 'dart' && scoreAt(e.xMm, e.yMm).score === scoreAt(truth.x, truth.y).score) right++;
    }
    expect(seen.length).toBeLessThanOrEqual(3);
    for (const rig of rigs) {
      rig.show(darts, { arm: true });
      rig.show([]);
    }
  }
  if (import.meta.env.VITE_VISION_DARTS) console.log(`two phones, electronic: ${TURNS * 3} darts, right score ${((100 * right) / (TURNS * 3)).toFixed(1)} %`);
  expect(right / (TURNS * 3)).toBeGreaterThanOrEqual(0.8);
});
