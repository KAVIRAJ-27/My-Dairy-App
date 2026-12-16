import * as Network from 'expo-network';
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
import {
  getCloudOcrServiceUrl,
  isCloudOcrConfigured,
  mapPaddleStructureResponseToExtraction,
  type PaddleStructureApiResponse,
  type PaddleStructureFieldPayload,
} from '@/services/paddleOcrMapper';
import { supabase } from '@/services/supabase';
import type { OcrBillExtraction } from '@/types/ocr';

export {
  getCloudOcrServiceUrl,
  isCloudOcrConfigured,
  mapPaddleStructureResponseToExtraction,
  parseDairyBillText,
  type PaddleStructureApiResponse,
  type PaddleStructureFieldPayload,
};

const CLOUD_OCR_TIMEOUT_MS = 35_000;

function normalizeImagePathForExtractor(uri: string): string {
  if (uri.startsWith('file://')) {
    return decodeURI(uri.slice(7));
  }
  return uri;
}

export function isOnDeviceOcrAvailable(): boolean {
  return Platform.OS !== 'web' && Boolean(isOcrNativeSupported);
}

export function isAnyOcrAvailable(): boolean {
  return isCloudOcrConfigured() || isOnDeviceOcrAvailable();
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
    bestExtraction.engineUsed = 'on-device';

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
          retryExtraction.engineUsed = 'on-device';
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
          rotExtraction.engineUsed = 'on-device';
          bestExtraction = rotExtraction;
        }
      }
    }

    return bestExtraction;
  } finally {
    await cleanupOcrTempFiles(tempFilesToCleanup);
  }
}

async function isNetworkOnline(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    if (!state.isConnected) return false;
    if (state.isInternetReachable === false) return false;
    return true;
  } catch {
    return Platform.OS === 'web' && typeof navigator !== 'undefined'
      ? navigator.onLine
      : false;
  }
}

/**
 * Calls the authenticated PaddleOCR PP-StructureV3 FastAPI endpoint using the
 * signed-in farmer's Supabase access token (no static secrets shipped in APK).
 */
export async function runCloudPaddleOcr(
  imageUri: string,
  mimeType?: string | null,
  onProgress?: (stageLabel: string) => void
): Promise<OcrBillExtraction> {
  const ocrServiceUrl = getCloudOcrServiceUrl();
  if (!ocrServiceUrl) {
    throw new Error('Cloud PaddleOCR service URL is not configured.');
  }

  const imageCheck = validateSupportedBillImage(imageUri, mimeType);
  if (!imageCheck.valid) {
    throw new Error(imageCheck.error ?? 'Unsupported bill image format.');
  }

  const online = await isNetworkOnline();
  if (!online) {
    throw new Error('OFFLINE_NETWORK');
  }

  const tempFilesToCleanup: string[] = [];

  try {
    onProgress?.('Preparing image for reading...');
    const normalized = await prepareNormalizedOcrImage(imageUri);
    if (normalized.isTemporary) {
      tempFilesToCleanup.push(normalized.uri);
    }

    const headers: Record<string, string> = {};
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
    }

    const formData = new FormData();
    const ext = imageCheck.extension || 'jpg';
    const uploadMime =
      ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

    if (Platform.OS === 'web') {
      const blobResp = await fetch(normalized.uri);
      const blob = await blobResp.blob();
      formData.append('file', blob, `milk-bill.${ext}`);
    } else {
      formData.append('file', {
        uri: normalized.uri,
        name: `milk-bill.${ext}`,
        type: uploadMime,
      } as unknown as Blob);
    }

    const enableTamil =
      process.env.EXPO_PUBLIC_OCR_ENABLE_TAMIL?.trim().toLowerCase() === 'true';
    formData.append('enable_tamil', enableTamil ? 'true' : 'false');

    onProgress?.('Reading bill layout with AI OCR...');
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), CLOUD_OCR_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(`${ocrServiceUrl}/api/v1/ocr/scan-milk-bill`, {
        method: 'POST',
        headers,
        body: formData,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const errJson = (await response.json()) as { detail?: string };
        if (errJson?.detail) {
          detail = errJson.detail;
        }
      } catch {
        // Keep generic HTTP status code detail.
      }
      throw new Error(`Cloud OCR request failed (${detail}).`);
    }

    const payload = (await response.json()) as PaddleStructureApiResponse;
    return mapPaddleStructureResponseToExtraction(payload, normalized.appliedSteps);
  } finally {
    await cleanupOcrTempFiles(tempFilesToCleanup);
  }
}

/**
 * Configurable OCR workflow:
 * - Primary: PaddleOCR PP-StructureV3 FastAPI endpoint (when configured & online)
 * - Fallback: On-device ML Kit / Apple Vision OCR (when offline or cloud fails)
 */
export async function runMilkBillOcr(
  imageUri: string,
  mimeType?: string | null,
  onProgress?: (stageLabel: string) => void
): Promise<OcrBillExtraction> {
  if (isCloudOcrConfigured()) {
    try {
      return await runCloudPaddleOcr(imageUri, mimeType, onProgress);
    } catch (cloudErr) {
      if (!isOnDeviceOcrAvailable()) {
        if (cloudErr instanceof Error && cloudErr.message === 'OFFLINE_NETWORK') {
          throw new Error(
            'You are offline. Connect to the internet for AI OCR, or enter bill details manually.'
          );
        }
        throw cloudErr instanceof Error
          ? cloudErr
          : new Error('Unable to reach the cloud OCR service.');
      }

      onProgress?.('Cloud OCR unavailable — reading on-device...');
      const localResult = await runOnDeviceBillOcr(imageUri, mimeType, onProgress);
      const reason =
        cloudErr instanceof Error && cloudErr.message === 'OFFLINE_NETWORK'
          ? 'Device is offline.'
          : cloudErr instanceof Error
            ? cloudErr.message
            : 'Cloud OCR unavailable.';
      localResult.warnings = [
        ...localResult.warnings,
        `Used on-device OCR fallback (${reason})`,
      ];
      return localResult;
    }
  }

  return runOnDeviceBillOcr(imageUri, mimeType, onProgress);
}
