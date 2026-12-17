export const TARGET_COMPRESSED_MAX_BYTES = 500 * 1024; // 500 KB (512,000 bytes)
export const MIN_READABLE_LONG_SIDE_PX = 960;
export const MIN_READABLE_QUALITY = 0.48;

export const COMPRESSION_LADDER: readonly {
  maxLongSide: number;
  quality: number;
}[] = [
  { maxLongSide: 1800, quality: 0.88 },
  { maxLongSide: 1600, quality: 0.82 },
  { maxLongSide: 1600, quality: 0.74 },
  { maxLongSide: 1440, quality: 0.68 },
  { maxLongSide: 1280, quality: 0.62 },
  { maxLongSide: 1152, quality: 0.56 },
  { maxLongSide: MIN_READABLE_LONG_SIDE_PX, quality: 0.52 },
  { maxLongSide: MIN_READABLE_LONG_SIDE_PX, quality: MIN_READABLE_QUALITY },
];

export interface CompressionAttemptSpec {
  targetWidth?: number;
  targetHeight?: number;
  quality: number;
  stepLabel: string;
}

/**
 * Computes progressive proportional resize + quality candidates without
 * upscaling low-resolution bills or cropping any bill text/edges.
 */
export function buildCompressionAttemptPlan(
  width: number,
  height: number,
  originalBytes: number,
  targetMaxBytes: number = TARGET_COMPRESSED_MAX_BYTES
): CompressionAttemptSpec[] {
  if (originalBytes > 0 && originalBytes <= targetMaxBytes) {
    return [];
  }

  const longSide = Math.max(width, height);
  const attempts: CompressionAttemptSpec[] = [];

  for (const rung of COMPRESSION_LADDER) {
    const canDownscale = longSide > rung.maxLongSide && width > 0 && height > 0;
    const spec: CompressionAttemptSpec = {
      quality: rung.quality,
      stepLabel: canDownscale
        ? `resize_${rung.maxLongSide}px_q${Math.round(rung.quality * 100)}`
        : `q${Math.round(rung.quality * 100)}`,
    };

    if (canDownscale) {
      if (width >= height) {
        spec.targetWidth = rung.maxLongSide;
      } else {
        spec.targetHeight = rung.maxLongSide;
      }
    }

    attempts.push(spec);
  }

  return attempts;
}

export function calculateCompressionPercent(
  originalBytes: number,
  compressedBytes: number
): number {
  if (originalBytes <= 0 || compressedBytes >= originalBytes) {
    return 0;
  }
  return Math.round(((originalBytes - compressedBytes) / originalBytes) * 1000) / 10;
}
