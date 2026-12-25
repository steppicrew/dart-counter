// The WebRTC handshake, small enough for a QR code. Pure.
//
// A browser's session description is over 500 characters, most of it the same for every
// data-channel-only connection. Only what differs is sent; the rest is filled in again.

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

const JOIN = '#join=';

/** Link for the camera phone: its own camera app opens it, no scanner needed. */
export function joinUrl(appUrl: string, offer: string): string {
  return `${appUrl}${JOIN}${offer}`;
}

/** The signal in a scanned text or address: a join link or a bare code. */
export function signalIn(text: string): Signal | null {
  const at = text.indexOf(JOIN);
  return decodeSignal(at < 0 ? text : text.slice(at + JOIN.length));
}
