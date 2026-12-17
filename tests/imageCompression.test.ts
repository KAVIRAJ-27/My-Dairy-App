import {
  MIN_READABLE_LONG_SIDE_PX,
  MIN_READABLE_QUALITY,
  TARGET_COMPRESSED_MAX_BYTES,
  buildCompressionAttemptPlan,
  calculateCompressionPercent,
} from '../src/services/compressionPlanner.ts';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (!Object.is(actual, expected)) {
    throw new Error(
      `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
}

// 1. Images already at or below 500 KB skip unnecessary compression
assertEqual(
  buildCompressionAttemptPlan(1200, 1600, 420 * 1024).length,
  0,
  'Image under 500 KB skips compression plan'
);
assertEqual(
  buildCompressionAttemptPlan(1024, 1024, TARGET_COMPRESSED_MAX_BYTES).length,
  0,
  'Image exactly 500 KB skips compression plan'
);

// 2. ~1 MB portrait image produces proportional resize plan (no cropping, starts high quality)
const oneMbPlan = buildCompressionAttemptPlan(1600, 2200, 1024 * 1024);
assert(oneMbPlan.length >= 6, '1 MB plan has progressive quality rungs');
assertEqual(oneMbPlan[0].quality, 0.88, 'Starts at high visual quality 0.88');
assertEqual(oneMbPlan[0].targetHeight, 1800, 'Portrait uses targetHeight preserving aspect ratio');
assertEqual(oneMbPlan[0].targetWidth, undefined, 'Never distorts aspect ratio with fixed both sides');

// 3. ~5 MB hi-res landscape camera image respects readable long-side & quality floors
const fiveMbPlan = buildCompressionAttemptPlan(4032, 3024, 5 * 1024 * 1024);
assert(fiveMbPlan.length >= 6, '5 MB plan has progressive resize + quality rungs');
assertEqual(fiveMbPlan[0].targetWidth, 1800, 'Landscape downscales long side proportionally');
assertEqual(fiveMbPlan[0].targetHeight, undefined, 'Landscape height scales automatically');
const lastRung = fiveMbPlan[fiveMbPlan.length - 1];
assert(
  (lastRung.targetWidth ?? MIN_READABLE_LONG_SIDE_PX) >= MIN_READABLE_LONG_SIDE_PX,
  'Never shrinks long side below readability floor'
);
assert(
  lastRung.quality >= MIN_READABLE_QUALITY,
  'Never crushes quality below readability floor'
);

// 4. Low-resolution bill (already <= 960 px) is never upscaled
const lowResPlan = buildCompressionAttemptPlan(640, 820, 620 * 1024);
assert(lowResPlan.length > 0, 'Oversized low-res PNG/uncompressed image still builds quality ladder');
for (const rung of lowResPlan) {
  assertEqual(rung.targetWidth, undefined, 'Low-res image is never upscaled horizontally');
  assertEqual(rung.targetHeight, undefined, 'Low-res image is never upscaled vertically');
}

// 5. Compression percentage calculation
assertEqual(calculateCompressionPercent(5_000_000, 400_000), 92, '5 MB -> 400 KB is 92%');
assertEqual(calculateCompressionPercent(400_000, 400_000), 0, 'No change is 0%');
assertEqual(calculateCompressionPercent(400_000, 450_000), 0, 'Larger candidate returns 0%');

console.log('ALL_IMAGE_COMPRESSION_PLANNER_TESTS_PASSED');
