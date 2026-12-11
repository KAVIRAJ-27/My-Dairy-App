import { Directory, File, Paths } from 'expo-file-system';
import { Platform, Share } from 'react-native';

import { buildMilkRecordsCsv } from '@/services/csvFormatter';
import type { MilkBillRecord } from '@/types/dairy';

export { buildMilkRecordsCsv };

export type CsvResultKey =
  | 'web_downloaded'
  | 'saved_folder'
  | 'saved_docs'
  | 'shared'
  | 'cancelled';

export interface CsvExportResult {
  ok: boolean;
  cancelled?: boolean;
  resultKey?: CsvResultKey;
  fileName: string;
  fileUri?: string;
  recordCount: number;
  message: string;
}

function getExportFileName(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `my-dairy-records-${y}${m}${d}-${hh}${mm}.csv`;
}

function isPickerCancellation(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  const lower = err.message.toLowerCase();
  return lower.includes('cancel') || lower.includes('aborted') || lower.includes('dismiss');
}

export async function exportMilkRecordsCsv(
  records: MilkBillRecord[],
  action: 'save_folder' | 'share_csv' = 'save_folder'
): Promise<CsvExportResult> {
  if (records.length === 0) {
    throw new Error('There are no milk records to export yet.');
  }

  const fileName = getExportFileName();
  const csvContent = buildMilkRecordsCsv(records);

  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      const blob = new Blob([`\uFEFF${csvContent}`], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }

    return {
      ok: true,
      resultKey: 'web_downloaded',
      fileName,
      recordCount: records.length,
      message: `Downloaded ${fileName} with ${records.length} milk record(s).`,
    };
  }

  if (action === 'save_folder' && Platform.OS === 'android') {
    try {
      const chosenDir = await Directory.pickDirectoryAsync();
      const targetFile = chosenDir.createFile(fileName, 'text/csv');
      await targetFile.write(`\uFEFF${csvContent}`);
      return {
        ok: true,
        resultKey: 'saved_folder',
        fileName,
        fileUri: targetFile.uri,
        recordCount: records.length,
        message: `Saved ${fileName} (${records.length} records) to the selected folder.`,
      };
    } catch (err) {
      if (isPickerCancellation(err)) {
        return {
          ok: false,
          cancelled: true,
          resultKey: 'cancelled',
          fileName,
          recordCount: records.length,
          message: 'Folder selection was cancelled. No CSV file was written.',
        };
      }
      // Fall back to app documents export directory below if folder picker fails.
    }
  }

  const exportDir = new Directory(Paths.document, 'exports');
  if (!exportDir.exists) {
    exportDir.create({ intermediates: true, idempotent: true });
  }
  const localFile = new File(exportDir, fileName);
  localFile.create({ intermediates: true, overwrite: true });
  await localFile.write(`\uFEFF${csvContent}`);

  if (action === 'share_csv') {
    await Share.share({
      title: 'My Dairy Records CSV',
      message: csvContent,
    });
  } else {
    try {
      const canOpen = await localFile.canPreview();
      if (canOpen) {
        await localFile.preview({ title: fileName });
      }
    } catch {
      // File is still safely saved in app documents/exports.
    }
  }

  return {
    ok: true,
    resultKey: action === 'share_csv' ? 'shared' : 'saved_docs',
    fileName,
    fileUri: localFile.uri,
    recordCount: records.length,
    message:
      action === 'share_csv'
        ? `Prepared ${fileName} (${records.length} records) for sharing.`
        : `Saved ${fileName} (${records.length} records) in app documents storage.`,
  };
}
