// What the player may use, from what Google Play said. Pure.

/** What Play said last, and when. */
export interface Remembered {
  active: boolean;
  atMs: number;
}

/**
 * The app is made for cellars without internet. When Play can't be asked at all, the last
 * answer counts for this long.
 */
export const GRACE_MS = 30 * 24 * 3600 * 1000;

export function stillActive(last: Remembered | null, nowMs: number): boolean {
  if (!last?.active) return false;
  const age = nowMs - last.atMs;
  // A clock set back must not make it last for ever; a day covers time zones and small corrections.
  return age <= GRACE_MS && age >= -24 * 3600 * 1000;
}

/** Null when nothing usable was stored. */
export function readRemembered(text: string | null): Remembered | null {
  try {
    const { active, atMs } = JSON.parse(text ?? '') as Partial<Record<string, unknown>>;
    return typeof active === 'boolean' && typeof atMs === 'number' ? { active, atMs } : null;
  } catch {
    return null;
  }
}

export type Unit = 'day' | 'week' | 'month' | 'year';

export interface Period {
  count: number;
  unit: Unit;
}

const UNITS: Record<string, Unit> = { D: 'day', W: 'week', M: 'month', Y: 'year' };

/** Play's periods: `P1M`, `P1Y`, `P14D`. Null for combined ones, which we don't sell. */
export function parsePeriod(iso: string): Period | null {
  const [, count, letter] = /^P(\d+)([DWMY])$/.exec(iso) ?? [];
  const unit = UNITS[letter ?? ''];
  return unit && Number(count) > 0 ? { count: Number(count), unit } : null;
}

export interface Plan {
  /** Base plan in Play, `yearly` or `monthly`. */
  id: string;
  /** Formatted by Play in the player's currency. */
  price: string;
  priceMicros: number;
  /** ISO 8601, as Play gives it. */
  period: string;
  /** Free time before the first payment. Only set while this player can still have it. */
  trial: string | null;
}

/** How much cheaper a year is than twelve months, in whole percent, or null. */
export function yearlySaving(plans: Plan[]): number | null {
  const month = plans.find((p) => p.period === 'P1M');
  const year = plans.find((p) => p.period === 'P1Y');
  if (!month || !year || month.priceMicros <= 0) return null;
  const saving = Math.floor((1 - year.priceMicros / (12 * month.priceMicros)) * 100);
  return saving > 0 ? saving : null;
}
