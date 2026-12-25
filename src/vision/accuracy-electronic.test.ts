import { CAMERAS, testAccuracy, type Setup } from './testing/rig.ts';

testAccuracy('electronic board, 30°', CAMERAS['electronic board, 30°'] as Setup);
