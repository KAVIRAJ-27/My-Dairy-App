import { extractTextFromImage, isSupported as isOcrNativeSupported } from 'expo-text-extractor';
import { Platform } from 'react-native';

import { parseDairyBillText } from '@/services/billParser';
import {
  cleanupOcrTempFiles,
  createCenterFocusOcrVariant,
  createRotatedOcrVariant,
  prepareNormalizedOcrImage,
} from '@/services/imagePreprocessor';
import { validateSupportedBillImage } from '@/services/imageStorage';
import type { OcrBillExtraction } from '@/types/ocr';

export { parseDairyBillText };

function normalizeImagePathForExtractor(uri: string): string {
  if (uri.startsWith('file://')) {
    return decodeURI(uri.slice(7));
  }
  return uri;
}

export function isOnDeviceOcrAvailable(): boolean {
  return Platform.OS !== 'web' && Boolean(isOcrNativeSupported);
}

function scoreExtractionCompleteness(ex: OcrBillExtraction): number {
  let score = 0;
  if (ex.isLikelyDairyBill) score += 25;
  if (ex.quantityLiters.value !== null) score += 20;
  if (ex.fatPercent.value !== null) score += 20;
  if (ex.snfPercent.value !== null) score += 20;
  if (ex.totalAmount.value !== null) score += 20;
  if (ex.collectionDate.value !== null) score += 10;
  if (ex.ratePerLiter.value !== null) score += 5;
  if (ex.societyName.value !== null) score += 5;
  if (ex.farmerName.value !== null) score += 3;
  score += Math.min(ex.recognizedLineCount, 12);
  return score;
}

function needsAdaptiveRetryPass(ex: OcrBillExtraction): boolean {
  if (ex.recognizedLineCount < 4) {
    return true;
  }
  const missingCoreMetrics =
    ex.quantityLiters.value === null ||
    ex.fatPercent.value === null ||
    ex.totalAmount.value === null;
  return missingCoreMetrics;
}

/**
 * Runs on-device ML Kit / Apple Vision OCR on a validated local bill image,
 * using non-destructive preprocessing and adaptive retry passes for cluttered,
 * low-contrast, or sideways scans. Never fabricates missing numbers.
 */
export async function runOnDeviceBillOcr(
  imageUri: string,
  mimeType?: string | null,
  onProgress?: (stageLabel: string) => void
): Promise<OcrBillExtraction> {
  const imageCheck = validateSupportedBillImage(imageUri, mimeType);
  if (!imageCheck.valid) {
    throw new Error(imageCheck.error ?? 'Unsupported bill image format.');
  }

  if (!isOnDeviceOcrAvailable()) {
    throw new Error(
      'On-device OCR is supported on Android and iOS development builds only (not web).'
    );
  }

  const tempFilesToCleanup: string[] = [];

  try {
    onProgress?.('Preparing image for reading...');
    const normalized = await prepareNormalizedOcrImage(imageUri);
    if (normalized.isTemporary) {
      tempFilesToCleanup.push(normalized.uri);
    }

    onProgress?.('Reading printed bill text (Pass 1)...');
    const firstBlocks = await extractTextFromImage(
      normalizeImagePathForExtractor(normalized.uri)
    );
    let bestExtraction = parseDairyBillText(Array.isArray(firstBlocks) ? firstBlocks : []);
    bestExtraction.preprocessingApplied = [...normalized.appliedSteps];

    // Adaptive Pass 2: center-focus crop to exclude outer fingers / overlay banners
    if (needsAdaptiveRetryPass(bestExtraction)) {
      onProgress?.('Refining bill focus and retrying...');
      const centered = await createCenterFocusOcrVariant(
        normalized.uri,
        normalized.width,
        normalized.height
      );
      if (centered) {
        if (centered.isTemporary) {
          tempFilesToCleanup.push(centered.uri);
        }
        const retryBlocks = await extractTextFromImage(
          normalizeImagePathForExtractor(centered.uri)
        );
        const retryExtraction = parseDairyBillText(
          Array.isArray(retryBlocks) ? retryBlocks : []
        );
        if (
          scoreExtractionCompleteness(retryExtraction) >
          scoreExtractionCompleteness(bestExtraction)
        ) {
          retryExtraction.preprocessingApplied = [
            ...normalized.appliedSteps,
            ...centered.appliedSteps,
          ];
          bestExtraction = retryExtraction;
        }
      }
    }

    // Adaptive Pass 3: rotated orientation fallback only when very little text was read
    if (bestExtraction.recognizedLineCount < 3) {
      onProgress?.('Checking alternate orientation...');
      const rotated = await createRotatedOcrVariant(normalized.uri, 90);
      if (rotated) {
        if (rotated.isTemporary) {
          tempFilesToCleanup.push(rotated.uri);
        }
        const rotBlocks = await extractTextFromImage(
          normalizeImagePathForExtractor(rotated.uri)
        );
        const rotExtraction = parseDairyBillText(
          Array.isArray(rotBlocks) ? rotBlocks : []
        );
        if (
          scoreExtractionCompleteness(rotExtraction) >
          scoreExtractionCompleteness(bestExtraction)
        ) {
          rotExtraction.preprocessingApplied = [
            ...normalized.appliedSteps,
            ...rotated.appliedSteps,
          ];
          bestExtraction = rotExtraction;
        }
      }
    }

    return bestExtraction;
  } finally {
    await cleanupOcrTempFiles(tempFilesToCleanup);
  }
}
