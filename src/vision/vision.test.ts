import { describe, expect, it } from 'vitest';
import { fieldCenter, polarToBoard, scoreAt } from '../board/geometry.ts';
import { HANDLE_POINTS, refineHomography } from './calibration.ts';
import { fitHomography, invert, project, viewAngleDeg, type Homography } from './homography.ts';
import { random, randomDart, Scene, type CameraSetup, type DartPose } from './testing/render.ts';
import { CAMERAS, Rig } from './testing/rig.ts';

const cam = CAMERAS['from the right, 45°'] as CameraSetup;

describe('homography', () => {
  it('recovers a camera from four points and inverts', () => {
    const { homography } = new Scene({ ...cam, width: 64, height: 64 });
    const h = fitHomography(HANDLE_POINTS, HANDLE_POINTS.map((p) => project(homography, p.x, p.y)));
    expect(h).not.toBeNull();
    const p = project(h as Homography, 40, -77);
    const back = project(invert(h as Homography), p.x, p.y);
    expect(back.x).toBeCloseTo(40, 5);
    expect(back.y).toBeCloseTo(-77, 5);
  });

  it('knows how far from the front the camera is', () => {
    const at = (position: CameraSetup['position']) => viewAngleDeg(new Scene({ ...cam, width: 64, height: 64, position }).homography);
    expect(at([0, 10, 1500])).toBeLessThan(5);
    expect(at([1000, 0, 1000])).toBeGreaterThan(40);
    expect(at([1000, 0, 1000])).toBeLessThan(50);
  });

  it('rejects mirrored and crossed corners', () => {
    const q = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const ring = HANDLE_POINTS.slice(0, 4);
    expect(fitHomography(ring, q)).not.toBeNull();
    expect(fitHomography(ring, q.toReversed())).toBeNull();
    expect(fitHomography(ring, [q[0], q[2], q[1], q[3]] as typeof q)).toBeNull();
  });
});

describe('calibration', () => {
  const boards = Object.entries(CAMERAS).flatMap(([name, c]) => [
    [name, c] as const,
    [`${name}, electronic board`, { ...c, grey: true }] as const,
  ]);
  it.each(boards)('pulls a rough alignment onto the board: %s', (_, setup) => {
    const scene = new Scene(setup);
    const rnd = random(5);
    const rough = fitHomography(
      HANDLE_POINTS,
      HANDLE_POINTS.map((p) => project(scene.homography, p.x + (rnd() - 0.5) * 12, p.y + (rnd() - 0.5) * 12)),
    ) as Homography;
    const refined = refineHomography(scene.render([]), rough, 'grey' in setup ? 'electronic' : 'steel');
    expect(refined).not.toBeNull();
    const back = invert(refined?.h as Homography);
    for (let deg = 0; deg < 360; deg += 30) {
      const p = polarToBoard(150, deg);
      const image = project(scene.homography, p.x, p.y);
      const found = project(back, image.x, image.y);
      expect(Math.hypot(found.x - p.x, found.y - p.y)).toBeLessThan(0.8);
    }
  });

  it('does not claim a board where there is none', () => {
    const scene = new Scene(cam);
    const blank = { data: new Uint8ClampedArray(1280 * 720 * 4).fill(90), width: 1280, height: 720 };
    expect(refineHomography(blank, scene.homography, 'steel')).toBeNull();
    expect(refineHomography(blank, scene.homography, 'electronic')).toBeNull();
  });
});

describe('detector', () => {
  it('stays quiet while nothing happens and while the light changes', () => {
    const rig = new Rig(cam);
    expect(rig.show([], {}, 20)).toEqual({ events: [], status: 'ready' });
    expect(rig.show([], { gain: 0.8 }, 8).events).toEqual([]);
    expect(rig.show([], { gain: 1.1 }, 8).events).toEqual([]);
  });

  it('reports three darts once each, then the takeout', { timeout: 20_000 }, () => {
    const rig = new Rig(cam);
    const rnd = random(3);
    const spots = [fieldCenter(20, 'treble'), fieldCenter(5, 'outerSingle'), fieldCenter(3, 'double')];
    const darts: DartPose[] = [];
    for (const s of spots) {
      darts.push(randomDart(s.x, s.y, rnd));
      const { events } = rig.show(darts, {}, 20);
      expect(events).toHaveLength(1);
      const [e] = events;
      expect(e?.type === 'dart' && scoreAt(e.xMm, e.yMm)).toEqual(scoreAt(s.x, s.y));
    }
    expect(rig.show(darts, { arm: true }).events).toEqual([]);
    expect(rig.show(darts.slice(1)).events).toEqual([]);
    expect(rig.show([]).events).toEqual([{ type: 'takeout' }]);
  });

  it.each([false, true])('does not count a dart again that the next one knocks (electronic: %s)', (grey) => {
    const rig = new Rig({ ...cam, grey, position: [540, -260, 1040] });
    const rnd = random(12);
    const first = { ...randomDart(0, 70, rnd), flight: [200, 40, 40] } as const;
    const second = { ...randomDart(8, 42, rnd), flight: [220, 220, 220] } as const;
    expect(rig.show([first]).events).toHaveLength(1);
    // It strikes, and both flights swing for a moment.
    const swing = (d: DartPose, x: number, y: number) => ({ ...d, leanX: d.leanX + x, leanY: d.leanY + y });
    const { events } = rig.show([swing(first, 14, -12), swing(second, -20, 0)], {}, 1);
    events.push(...rig.show([swing(first, 9, -8), second], {}, 12).events);
    expect(events).toHaveLength(1);
    const [e] = events;
    expect(e?.type === 'dart' && Math.hypot(e.xMm - 8, e.yMm - 42)).toBeLessThan(7);
  });

  it('counts both when the second dart comes before the first is confirmed', () => {
    const rig = new Rig(cam);
    const rnd = random(8);
    const [a, b] = [fieldCenter(20, 'outerSingle'), fieldCenter(3, 'innerSingle')].map((s) => randomDart(s.x, s.y, rnd));
    if (!a || !b) throw new Error('two darts');
    // Moving, still, still, and looked at once.
    const events = rig.show([a], {}, 5).events;
    events.push(...rig.show([a, b], {}, 14).events);
    expect(events.map((e) => e.type === 'dart' && scoreAt(e.xMm, e.yMm).score)).toEqual([20, 3]);
  });

  it('does not take a dart that falls out for a takeout', () => {
    const rig = new Rig(cam);
    const s = fieldCenter(20, 'outerSingle');
    const dart = randomDart(s.x, s.y, random(4));
    expect(rig.show([dart]).events).toHaveLength(1);
    expect(rig.show([]).events).toEqual([]);
    expect(rig.show([dart]).events).toHaveLength(1);
    rig.show([dart], { arm: true });
    expect(rig.show([]).events).toEqual([{ type: 'takeout' }]);
  });

  it('is not confused by a dart it can hardly see', () => {
    const rig = new Rig({ ...cam, grey: true, position: [540, -260, 1040] });
    const black = { ...randomDart(-60, -120, random(2)), flight: [25, 25, 28], body: [40, 40, 42] } as const;
    rig.show([black]);
    rig.show([]);
    const s = fieldCenter(6, 'outerSingle');
    expect(rig.show([randomDart(s.x, s.y, random(5))]).events).toHaveLength(1);
    rig.show([], { arm: true });
    expect(rig.show([]).events).toEqual([{ type: 'takeout' }]);
  });

  it('does not count an arm in front of the board', () => {
    const rig = new Rig(cam);
    expect(rig.show([], { arm: true }, 10)).toEqual({ events: [], status: 'blocked' });
    expect(rig.show([])).toEqual({ events: [], status: 'ready' });
  });

  it('finds the board again after the phone was nudged', () => {
    const rig = new Rig(cam);
    const nudged = new Scene({ ...cam, position: [856, -96, 846], focal: 1156 });
    const spot = fieldCenter(8, 'treble');
    let t = 10_000;
    const show = (darts: DartPose[]) =>
      Array.from({ length: 8 }, (_, i) => rig.detector.process(nudged.render(darts, { seed: i }), (t += 125)).events).flat();
    expect(show([])).toEqual([]);
    const [e] = show([randomDart(spot.x, spot.y, random(9))]);
    expect(e?.type === 'dart' && scoreAt(e.xMm, e.yMm).score).toBe(24);
  });
});
