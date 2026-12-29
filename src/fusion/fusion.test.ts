import { describe, expect, it } from 'vitest';
import type { DetectorEvent, Tip } from '../vision/detector.ts';
import { combine } from './combine.ts';
import { BUSY_WINDOW_MS, Fusion, LATE_MS, NO_MISS_MS, THROW_WINDOW_MS } from './fusion.ts';

/** What a camera at `deg` reports of a dart at (x, y), its tip off by `along` mm on the dart's line. */
function tip(x: number, y: number, deg: number, along = 0): Tip {
  const a = (deg * Math.PI) / 180;
  const [axisX, axisY] = [Math.cos(a), Math.sin(a)];
  return { xMm: x + axisX * along, yMm: y + axisY * along, axisX, axisY, confidence: 1 };
}
const dart = (t: Tip): DetectorEvent => ({ type: 'dart', ...t });
const TAKEOUT: DetectorEvent = { type: 'takeout' };
const ANGLES = [0, 90, 200, 300];

describe('combine', () => {
  it('uses a single camera as it is', () => {
    expect(combine([tip(30, 130, 0)])).toEqual({ xMm: expect.closeTo(30) as number, yMm: expect.closeTo(130) as number, unsure: false });
  });

  it('crosses the lines of two cameras', () => {
    const p = combine([tip(0, 130, 0, 6), tip(0, 130, 90, -5)]);
    expect(Math.hypot(p.xMm, p.yMm - 130)).toBeLessThan(0.7);
    expect(p.unsure).toBe(false);
  });

  it('flags two cameras that contradict each other', () => {
    expect(combine([tip(0, 130, 0), tip(60, 60, 90)]).unsure).toBe(true);
  });

  it('believes the clearer one of two that contradict each other, and never averages', () => {
    const clear = tip(0, 130, 0);
    const vague = { ...tip(60, 60, 90), confidence: 0.4 };
    for (const tips of [[clear, vague], [vague, clear]]) expect(combine(tips)).toEqual({ xMm: 0, yMm: 130, unsure: true });
  });

  it('finds the point in the board when one of two took the wrong end of the dart', () => {
    const p = combine([tip(10, 70, 40), tip(10, 70, 140, 110)]);
    expect(Math.hypot(p.xMm - 10, p.yMm - 70)).toBeLessThan(0.1);
  });

  it('finds it too when the other one is a little off itself, as in a game on 2026-12-29', () => {
    const p = combine([
      { xMm: 122, yMm: -91, axisX: 0.83, axisY: 0.56, confidence: 1 },
      { xMm: 45, yMm: -162, axisX: -0.56, axisY: 0.83, confidence: 1 },
    ]);
    expect(Math.hypot(p.xMm - 37, p.yMm + 149)).toBeLessThan(2);
    expect(p.unsure).toBe(true);
  });

  it.each([3, 4])('outvotes one mistaken camera of %i', (n) => {
    const tips = ANGLES.slice(0, n).map((deg) => tip(0, 130, deg));
    tips[1] = tip(50, 60, 90);
    const p = combine(tips);
    expect(Math.hypot(p.xMm, p.yMm - 130)).toBeLessThan(1);
    expect(p.unsure).toBe(false);
  });
});

describe('Fusion', () => {
  const setup = (n: number) => {
    const fusion = new Fusion();
    const ids = Array.from({ length: n }, (_, i) => `cam${i}`);
    for (const id of ids) fusion.setCamera(id, true);
    return { fusion, ids };
  };

  it.each([1, 2, 3, 4])('reports each dart and the takeout once with %i cameras', (n) => {
    const { fusion, ids } = setup(n);
    for (const [k, x] of [-40, 0, 40].entries()) {
      const events = ids.flatMap((id, i) => fusion.report(id, dart(tip(x, 130, ANGLES[i] ?? 0)), k * 3000 + i * 200));
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ type: 'dart', xMm: expect.closeTo(x) as number });
    }
    expect(ids.flatMap((id, i) => fusion.report(id, TAKEOUT, 10_000 + i * 200))).toEqual([TAKEOUT]);
    expect(fusion.tick(20_000)).toEqual([]);
  });

  it('does not wait for ever for a camera that missed the dart', () => {
    const { fusion } = setup(2);
    expect(fusion.report('cam0', dart(tip(0, 130, 0)), 0)).toEqual([]);
    expect(fusion.tick(THROW_WINDOW_MS - 1)).toEqual([]);
    expect(fusion.tick(THROW_WINDOW_MS)).toHaveLength(1);
    // The straggler doesn't make it a second dart.
    expect(fusion.report('cam1', dart(tip(3, 131, 90)), 4000)).toEqual([]);
    expect(fusion.tick(9000)).toEqual([]);
  });

  it('does not wait for a blocked or lost camera', () => {
    const { fusion } = setup(3);
    fusion.setCamera('cam1', false);
    fusion.removeCamera('cam2');
    expect(fusion.report('cam0', dart(tip(0, 130, 0)), 0)).toHaveLength(1);
  });

  it('counts one dart once when the second camera is late and places it elsewhere', () => {
    const { fusion } = setup(2);
    fusion.report('cam0', dart(tip(30, -110, 0)), 0);
    expect(fusion.tick(THROW_WINDOW_MS)).toHaveLength(1);
    expect(fusion.report('cam1', dart(tip(0, 130, 90)), LATE_MS - 500)).toEqual([]);
    expect(fusion.tick(20_000)).toEqual([]);
    // The next dart counts again.
    fusion.report('cam1', dart(tip(5, 125, 90)), 21_000);
    expect(fusion.report('cam0', dart(tip(5, 125, 0)), 21_100)).toHaveLength(1);
  });

  it('waits longer for a camera that still sees something move', () => {
    const { fusion } = setup(2);
    fusion.setCamera('cam1', true, true);
    fusion.report('cam0', dart(tip(0, 130, 0)), 0);
    expect(fusion.tick(BUSY_WINDOW_MS - 1)).toEqual([]);
    expect(fusion.tick(BUSY_WINDOW_MS)).toHaveLength(1);
  });

  it('counts the darts that only one of two cameras sees, whichever it is', () => {
    const { fusion } = setup(2);
    const events = ['cam0', 'cam1', 'cam0'].flatMap((id, k) => [
      ...fusion.report(id, dart(tip(k * 40, 100, 0)), k * 6000),
      ...fusion.tick(k * 6000 + THROW_WINDOW_MS),
    ]);
    expect(events.map((e) => e.type === 'dart' && Math.round(e.xMm))).toEqual([0, 40, 80]);
  });

  it('drops a second dart in the same picture that the other camera does not see', () => {
    const { fusion } = setup(2);
    fusion.report('cam0', dart(tip(5, 40, 0)), 0);
    fusion.report('cam0', dart(tip(61, 154, 0)), 1);
    expect(fusion.report('cam1', dart(tip(5, 40, 90)), 200)).toHaveLength(1);
    expect(fusion.tick(9000)).toEqual([]);
    // The same when the one that is wrong is second.
    fusion.report('cam1', dart(tip(5, 80, 90)), 20_000);
    expect(fusion.report('cam0', dart(tip(5, 80, 0)), 20_700)).toHaveLength(1);
    fusion.report('cam0', dart(tip(61, 154, 0)), 20_701);
    expect(fusion.tick(29_000)).toEqual([]);
    // Alone, there is nobody to contradict it.
    const alone = setup(1).fusion;
    expect([...alone.report('cam0', dart(tip(5, 40, 0)), 0), ...alone.report('cam0', dart(tip(61, 154, 0)), 1)]).toHaveLength(2);
  });

  it('counts one dart once when a camera reports it twice in one picture', () => {
    const { fusion } = setup(2);
    fusion.report('cam0', dart(tip(-2, 37, 0)), 0);
    fusion.report('cam0', dart(tip(-2, 38, 0)), 1);
    expect(fusion.report('cam1', dart(tip(-3, 37, 90)), 400)).toHaveLength(1);
    expect(fusion.tick(2900)).toEqual([]);
    // Nor does the next dart belong to the second report.
    fusion.report('cam1', dart(tip(27, 59, 90)), 3000);
    expect(fusion.report('cam0', dart(tip(27, 59, 0)), 3100)).toMatchObject([{ xMm: expect.closeTo(27) as number }]);
  });

  it.each([0, 1])('combines both cameras for the dart after one that only the first saw, camera %i first', (first) => {
    const { fusion } = setup(2);
    fusion.report('cam0', dart(tip(138, -182, 0)), 0);
    expect(fusion.tick(THROW_WINDOW_MS)).toHaveLength(1);
    const next = [dart(tip(117, -102, 0, 8)), dart(tip(117, -102, 90, 8))];
    const events = [first, 1 - first].flatMap((i, k) => fusion.report(`cam${i}`, next[i] ?? TAKEOUT, 3000 + k * 400));
    events.push(...fusion.tick(9000));
    expect(events).toHaveLength(1);
    // Alone, each of them is 8 mm off.
    expect(events[0]).toMatchObject({ xMm: expect.closeTo(117, 0) as number, yMm: expect.closeTo(-102, 0) as number });
  });

  it('keeps two darts next to each other apart', () => {
    const { fusion } = setup(2);
    fusion.report('cam0', dart(tip(0, 103, 0)), 0);
    expect(fusion.report('cam1', dart(tip(0, 103, 90)), 100)).toHaveLength(1);
    fusion.report('cam0', dart(tip(5, 103, 0)), 2000);
    expect(fusion.report('cam1', dart(tip(5, 103, 90)), 2100)).toHaveLength(1);
  });

  it('does not believe one camera of three that says the board is empty', () => {
    const { fusion, ids } = setup(3);
    for (const id of ids) fusion.report(id, dart(tip(0, 130, 0)), 0);
    expect(fusion.report('cam0', TAKEOUT, 5000)).toEqual([]);
    expect(fusion.tick(9000)).toEqual([]);
    expect(fusion.report('cam1', TAKEOUT, 9100)).toEqual([TAKEOUT]);
    // The last one is late, when the next player has already thrown.
    fusion.report('cam0', dart(tip(50, 50, 0)), 12_000);
    fusion.report('cam1', dart(tip(50, 50, 90)), 12_100);
    expect(fusion.report('cam2', TAKEOUT, 12_200)).toEqual([]);
    expect(fusion.report('cam2', dart(tip(50, 50, 200)), 12_700)).toHaveLength(1);
  });

  const MISS = { type: 'miss' } as const;

  it.each([1, 2, 3, 4])('counts a throw that left no dart once with %i cameras', (n) => {
    const { fusion, ids } = setup(n);
    const events = ids.flatMap((id, i) => fusion.report(id, MISS, 1000 + i * 300));
    expect([...events, ...fusion.tick(9000)]).toEqual([MISS]);
  });

  it('believes the camera that found a dart, whichever reports first', () => {
    for (const first of [0, 1]) {
      const { fusion } = setup(2);
      const events = [0, 1].flatMap((i) => fusion.report(`cam${i}`, i === first ? MISS : dart(tip(0, 130, 0)), 1000 + i * 500));
      expect([...events, ...fusion.tick(9000)]).toMatchObject([{ type: 'dart' }]);
    }
  });

  it('does not believe one of two cameras that saw something fly', () => {
    const { fusion } = setup(2);
    expect(fusion.report('cam0', MISS, 1000)).toEqual([]);
    expect(fusion.tick(9000)).toEqual([]);
  });

  it('believes one camera if the other one is blind', () => {
    const { fusion } = setup(2);
    fusion.setCamera('cam1', false);
    expect(fusion.report('cam0', MISS, 1000)).toEqual([MISS]);
  });

  it('ignores what flies while the darts are pulled out', () => {
    const f = new Fusion();
    f.setCamera('a', true);
    f.report('a', dart(tip(0, 130, 0)), 0);
    expect(f.report('a', TAKEOUT, 5000)).toEqual([{ type: 'takeout' }]);
    expect(f.report('a', MISS, 5000 + NO_MISS_MS - 1)).toEqual([]);
    expect(f.report('a', MISS, 5000 + NO_MISS_MS)).toEqual([MISS]);
  });

  it('counts a dart thrown soon after a miss', () => {
    const { fusion, ids } = setup(2);
    const events = ids.flatMap((id) => fusion.report(id, MISS, 1000));
    events.push(...ids.flatMap((id) => fusion.report(id, dart(tip(0, 130, 0)), 3000)));
    expect(events.map((e) => e.type)).toEqual(['miss', 'dart']);
  });
});
