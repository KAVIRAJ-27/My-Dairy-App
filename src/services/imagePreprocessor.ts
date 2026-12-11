import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Image as RNImage, Platform } from 'react-native';

export interface PreparedOcrImage {
  uri: string;
  width: number;
  height: number;
  isTemporary: boolean;
  appliedSteps: string[];
}

const MAX_OCR_IMAGE_DIMENSION = 1600;

function readImageDimensions(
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

/**
 * Normalizes EXIF camera orientation and downscales very large phone photos
 * without losing thermal-receipt glyph clarity or risking Android OOM.
 */
export async function prepareNormalizedOcrImage(
  sourceUri: string
): Promise<PreparedOcrImage> {
  if (Platform.OS === 'web') {
    return {
      uri: sourceUri,
      width: 0,
      height: 0,
      isTemporary: false,
      appliedSteps: ['web_passthrough'],
    };
  }

  const appliedSteps: string[] = ['exif_orientation_normalize'];
  const dims = await readImageDimensions(sourceUri);

  try {
    const context = ImageManipulator.manipulate(sourceUri);
    if (dims && (dims.width > MAX_OCR_IMAGE_DIMENSION || dims.height > MAX_OCR_IMAGE_DIMENSION)) {
      if (dims.width >= dims.height) {
        context.resize({ width: MAX_OCR_IMAGE_DIMENSION });
      } else {
        context.resize({ height: MAX_OCR_IMAGE_DIMENSION });
      }
      appliedSteps.push(`downscale_${MAX_OCR_IMAGE_DIMENSION}px`);
    }

    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.94,
    });

    return {
      uri: saved.uri,
      width: saved.width,
      height: saved.height,
      isTemporary: saved.uri !== sourceUri,
      appliedSteps,
    };
  } catch {
    return {
      uri: sourceUri,
      width: dims?.width ?? 0,
      height: dims?.height ?? 0,
      isTemporary: false,
      appliedSteps: ['raw_fallback'],
    };
  }
}

/**
 * Produces a center-focused crop (trimming outer fingers, dark edges, and social
 * caption overlays) for adaptive OCR retry when the full frame has low yield.
 */
export async function createCenterFocusOcrVariant(
  sourceUri: string,
  width: number,
  height: number
): Promise<PreparedOcrImage | null> {
  if (Platform.OS === 'web' || width < 120 || height < 120) {
    return null;
  }

  try {
    const marginX = Math.round(width * 0.08);
    const marginY = Math.round(height * 0.12);
    const cropW = Math.max(width - marginX * 2, 80);
    const cropH = Math.max(height - marginY * 2, 80);

    const context = ImageManipulator.manipulate(sourceUri);
    context.crop({
      originX: marginX,
      originY: marginY,
      width: cropW,
      height: cropH,
    });

    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.94,
    });

    return {
      uri: saved.uri,
      width: saved.width,
      height: saved.height,
      isTemporary: saved.uri !== sourceUri,
      appliedSteps: ['center_crop_margin_trim'],
    };
  } catch {
    return null;
  }
}

/**
 * Creates a rotated copy for adaptive orientation fallback when text yield is sparse.
 */
export async function createRotatedOcrVariant(
  sourceUri: string,
  degrees: 90 | 180 | 270
): Promise<PreparedOcrImage | null> {
  if (Platform.OS === 'web') {
    return null;
  }

  try {
    const context = ImageManipulator.manipulate(sourceUri);
    context.rotate(degrees);
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.92,
    });

    return {
      uri: saved.uri,
      width: saved.width,
      height: saved.height,
      isTemporary: saved.uri !== sourceUri,
      appliedSteps: [`auto_rotate_${degrees}deg`],
    };
  } catch {
    return null;
  }
}

export async function cleanupOcrTempFiles(uris: string[]): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  for (const uri of uris) {
    try {
      const f = new File(uri);
      if (f.exists) {
        f.delete();
      }
    } catch {
      // Ignore temp cache cleanup errors.
    }
  }
}
