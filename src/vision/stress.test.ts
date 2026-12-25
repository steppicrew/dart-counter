import { describe, expect, it } from 'vitest';
import { polarToBoard, scoreAt } from '../board/geometry.ts';
import { toStandard } from '../board/electronic.ts';
import type { Frame } from './calibration.ts';
import { Detector, type DetectorEvent } from './detector.ts';
import { project } from './homography.ts';
import { random, randomDart, Scene, type DartPose, type FrameOptions } from './testing/render.ts';

/** Moves the picture by a few pixels, as a shaking phone does, and blinks a display below the board. */
function disturb(f: Frame, dx: number, dy: number, led: { x: number; y: number } | null): Frame {
  const { data, width, height } = f;
  const out = new Uint8ClampedArray(data.length);
  const [ix, iy] = [Math.floor(dx), Math.floor(dy)];
  const [fx, fy] = [dx - ix, dy - iy];
  for (let y = 0; y < height; y++) {
    const y0 = Math.min(height - 2, Math.max(0, y + iy));
    for (let x = 0; x < width; x++) {
      const x0 = Math.min(width - 2, Math.max(0, x + ix));
      const p = (y0 * width + x0) * 4;
      const o = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = (data[p + c] ?? 0) * (1 - fx) + (data[p + 4 + c] ?? 0) * fx;
        const bottom = (data[p + width * 4 + c] ?? 0) * (1 - fx) + (data[p + width * 4 + 4 + c] ?? 0) * fx;
        out[o + c] = top * (1 - fy) + bottom * fy;
      }
      if (led && Math.abs(x - led.x) < 40 && Math.abs(y - led.y) < 10) out.set([240, 40, 40], o);
    }
  }
  return { data: out, width, height };
}

interface Trouble { noise?: number; shake?: number; blink?: boolean; drift?: number }

// The board that the first test in a real room failed on: electronic, seen at about 30°.
class Room {
  private readonly scene = new Scene({ width: 1280, height: 720, focal: 1150, position: [540, -260, 1040], grey: true });
  private readonly detector = new Detector(this.scene.homography, 'electronic');
  private readonly rnd = random(11);
  private t = 0;
  private offset = 0;
  private readonly trouble: Trouble;
  constructor(trouble: Trouble) {
    this.trouble = trouble;
  }
  show(darts: DartPose[], options: FrameOptions = {}, frames = 24) {
    const events: DetectorEvent[] = [];
    const { noise = 3, shake = 0, blink, drift = 0 } = this.trouble;
    const led = project(this.scene.homography, 0, -225);
    const still = [0, 1].map((seed) => this.scene.render(darts, { noise, seed: seed + this.t, ...options }));
    let ready = 0;
    let status = '';
    for (let i = 0; i < frames; i++) {
      this.offset += drift;
      const move = () => (this.rnd() - 0.5) * 2 * shake + this.offset;
      const base = still[i % 2] as Frame;
      const r = this.detector.process(disturb(base, move(), move(), blink && i % 4 < 2 ? led : null), (this.t += 125));
      events.push(...r.events);
      status = r.status;
      if (status === 'ready') ready++;
    }
    return { events, status, ready: ready / frames };
  }
}

const rooms: [string, Trouble][] = [
  ['noisy picture', { noise: 9 }],
  ['shaking phone', { shake: 1.5 }],
  ['blinking display', { blink: true }],
  ['slowly sagging phone', { drift: 0.04 }],
  ['all at once', { noise: 7, shake: 1.2, blink: true, drift: 0.02 }],
];

describe('in a real room', { timeout: 120_000 }, () => {
  it.each(rooms)('three turns with a %s', (name, trouble) => {
    const room = new Room(trouble);
    const rnd = random(21);
    const idle = room.show([]);
    let seen = 0;
    let right = 0;
    let takeouts = 0;
    let extra = 0;
    for (let turn = 0; turn < 3; turn++) {
      const darts: DartPose[] = [];
      for (let n = 0; n < 3; n++) {
        const p = polarToBoard(20 + rnd() * 140, rnd() * 360);
        darts.push(randomDart(p.x, p.y, rnd));
        const [e, ...more] = room.show([...darts], {}, 16).events;
        extra += more.length;
        if (e?.type !== 'dart') continue;
        seen++;
        const truth = toStandard('electronic', p.x, p.y);
        if (scoreAt(e.xMm, e.yMm).score === scoreAt(truth.x, truth.y).score) right++;
      }
      room.show(darts, { arm: true }, 6);
      const out = room.show([], {}, 16).events;
      if (out.length === 1 && out[0]?.type === 'takeout') takeouts++;
      else extra += out.length;
    }
    console.log(`${name}: ready ${idle.ready.toFixed(2)}, seen ${seen}/9, right ${right}, takeouts ${takeouts}/3, extra ${extra}`);
    expect(idle.ready).toBeGreaterThan(0.6);
    expect(seen).toBeGreaterThanOrEqual(8);
    expect(right).toBeGreaterThanOrEqual(7);
    expect(takeouts).toBe(3);
    expect(extra).toBe(0);
  });
});
