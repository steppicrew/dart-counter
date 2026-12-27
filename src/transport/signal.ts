// The WebRTC handshake, small enough for a QR code. Pure.
//
// A browser's session description is over 500 characters, most of it the same for every
// data-channel-only connection. Only what differs is sent; the rest is filled in again.

import type { Role } from '../protocol/messages.ts';

export interface Signal {
  kind: 'offer' | 'answer';
  /** Same in an offer and its answer, to catch a QR code from another attempt. */
  id: string;
  ufrag: string;
  pwd: string;
  /** SHA-256 certificate fingerprint, hex without colons. */
  fingerprint: string;
  /** Local addresses, `ip` or an mDNS name. */
  hosts: { address: string; port: number }[];
}

export function readSdp(kind: Signal['kind'], id: string, sdp: string): Signal | null {
  const line = (name: string) => new RegExp(`^a=${name}:(.*?)\\s*$`, 'm').exec(sdp)?.[1];
  const ufrag = line('ice-ufrag');
  const pwd = line('ice-pwd');
  const fingerprint = /^sha-256 (.+)$/i.exec(line('fingerprint') ?? '')?.[1]?.replaceAll(':', '').toLowerCase();
  if (!ufrag || !pwd || !fingerprint) return null;
  const hosts = [...sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)].map((m) => ({
    address: m[1] ?? '',
    port: Number(m[2]),
  }));
  return { kind, id, ufrag, pwd, fingerprint, hosts };
}

export function writeSdp(s: Signal): string {
  const candidates = s.hosts.map(
    (h, i) => `a=candidate:${i + 1} 1 udp ${2122260223 - i * 256} ${h.address} ${h.port} typ host generation 0`,
  );
  return [
    'v=0',
    'o=- 1 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'a=group:BUNDLE 0',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    ...candidates,
    `a=ice-ufrag:${s.ufrag}`,
    `a=ice-pwd:${s.pwd}`,
    `a=fingerprint:sha-256 ${(s.fingerprint.match(/../g) ?? []).join(':').toUpperCase()}`,
    `a=setup:${s.kind === 'offer' ? 'actpass' : 'active'}`,
    'a=mid:0',
    'a=sctp-port:5000',
    'a=max-message-size:262144',
    '',
  ].join('\r\n');
}

/** URL-safe text. Format: 1, kind, id, ufrag, pwd, fingerprint, then address and port in turn. */
export function encodeSignal(s: Signal): string {
  const bytes = (s.fingerprint.match(/../g) ?? []).map((h) => String.fromCharCode(parseInt(h, 16)));
  const parts = ['1', s.kind === 'offer' ? 'o' : 'a', s.id, s.ufrag, s.pwd, btoa(bytes.join(''))];
  for (const h of s.hosts) parts.push(h.address, String(h.port));
  return btoa(parts.join(' ')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** Strict, because the text comes from whatever QR code the camera happens to see. */
export function decodeSignal(text: string): Signal | null {
  let parts: string[];
  let fingerprint: string;
  try {
    parts = atob(text.trim().replaceAll('-', '+').replaceAll('_', '/')).split(' ');
    fingerprint = Array.from(atob(parts[5] ?? ''), (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
  const [version, kind, id = '', ufrag = '', pwd = '', , ...rest] = parts;
  const token = /^[\w+/=-]{1,256}$/;
  if (version !== '1' || (kind !== 'o' && kind !== 'a') || fingerprint.length !== 64) return null;
  if (![id, ufrag, pwd].every((t) => token.test(t)) || rest.length % 2 !== 0 || rest.length > 40) return null;
  const hosts: Signal['hosts'] = [];
  for (let i = 0; i < rest.length; i += 2) {
    const address = rest[i] ?? '';
    const port = Number(rest[i + 1]);
    if (!/^[\w.:-]{2,80}$/.test(address) || !Number.isInteger(port) || port < 1 || port > 65535) return null;
    hosts.push({ address, port });
  }
  return { kind: kind === 'o' ? 'offer' : 'answer', id, ufrag, pwd, fingerprint, hosts };
}

/** What the addresses of two phones say about whether they can reach each other. */
export type Networks = 'same' | 'different' | 'unknown';

/** The network an address belongs to, or null if that can't be told from the address. */
export function networkOf(address: string): string | null {
  const v4 = /^(10|172|192)\.(\d+)\.(\d+)\.\d+$/.exec(address);
  if (v4) {
    const [, a, b, c] = v4;
    // Only private ranges: a mobile network's address says nothing about the Wi-Fi.
    const second = Number(b);
    if (a === '10' || (a === '172' && second >= 16 && second < 32) || (a === '192' && second === 168)) return `${a}.${b}.${c}.x`;
    return null;
  }
  // Global IPv6: the first four groups are the network, unless they are shortened.
  const groups = address.toLowerCase().split('::')[0]?.split(':') ?? [];
  return /^[23][\da-f]{3}$/.test(groups[0] ?? '') && groups.length >= 4 ? `${groups.slice(0, 4).join(':')}:x` : null;
}

/** Without a server, only phones on the same network find each other. */
export function compareNetworks(a: Signal, b: Signal): Networks {
  const nets = (s: Signal) => s.hosts.map((h) => networkOf(h.address)).filter((n) => n !== null);
  const [ours, theirs] = [nets(a), nets(b)];
  if (ours.some((n) => theirs.includes(n))) return 'same';
  const v4 = (list: string[]) => list.some((n) => n.includes('.'));
  return v4(ours) && v4(theirs) ? 'different' : 'unknown';
}

/** The link also says what the other device is for. */
const LINKS: Record<Role, string> = { camera: '#join=', display: '#show=' };

/** Link for the other device: its own camera app opens it, no scanner needed. */
export function joinUrl(appUrl: string, offer: string, role: Role): string {
  return `${appUrl}${LINKS[role]}${offer}`;
}

/** What a scanned text or address invites to, or null if it is not one of our links. */
export function roleIn(text: string): Role | null {
  return text.includes(LINKS.camera) ? 'camera' : text.includes(LINKS.display) ? 'display' : null;
}

/** The signal in a scanned text or address: a join link or a bare code. */
export function signalIn(text: string): Signal | null {
  const role = roleIn(text);
  return decodeSignal(role ? text.slice(text.indexOf(LINKS[role]) + LINKS[role].length) : text);
}
