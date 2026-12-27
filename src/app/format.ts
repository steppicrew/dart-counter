import type { TFunction } from 'i18next';
import type { Dart } from '../game/x01.ts';

/** Short dart label: T20, D16, 5, 25, Bull, Miss. T/D are universal in darts and not translated. */
export function formatDart(dart: Dart, t: TFunction): string {
  if (dart.multiplier === 0) return t('dart.miss');
  if (dart.segment === 25) return dart.multiplier === 2 ? t('dart.bull') : '25';
  const prefix = dart.multiplier === 3 ? 'T' : dart.multiplier === 2 ? 'D' : '';
  return `${prefix}${dart.segment}`;
}

/** A number to aim at; both bulls count for the bull. */
export function formatTarget(segment: number, t: TFunction): string {
  return segment === 25 ? t('dart.bull') : String(segment);
}

/** One decimal, in the UI language's number format (45.3 / 45,3). */
export function formatAverage(avg: number | null, language: string): string {
  if (avg === null) return '–';
  return new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(avg);
}
