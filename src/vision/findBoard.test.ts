import { describe, expect, it } from 'vitest';
import { polarToBoard } from '../board/geometry.ts';
import { findBoard } from './findBoard.ts';
import { invert, project } from './homography.ts';
import { Scene, type CameraSetup } from './testing/render.ts';
import { CAMERAS } from './testing/rig.ts';

const VIEWS: Record<string, CameraSetup> = {
  ...CAMERAS,
  'nearly from the front': { width: 1280, height: 720, focal: 1150, position: [100, -200, 1400] },
  'far away, upright phone': { width: 1080, height: 1920, focal: 1500, position: [900, -700, 1700] },
};

describe('finds the board without help', () => {
  const cases = Object.entries(VIEWS).flatMap(([name, cam]) => [[name, 'steel', cam] as const, [name, 'electronic', cam] as const]);
  it.each(cases)('%s, %s', (_, kind, cam) => {
    const scene = new Scene({ ...cam, grey: kind === 'electronic' });
    const found = findBoard(scene.render([]));
    expect(found?.kind).toBe(kind);
    if (!found) return;
    const back = invert(found.h);
    for (let deg = 0; deg < 360; deg += 45) {
      const p = polarToBoard(150, deg);
      const image = project(scene.homography, p.x, p.y);
      const at = project(back, image.x, image.y);
      expect(Math.hypot(at.x - p.x, at.y - p.y)).toBeLessThan(1);
    }
  });

  it.each(Object.entries(VIEWS).filter(([, cam]) => !cam.grey))('%s, with thick wires and wide rings', (_, cam) => {
    const scene = new Scene({ ...cam, bold: true });
    const found = findBoard(scene.render([]));
    expect(found?.kind).toBe('steel');
    const back = invert(found?.h ?? scene.homography);
    for (let deg = 0; deg < 360; deg += 45) {
      const p = polarToBoard(150, deg);
      const image = project(scene.homography, p.x, p.y);
      const at = project(back, image.x, image.y);
      expect(Math.hypot(at.x - p.x, at.y - p.y)).toBeLessThan(1.5);
    }
  });

  it('finds none in stripes or in an empty picture', () => {
    const [width, height] = [720, 1280];
    const picture = (value: (x: number, y: number) => number) => {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < width * height; i++) data.fill(value(i % width, Math.floor(i / width)), i * 4, i * 4 + 4);
      return { data, width, height };
    };
    expect(findBoard(picture(() => 90))).toBeNull();
    expect(findBoard(picture((x) => (x % 90 < 45 ? 190 : 120)))).toBeNull();
  });
});
