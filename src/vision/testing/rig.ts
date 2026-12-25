// Helpers for the vision tests. Not part of the app bundle.

import { expect, it } from 'vitest';
import { toStandard } from '../../board/electronic.ts';
import { polarToBoard, scoreAt } from '../../board/geometry.ts';
import { Detector, type DetectorEvent } from '../detector.ts';
import { random, randomDart, Scene, type CameraSetup, type DartPose, type FrameOptions } from './render.ts';

export type Setup = CameraSetup;

export const CAMERAS: Record<string, CameraSetup> = {
  'from the right, 45°': { width: 1280, height: 720, focal: 1150, position: [850, -100, 850] },
  'from the left, below': { width: 1280, height: 720, focal: 1150, position: [-700, -550, 850] },
  'electronic board, 30°': { width: 1280, height: 720, focal: 1150, position: [540, -260, 1040], grey: true },
  'from below, upright phone': { width: 1080, height: 1920, focal: 1500, position: [100, -900, 800] },
};

/** Feeds frames as a camera would and collects what the detector reports. */
export class Rig {
  readonly scene: Scene;
  readonly detector: Detector;
  private t = 0;
  private seed = 1;

  constructor(cam: CameraSetup) {
    this.scene = new Scene(cam);
    this.detector = new Detector(this.scene.homography, cam.grey ? 'electronic' : 'steel');
    this.show([]);
  }

  show(darts: DartPose[], options: FrameOptions = {}, frames = 7) {
    const events: DetectorEvent[] = [];
    let status = 'moving';
    // Two noise patterns are enough: only the change from frame to frame matters.
    const pair = [0, 1].map(() => this.scene.render(darts, { ...options, seed: this.seed++ }));
    for (let i = 0; i < frames; i++) {
      const frame = pair[i % 2];
      if (!frame) continue;
      const result = this.detector.process(frame, (this.t += 125));
      events.push(...result.events);
      status = result.status;
    }
    return { events, status };
  }
}

// `pnpm test:vision` runs this with more darts and prints the numbers.
const asked = import.meta.env.VITE_VISION_DARTS as string | undefined;

/** Throws random darts at an empty board. One test file per camera, so they run in parallel. */
export function testAccuracy(name: string, setup: CameraSetup): void {
  // Scores vary more on an electronic board: with a dozen darts the share right would be luck.
  const DARTS = Number(asked ?? (setup.grey ? 40 : 12));
  it(`accuracy on synthetic frames, ${name}`, { timeout: 300_000 }, () => {
    const rig = new Rig(setup);
    const rnd = random(42);
    const errors: number[] = [];
    let right = 0;
    let missed = 0;
    let phantoms = 0;
    for (let i = 0; i < DARTS; i++) {
      const spot = polarToBoard(Math.sqrt(rnd()) * 175, rnd() * 360);
      const truth = toStandard(setup.grey ? 'electronic' : 'steel', spot.x, spot.y);
      const [e, ...more] = rig.show([randomDart(spot.x, spot.y, rnd)]).events;
      phantoms += more.length;
      if (e?.type === 'dart') {
        errors.push(Math.hypot(e.xMm - truth.x, e.yMm - truth.y));
        if (scoreAt(e.xMm, e.yMm).score === scoreAt(truth.x, truth.y).score) right++;
      } else missed++;
      rig.show([]);
    }
    errors.sort((a, b) => a - b);
    const mean = errors.reduce((s, e) => s + e, 0) / errors.length;
    if (import.meta.env.VITE_VISION_DARTS) {
      console.log(
        `${name}: ${DARTS} darts, right score ${((100 * right) / DARTS).toFixed(1)} %, not seen ${missed}, counted twice ${phantoms}, ` +
          `mean error ${mean.toFixed(2)} mm, 95 % within ${(errors[Math.floor(errors.length * 0.95)] ?? 0).toFixed(2)} mm`,
      );
    }
    expect(phantoms).toBeLessThanOrEqual(DARTS * 0.02);
    expect(missed).toBeLessThanOrEqual(DARTS * 0.05);
    // The black tip of a soft-tip dart is only estimated where it can't be seen.
    expect(errors[errors.length >> 1]).toBeLessThan(setup.grey ? 4 : 1.5);
    // One dart whose grey point lies along a grey wire can be 20 mm off; too few darts to average that out.
    // On an electronic board the plastic between the fields is as dark as many darts.
    if (DARTS >= 50) expect(mean).toBeLessThan(setup.grey ? 6 : 2);
    // For the same reason one camera alone is a bit worse on an electronic board.
    expect(right / DARTS).toBeGreaterThanOrEqual((DARTS >= 50 ? 0.85 : 0.75) - (setup.grey ? 0.05 : 0));
  });
}
