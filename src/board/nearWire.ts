import { scoreAt } from './geometry.ts';

/** Would the score differ if the tip were `mm` away in some direction? */
export function isNearWire(x: number, y: number, mm: number): boolean {
  const { segment, multiplier } = scoreAt(x, y);
  for (let deg = 0; deg < 360; deg += 45) {
    const a = (deg * Math.PI) / 180;
    const hit = scoreAt(x + mm * Math.cos(a), y + mm * Math.sin(a));
    if (hit.segment !== segment || hit.multiplier !== multiplier) return true;
  }
  return false;
}
