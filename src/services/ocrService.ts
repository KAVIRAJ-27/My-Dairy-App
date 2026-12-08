import { extractTextFromImage, isSupported as isOcrNativeSupported } from 'expo-text-extractor';
import { Platform } from 'react-native';

import { parseDairyBillText } from '@/services/billParser';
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

/**
 * Runs on-device ML Kit / Vision OCR on a validated local bill image.
 */
export async function runOnDeviceBillOcr(
  imageUri: string,
  mimeType?: string | null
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

  const extractorPath = normalizeImagePathForExtractor(imageUri);
  const blocks = await extractTextFromImage(extractorPath);
  return parseDairyBillText(Array.isArray(blocks) ? blocks : []);
}
