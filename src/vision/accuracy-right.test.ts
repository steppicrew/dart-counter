import { CAMERAS, testAccuracy, type Setup } from './testing/rig.ts';

testAccuracy('from the right, 45°', CAMERAS['from the right, 45°'] as Setup);
