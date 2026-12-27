import { describe, expect, it } from 'vitest';
import type { DetectorResult } from './detector.ts';
import type { Homography } from './homography.ts';
import { MissWatch } from './missWatch.ts';

const [WIDTH, HEIGHT] = [180, 320];
/** The board in the middle, 5 mm per pixel. */
const H: Homography = [0.2, 0, 90, 0, -0.2, 160, 0, 0, 1];
const STEP = 50;

interface Block { x: number; y: number; w: number; h: number }

/** A striped wall with something moving in front of it, and a detector that says what it is told. */
class Watch {
  private readonly watch = new MissWatch(H, WIDTH);
  private t = 0;
  misses = 0;

  /** One frame. `shift` moves the whole picture, `noise` makes single pixels flicker. */
  frame(blocks: Block[] = [], { shift = 0, noise = 0, light = 0 } = {}) {
    const data = new Uint8Array(WIDTH * HEIGHT);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const flicker = noise && (x * 7 + y * 13 + this.t / STEP) % noise < 1 ? 40 : 0;
        data[y * WIDTH + x] = ((x + shift) % 12 < 6 ? 90 : 150) + light + flicker;
      }
    }
    for (const b of blocks) {
      for (let y = b.y; y < b.y + b.h; y++) data.fill(10, y * WIDTH + b.x, y * WIDTH + b.x + b.w);
    }
    this.watch.look({ data, width: WIDTH, height: HEIGHT }, (this.t += STEP));
  }
  still(n = 30, options = {}) {
    for (let i = 0; i < n; i++) this.frame([], options);
  }
  /** Something crosses the picture, or comes and goes. */
  move(path: Block[]) {
    for (const b of path) this.frame([b]);
  }
  see(seen: DetectorResult['seen'], events: DetectorResult['events'] = []) {
    if (this.watch.judge({ status: seen === 'blocked' ? 'blocked' : 'ready', seen, events, homography: H }, this.t)) this.misses++;
  }
  touch() {
    this.watch.touched(this.t);
  }
}

const dart = (x: number, y: number): Block => ({ x, y, w: 14, h: 14 });
const BOUNCE = [dart(130, 100), dart(100, 140), dart(100, 170), dart(110, 200), dart(115, 240)];
const start = () => {
  const w = new Watch();
  w.still(100);
  w.see('same');
  return w;
};

describe('MissWatch', () => {
  it.each(['same', 'unclear', 'nudged'] as const)('counts a dart that bounced out once, when the board then looks %s', (seen) => {
    const w = start();
    w.move(BOUNCE);
    w.see('same');
    expect(w.misses).toBe(0);
    w.still(15);
    w.see('confirming');
    w.see(seen);
    w.see(seen);
    expect(w.misses).toBe(1);
  });

  it('counts a dart that flew past the board', () => {
    const w = start();
    w.move([dart(30, 60), dart(30, 110)]);
    w.still(15);
    w.see('same');
    expect(w.misses).toBe(1);
  });

  it('counts a dart that went far past the board, but nobody who moves there', () => {
    const w = start();
    w.move([dart(60, 40), dart(66, 60)]);
    w.still(15);
    w.see('same');
    expect(w.misses).toBe(1);
    const slow = Array.from({ length: 12 }, (_, i) => dart(20 + i * 6, 50));
    const large = [0, 1, 2].map((i) => ({ x: 20 + i * 6, y: 32, w: 50, h: 50 }));
    for (const path of [slow, large]) {
      const w = start();
      w.move(path);
      w.still(15);
      // Such a short move right after it is still the same person.
      w.move([dart(60, 40), dart(66, 60)]);
      w.still(15);
      w.see('same');
      expect(w.misses).toBe(0);
    }
  });

  it('says nothing when the dart is in the board, or darts were taken out', () => {
    for (const [seen, events] of [
      ['darts', [{ type: 'dart', xMm: 0, yMm: 0, axisX: 1, axisY: 0, confidence: 1 }]],
      ['takeout', [{ type: 'takeout' }]], ['removed', []], ['uncovered', []], ['blocked', []], ['realigned', []],
    ] as [DetectorResult['seen'], DetectorResult['events']][]) {
      const w = start();
      w.move(BOUNCE);
      w.see(seen, events);
      w.still(15);
      w.see('same');
      expect(w.misses, String(seen)).toBe(0);
    }
  });

  it('does not take a hand for a dart', () => {
    const hand = (x: number): Block => ({ x, y: 120, w: WIDTH - x, h: 70 });
    // Reaching in slowly; only beside the board; quickly, but big; and staying.
    const reaching = Array.from({ length: 16 }, (_, i) => hand(172 - i * 6));
    const beside = Array.from({ length: 20 }, (_, i) => ({ x: 148 + (i % 4), y: 100 + i * 4, w: 14, h: 24 }));
    const big = [hand(120), hand(60), hand(20), hand(60), hand(120)];
    const staying = Array.from({ length: 50 }, (_, i) => dart(80 + (i % 5) * 4, 150));
    for (const path of [reaching, beside, big, staying]) {
      const w = start();
      w.move(path);
      w.still(15);
      w.see('same');
      expect(w.misses).toBe(0);
    }
  });

  it('does not take a knocked phone, a lamp or a noisy picture for a dart', () => {
    for (const trouble of [{ shift: 6 }, { light: 60 }, { noise: 9 }]) {
      const w = start();
      for (let i = 0; i < 4; i++) w.frame([], i % 2 ? {} : trouble);
      w.still(15);
      w.see('same');
      expect(w.misses).toBe(0);
    }
  });

  it('does not take the camera adapting to the light for a dart', () => {
    const w = start();
    // A little in a hundred cells, and a few that change completely.
    const lines = Array.from({ length: 16 }, (_, i) => ({ x: 42 + i * 6, y: 108, w: 1, h: 96 }));
    for (let i = 0; i < 4; i++) w.frame(i % 2 ? [] : [...lines, dart(90, 160)]);
    w.still(15);
    w.see('same');
    expect(w.misses).toBe(0);
  });

  it('does not take an arm that is taken away beside the board for a dart', () => {
    const w = start();
    const arm = { x: 145, y: 130, w: 21, h: 28 };
    for (let i = 0; i < 40; i++) w.frame([{ ...arm, x: arm.x + Math.max(0, 14 - i) }]);
    w.move([{ ...arm, x: arm.x + 12, w: 9 }]);
    w.still(15);
    w.see('same');
    expect(w.misses).toBe(0);
  });

  it('ignores what happens right after a touch or a hand', () => {
    const w = start();
    w.touch();
    w.move(BOUNCE);
    w.still(15);
    w.see('takeout');
    w.still(10);
    w.move(BOUNCE);
    w.still(15);
    w.see('same');
    expect(w.misses).toBe(0);
  });
});
