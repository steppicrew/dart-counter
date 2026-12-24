import { CAMERAS, testAccuracy, type Setup } from './testing/rig.ts';

testAccuracy('from below, upright phone', CAMERAS['from below, upright phone'] as Setup);
