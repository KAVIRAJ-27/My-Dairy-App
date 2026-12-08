import type { OcrBillExtraction } from '@/types/ocr';

export interface PendingScanDraft {
  id: string;
  localImageUri: string;
  extraction: OcrBillExtraction | null;
  ocrError: string | null;
  createdAt: string;
}

const draftMap = new Map<string, PendingScanDraft>();

export function createPendingScanDraft(
  draft: Omit<PendingScanDraft, 'id' | 'createdAt'>
): string {
  const id = `scan-draft-${Date.now()}`;
  draftMap.set(id, {
    ...draft,
    id,
    createdAt: new Date().toISOString(),
  });
  return id;
}

export function getPendingScanDraft(id: string): PendingScanDraft | null {
  return draftMap.get(id) ?? null;
}

export function removePendingScanDraft(id: string): void {
  draftMap.delete(id);
}
