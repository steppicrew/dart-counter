// Watches the board through one calibrated camera and reports darts and takeouts.
// Pure: frames in, events out, so it runs in a worker and in Vitest.
//
// Every frame is warped to a top view of the board in millimetres. Reference views
// are kept in that space, so they stay valid when the camera is re-aligned after a
// bump. Only the board plane is mapped correctly: the dart's body appears stretched
// away from the camera, but its tip touches the plane and is where it should be.

import { ELECTRONIC_RADII, toStandard, type BoardKind, type BoardRadii } from '../board/electronic.ts';
import { RADII } from '../board/geometry.ts';
import { isUncovered, measureRadii, type TopView } from './boardColours.ts';
import { refineHomography, type Frame } from './calibration.ts';
import { findBoard } from './findBoard.ts';
import { invert, project, viewAngleDeg, type Homography } from './homography.ts';
import { compose, pyramid, register, shiftMm, type Pyramid } from './register.ts';

export type DetectorStatus =
  /** Something is moving. */
  | 'moving'
  /** Waiting for a dart. */
  | 'ready'
  /** Standing still, but the view doesn't look like the board with darts in it. */
  | 'blocked'
  /** The board is nowhere to be found, or a good part of it is outside the picture. */
  | 'noBoard';

export type DetectorEvent =
  | ({ type: 'dart' } & Tip)
  /** All darts have been pulled out. */
  | { type: 'takeout' };

/**
 * `confirming`: something new, but not seen twice yet. `realigned`: phone or board had moved,
 * and the board was found again.
 */
export type Seen = Reading['kind'] | 'first view' | 'confirming' | 'realigned';

export interface DetectorResult {
  status: DetectorStatus;
  events: DetectorEvent[];
  /** Share of the board that moved since the last frame, 0–1. */
  motion: number;
  /** Area that looked different from the last still view when the board was last judged. */
  changedMm2: number;
  /** What the board was judged to show, if it was judged in this frame. For the log. */
  seen: Seen | null;
  /** The alignment now: it follows a phone or board that moved a little. */
  homography: Homography;
}

const HALF_MM = 250;
const MM = 0.8;
const N = Math.round((2 * HALF_MM) / MM);
/** Motion is checked on cells of 5×5 pixels, 4 mm: their mean has little noise. */
const COARSE = 5;
const CN = Math.floor(N / COARSE);
/** Motion counts only here: beside the board people walk by, and an electronic board has a blinking display. */
const MOTION_RADIUS_MM = 190;

const SETTLE_MS = 300;
/** A still board is looked at again this often, because a dart may arrive without much motion. */
const LOOK_AGAIN_MS = 400;
/**
 * What was seen must look the same this much later. A dart can strike in the very moment the
 * board is looked at, blurred and swinging, and then looks like two.
 */
const CONFIRM_MS = 200;
/** If it never looks the same twice, the latest view counts. */
const CONFIRM_LIMIT_MS = 1500;
/** But not before this many looks: a slow phone may need long for each. */
const MIN_LOOKS = 4;
/** A dart was seen twice if this much of it still looks the same. */
const KEPT_SHARE = 0.9;
/** A little motion that never ends (a swaying lamp) must not keep the app from looking. */
const RESTLESS_MS = 1500;
/** Share of cells that may differ between two frames of a still scene. */
const MOTION_SHARE = 0.003;
const MOTION_LEVEL = 18;
/** A hand reaching in changes at least this share; a dart falling out changes less. */
const HAND_SHARE = 0.04;
/** Views this close together need no correction. */
const STILL_SHIFT_MM = 0.15;
/** A tip found this close after the phone moved belongs to the same dart. */
const SAME_TIP_MM = 15;
/** More change than this, and the hand is still there. */
const MAX_STALE_MM2 = 5000;
/** A dart is gone if less than this of its place still differs from the empty board. */
const GONE_SHARE = 0.15;
/** A changed view that stays the same this long is the new normal: a lamp was switched, not a hand. */
const ACCEPT_BLOCKED_MS = 5000;
/** If the view stays blocked this long without any movement, the phone was probably moved: search the board. */
const SEARCH_AFTER_MS = 1500;
/** Searching takes a phone a second or two, so not all the time. */
const SEARCH_AGAIN_MS = 4000;
/** An empty board's alignment is checked this often. */
const POLISH_MS = 5000;
const MIN_POLISH_QUALITY = 0.8;
/** Corrections smaller than this are noise. */
const POLISH_SHIFT_MM: Record<BoardKind, number> = { steel: 0.5, electronic: 1.5 };
const MAX_DOUBTS = 3;
/** A board found less far away than this has not moved; something else is in the way. */
const MOVED_MM = 3;
/** The board counts as out of the picture if more of its edge than this is. */
const MAX_CUT_OFF = 0.25;
const DIFF_LEVEL = 24;
/** Enough to follow a dart that is already found down to its thin tip. */
const WEAK_LEVEL = 13;

/** Least visible area of a dart, over all its pieces: a black one on a black field shows little. */
const MIN_DART_MM2 = 90;
/**
 * What it takes to believe in a second dart in the same moment. That is rare, while bits
 * of the first one's flight beside its axis are common.
 */
const MIN_EXTRA_DART_MM2 = 250;
const MIN_EXTRA_CONFIDENCE = 0.6;
/** Share of a knocked dart's change that lies where the dart was before. A new dart covers mostly new ground. */
const NUDGE_OVERLAP = 0.3;
/** How far a knocked dart may move at its tip, and at its flight, in the top view. */
const NUDGE_MM = 8;
const NUDGE_FLIGHT_MM = 35;
/** Below this, a change is noise and may become part of the reference. */
const QUIET_MM2 = 40;
const MAX_DART_MM2 = 14_000;
/** A dart is at most this wide across its axis; an arm is wider. */
const MAX_DART_WIDTH_MM = 75;
const MIN_DART_LENGTH_MM = 40;
/** Edge of the surround. What begins beyond it isn't a second dart but the display, or a shadow. */
const BOARD_EDGE_MM = 226;
/** Longest stretch of a dart that may vanish against a background of its own colour. */
const MAX_GAP_MM = 36;
/** After a gap longer than this, a speck doesn't count: it must go on for MIN_PIECE_MM. */
const SMALL_GAP_MM = 5;
const MIN_PIECE_MM = 2;
/** Changed area outside dart-shaped blobs that means the view itself changed. */
const MAX_CLUTTER_MM2 = 900;
const MAX_DARTS = 3;

interface View {
  rgb: Uint8Array;
  /** Per-pixel range over the 3×3 neighbourhood: tolerates sub-pixel movement. */
  lo: Uint8Array;
  hi: Uint8Array;
  layers: Pyramid;
  /** The alignment it was made with. */
  h: Homography;
}

export interface Tip {
  xMm: number;
  yMm: number;
  confidence: number;
  /**
   * Direction from the tip to the flight as this camera sees it, a unit vector on the board.
   * The tip is certain to lie on this line, but less certain where on it.
   */
  axisX: number;
  axisY: number;
}

/** A dart as it lies in the top view, from its tip to the far end of its flight. */
interface Shape extends Tip {
  lengthMm: number;
}

/** A dart that was reported, and how much of the view it changed. */
interface Known extends Shape {
  area: number;
}

type Reading =
  | { kind: 'same' }
  /** Something small that is no dart. */
  | { kind: 'unclear' }
  /** Only darts that were there before have moved, because one was hit by another. */
  | { kind: 'nudged' }
  /** Darts are gone that nobody knew of: they were in the view taken for the empty board. */
  | { kind: 'uncovered'; pixels: number[] }
  | { kind: 'takeout' } | { kind: 'removed' } | { kind: 'darts'; tips: Shape[] } | { kind: 'blocked' };

export class Detector {
  private h: Homography;
  private readonly kind: BoardKind;
  private map: Float32Array | null = null;
  private mapWidth = 0;
  private mapHeight = 0;
  private coarse: Uint8Array | null = null;
  private stillSince: number | null = null;
  private restlessSince: number | null = null;
  private blockedSince: number | null = null;
  private changedMm2 = 0;
  private seen: Seen | null = null;
  private judged = false;
  /** Something new was seen, and this is the view to confirm it against. */
  private pending: { view: View; reading: Reading; since: number; looks: number } | null = null;
  private lastRealign = -Infinity;
  /** The board as last seen at rest, and as it was before the first dart. */
  private last: View | null = null;
  private empty: View | null = null;
  /** The darts reported since the board was empty. */
  private known: Known[] = [];
  private lastSearch = -Infinity;
  private lost = false;
  private lastPolish = -Infinity;
  /** Searches in a row that didn't find the board where there should be one. */
  private doubts = 0;
  /** Most movement seen since the last still view. */
  private peakMotion = 0;
  private status: DetectorStatus = 'moving';
  /** Where the wires of this very board are. */
  private radii: BoardRadii;

  constructor(h: Homography, kind: BoardKind) {
    this.h = h;
    this.kind = kind;
    this.radii = kind === 'steel' ? RADII : ELECTRONIC_RADII;
  }

  /** Take the next still view as the empty board. */
  reset(): void {
    this.last = null;
    this.empty = null;
    this.known = [];
    this.lost = false;
    this.stillSince = null;
    this.restlessSince = null;
    this.blockedSince = null;
    this.judged = false;
    this.pending = null;
    this.status = 'moving';
  }

  /** Somebody else knows that the darts are out: start afresh if this camera hasn't noticed. */
  cleared(): void {
    if (this.known.length > 0) this.reset();
  }

  process(frame: Frame, tMs: number): DetectorResult {
    this.seen = null;
    const map = this.mapFor(frame);
    const coarse = sampleCoarse(frame, map);
    const motion = this.coarse === null ? 0 : motionShare(this.coarse, coarse);
    const moving = this.coarse === null || motion > MOTION_SHARE;
    this.peakMotion = Math.max(this.peakMotion, motion);
    this.coarse = coarse;
    const answer = (events: DetectorEvent[] = []) => ({ status: this.lost ? 'noBoard' as const : this.status, events, motion, changedMm2: this.changedMm2, seen: this.seen, homography: this.h });

    if (motion > HAND_SHARE) {
      this.restlessSince = null;
      this.pending = null;
    } else this.restlessSince ??= tMs;
    if (moving) {
      this.stillSince = null;
      this.judged = false;
      if (this.restlessSince === null || tMs - this.restlessSince < RESTLESS_MS) {
        this.status = 'moving';
        return answer();
      }
      const events = this.judge(frame, tMs);
      this.restlessSince = this.pending ? tMs - RESTLESS_MS + CONFIRM_MS : tMs;
      return answer(events);
    }
    this.stillSince ??= tMs;
    if (tMs - this.stillSince < SETTLE_MS) return answer();
    if (this.judged && tMs - this.stillSince < SETTLE_MS + (this.pending ? CONFIRM_MS : LOOK_AGAIN_MS)) return answer();
    this.stillSince = tMs - SETTLE_MS;
    this.restlessSince = tMs;
    this.judged = true;
    return answer(this.judge(frame, tMs));
  }

  private judge(frame: Frame, tMs: number): DetectorEvent[] {
    let view = this.view(frame);
    if (!this.last || !this.empty) {
      view = this.polish(frame, view, tMs);
      this.last = view;
      this.empty = view;
      this.status = 'ready';
      this.seen = 'first view';
      return [];
    }
    // The phone or the board may have moved a little: lay the view over the empty board.
    const moved = register(view.layers, this.empty.layers);
    if (moved && shiftMm(moved) > STILL_SHIFT_MM) {
      this.setHomography(compose(this.h, moved));
      view = this.view(frame);
    }
    const hasMoved = () => this.last !== null && shiftOnBoard(this.last.h, this.h) >= MOVED_MM;
    let reading = this.read(view, this.last, this.empty, hasMoved());
    if (reading.kind === 'blocked' && tMs - this.lastRealign > 1000) {
      // Perhaps a bigger nudge: find the board by its colours and look once more.
      this.lastRealign = tMs;
      const refined = refineHomography(frame, this.h, this.kind, [10, 6, 4, 3]);
      if (refined) {
        const before = this.h;
        this.setHomography(refined.h);
        const again = this.view(frame);
        reading = this.read(again, this.last, this.empty, hasMoved());
        if (reading.kind === 'blocked') this.setHomography(before);
        else view = again;
      }
    }
    let realigned = false;
    if (reading.kind !== 'blocked') this.lost = false;
    else if (this.isWorthSearching(tMs)) {
      const again = this.search(frame, tMs, this.last.h);
      if (again) {
        realigned = true;
        view = again;
        reading = this.read(view, this.last, this.empty, true);
      }
    }
    if (reading.kind === 'darts' && hasMoved()) {
      // The darts that were there before cover other parts of the board now, and look new.
      const tips = reading.tips.filter((tip) => !this.known.some((dart) => isOn(tip, dart)));
      if (tips.length > 0) reading = { kind: 'darts', tips };
      else realigned = true;
    }
    // The next frame is compared with this one, so both need the same mapping.
    this.coarse = sampleCoarse(frame, this.mapFor(frame));

    const events: DetectorEvent[] = [];
    this.seen = reading.kind;
    if (realigned && reading.kind !== 'takeout') {
      // Seen from elsewhere, darts and wires look different. What is in the board now was there before.
      this.seen = 'realigned';
      this.pending = null;
      this.findKnown(view, this.empty);
      this.last = view;
      if (this.known.length === 0) this.empty = view;
      this.peakMotion = 0;
      this.blockedSince = null;
      this.status = 'ready';
      return events;
    }
    if (reading.kind === 'darts' || reading.kind === 'nudged' || reading.kind === 'takeout' || reading.kind === 'removed' || reading.kind === 'uncovered') {
      const { pending } = this;
      const since = pending && this.changes(view.rgb, pending.view);
      const steady = since && sum(findBlobs(since)) * MM * MM < MIN_DART_MM2;
      if (!steady && since && pending.reading.kind === 'darts' && this.isKept(pending.view, this.last, since)) {
        // The next dart came before this one was confirmed. It will be found in the next look.
        ({ view, reading } = pending);
        this.seen = reading.kind;
      } else if (!steady && (!pending || pending.looks < MIN_LOOKS || tMs - pending.since < CONFIRM_LIMIT_MS)) {
        this.seen = 'confirming';
        this.pending = { view, reading, since: pending?.since ?? tMs, looks: (pending?.looks ?? 0) + 1 };
        this.status = 'moving';
        return events;
      }
    }
    this.pending = null;
    switch (reading.kind) {
      case 'blocked':
        this.blockedSince ??= tMs;
        if (tMs - this.blockedSince > ACCEPT_BLOCKED_MS && moved) {
          this.last = view;
          if (this.known.length === 0) this.empty = view;
          this.lost = false;
          break;
        }
        this.status = 'blocked';
        return events;
      case 'takeout':
        // Without a hand in the picture the dart fell out by itself, and the turn goes on.
        if (this.peakMotion >= HAND_SHARE) events.push({ type: 'takeout' });
        this.known = [];
        view = this.polish(frame, view, tMs);
        this.empty = view;
        break;
      case 'removed':
        // Darts are often pulled out one by one: the hand still counts when the last one goes.
        this.last = view;
        this.blockedSince = null;
        this.status = 'ready';
        return events;
      case 'uncovered': {
        const rgb = this.empty.rgb.slice();
        for (const i of reading.pixels) for (let c = 0; c < 3; c++) rgb[i * 3 + c] = view.rgb[i * 3 + c] ?? 0;
        this.empty = this.known.length === 0 ? view : makeView(rgb, this.empty.h);
        break;
      }
      case 'darts':
        for (const tip of reading.tips) {
          // However many there are: the host knows when a turn is over. A camera that counted
          // to three once and missed a takeout would never report anything again.
          this.known.push({ ...tip, area: this.areaOf(tip, view, this.empty) });
          const at = toStandard(this.kind, tip.xMm, tip.yMm, this.radii);
          const { axisX, axisY, confidence } = tip;
          events.push({ type: 'dart', xMm: at.x, yMm: at.y, axisX, axisY, confidence });
        }
        break;
      case 'nudged':
        break;
      case 'unclear':
        // Not taken over into the reference: a dart that was missed would else be part of
        // the empty board, and pulling it out would look like a new one.
        this.blockedSince = null;
        this.status = 'ready';
        return events;
      case 'same':
        // Follow slow changes of the light.
        if (this.known.length === 0) {
          if (tMs - this.lastPolish >= POLISH_MS) view = this.polish(frame, view, tMs);
          this.empty = view;
        }
        break;
    }
    this.last = view;
    this.peakMotion = 0;
    this.blockedSince = null;
    this.status = 'ready';
    return events;
  }

  /**
   * The board is empty and still: the best moment to check the alignment against its edges.
   * It may have been placed by hand, or have crept away in small steps. Returns the new view.
   */
  private polish(frame: Frame, view: View, tMs: number): View {
    const aligned = this.realign(frame, view, tMs);
    if (this.kind === 'steel') this.radii = measureRadii(topView(aligned), this.radii);
    return aligned;
  }

  private realign(frame: Frame, view: View, tMs: number): View {
    this.lastPolish = tMs;
    let better = refineHomography(frame, this.h, this.kind, [8, 5, 3, 3]);
    if (!better || better.quality < MIN_POLISH_QUALITY) {
      better = null;
      // Far off, or no board that can be recognised. Searching takes a while, so not for ever.
      if (this.doubts < MAX_DOUBTS && tMs - this.lastSearch >= SEARCH_AGAIN_MS) {
        this.doubts++;
        this.lastSearch = tMs;
        better = findBoard(frame, [this.kind]);
      }
    }
    if (!better) return view;
    this.doubts = 0;
    if (shiftOnBoard(this.h, better.h) < POLISH_SHIFT_MM[this.kind]) return view;
    this.setHomography(better.h);
    this.coarse = sampleCoarse(frame, this.mapFor(frame));
    return this.view(frame);
  }

  /** Blocked for a while with nothing moving is not a hand. */
  private isWorthSearching(tMs: number): boolean {
    const still = this.stillSince !== null && this.blockedSince !== null && tMs - this.blockedSince >= SEARCH_AFTER_MS;
    return still && tMs - this.lastSearch >= SEARCH_AGAIN_MS;
  }

  /** Looks for the board in the whole picture. Returns the new view if it isn't where it was, `from`. */
  private search(frame: Frame, tMs: number, from: Homography): View | null {
    this.lastSearch = tMs;
    const found = findBoard(frame, [this.kind]);
    this.lost = !found || cutOff(found.h, frame) > MAX_CUT_OFF;
    if (!found || this.lost || shiftOnBoard(from, found.h) < MOVED_MM) return null;
    this.setHomography(found.h);
    return this.view(frame);
  }

  /** How much of the place where a dart was seen differs from the empty board. */
  private areaOf(dart: Shape, view: View, empty: View): number {
    return areaAlong(this.changes(view.rgb, empty), dart);
  }

  /** From another place, the darts in the board cover other parts of it. */
  private findKnown(view: View, empty: View): void {
    const mask = this.changes(view.rgb, empty);
    const { tips } = findDarts(mask, findBlobs(mask), this.h, this.kind, [], null);
    this.known = this.known.map((dart) => {
      const now = tips.find((tip) => isSameTip(tip, dart));
      // Without an area, nothing is concluded from the place where the dart was.
      return now ? { ...now, area: areaAlong(mask, now) } : { ...dart, area: 0 };
    });
  }

  private read(view: View, last: View, empty: View, moved = false): Reading {
    const mask = this.changes(view.rgb, last);
    const blobs = findBlobs(mask);
    const clutter = sum(blobs) * MM * MM;
    this.changedMm2 = clutter;
    if (clutter < MIN_DART_MM2) return { kind: clutter < QUIET_MM2 ? 'same' : 'unclear' };

    if (this.known.length > 0) {
      const sinceEmpty = this.changes(view.rgb, empty);
      const left = findBlobs(sinceEmpty);
      const leftMm2 = sum(left) * MM * MM;
      // After a hand, some difference may stay: another shadow, a field pushed in.
      const hand = this.peakMotion >= HAND_SHARE;
      if (leftMm2 < MIN_DART_MM2 || (hand && leftMm2 <= MAX_CLUTTER_MM2 && findDarts(sinceEmpty, left, this.h, this.kind, [], null).tips.length === 0)) {
        return { kind: 'takeout' };
      }
      // The reference may be out of date, for example after a change of the light. But
      // where the darts were, the board is back.
      if (hand && !moved && leftMm2 <= MAX_STALE_MM2 && this.known.every((dart) => areaAlong(sinceEmpty, dart) < dart.area * GONE_SHARE)) return { kind: 'takeout' };
      let changed = 0;
      let backToEmpty = 0;
      for (const blob of blobs) {
        for (const i of blob.pixels) {
          changed++;
          if (sinceEmpty[i] !== STRONG) backToEmpty++;
        }
      }
      if (backToEmpty > changed * 0.7) return { kind: 'removed' };
    }

    const before = this.known.length > 0 ? this.changes(last.rgb, empty) : null;
    const { tips, rest, nudged } = findDarts(mask, blobs, this.h, this.kind, this.known, before);
    const follow = this.kind === 'electronic' ? followSoftTip : followSteelPoint;
    tips.forEach((tip, i) => (tips[i] = follow(tip, this.h, view.rgb, last.rgb, mask)));
    if (this.kind === 'steel' && tips.length > 0) {
      const gone = tips.map((tip) => pixelsAlong(mask, tip)).filter((pixels) => isUncovered(topView(last), topView(view), pixels));
      if (gone.length === tips.length) return { kind: 'uncovered', pixels: gone.flat() };
    }
    if (tips.length === 0 && nudged && sum(rest) * MM * MM <= MAX_CLUTTER_MM2) return { kind: 'nudged' };
    if (tips.length === 0 && clutter <= MAX_CLUTTER_MM2) return { kind: 'unclear' };
    if (tips.length === 0 || tips.length > MAX_DARTS || sum(rest) * MM * MM > MAX_CLUTTER_MM2) return { kind: 'blocked' };
    return { kind: 'darts', tips };
  }

  /** Does what was new in `view` still look the same, going by the changes `since` then? */
  private isKept(view: View, last: View, since: Uint8Array): boolean {
    let total = 0;
    let kept = 0;
    for (const blob of findBlobs(this.changes(view.rgb, last))) {
      for (const i of blob.pixels) {
        total++;
        if (since[i] !== STRONG) kept++;
      }
    }
    return kept > total * KEPT_SHARE;
  }

  private changes(rgb: Uint8Array, ref: View): Uint8Array {
    return difference(rgb, ref, SHADOW_RATIO[this.kind]);
  }

  /** The board from the front, as it looks now. */
  private view(frame: Frame): View {
    const rgb = warp(frame, this.mapFor(frame));
    return makeView(this.kind === 'electronic' ? smooth(rgb) : rgb, this.h);
  }

  private setHomography(h: Homography): void {
    this.h = h;
    this.map = null;
  }

  private mapFor(frame: Frame): Float32Array {
    if (this.map && this.mapWidth === frame.width && this.mapHeight === frame.height) return this.map;
    const map = new Float32Array(N * N * 2);
    for (let row = 0; row < N; row++) {
      for (let col = 0; col < N; col++) {
        const p = project(this.h, col * MM - HALF_MM, HALF_MM - row * MM);
        const ok = p.x >= 0 && p.y >= 0 && p.x < frame.width - 1 && p.y < frame.height - 1;
        const o = (row * N + col) * 2;
        map[o] = ok ? p.x : -1;
        map[o + 1] = ok ? p.y : -1;
      }
    }
    this.map = map;
    this.mapWidth = frame.width;
    this.mapHeight = frame.height;
    this.coarse = null;
    return map;
  }
}

/** Share of the board's edge that lies outside the picture. */
function cutOff(h: Homography, frame: Frame): number {
  const POINTS = 36;
  let out = 0;
  for (let i = 0; i < POINTS; i++) {
    const a = (i / POINTS) * 2 * Math.PI;
    const p = project(h, 170 * Math.cos(a), 170 * Math.sin(a));
    if (p.x < 0 || p.y < 0 || p.x >= frame.width || p.y >= frame.height) out++;
  }
  return out / POINTS;
}

const isSameTip = (a: Tip, b: Tip) => Math.hypot(a.xMm - b.xMm, a.yMm - b.yMm) < SAME_TIP_MM;

/** Does what was found begin on a dart that was there before, or beside its flight? */
function isOn(tip: Tip, dart: Shape): boolean {
  const p = { x: tip.xMm, y: tip.yMm };
  const axis = { x: dart.xMm, y: dart.yMm, dx: dart.axisX, dy: dart.axisY };
  const at = along(p, axis);
  return at > -SAME_TIP_MM && at < dart.lengthMm + NUDGE_FLIGHT_MM && Math.abs(across(p, axis)) < NUDGE_FLIGHT_MM;
}

/** How far, in mm, the outer wire moved at most between two alignments. */
function shiftOnBoard(from: Homography, to: Homography): number {
  const back = invert(from);
  return Math.max(...[[0, 170], [170, 0], [0, -170], [-170, 0]].map(([x = 0, y = 0]) => {
    const p = project(to, x, y);
    const q = project(back, p.x, p.y);
    return Math.hypot(q.x - x, q.y - y);
  }));
}

const topView = ({ rgb }: View): TopView => ({ rgb, size: N, mm: MM });

/** Strongly changed pixels within a dart's width along its line. */
function pixelsAlong(mask: Uint8Array, dart: Shape): number[] {
  const axis = { x: dart.xMm, y: dart.yMm, dx: dart.axisX, dy: dart.axisY };
  const pixels: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== STRONG) continue;
    const p = toMm(i);
    const at = along(p, axis);
    if (at >= 0 && at <= dart.lengthMm && Math.abs(across(p, axis)) < 5) pixels.push(i);
  }
  return pixels;
}

const areaAlong = (mask: Uint8Array, dart: Shape) => pixelsAlong(mask, dart).length;

const sum = (blobs: Blob[]) => blobs.reduce((s, b) => s + b.area, 0);

/** Mean brightness of each cell; 0 where motion doesn't count. */
function sampleCoarse(frame: Frame, map: Float32Array): Uint8Array {
  const { data, width } = frame;
  const out = new Uint8Array(CN * CN);
  for (let r = 0; r < CN; r++) {
    for (let c = 0; c < CN; c++) {
      if (!CELLS[r * CN + c]) continue;
      let total = 0;
      let n = 0;
      for (let dr = 0; dr < COARSE; dr++) {
        for (let dc = 0; dc < COARSE; dc++) {
          const o = ((r * COARSE + dr) * N + c * COARSE + dc) * 2;
          const x = map[o] ?? -1;
          if (x < 0) continue;
          // Green carries most of the brightness.
          total += data[(Math.round(map[o + 1] ?? 0) * width + Math.round(x)) * 4 + 1] ?? 0;
          n++;
        }
      }
      if (n) out[r * CN + c] = Math.max(1, total / n);
    }
  }
  return out;
}

/** The cells within MOTION_RADIUS_MM. */
const CELLS = Uint8Array.from({ length: CN * CN }, (_, i) =>
  Math.hypot((i % CN) + 0.5 - CN / 2, Math.floor(i / CN) + 0.5 - CN / 2) * COARSE * MM < MOTION_RADIUS_MM ? 1 : 0,
);
const CELL_COUNT = CELLS.reduce((n, v) => n + v, 0);

/**
 * Share of cells that show something new. A cell may look like any of its neighbours did,
 * so a picture shaking by a few millimetres is still, and the camera's exposure may change.
 */
function motionShare(before: Uint8Array, now: Uint8Array): number {
  const ratios: number[] = [];
  for (let i = 0; i < now.length; i += 3) {
    const v = before[i] ?? 0;
    if (v > 40 && v < 245) ratios.push((now[i] ?? 0) / v);
  }
  ratios.sort((a, b) => a - b);
  const gain = Math.min(1.5, Math.max(0.67, ratios[ratios.length >> 1] ?? 1));
  let changed = 0;
  for (let i = CN + 1; i < now.length - CN - 1; i++) {
    if (!now[i]) continue;
    const v = (now[i] ?? 0) / gain;
    let lo = 255;
    let hi = 0;
    for (const row of [i - CN, i, i + CN]) {
      for (let j = row - 1; j <= row + 1; j++) {
        const b = before[j] ?? 0;
        if (!b) continue;
        if (b < lo) lo = b;
        if (b > hi) hi = b;
      }
    }
    if (hi && (v < lo - MOTION_LEVEL || v > hi + MOTION_LEVEL)) changed++;
  }
  return changed / CELL_COUNT;
}

/** Top view of the board, bilinear, RGB. Pixels outside the frame stay black. */
function warp(frame: Frame, map: Float32Array): Uint8Array {
  const { data, width } = frame;
  const out = new Uint8Array(N * N * 3);
  for (let i = 0; i < N * N; i++) {
    const x = map[i * 2] ?? -1;
    if (x < 0) continue;
    const y = map[i * 2 + 1] ?? 0;
    const x0 = x | 0;
    const y0 = y | 0;
    const fx = x - x0;
    const fy = y - y0;
    const p = (y0 * width + x0) * 4;
    const q = p + width * 4;
    for (let c = 0; c < 3; c++) {
      const top = (data[p + c] ?? 0) * (1 - fx) + (data[p + 4 + c] ?? 0) * fx;
      const bottom = (data[q + c] ?? 0) * (1 - fx) + (data[q + 4 + c] ?? 0) * fx;
      out[i * 3 + c] = top * (1 - fy) + bottom * fy + 0.5;
    }
  }
  return out;
}

/**
 * Mean over 3×3 pixels. The fields of an electronic board are full of small dark holes, and
 * next to those a dark barrel is nothing new. Without the holes it stands out clearly.
 */
function smooth(rgb: Uint8Array): Uint8Array {
  const out = new Uint8Array(rgb);
  for (const stride of [3, N * 3]) {
    const src = new Uint8Array(out);
    for (let i = stride; i < out.length - stride; i++) {
      out[i] = ((src[i - stride] ?? 0) + (src[i] ?? 0) + (src[i + stride] ?? 0)) / 3 + 0.5;
    }
  }
  return out;
}

function makeView(rgb: Uint8Array, h: Homography): View {
  const lo = new Uint8Array(rgb);
  const hi = new Uint8Array(rgb);
  spread(lo, 3, Math.min);
  spread(lo, N * 3, Math.min);
  spread(hi, 3, Math.max);
  spread(hi, N * 3, Math.max);
  return { rgb, lo, hi, layers: pyramid(rgb, N, MM), h };
}

/** In-place 1×3 min or max filter along one direction. */
function spread(a: Uint8Array, stride: number, pick: (...v: number[]) => number): void {
  const src = new Uint8Array(a);
  for (let i = stride; i < a.length - stride; i++) a[i] = pick(src[i - stride] ?? 0, src[i] ?? 0, src[i + stride] ?? 0);
}

const STRONG = 2;
const WEAK = 1;

/**
 * A shadow leaves at least this much of the light. On an electronic board the darts are as
 * grey as shadows, so only the depth tells them apart.
 */
const SHADOW_RATIO: Record<BoardKind, number> = { steel: 0.25, electronic: 0.6 };

/** Marks (STRONG or WEAK) where `rgb` shows something the reference doesn't, ignoring exposure changes and shadows. */
function difference(rgb: Uint8Array, ref: View, shadowRatio: number): Uint8Array {
  const gain = [0, 1, 2].map((c) => exposureGain(rgb, ref.rgb, c));
  const mask = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    let max = 0;
    let darker = 0;
    let minRatio = Infinity;
    let maxRatio = 0;
    for (let c = 0; c < 3; c++) {
      const o = i * 3 + c;
      const v = (rgb[o] ?? 0) / (gain[c] ?? 1);
      const lo = ref.lo[o] ?? 0;
      const hi = ref.hi[o] ?? 0;
      const d = v < lo ? lo - v : v > hi ? v - hi : 0;
      if (d > max) max = d;
      if (v < lo) darker++;
      const ratio = (v + 6) / ((ref.rgb[o] ?? 0) + 6);
      if (ratio < minRatio) minRatio = ratio;
      if (ratio > maxRatio) maxRatio = ratio;
    }
    if (max < WEAK_LEVEL) continue;
    // A shadow dims all channels alike and never to near black.
    let shadow = darker === 3 && minRatio > shadowRatio && maxRatio - minRatio < 0.1;
    if (!shadow && darker > 0) {
      // On a colour edge the ratio means little: accept anything a shadow could make of
      // the colours around it.
      let edge = 0;
      let possible = true;
      for (let c = 0; c < 3; c++) {
        const o = i * 3 + c;
        const v = (rgb[o] ?? 0) / (gain[c] ?? 1);
        const lo = ref.lo[o] ?? 0;
        const hi = ref.hi[o] ?? 0;
        edge = Math.max(edge, hi - lo);
        if (v < lo * 0.5 - 6 || v > hi) possible = false;
      }
      shadow = possible && edge > 60;
    }
    if (shadow) continue;
    if (max >= DIFF_LEVEL) mask[i] = STRONG;
    // Faint and darker is more likely the soft edge of a shadow than steel.
    else if (darker < 3) mask[i] = WEAK;
  }
  return mask;
}

/** Median brightness ratio between two views, from a sparse sample. */
function exposureGain(rgb: Uint8Array, ref: Uint8Array, channel: number): number {
  const counts = new Uint32Array(400);
  let total = 0;
  for (let i = channel; i < rgb.length; i += 3 * 37) {
    const r = ref[i] ?? 0;
    if (r < 60 || r > 245) continue;
    const bin = Math.min(399, Math.round(((rgb[i] ?? 0) / r) * 100));
    counts[bin] = (counts[bin] ?? 0) + 1;
    total++;
  }
  if (total < 100) return 1;
  let seen = 0;
  for (let bin = 0; bin < counts.length; bin++) {
    seen += counts[bin] ?? 0;
    if (seen * 2 >= total) return Math.max(0.3, bin / 100);
  }
  return 1;
}

interface Blob {
  area: number;
  pixels: number[];
}

/**
 * What changes only this far out is not a dart in the board, but perhaps a blinking display.
 * A flight can reach out here, so pieces close to something on the board stay.
 */
const OUTSIDE_MM = 200;

/** Connected strong regions of the mask, joining across gaps of up to 2 pixels. Specks and things beside the board are dropped. */
function findBlobs(mask: Uint8Array): Blob[] {
  const seen = new Uint8Array(mask.length);
  const blobs: Blob[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== STRONG || seen[start]) continue;
    const pixels = [start];
    seen[start] = 1;
    // `pixels` doubles as the queue: it grows while we walk it.
    for (const i of pixels) {
      const row = Math.floor(i / N);
      const col = i % N;
      for (let r = Math.max(0, row - 3); r <= Math.min(N - 1, row + 3); r++) {
        for (let c = Math.max(0, col - 3); c <= Math.min(N - 1, col + 3); c++) {
          const j = r * N + c;
          if (mask[j] === STRONG && !seen[j]) {
            seen[j] = 1;
            pixels.push(j);
          }
        }
      }
    }
    if (pixels.length >= 8) blobs.push({ area: pixels.length, pixels });
  }
  const onBoard = (b: Blob) => b.pixels.some((i) => {
    const p = toMm(i);
    return Math.hypot(p.x, p.y) < OUTSIDE_MM;
  });
  const near = blobs.filter(onBoard);
  if (near.length === 0 || near.length === blobs.length) return near;
  const anchors = near.flatMap((b) => b.pixels.filter((_, n) => n % 8 === 0)).map(toMm);
  return blobs.filter((b) => near.includes(b) || b.pixels.some((i, n) => {
    if (n % 8) return false;
    const p = toMm(i);
    return anchors.some((a) => Math.hypot(a.x - p.x, a.y - p.y) < MAX_GAP_MM);
  }));
}

interface Axis {
  /** A point on the line and its unit direction, in mm. */
  x: number;
  y: number;
  dx: number;
  dy: number;
}

const toMm = (i: number) => ({ x: (i % N) * MM - HALF_MM, y: HALF_MM - Math.floor(i / N) * MM });

/**
 * Finds the darts in a mask. A dart rarely shows up in one piece: wires and fields of
 * its own colour cut it up. So look for the longest straight run across all pieces,
 * take the pieces on it as one dart, and repeat with what is left.
 *
 * `known` are the darts already in the board and `before` is what they covered: a dart that
 * was knocked by a new one shows up in the mask too, but is not a new dart.
 */
function findDarts(
  mask: Uint8Array, blobs: Blob[], h: Homography, kind: BoardKind, known: readonly Shape[], before: Uint8Array | null,
): { tips: Shape[]; rest: Blob[]; nudged: boolean } {
  const tips: Shape[] = [];
  let nudged = false;
  let rest = blobs;
  // Without the specks that findBlobs dropped.
  const free = new Uint8Array(mask.length);
  for (const b of blobs) for (const i of b.pixels) free[i] = STRONG;
  while (tips.length <= MAX_DARTS && sum(rest) * MM * MM >= MIN_DART_MM2) {
    const line = longestRun(free, rest.flatMap((b) => b.pixels));
    if (!line) break;
    const on = rest.filter((b) => b.pixels.some((i) => isNear(toMm(i), line)));
    const tip = readDart(mask, on.flatMap((b) => b.pixels), line, h, kind);
    if (!tip) break;
    // Pieces beyond the run that turned out to be the front of the same dart.
    const whole = { x: tip.xMm, y: tip.yMm, dx: tip.axisX, dy: tip.axisY, from: 40, to: Math.max(40, tip.lengthMm - 40) };
    on.push(...rest.filter((b) => !on.includes(b) && b.pixels.some((i) => isNear(toMm(i), whole))));
    if (before && known.some((dart) => isNudge(tip, dart, on, before))) {
      nudged = true;
      rest = rest.filter((b) => !on.includes(b));
      for (const b of on) for (const i of b.pixels) free[i] = 0;
      continue;
    }
    const beyond = tips.length > 0 && Math.hypot(tip.xMm, tip.yMm) > BOARD_EDGE_MM && sum(on) * MM * MM <= MAX_CLUTTER_MM2;
    if (!beyond && tips.length > 0 && (sum(on) * MM * MM < MIN_EXTRA_DART_MM2 || tip.confidence < MIN_EXTRA_CONFIDENCE)) break;
    if (!beyond) tips.push(tip);
    rest = rest.filter((b) => !on.includes(b));
    for (const b of on) for (const i of b.pixels) free[i] = 0;
  }
  return { tips, rest, nudged };
}

/** Is what looks like a dart only `dart`, which was there before and has moved a little? */
function isNudge(found: Shape, dart: Shape, blobs: readonly Blob[], before: Uint8Array): boolean {
  let covered = 0;
  let total = 0;
  for (const b of blobs) {
    for (const i of b.pixels) {
      total++;
      if (before[i] === STRONG) covered++;
    }
  }
  if (covered < total * NUDGE_OVERLAP) return false;
  // Both ends lie on the old dart. It turns about its tip, so the flight moves most.
  const axis = { x: dart.xMm, y: dart.yMm, dx: dart.axisX, dy: dart.axisY };
  return [0, found.lengthMm].every((t) => {
    const p = { x: found.xMm + found.axisX * t, y: found.yMm + found.axisY * t };
    const at = along(p, axis);
    const width = NUDGE_MM + (NUDGE_FLIGHT_MM - NUDGE_MM) * Math.min(1, Math.max(0, at / dart.lengthMm));
    return at > -NUDGE_MM && at < dart.lengthMm + NUDGE_FLIGHT_MM && Math.abs(across(p, axis)) < width;
  });
}

/** A straight run of changed pixels, from `from` to `to` mm along the axis. */
interface Run extends Axis {
  from: number;
  to: number;
}

const along = (p: { x: number; y: number }, a: Axis) => (p.x - a.x) * a.dx + (p.y - a.y) * a.dy;
const across = (p: { x: number; y: number }, a: Axis) => (p.y - a.y) * a.dx - (p.x - a.x) * a.dy;

/** On the run, or on its extension where a torn-up flight may be. */
function isNear(p: { x: number; y: number }, run: Run): boolean {
  const t = along(p, run);
  return Math.abs(across(p, run)) < 4 && t > run.from - 40 && t < run.to + 40;
}

function longestRun(mask: Uint8Array, pixels: readonly number[]): Run | null {
  let best: Run | null = null;
  let bestFilled = 0;
  // Fixed-seed sampling, so the same frame always gives the same answer.
  let seed = 1;
  const pick = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return toMm(pixels[Math.floor((seed / 4294967296) * pixels.length)] ?? 0);
  };
  for (let i = 0; i < 700; i++) {
    const p = pick();
    const q = pick();
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < 12) continue;
    const axis = { x: p.x, y: p.y, dx: (q.x - p.x) / d, dy: (q.y - p.y) / d };
    const back = walk(mask, axis, 0, -1);
    const ahead = walk(mask, axis, 0, 1);
    if (back.filled + ahead.filled > bestFilled) {
      bestFilled = back.filled + ahead.filled;
      best = { ...axis, from: back.end, to: ahead.end };
    }
  }
  return best && best.to - best.from >= MIN_DART_LENGTH_MM ? best : null;
}

/** Follows the axis until the dart ends, bridging gaps. */
function walk(mask: Uint8Array, axis: Axis, start: number, sign: 1 | -1): { end: number; filled: number } {
  const step = MM / 2;
  let end = start;
  let filled = 0;
  let gap = 0;
  /** What has been seen since the last long gap, until it is long enough to count. */
  let piece = MIN_PIECE_MM;
  for (let t = start; gap <= MAX_GAP_MM; t += step * sign) {
    if (onDart(mask, axis, t)) {
      piece += step;
      if (piece >= MIN_PIECE_MM) {
        end = t;
        filled += step;
        gap = 0;
      } else gap += step;
    } else {
      gap += step;
      if (Math.abs(t - end) > SMALL_GAP_MM) piece = 0;
    }
  }
  return { end, filled };
}

/** The tip of the dart on `run`, or null if its pixels can't be a dart. */
function readDart(mask: Uint8Array, pixels: readonly number[], run: Run, h: Homography, kind: BoardKind): Shape | null {
  if (pixels.length * MM * MM > MAX_DART_MM2) return null;
  const points = pixels.map(toMm);
  const offsets = points.map((p) => Math.abs(across(p, run))).sort((a, b) => a - b);
  if (2 * (offsets[Math.floor(0.97 * offsets.length)] ?? 0) > MAX_DART_WIDTH_MM) return null;

  // Which end is the tip? Anything above the board plane is displaced away from the
  // camera, i.e. towards growing depth, so the flight points that way. The flight end
  // is also the one with more to see.
  const gx = h[6] / h[8];
  const gy = h[7] / h[8];
  const slope = Math.hypot(gx, gy);
  const depthCue = slope > 0 ? ((run.dx * gx + run.dy * gy) / slope) * Math.min(1, slope * 170 * 15) : 0;
  const middle = (run.from + run.to) / 2;
  const widthCue = (2 * points.filter((p) => along(p, run) > middle).length) / points.length - 1;
  let axis: Axis = run;
  // Point the axis from the tip to the flight.
  if (depthCue + widthCue < 0) axis = { x: run.x, y: run.y, dx: -run.dx, dy: -run.dy };

  // Fit the line to the slim front part only; the flight is wide and lopsided.
  const length = run.to - run.from;
  const front = axis === run ? run.from : -run.to;
  const centre = { x: axis.x + axis.dx * (front + length / 2), y: axis.y + axis.dy * (front + length / 2) };
  for (const band of [4, 2.5]) {
    const slim = points.filter((p) => {
      const t = along(p, axis);
      return Math.abs(across(p, axis)) < band && Math.abs(t - along(centre, axis) + length * 0.22) < length * 0.32;
    });
    if (slim.length < 25) break;
    const next = fitLine(slim);
    const flip = next.dx * axis.dx + next.dy * axis.dy < 0 ? -1 : 1;
    axis = { x: next.x, y: next.y, dx: next.dx * flip, dy: next.dy * flip };
  }

  const seen = lastPixels(mask, axis, along(centre, axis));
  if (!seen) return null;
  const { tip, axis: straight } = reachTip(mask, seen, axis, kind);
  axis = straight;
  const agreement = depthCue * widthCue > 0 ? 1 : 0.6;
  return {
    xMm: tip.x, yMm: tip.y, axisX: axis.dx, axisY: axis.dy,
    confidence: agreement * Math.min(1, length / 80),
    lengthMm: along(centre, axis) + length / 2 - along(tip, axis),
  };
}

/** How far beyond the place where a dart seems to end its point may still be. */
const MAX_REACH_MM = 80;
/** Longest stretch of a dark barrel on a dark field that shows nothing at all. */
const MAX_DARK_MM = 45;
/** The steel point shows nearly all of its length, close to the barrel. */
const MAX_POINT_GAP_MM = 15;
/** The part of the dart next to the point that gives its final direction. */
const REACH_FIT_MM = 60;

/**
 * A dark barrel in front of a dark field leaves only pieces: its rings, its edges and the
 * steel point. A line fitted to the stem alone misses them by a few millimetres, so look for
 * them in a cone that widens beyond the end, and draw the line again through what is there.
 * What is faint may be the steel point or a shadow. It only counts right on the new line.
 */
function reachTip(mask: Uint8Array, seen: { x: number; y: number }, axis: Axis, kind: BoardKind): { tip: { x: number; y: number }; axis: Axis } {
  let best = { tip: seen, axis };
  let sure = false;
  if (kind === 'electronic') return best; // Smoothed, and a soft tip is followed by other means.
  for (let round = 0; round < 3; round++) {
    const wide = round === 0;
    const maxGap = wide ? MAX_DARK_MM : MAX_POINT_GAP_MM;
    const { tip, axis: line } = best;
    const at = (t: number, off: number): boolean => {
      const col = Math.round((tip.x - line.dx * t - line.dy * off + HALF_MM) / MM);
      const row = Math.round((HALF_MM - tip.y + line.dy * t - line.dx * off) / MM);
      return col >= 0 && row >= 0 && col < N && row < N && (wide ? mask[row * N + col] === STRONG : !!mask[row * N + col]);
    };
    /** What changed at t mm beyond the end, inside the cone and beside it. */
    const slices: { inside: { x: number; y: number }[]; beside: number }[] = [];
    for (let t = MM; t <= MAX_REACH_MM; t += MM) {
      const width = !sure ? 3.5 + t * 0.07 : 2 + t * 0.03;
      const slice: (typeof slices)[number] = { inside: [], beside: 0 };
      for (let off = -width * 2; off <= width * 2; off += MM) {
        if (!at(t, off)) continue;
        if (Math.abs(off) > width) slice.beside++;
        else slice.inside.push({ x: tip.x - line.dx * t - line.dy * off, y: tip.y - line.dy * t + line.dx * off });
      }
      slices.push(slice);
    }
    // A piece counts if it goes on for a few millimetres and is slim.
    let end = -1;
    for (let i = 0; i < slices.length && (i - end) * MM <= maxGap; i++) {
      const near = slices.slice(Math.max(0, i - 7), i + 1);
      const filled = near.filter((s) => s.inside.length > 0).length;
      const inside = near.reduce((n, s) => n + s.inside.length, 0);
      const beside = near.reduce((n, s) => n + s.beside, 0);
      if (slices[i]?.inside.length && filled >= 5 && beside * 2 <= inside) end = i;
    }
    if ((end + 1) * MM < 3) {
      if (wide) continue;
      return best;
    }

    const far = (end + 1) * MM;
    const points = slices.slice(0, end + 1).flatMap((s) => s.inside);
    for (let t = 0; t < REACH_FIT_MM - far; t += MM) {
      for (let off = -3.5; off <= 3.5; off += MM) if (at(-t, off)) points.push({ x: tip.x + line.dx * t - line.dy * off, y: tip.y + line.dy * t + line.dx * off });
    }
    if (points.length < 25) return best;
    const next = fitLine(points);
    const flip = next.dx * line.dx + next.dy * line.dy < 0 ? -1 : 1;
    const straight = { x: next.x, y: next.y, dx: next.dx * flip, dy: next.dy * flip };
    // The point itself: the middle of the last thing that was seen.
    const last = slices.slice(Math.max(0, end - 2), end + 1).flatMap((s) => s.inside);
    const foot = { x: last.reduce((n, p) => n + p.x, 0) / last.length, y: last.reduce((n, p) => n + p.y, 0) / last.length };
    const beyond = Math.min(...last.map((p) => along(p, straight))) - along(foot, straight);
    sure = true;
    best = { tip: { x: foot.x + straight.dx * beyond, y: foot.y + straight.dy * beyond }, axis: straight };
  }
  return best;
}

/** Where the changed pixels along the axis end, going from `start` towards the tip (falling t). */
function lastPixels(mask: Uint8Array, axis: Axis, start: number): { x: number; y: number } | null {
  // The axis is a fit, so follow the dart sideways as it goes. The band is narrow because
  // the dart's shadow leaves the tip in another direction and must not be followed.
  const reach = 1.4;
  let end: number | null = null;
  let side = 0;
  let gap = 0;
  let piece = MIN_PIECE_MM;
  for (let t = start; gap <= MAX_GAP_MM; t -= MM) {
    let n = 0;
    let offsets = 0;
    for (let off = side - reach; off <= side + reach; off += MM / 2) {
      const col = Math.round((axis.x + axis.dx * t - axis.dy * off + HALF_MM) / MM);
      const row = Math.round((HALF_MM - axis.y - axis.dy * t - axis.dx * off) / MM);
      if (col >= 0 && row >= 0 && col < N && row < N && mask[row * N + col]) {
        n++;
        offsets += off;
      }
    }
    if (n > 0) {
      piece += MM;
      if (piece >= MIN_PIECE_MM) {
        side = side * 0.85 + (offsets / n) * 0.15;
        end = t;
        gap = 0;
        continue;
      }
    } else if (gap > SMALL_GAP_MM) piece = 0;
    gap += MM;
  }
  if (end === null) return null;
  // The steel point is thin and grey; close to the board it may only show faintly.
  const beside = { ...axis, x: axis.x - axis.dy * side, y: axis.y + axis.dx * side };
  for (let t = end, stop = end - 6; t > stop && t > end - 1.5; t -= MM / 2) if (onDart(mask, beside, t)) end = t;
  return { x: axis.x + axis.dx * end - axis.dy * side, y: axis.y + axis.dy * end + axis.dx * side };
}

/** Longest part of a steel point that shows, and what usually does: measured on 40 darts in a bristle board. */
const MAX_STEEL_POINT_MM = 34;
const STEEL_POINT_MM = 26;
/** The barrel is wider than this, the point is not. */
const BARREL_WIDTH_MM = 4.8;
/** How much a point differs from a black field at least, and how much more from a light one, per grey level. */
const FAINT_LEVEL = 7.5;
const FAINT_SHARE = 0.17;
/** Nothing darker than this shows a dark point. */
const DARK = 45;
/** On anything lighter a dark point is plain to see, and what is fainter is its shadow. */
const LIGHT = 80;
const CLEAR_SHARE = 0.35;
/** The point goes on in line with the barrel. */
const MAX_DRIFT_MM = 2;
/** The means along the dart reach this far beyond its point. */
const FAINT_BLUR_MM = 1.6;

/**
 * A dark steel point disappears in a black field: the mask ends where the field begins, or
 * even at the barrel. Follow the thin line from there, by a contrast too faint for the mask.
 * If nothing can be seen at all, the usual length is a better guess than the barrel's end.
 */
function followSteelPoint(tip: Shape, h: Homography, rgb: Uint8Array, ref: Uint8Array, mask: Uint8Array): Shape {
  const gain = exposureGain(rgb, ref, 1);
  const index = (t: number, side: number) => {
    const col = Math.round((tip.xMm + tip.axisX * t - tip.axisY * side + HALF_MM) / MM);
    const row = Math.round((HALF_MM - tip.yMm - tip.axisY * t - tip.axisX * side) / MM);
    return col < 0 || row < 0 || col >= N || row >= N ? null : row * N + col;
  };
  /** Mean of a value along the dart, around t, beside the axis by `side`. */
  const mean = (t: number, side: number, value: (o: number) => number) => {
    let total = 0;
    let n = 0;
    for (const dt of [-1.2, -0.4, 0.4, 1.2]) {
      const i = index(t + dt, side);
      if (i === null) continue;
      total += value(i * 3);
      n++;
    }
    return n ? total / n : 0;
  };
  const grey = (o: number) => ((ref[o] ?? 0) + (ref[o + 1] ?? 0) + (ref[o + 2] ?? 0)) / 3;
  const change = (o: number) => ((rgb[o] ?? 0) + (rgb[o + 1] ?? 0) + (rgb[o + 2] ?? 0)) / 3 / gain - grey(o);

  const angle = Math.tan((Math.min(60, viewAngleDeg(h)) * Math.PI) / 180);
  let barrel = 0;
  for (let wide = 0; barrel < 60; barrel += MM) {
    let width = 0;
    for (let side = -6; side <= 6; side += MM) {
      const i = index(barrel, side);
      if (i !== null && mask[i]) width += MM;
    }
    wide = width >= BARREL_WIDTH_MM ? wide + 1 : 0;
    if (wide === 3) break;
  }
  barrel = Math.max(0, barrel - 2 * MM);

  let end = 0;
  let endSide = 0;
  for (let t = MM; t <= MAX_STEEL_POINT_MM * angle - barrel && t - end < 3; t += MM) {
    let best = 0;
    let at = endSide;
    for (let side = endSide - MM; side <= endSide + MM; side += MM / 2) {
      const value = mean(-t, side, change);
      const beside = [mean(-t, side - 4, change), mean(-t, side + 4, change)];
      // A line stands out on both sides; the edge of a shadow or of a wire that moved doesn't.
      const off = value - (beside[0] ?? 0);
      const off2 = value - (beside[1] ?? 0);
      const contrast = off * off2 > 0 ? Math.min(Math.abs(off), Math.abs(off2)) : 0;
      if (contrast > best) [best, at] = [contrast, side];
    }
    const field = mean(-t, at, grey);
    if (best < FAINT_LEVEL + (field > LIGHT ? CLEAR_SHARE : FAINT_SHARE) * field || Math.abs(at) > MAX_DRIFT_MM) continue;
    [end, endSide] = [t, at];
  }
  end = Math.max(0, end - FAINT_BLUR_MM);
  if (end === 0) endSide = 0;
  let { confidence } = tip;
  const usual = STEEL_POINT_MM * angle * 0.8;
  if (barrel + end < usual * 0.6 && mean(-end - 3, endSide, grey) < DARK) {
    // On anything lighter it would show, so it ends before that.
    while (barrel + end < usual && mean(-end - 3, endSide, grey) < DARK) end += MM;
    confidence = Math.min(confidence, 0.45);
  }
  return {
    ...tip,
    confidence,
    xMm: tip.xMm - tip.axisX * end - tip.axisY * endSide,
    yMm: tip.yMm - tip.axisY * end + tip.axisX * endSide,
    lengthMm: tip.lengthMm + end,
  };
}

/** Longest part of a soft tip that sticks out of the board. */
const MAX_SOFT_TIP_MM = 20;
/** What of it usually sticks out: measured on two darts in a G-40C. */
const SOFT_TIP_MM = 14;
/** How much darker a soft tip is than a dark field. A shadow is as faint, but wider. */
const SOFT_TIP_LEVEL = 11;
/** The line goes on this far beyond the point: blur, and the shadow at its foot. */
const SOFT_TIP_FOOT_MM = 2.5;
/** How much of a tip that is seen for the most part may still be too faint for the mask. */
const MAX_UNSEEN_MM = 6;

/**
 * Soft tips are black plastic, and on a dark field the difference is too faint for the mask,
 * so the dart seems to end where its barrel does. Follow the narrow dark line from there.
 */
function followSoftTip(tip: Shape, h: Homography, rgb: Uint8Array, ref: Uint8Array): Shape {
  const gain = exposureGain(rgb, ref, 1);
  /** How much darker it got around a point at t mm beyond the tip, beside the axis by `side` mm. */
  const darker = (t: number, side: number) => {
    let total = 0;
    for (const dt of [-MM, 0, MM]) {
      for (const ds of [-MM, 0, MM]) {
        const x = tip.xMm - tip.axisX * (t + dt) - tip.axisY * (side + ds);
        const y = tip.yMm - tip.axisY * (t + dt) + tip.axisX * (side + ds);
        const col = Math.round((x + HALF_MM) / MM);
        const row = Math.round((HALF_MM - y) / MM);
        if (col < 0 || row < 0 || col >= N || row >= N) return 0;
        const o = (row * N + col) * 3;
        for (let c = 0; c < 3; c++) total += (ref[o + c] ?? 0) - (rgb[o + c] ?? 0) / gain;
      }
    }
    return total / 27;
  };
  // Seen against a light field, the tip itself is where the mask ended, or nearly so.
  const seen = darker(-2.5, 0) > SOFT_TIP_LEVEL;
  let side = 0;
  let end = 0;
  let endSide = 0;
  let first = 0;
  for (let t = MM; t <= MAX_SOFT_TIP_MM && t - end < 3; t += MM) {
    let best = -Infinity;
    let at = side;
    // The first step may jump: the tip leaves the barrel at its middle, the mask at its edge.
    const reach = end === 0 ? 3.2 : 1.6;
    for (let off = side - reach; off <= side + reach; off += MM) {
      const value = darker(t, off);
      if (value > best) [best, at] = [value, off];
    }
    const flanks = Math.max(0, darker(t, at - 5)) + Math.max(0, darker(t, at + 5));
    if (best < SOFT_TIP_LEVEL || flanks > best) continue;
    // The dart is straight; what turns away is its shadow.
    if (end > 0 && Math.abs(at - first) > 1.5 + t * 0.3) break;
    if (end === 0) first = at;
    side = end === 0 ? at : side * 0.6 + at * 0.4;
    [end, endSide] = [t, side];
  }
  end = Math.max(0, end - SOFT_TIP_FOOT_MM);
  // Black on black can't be followed, or something else was. The barrel's end is known, though,
  // and how far a camera at this angle sees it from the point.
  const usual = SOFT_TIP_MM * Math.tan((Math.min(60, viewAngleDeg(h)) * Math.PI) / 180);
  if (seen) {
    if (end > MAX_UNSEEN_MM) [end, endSide] = [0, 0];
  } else if (Math.abs(end - usual) > usual * 0.5) [end, endSide] = [usual, 0];
  return {
    ...tip,
    xMm: tip.xMm - tip.axisX * end - tip.axisY * endSide,
    yMm: tip.yMm - tip.axisY * end + tip.axisX * endSide,
    lengthMm: tip.lengthMm + end,
  };
}

/** Is there a changed pixel within about 1 mm of the axis at position t? */
function onDart(mask: Uint8Array, axis: Axis, t: number): boolean {
  for (const off of [-1.2, -0.6, 0, 0.6, 1.2]) {
    const x = axis.x + axis.dx * t - axis.dy * off;
    const y = axis.y + axis.dy * t + axis.dx * off;
    const col = Math.round((x + HALF_MM) / MM);
    const row = Math.round((HALF_MM - y) / MM);
    if (col >= 0 && row >= 0 && col < N && row < N && mask[row * N + col]) return true;
  }
  return false;
}

/** Principal axis of a set of points. */
function fitLine(points: readonly { x: number; y: number }[]): Axis {
  let mx = 0;
  let my = 0;
  for (const p of points) {
    mx += p.x;
    my += p.y;
  }
  mx /= points.length;
  my /= points.length;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const p of points) {
    xx += (p.x - mx) ** 2;
    xy += (p.x - mx) * (p.y - my);
    yy += (p.y - my) ** 2;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  return { x: mx, y: my, dx: Math.cos(angle), dy: Math.sin(angle) };
}
