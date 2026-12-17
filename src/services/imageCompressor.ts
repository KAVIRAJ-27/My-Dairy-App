import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Image as RNImage, Platform } from 'react-native';

import {
  MIN_READABLE_LONG_SIDE_PX,
  MIN_READABLE_QUALITY,
  TARGET_COMPRESSED_MAX_BYTES,
  buildCompressionAttemptPlan,
  calculateCompressionPercent,
  type CompressionAttemptSpec,
} from '@/services/compressionPlanner';

export {
  MIN_READABLE_LONG_SIDE_PX,
  MIN_READABLE_QUALITY,
  TARGET_COMPRESSED_MAX_BYTES,
  buildCompressionAttemptPlan,
  calculateCompressionPercent,
  type CompressionAttemptSpec,
};

export interface BillImageCompressionResult {
  uri: string;
  extension: 'jpg' | 'png' | 'webp';
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  originalBytes: number;
  compressedBytes: number;
  compressionPercent: number;
  width: number;
  height: number;
  metTarget: boolean;
  skippedCompression: boolean;
  preservedForReadability: boolean;
  isTemporary: boolean;
  appliedSteps: string[];
}

function normalizeExtensionFromUri(
  uri: string
): 'jpg' | 'png' | 'webp' {
  const clean = uri.split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.webp')) return 'webp';
  return 'jpg';
}

function contentTypeFromExt(
  ext: 'jpg' | 'png' | 'webp'
): 'image/jpeg' | 'image/png' | 'image/webp' {
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

function readNativeDimensions(
  uri: string
): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    if (!uri) {
      resolve(null);
      return;
    }
    RNImage.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve(null)
    );
  });
}

async function deleteTempUri(uri: string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore temp file cleanup errors.
  }
}

async function compressOnWeb(
  sourceUri: string,
  targetMaxBytes: number
): Promise<BillImageCompressionResult> {
  const fallbackExt = normalizeExtensionFromUri(sourceUri);
  try {
    const resp = await fetch(sourceUri);
    const origBlob = await resp.blob();
    const originalBytes = origBlob.size;

    if (originalBytes <= targetMaxBytes) {
      return {
        uri: sourceUri,
        extension: fallbackExt,
        contentType: contentTypeFromExt(fallbackExt),
        originalBytes,
        compressedBytes: originalBytes,
        compressionPercent: 0,
        width: 0,
        height: 0,
        metTarget: true,
        skippedCompression: true,
        preservedForReadability: false,
        isTemporary: false,
        appliedSteps: ['already_under_500kb'],
      };
    }

    if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
      return {
        uri: sourceUri,
        extension: fallbackExt,
        contentType: contentTypeFromExt(fallbackExt),
        originalBytes,
        compressedBytes: originalBytes,
        compressionPercent: 0,
        width: 0,
        height: 0,
        metTarget: false,
        skippedCompression: true,
        preservedForReadability: true,
        isTemporary: false,
        appliedSteps: ['web_compression_unavailable_kept_original'],
      };
    }

    const bitmap = await createImageBitmap(origBlob);
    const origW = bitmap.width;
    const origH = bitmap.height;
    const plan = buildCompressionAttemptPlan(origW, origH, originalBytes, targetMaxBytes);

    let bestBlob = origBlob;
    let bestW = origW;
    let bestH = origH;
    let bestSteps = ['kept_original'];
    let metTarget = false;

    for (const step of plan) {
      const targetW = step.targetWidth
        ? step.targetWidth
        : step.targetHeight
          ? Math.max(1, Math.round((origW * step.targetHeight) / origH))
          : origW;
      const targetH = step.targetHeight
        ? step.targetHeight
        : step.targetWidth
          ? Math.max(1, Math.round((origH * step.targetWidth) / origW))
          : origH;

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);

      const candidateBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', step.quality)
      );
      if (!candidateBlob) continue;

      if (candidateBlob.size < bestBlob.size) {
        bestBlob = candidateBlob;
        bestW = targetW;
        bestH = targetH;
        bestSteps = [step.stepLabel];
      }

      if (candidateBlob.size <= targetMaxBytes) {
        metTarget = true;
        break;
      }
    }

    bitmap.close?.();

    if (bestBlob === origBlob) {
      return {
        uri: sourceUri,
        extension: fallbackExt,
        contentType: contentTypeFromExt(fallbackExt),
        originalBytes,
        compressedBytes: originalBytes,
        compressionPercent: 0,
        width: origW,
        height: origH,
        metTarget: originalBytes <= targetMaxBytes,
        skippedCompression: true,
        preservedForReadability: originalBytes > targetMaxBytes,
        isTemporary: false,
        appliedSteps: bestSteps,
      };
    }

    const objectUrl = URL.createObjectURL(bestBlob);
    return {
      uri: objectUrl,
      extension: 'jpg',
      contentType: 'image/jpeg',
      originalBytes,
      compressedBytes: bestBlob.size,
      compressionPercent: calculateCompressionPercent(originalBytes, bestBlob.size),
      width: bestW,
      height: bestH,
      metTarget,
      skippedCompression: false,
      preservedForReadability: !metTarget,
      isTemporary: true,
      appliedSteps: bestSteps,
    };
  } catch {
    return {
      uri: sourceUri,
      extension: fallbackExt,
      contentType: contentTypeFromExt(fallbackExt),
      originalBytes: 0,
      compressedBytes: 0,
      compressionPercent: 0,
      width: 0,
      height: 0,
      metTarget: false,
      skippedCompression: true,
      preservedForReadability: true,
      isTemporary: false,
      appliedSteps: ['web_compression_error_kept_original'],
    };
  }
}

/**
 * Compresses a milk bill image cleanly into a temporary upload file at or below 500 KB
 * while preserving the caller's original local bill file untouched for OCR and review.
 * Stops early as soon as size <= 500 KB and stops above a readable floor rather than
 * destroying tiny thermal-receipt digits and decimal points.
 */
export async function compressBillImageForUpload(
  sourceUri: string,
  targetMaxBytes: number = TARGET_COMPRESSED_MAX_BYTES
): Promise<BillImageCompressionResult> {
  if (Platform.OS === 'web') {
    return compressOnWeb(sourceUri, targetMaxBytes);
  }

  const ext = normalizeExtensionFromUri(sourceUri);
  const sourceFile = new File(sourceUri);
  if (!sourceFile.exists) {
    throw new Error('Local bill image file could not be found for compression.');
  }

  const originalBytes = sourceFile.size ?? (await sourceFile.arrayBuffer()).byteLength;
  const dims = await readNativeDimensions(sourceUri);
  const origW = dims?.width ?? 0;
  const origH = dims?.height ?? 0;

  if (originalBytes > 0 && originalBytes <= targetMaxBytes) {
    return {
      uri: sourceUri,
      extension: ext,
      contentType: contentTypeFromExt(ext),
      originalBytes,
      compressedBytes: originalBytes,
      compressionPercent: 0,
      width: origW,
      height: origH,
      metTarget: true,
      skippedCompression: true,
      preservedForReadability: false,
      isTemporary: false,
      appliedSteps: ['already_under_500kb'],
    };
  }

  const plan = buildCompressionAttemptPlan(origW, origH, originalBytes, targetMaxBytes);
  let bestUri: string | null = null;
  let bestBytes = originalBytes;
  let bestW = origW;
  let bestH = origH;
  let bestStep = 'kept_original';
  let metTarget = false;

  for (const step of plan) {
    try {
      const ctx = ImageManipulator.manipulate(sourceUri);
      if (step.targetWidth) {
        ctx.resize({ width: step.targetWidth });
      } else if (step.targetHeight) {
        ctx.resize({ height: step.targetHeight });
      }
      const rendered = await ctx.renderAsync();
      const saved = await rendered.saveAsync({
        format: SaveFormat.JPEG,
        compress: step.quality,
      });

      const candidateFile = new File(saved.uri);
      const candidateBytes = candidateFile.exists
        ? (candidateFile.size ?? (await candidateFile.arrayBuffer()).byteLength)
        : 0;

      if (candidateBytes > 0 && candidateBytes < bestBytes) {
        if (bestUri && bestUri !== sourceUri) {
          await deleteTempUri(bestUri);
        }
        bestUri = saved.uri;
        bestBytes = candidateBytes;
        bestW = saved.width;
        bestH = saved.height;
        bestStep = step.stepLabel;
      } else {
        await deleteTempUri(saved.uri);
      }

      if (candidateBytes > 0 && candidateBytes <= targetMaxBytes) {
        metTarget = true;
        break;
      }
    } catch {
      // Continue down the fallback compression ladder if a native step fails.
    }
  }

  if (!bestUri || bestBytes >= originalBytes) {
    if (bestUri && bestUri !== sourceUri) {
      await deleteTempUri(bestUri);
    }
    return {
      uri: sourceUri,
      extension: ext,
      contentType: contentTypeFromExt(ext),
      originalBytes,
      compressedBytes: originalBytes,
      compressionPercent: 0,
      width: origW,
      height: origH,
      metTarget: originalBytes <= targetMaxBytes,
      skippedCompression: true,
      preservedForReadability: originalBytes > targetMaxBytes,
      isTemporary: false,
      appliedSteps: ['kept_original_for_readability'],
    };
  }

  return {
    uri: bestUri,
    extension: 'jpg',
    contentType: 'image/jpeg',
    originalBytes,
    compressedBytes: bestBytes,
    compressionPercent: calculateCompressionPercent(originalBytes, bestBytes),
    width: bestW,
    height: bestH,
    metTarget,
    skippedCompression: false,
    preservedForReadability: !metTarget,
    isTemporary: bestUri !== sourceUri,
    appliedSteps: [bestStep],
  };
}

export async function cleanupCompressedTempImage(
  result: BillImageCompressionResult | null | undefined
): Promise<void> {
  if (!result?.isTemporary) {
    return;
  }
  if (Platform.OS === 'web') {
    if (typeof URL !== 'undefined' && result.uri.startsWith('blob:')) {
      URL.revokeObjectURL(result.uri);
    }
    return;
  }
  await deleteTempUri(result.uri);
}
