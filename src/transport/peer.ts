// One WebRTC connection between two phones on the same network, without any server.

import { parseMessage, type ProtocolMessage } from '../protocol/messages.ts';
import { compareNetworks, encodeSignal, networkOf, readSdp, writeSdp, type Networks, type Signal } from './signal.ts';

const PING_MS = 2000;
/** Silent for this long: treat the other phone as gone, until it speaks again. */
const LOST_MS = 7000;
/** Finding the phone's own addresses takes a moment; without internet it may never "complete". */
const GATHER_MS = 2500;

export interface PeerHandlers {
  onMessage: (msg: ProtocolMessage) => void;
  onAlive: (alive: boolean) => void;
  /** What happens while connecting, for the log. No complete addresses. */
  onTrace: (what: string, data: object) => void;
}

/**
 * Keep a camera stream open while creating one: only then do Chrome and Safari reveal
 * the phone's real local address, which a hotspot without mDNS needs.
 */
export class Peer {
  private readonly pc = new RTCPeerConnection({ iceServers: [] });
  private channel: RTCDataChannel | null = null;
  private lastHeard = 0;
  private alive = false;
  private closed = false;
  private local: Signal | null = null;
  /** Known once both phones have seen each other's code. */
  networks: Networks = 'unknown';
  private readonly timer: number;
  private readonly handlers: PeerHandlers;
  private readonly id: string;

  private constructor(id: string, handlers: PeerHandlers) {
    this.id = id;
    this.handlers = handlers;
    this.pc.addEventListener('iceconnectionstatechange', () => {
      handlers.onTrace('ice', { state: this.pc.iceConnectionState });
    });
    this.pc.addEventListener('connectionstatechange', () => {
      handlers.onTrace('connection', { state: this.pc.connectionState });
    });
    this.timer = window.setInterval(() => {
      this.send({ v: 1, type: 'ping' });
      if (this.alive && performance.now() - this.lastHeard > LOST_MS) this.setAlive(false);
    }, PING_MS);
  }

  /** Host side. Show `code` to the camera phone, then pass its answer to `accept`. */
  static async invite(handlers: PeerHandlers): Promise<{ peer: Peer; code: string }> {
    const peer = new Peer(Math.random().toString(36).slice(2, 6).padEnd(4, '0'), handlers);
    try {
      peer.use(peer.pc.createDataChannel('doublecheck'));
      await peer.pc.setLocalDescription(await peer.pc.createOffer());
      return { peer, code: await peer.localCode('offer') };
    } catch (e) {
      peer.close();
      throw e;
    }
  }

  /** Camera side. Show `code` to the host. */
  static async join(offer: Signal, handlers: PeerHandlers): Promise<{ peer: Peer; code: string }> {
    const peer = new Peer(offer.id, handlers);
    try {
      peer.pc.ondatachannel = (e) => {
        peer.use(e.channel);
      };
      await peer.pc.setRemoteDescription({ type: 'offer', sdp: writeSdp(offer) });
      await peer.pc.setLocalDescription(await peer.pc.createAnswer());
      const code = await peer.localCode('answer');
      peer.compare(offer);
      return { peer, code };
    } catch (e) {
      peer.close();
      throw e;
    }
  }

  /** False if the answer belongs to another invitation. */
  async accept(answer: Signal): Promise<boolean> {
    if (answer.kind !== 'answer' || answer.id !== this.id || this.pc.signalingState !== 'have-local-offer') return false;
    await this.pc.setRemoteDescription({ type: 'answer', sdp: writeSdp(answer) });
    this.compare(answer);
    return true;
  }

  private compare(remote: Signal): void {
    if (this.local) this.networks = compareNetworks(this.local, remote);
    const describe = (s: Signal | null) => s?.hosts.map((h) => networkOf(h.address) ?? (h.address.endsWith('.local') ? 'hidden' : h.address.includes(':') ? 'ipv6' : 'other'));
    this.handlers.onTrace('networks', { result: this.networks, own: describe(this.local), other: describe(remote) });
  }

  send(msg: ProtocolMessage): void {
    if (this.channel?.readyState === 'open') this.channel.send(JSON.stringify(msg));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    window.clearInterval(this.timer);
    this.pc.close();
    this.setAlive(false);
  }

  private use(channel: RTCDataChannel): void {
    this.channel = channel;
    channel.onopen = () => {
      this.heard();
    };
    channel.onclose = () => {
      this.setAlive(false);
    };
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      const msg = typeof data === 'string' ? parseMessage(data) : null;
      if (!msg) return;
      this.heard();
      if (msg.type !== 'ping') this.handlers.onMessage(msg);
    };
  }

  private heard(): void {
    this.lastHeard = performance.now();
    this.setAlive(true);
  }

  private setAlive(alive: boolean): void {
    if (alive === this.alive || (alive && this.closed)) return;
    this.alive = alive;
    this.handlers.onAlive(alive);
  }

  private async localCode(kind: Signal['kind']): Promise<string> {
    const { pc } = this;
    if (pc.iceGatheringState !== 'complete') {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, GATHER_MS);
        pc.addEventListener('icegatheringstatechange', () => {
          if (pc.iceGatheringState !== 'complete') return;
          window.clearTimeout(timer);
          resolve();
        });
      });
    }
    const signal = readSdp(kind, this.id, pc.localDescription?.sdp ?? '');
    if (!signal || signal.hosts.length === 0) throw new Error('no local network address');
    this.local = signal;
    return encodeSignal(signal);
  }
}
