import { describe, expect, it } from 'vitest';
import { parseMessage } from '../protocol/messages.ts';
import { compareNetworks, decodeSignal, encodeSignal, joinUrl, readSdp, roleIn, signalIn, writeSdp, type Signal } from './signal.ts';

const signal: Signal = {
  kind: 'offer',
  id: 'k3x9',
  ufrag: 'aB+/',
  pwd: 'x7Gh+/kL0123456789abcdef',
  fingerprint: '0f'.repeat(32),
  hosts: [
    { address: '192.168.43.1', port: 50123 },
    { address: 'fe80::1', port: 50124 },
    { address: '0b6c2c2e-7a5e-4d3f-9d0e-0123456789ab.local', port: 50125 },
  ],
};

describe('signal', () => {
  it('survives the QR code and the session description', () => {
    expect(decodeSignal(encodeSignal(signal))).toEqual(signal);
    expect(readSdp('offer', 'k3x9', writeSdp(signal))).toEqual(signal);
    for (const role of ['camera', 'display'] as const) {
      const url = joinUrl('https://example.org/app/', encodeSignal(signal), role);
      expect(signalIn(url)).toEqual(signal);
      expect(roleIn(url)).toBe(role);
    }
    expect(roleIn(encodeSignal(signal))).toBeNull();
  });

  it('leaves out addresses that are no use on a local network', () => {
    const sdp = `${writeSdp({ ...signal, hosts: [] })}a=candidate:9 1 tcp 99 10.0.0.1 9 typ host tcptype active\r\n`;
    expect(readSdp('offer', 'x', sdp)?.hosts).toEqual([]);
  });

  it('rejects other QR codes and line breaks smuggled into a field', () => {
    for (const text of ['', 'https://example.org', 'WIFI:S:x;;', 'AAAA', btoa('1 o a b c d')]) expect(signalIn(text)).toBeNull();
    expect(decodeSignal(encodeSignal({ ...signal, ufrag: 'a\r\na=x' }))).toBeNull();
    expect(decodeSignal(encodeSignal({ ...signal, hosts: [{ address: '1.1.1.1\r\n', port: 5 }] }))).toBeNull();
  });
});

describe('compareNetworks', () => {
  const at = (...addresses: string[]): Signal => ({ ...signal, hosts: addresses.map((address) => ({ address, port: 5000 })) });
  it('tells phones on one network from phones on two', () => {
    expect(compareNetworks(at('192.168.178.20'), at('10.63.1.2', '192.168.178.31'))).toBe('same');
    expect(compareNetworks(at('192.168.178.20'), at('192.168.179.31'))).toBe('different');
    expect(compareNetworks(at('2003:e5:1:2:a:b:c:d', '192.168.1.2'), at('2003:e5:1:2:1:2:3:4'))).toBe('same');
  });
  it('does not guess from hidden or mobile addresses', () => {
    expect(compareNetworks(at('192.168.178.20'), at('0b6c2c2e-7a5e.local'))).toBe('unknown');
    expect(compareNetworks(at('192.168.178.20'), at('100.72.3.4', 'fe80::1'))).toBe('unknown');
  });
});

describe('messages', () => {
  const dart = { type: 'dart', xMm: 1, yMm: 2, axisX: 0.6, axisY: 0.8, confidence: 1 };
  it('accepts what a camera sends', () => {
    const event = { v: 1, type: 'event', event: dart };
    expect(parseMessage(JSON.stringify(event))).toEqual(event);
    expect(parseMessage('{"v":1,"type":"state","state":"ready"}')).toEqual({ v: 1, type: 'state', state: 'ready' });
  });
  it('rejects anything else', () => {
    const bad = ['', 'null', '[]', '{"v":2,"type":"ping"}', '{"v":1,"type":"state","state":"x"}'];
    for (const e of [{ ...dart, xMm: '1' }, { ...dart, axisX: 0, axisY: 0 }, { ...dart, yMm: 1e9 }, null]) {
      bad.push(JSON.stringify({ v: 1, type: 'event', event: e }));
    }
    for (const text of bad) expect(parseMessage(text)).toBeNull();
  });

  const game = {
    config: { startScore: 501, inRule: 'straight', outRule: 'double', players: ['Anna', 'Ben'] },
    darts: [{ segment: 20, multiplier: 3 }, { segment: 0, multiplier: 0, unsure: true }, { segment: 25, multiplier: 2, xMm: 1, yMm: -2.5 }],
    waiting: true,
    watched: true,
    blind: [2],
    cameras: [{ name: 'iPhone', state: 'ok' }, { name: 'Android', state: 'lost' }],
  };
  const through = (msg: object) => parseMessage(JSON.stringify({ v: 1, ...msg }));

  it('brings a game to a display unchanged', () => {
    for (const g of [game, null]) expect(through({ type: 'game', game: g })).toEqual({ v: 1, type: 'game', game: g });
  });
  it('accepts a game from a host that knows no names yet', () => {
    expect(through({ type: 'game', game: { ...game, cameras: undefined } })).toEqual({ v: 1, type: 'game', game: { ...game, cameras: [] } });
  });
  it('accepts the name of a device', () => {
    const device = { type: 'device', id: 'a-b', name: 'Küche' };
    expect(through(device)).toEqual({ v: 1, ...device });
    expect(through({ ...device, name: 'x'.repeat(200) })).toMatchObject({ name: 'x'.repeat(60) });
    for (const bad of [{ ...device, name: '' }, { ...device, name: 5 }, { ...device, id: null }]) expect(through(bad)).toBeNull();
  });
  it('rejects a game that a display could not show', () => {
    const bad = [
      { ...game, darts: [{ segment: 21, multiplier: 1 }] },
      { ...game, darts: [{ segment: 25, multiplier: 3 }] },
      { ...game, darts: 'none' },
      { ...game, cameras: [{ name: 'iPhone', state: 'x' }] },
      { ...game, config: { ...game.config, players: [] } },
      { ...game, config: { ...game.config, players: [{}] } },
      { ...game, config: { ...game.config, outRule: 'x' } },
      // A dart after the game was won.
      { ...game, config: { ...game.config, startScore: 40 }, darts: [{ segment: 20, multiplier: 2 }, { segment: 1, multiplier: 1 }] },
    ];
    for (const g of bad) expect(through({ type: 'game', game: g })).toBeNull();
  });
  it('accepts what is tapped on a display, and nothing else', () => {
    const dart = { segment: 20, multiplier: 1 };
    for (const command of [{ do: 'throw', dart }, { do: 'correct', index: 4, dart }, { do: 'undo' }, { do: 'restMissed' }, { do: 'boardCleared' }, { do: 'rematch' }]) {
      expect(through({ type: 'command', n: 5, command })).toEqual({ v: 1, type: 'command', n: 5, command });
    }
    for (const command of [{ do: 'format' }, { do: 'throw' }, { do: 'correct', index: -1, dart }, { do: 'correct', dart }, null]) {
      expect(through({ type: 'command', n: 5, command })).toBeNull();
    }
    expect(through({ type: 'command', command: { do: 'undo' } })).toBeNull();
  });
});
