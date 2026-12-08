import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const BILL_IMAGES_FOLDER = 'milk-bills';
const SUPPORTED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

function getExtensionFromUri(uri: string, mimeType?: string | null): string {
  if (mimeType) {
    const lowerMime = mimeType.toLowerCase();
    if (lowerMime === 'image/jpeg' || lowerMime === 'image/jpg') return 'jpg';
    if (lowerMime === 'image/png') return 'png';
    if (lowerMime === 'image/webp') return 'webp';
  }

  const cleanUri = uri.split('?')[0].split('#')[0];
  const lastDot = cleanUri.lastIndexOf('.');
  if (lastDot !== -1 && lastDot < cleanUri.length - 1) {
    return cleanUri.slice(lastDot + 1).toLowerCase();
  }
  return '';
}

export function validateSupportedBillImage(
  uri: string,
  mimeType?: string | null
): { valid: boolean; extension: string; error?: string } {
  if (!uri.trim()) {
    return { valid: false, extension: '', error: 'No image URI was provided.' };
  }

  const lowerMime = mimeType?.toLowerCase() ?? '';
  if (
    lowerMime &&
    !['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(lowerMime)
  ) {
    return {
      valid: false,
      extension: '',
      error: `Unsupported image format (${mimeType}). Please use JPG, PNG, or WebP.`,
    };
  }

  const ext = getExtensionFromUri(uri, mimeType);
  if (ext && !SUPPORTED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      extension: ext,
      error: `Unsupported file type (.${ext}). Please choose a JPG, PNG, or WebP photo.`,
    };
  }

  return {
    valid: true,
    extension: ext || 'jpg',
  };
}

function getBillsDirectory(): Directory {
  const dir = new Directory(Paths.document, BILL_IMAGES_FOLDER);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

/**
 * Copies a scanned or gallery-selected bill photo into persistent app document storage
 * so temporary OS cache cleanup or database retry never loses the receipt image.
 */
export async function persistBillImageLocally(
  sourceUri: string,
  mimeType?: string | null
): Promise<string> {
  const check = validateSupportedBillImage(sourceUri, mimeType);
  if (!check.valid) {
    throw new Error(check.error ?? 'Unsupported bill image format.');
  }

  if (Platform.OS === 'web') {
    return sourceUri;
  }

  const dir = getBillsDirectory();

  // If already stored inside our persistent milk-bills directory, keep it as-is.
  if (sourceUri.startsWith(dir.uri)) {
    return sourceUri;
  }

  const fileName = `bill_${Date.now()}_${Math.floor(Math.random() * 10000)}.${check.extension}`;
  const destination = new File(dir, fileName);
  const sourceFile = new File(sourceUri);

  if (!sourceFile.exists) {
    throw new Error('Selected bill image file could not be read from device storage.');
  }

  sourceFile.copy(destination);
  return destination.uri;
}

export async function deleteLocalBillImage(uri: string | null): Promise<void> {
  if (!uri || Platform.OS === 'web') {
    return;
  }

  try {
    const dir = getBillsDirectory();
    if (!uri.startsWith(dir.uri)) {
      return;
    }
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore file cleanup errors when deleting records.
  }
}

export function doesLocalBillImageExist(uri: string | null): boolean {
  if (!uri) {
    return false;
  }
  if (Platform.OS === 'web') {
    return true;
  }
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}
