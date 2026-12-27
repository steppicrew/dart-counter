import { describe, expect, it } from 'vitest';
import { parseControl, parseViewPart, splitView, ViewJoiner, type CameraView } from './control.ts';
import { parseMessage } from './messages.ts';

const handles = [1, 2, 3, 4, 5].map((n) => ({ x: n * 10, y: n * 20.5 }));
const view: CameraView = {
  width: 1080, height: 1920, handles, kind: 'steel', zoom: { min: 1, max: 8, step: 0.1, value: 2 }, image: 'abc+/0'.repeat(9000) + 'A==',
};
const join = (v: object) => {
  const joiner = new ViewJoiner();
  return splitView(v as CameraView, 1).map((p) => joiner.add(p)).at(-1);
};

describe('camera views', () => {
  it('survive being sent in parts', () => {
    const parts = splitView(view, 7);
    expect(parts.length).toBeGreaterThan(3);
    const joiner = new ViewJoiner();
    const received = parts.map((p) => {
      const msg = parseMessage(JSON.stringify({ v: 1, type: 'view', camera: 2, ...p }));
      return msg?.type === 'view' ? joiner.add(msg) : null;
    });
    expect(received.slice(0, -1).every((r) => r === null)).toBe(true);
    expect(received.at(-1)).toEqual(view);
  });

  it('are replaced by a newer one that begins before they are complete', () => {
    const joiner = new ViewJoiner();
    for (const part of splitView(view, 1).slice(0, 2)) joiner.add(part);
    const next = { ...view, width: 720 };
    expect(splitView(next, 2).map((p) => joiner.add(p)).at(-1)).toEqual(next);
  });

  it('are ignored when the beginning is missing', () => {
    const joiner = new ViewJoiner();
    expect(splitView(view, 1).slice(1).map((p) => joiner.add(p)).every((r) => r === null)).toBe(true);
  });

  it('are refused when they are not what they should be', () => {
    expect(join(view)).toEqual(view);
    expect(join({ ...view, image: 'x" onload="alert(1)' })).toBeNull();
    expect(join({ ...view, handles: handles.slice(1) })).toBeNull();
    expect(join({ ...view, kind: 'paper' })).toBeNull();
    expect(join({ ...view, zoom: { min: 5, max: 1 } })).toEqual({ ...view, zoom: null });
  });

  it('refuse impossible parts', () => {
    const [part] = splitView(view, 1);
    expect(parseViewPart({ ...part })).toEqual(part);
    expect(parseViewPart({ ...part, part: 99 })).toBeNull();
    expect(parseViewPart({ ...part, parts: 1e9 })).toBeNull();
    expect(parseViewPart({ ...part, data: 'x'.repeat(20_000) })).toBeNull();
  });
});

describe('camera controls', () => {
  it('are read back', () => {
    for (const c of [{ do: 'look' }, { do: 'find' }, { do: 'find', kind: 'electronic' }, { do: 'zoom', value: 2 }, { do: 'place', handles, kind: 'steel' }]) {
      expect(parseControl(c)).toEqual(c);
    }
  });

  it('are refused when incomplete or unknown', () => {
    expect(parseControl({ do: 'place', handles })).toBeNull();
    expect(parseControl({ do: 'place', handles: [{ x: 1, y: NaN }], kind: 'steel' })).toBeNull();
    expect(parseControl({ do: 'zoom', value: 'big' })).toBeNull();
    expect(parseControl({ do: 'explode' })).toBeNull();
  });
});

describe('starting a game from a display', () => {
  const config = { startScore: 501, inRule: 'straight', outRule: 'double', players: ['Anna', 'Ben'] };
  const send = (command: object) => parseMessage(JSON.stringify({ v: 1, type: 'command', n: 0, command }));

  it('needs complete rules and at least one player', () => {
    expect(send({ do: 'start', config })).toMatchObject({ command: { do: 'start', config } });
    expect(send({ do: 'start', config: { ...config, players: [] } })).toBeNull();
    expect(send({ do: 'start', config: { ...config, outRule: 'none' } })).toBeNull();
    expect(send({ do: 'start', config: { game: 'cricket', players: ['Anna'] } })).toMatchObject({ command: { config: { game: 'cricket' } } });
    expect(send({ do: 'quit' })).toMatchObject({ command: { do: 'quit' } });
  });
});
