import { CAMERAS, testAccuracy, type Setup } from './testing/rig.ts';

testAccuracy('from the left, below', CAMERAS['from the left, below'] as Setup);
