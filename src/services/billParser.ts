import {
  detectBillFormat,
  splitIntoReceiptSegments,
  type DetectedBillFormat,
} from './billFormatDetector.ts';
import type { MilkShift, MilkType } from '@/types/dairy';
import type {
  ConfidenceTier,
  ExtractedField,
  FieldConfidence,
  OcrBillExtraction,
  ValidationStatus,
} from '@/types/ocr';

function makeField<T>(
  value: T | null,
  score: number,
  options?: {
    rawText?: string | null;
    sourceBlockIndex?: number | null;
    forceUncertain?: boolean;
    validationStatus?: ValidationStatus;
  }
): ExtractedField<T> {
  if (value === null) {
    return {
      value: null,
      confidence: 'missing',
      confidenceTier: 'missing',
      score: 0,
      rawText: options?.rawText ?? null,
      sourceBlockIndex: options?.sourceBlockIndex ?? null,
      validationStatus: 'missing',
    };
  }

  const clampedScore = Math.max(1, Math.min(100, Math.round(score)));
  const confidenceTier: ConfidenceTier =
    options?.forceUncertain && clampedScore >= 85
      ? 'medium'
      : clampedScore >= 85
        ? 'high'
        : clampedScore >= 55
          ? 'medium'
          : 'low';

  const confidence: FieldConfidence =
    confidenceTier === 'high' && !options?.forceUncertain ? 'high' : 'uncertain';

  return {
    value,
    confidence,
    confidenceTier,
    score: clampedScore,
    rawText: options?.rawText ?? null,
    sourceBlockIndex: options?.sourceBlockIndex ?? null,
    validationStatus:
      options?.validationStatus ??
      (confidenceTier === 'high' ? 'valid' : 'needs_review'),
  };
}

function missingField<T>(): ExtractedField<T> {
  return makeField<T>(null, 0);
}

/**
 * Known label tokens used to slice multi-column horizontal lines cleanly so
 * adjacent columns (e.g., `FAT:8.80  SNF:9.80` or `Rt:77.16  Amt:344.13`)
 * never bleed into each other.
 */
const NEXT_LABEL_BOUNDARY_REGEX =
  /\b(?:sr\.?\s*no|bill\s*no|record\s*no|receipt\s*no|slip\s*no|date|dt|shift|session|time|dcs\s*(?:id|name)|society\s*name|f\.?\s*(?:id|name)|farmer\s*(?:code|id|name)|member\s*(?:code|id|name)|milk\s*type|qty(?:\s*\(lt\))?|quantity|weight|fat|s\.?n\.?f\.?|snf|protein|prot\.?|prt|added\s*water|water|rt|rate(?:\s*\/\s*l(?:tr?|t)?)?|amt|total\s*(?:amount|amt)?|amount|cens|user|print(?:\s*time)?)\b\s*[:\-.]/i;

const NOISE_OVERLAY_REGEX =
  /^(?:reels|#\w+|aj\s*ka\s*rate|quality\s*milk|[-=*_.]{4,}|user\s*:\s*\d+|print(?:\s*time)?\s*:|cens\s*:|amul\s*amcs)$/i;

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function sliceAfterLabelOnSameLine(line: string, matchEndIndex: number): string {
  const remainder = line.slice(matchEndIndex);
  const cleanedLead = remainder.replace(/^[\s:\-.]+/, '');
  const nextLabelMatch = NEXT_LABEL_BOUNDARY_REGEX.exec(cleanedLead);
  if (nextLabelMatch && nextLabelMatch.index > 0) {
    return cleanedLead.slice(0, nextLabelMatch.index).trim();
  }
  return remainder.trim();
}

export function normalizeNumericToken(raw: string): number | null {
  let cleaned = raw
    .replace(/[₹$]/g, '')
    .replace(/\b(?:Rs\.?|INR)\b/gi, '')
    .trim();

  // Support European decimal comma like "4,46" when there is no dot and 1-2 trailing digits,
  // while removing Indian thousands commas like "1,080.40" or "3,145.49".
  if (/^\d{1,3},\d{1,2}$/.test(cleaned) && !cleaned.includes('.')) {
    cleaned = cleaned.replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }

  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function isPrintFooterLine(line: string): boolean {
  return /\b(?:print\s*time|print\s*:|printed\s*on)\b/i.test(line);
}

function extractNumberNearLabel(
  indexedLines: { text: string; blockIndex: number }[],
  labelRegex: RegExp,
  options: {
    min: number;
    max: number;
    excludedLineRegex?: RegExp;
  }
): ExtractedField<number> {
  for (let i = 0; i < indexedLines.length; i += 1) {
    const { text: line, blockIndex } = indexedLines[i];
    if (options.excludedLineRegex?.test(line)) {
      continue;
    }

    const labelMatch = labelRegex.exec(line);
    if (!labelMatch) continue;

    const sameLineSlice = sliceAfterLabelOnSameLine(
      line,
      labelMatch.index + labelMatch[0].length
    );

    // Strip dotted leaders (e.g., "QTY ....... 4.98 lt") before token extraction
    const dotCleanedSlice = sameLineSlice
      .replace(/\.{2,}/g, ' ')
      .replace(/^[\s:\-=]+/, '')
      .trim();

    // Detect partially masked / unreadable amount characters (e.g., "AMOUNT : .50" or "???")
    if (/^[?*.]+\d*$/.test(dotCleanedSlice) || /\?{2,}/.test(dotCleanedSlice)) {
      return missingField<number>();
    }

    // Match currency/number tokens safely while ignoring tokens starting with bare decimal point ".50"
    const numMatch = dotCleanedSlice.match(
      /(?:Rs\.?|INR|₹)?\s*((?:\d{1,3}(?:,\d{2,3})*|\d+)(?:[.,]\d+)?)/i
    );
    if (numMatch && !dotCleanedSlice.startsWith(`.${numMatch[1]}`)) {
      const val = normalizeNumericToken(numMatch[1]);
      if (val !== null && val >= options.min && val <= options.max) {
        return makeField(val, 94, {
          rawText: line,
          sourceBlockIndex: blockIndex,
        });
      }
    }

    if (i + 1 < indexedLines.length) {
      const next = indexedLines[i + 1];
      const nextLineNumMatch = next.text.match(
        /^(?:Rs\.?|INR|₹)?\s*(\d[\d,]*[.,]?\d*)\s*(?:L|Lt|Ltr|Litre|Litres|%|\/L|INR)?$/i
      );
      if (nextLineNumMatch) {
        const val = normalizeNumericToken(nextLineNumMatch[1]);
        if (val !== null && val >= options.min && val <= options.max) {
          return makeField(val, 74, {
            rawText: `${line} -> ${next.text}`,
            sourceBlockIndex: next.blockIndex,
            forceUncertain: true,
          });
        }
      }
    }
  }

  return missingField<number>();
}

function extractTextNearLabel(
  indexedLines: { text: string; blockIndex: number }[],
  labelRegex: RegExp,
  options: {
    minLength?: number;
    stopAtNextLabel?: boolean;
    joinWrappedParen?: boolean;
    stripBracketSuffix?: boolean;
    excludedLineRegex?: RegExp;
  } = {}
): ExtractedField<string> {
  const minLength = options.minLength ?? 2;

  for (let i = 0; i < indexedLines.length; i += 1) {
    const { text: line, blockIndex } = indexedLines[i];
    if (options.excludedLineRegex?.test(line)) {
      continue;
    }

    const match = labelRegex.exec(line);
    if (!match) continue;

    const rawSlice = options.stopAtNextLabel
      ? sliceAfterLabelOnSameLine(line, match.index + match[0].length)
      : line.slice(match.index + match[0].length);

    let after = rawSlice
      .replace(/\.{2,}/g, ' ')
      .replace(/^[\s:\-#=]+/, '')
      .trim();

    if (options.stripBracketSuffix) {
      after = after.replace(/\[[^\]]*\]$/, '').trim();
    }

    // Handle society IDs wrapping across lines, e.g., "MANJHANPUR DUA (16" + "699)"
    if (
      options.joinWrappedParen &&
      /\(\d{1,4}$/.test(after) &&
      i + 1 < indexedLines.length &&
      /^\d{1,5}\)$/.test(indexedLines[i + 1].text.trim())
    ) {
      after = `${after}${indexedLines[i + 1].text.trim()}`;
    }

    if (after.length >= minLength && !/^\?+$/.test(after)) {
      const score = after.length >= minLength ? 92 : 70;
      return makeField(after, score, {
        rawText: line,
        sourceBlockIndex: blockIndex,
      });
    }

    if (i + 1 < indexedLines.length) {
      const next = indexedLines[i + 1];
      const nextClean = next.text.trim();
      if (
        nextClean.length >= minLength &&
        !NEXT_LABEL_BOUNDARY_REGEX.test(nextClean) &&
        !NOISE_OVERLAY_REGEX.test(nextClean)
      ) {
        return makeField(nextClean, 72, {
          rawText: `${line} -> ${nextClean}`,
          sourceBlockIndex: next.blockIndex,
          forceUncertain: true,
        });
      }
    }
  }

  return missingField<string>();
}

function toIsoDate(yearStr: string, monthStr: string, dayStr: string): string | null {
  const yearNum = yearStr.length === 2 ? Number(`20${yearStr}`) : Number(yearStr);
  const month = Number.parseInt(monthStr, 10);
  const day = Number.parseInt(dayStr, 10);
  if (
    !Number.isFinite(yearNum) ||
    yearNum < 2000 ||
    yearNum > 2099 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  return `${yearNum}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function extractDate(
  indexedLines: { text: string; blockIndex: number }[]
): ExtractedField<string> {
  // Explicitly prefer lines labeled Date/Dt while excluding Print Time footer timestamps
  const dateLabeled = indexedLines.filter(
    (item) => /\b(date|dt)\b/i.test(item.text) && !isPrintFooterLine(item.text)
  );
  const nonFooter = indexedLines.filter((item) => !isPrintFooterLine(item.text));
  const prioritized = [...dateLabeled, ...nonFooter, ...indexedLines];

  for (const { text: line, blockIndex } of prioritized) {
    const hasLabel = /\b(date|dt)\b/i.test(line) && !isPrintFooterLine(line);
    const baseScore = hasLabel ? 94 : isPrintFooterLine(line) ? 62 : 74;
    const forceUncertain = !hasLabel;

    const isoMatch = line.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
    if (isoMatch) {
      const iso = toIsoDate(isoMatch[1], isoMatch[2], isoMatch[3]);
      if (iso) {
        return makeField(iso, baseScore, {
          rawText: line,
          sourceBlockIndex: blockIndex,
          forceUncertain,
        });
      }
    }

    const dmyMatch = line.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/);
    if (dmyMatch) {
      const iso = toIsoDate(dmyMatch[3], dmyMatch[2], dmyMatch[1]);
      if (iso) {
        return makeField(iso, baseScore, {
          rawText: line,
          sourceBlockIndex: blockIndex,
          forceUncertain,
        });
      }
    }

    // Space-separated analyzer format: "Date : 04 01 10"
    if (hasLabel) {
      const spacedMatch = line.match(/\b(\d{2})\s+(\d{2})\s+(\d{2,4})\b/);
      if (spacedMatch) {
        const iso = toIsoDate(spacedMatch[3], spacedMatch[2], spacedMatch[1]);
        if (iso) {
          return makeField(iso, 88, {
            rawText: line,
            sourceBlockIndex: blockIndex,
          });
        }
      }
    }

    const namedMatch = line.match(
      /\b(\d{1,2})[\s-]+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]+(20\d{2}|\d{2})\b/i
    );
    if (namedMatch) {
      const month = MONTH_MAP[namedMatch[2].toLowerCase().slice(0, 3)];
      if (month) {
        const iso = toIsoDate(namedMatch[3], month, namedMatch[1]);
        if (iso) {
          return makeField(iso, baseScore, {
            rawText: line,
            sourceBlockIndex: blockIndex,
            forceUncertain,
          });
        }
      }
    }
  }

  return missingField<string>();
}

function extractShift(
  indexedLines: { text: string; blockIndex: number }[]
): ExtractedField<MilkShift> {
  // 1. Explicit Shift / Session / Time : AM|PM lines
  for (const { text: line, blockIndex } of indexedLines) {
    if (isPrintFooterLine(line)) continue;

    if (/\b(?:shift|session)\b/i.test(line)) {
      const slice = sliceAfterLabelOnSameLine(
        line,
        line.search(/\b(?:shift|session)\b/i) + 5
      );
      if (/\b(?:morning|morn|am|m)\b/i.test(slice)) {
        return makeField('Morning', 95, { rawText: line, sourceBlockIndex: blockIndex });
      }
      if (/\b(?:evening|eve|pm|e)\b/i.test(slice)) {
        return makeField('Evening', 95, { rawText: line, sourceBlockIndex: blockIndex });
      }
    }

    // Date line suffix: "Date:04-11-2026 (E)" or "(M)"
    if (/\b(?:date|dt)\b/i.test(line)) {
      if (/\(\s*M\s*\)/i.test(line) || /\b(?:morning|morn)\b/i.test(line)) {
        return makeField('Morning', 93, { rawText: line, sourceBlockIndex: blockIndex });
      }
      if (/\(\s*E\s*\)/i.test(line) || /\b(?:evening|eve)\b/i.test(line)) {
        return makeField('Evening', 93, { rawText: line, sourceBlockIndex: blockIndex });
      }
    }

    // "Time : PM" / "Time : AM"
    if (/^\s*time\s*[:\-]/i.test(line)) {
      if (/\bAM\b/i.test(line)) {
        return makeField('Morning', 90, { rawText: line, sourceBlockIndex: blockIndex });
      }
      if (/\bPM\b/i.test(line)) {
        return makeField('Evening', 90, { rawText: line, sourceBlockIndex: blockIndex });
      }
    }
  }

  // 2. General text Morning / Evening
  for (const { text: line, blockIndex } of indexedLines) {
    if (/\b(morning|morn|காலை)\b/i.test(line)) {
      return makeField('Morning', 80, {
        rawText: line,
        sourceBlockIndex: blockIndex,
        forceUncertain: true,
      });
    }
    if (/\b(evening|eve|மாலை)\b/i.test(line)) {
      return makeField('Evening', 80, {
        rawText: line,
        sourceBlockIndex: blockIndex,
        forceUncertain: true,
      });
    }
  }

  // 3. Soft fallback from Print Time hour (e.g., 18:44 -> Evening, 07:37 -> Morning)
  for (const { text: line, blockIndex } of indexedLines) {
    if (isPrintFooterLine(line)) {
      const hourMatch = line.match(/\b(\d{1,2}):\d{2}(?:\s*(AM|PM))?/i);
      if (hourMatch) {
        const mer = hourMatch[2]?.toUpperCase();
        const hour = Number.parseInt(hourMatch[1], 10);
        if (mer === 'AM' || (!mer && hour >= 4 && hour < 12)) {
          return makeField('Morning', 65, {
            rawText: line,
            sourceBlockIndex: blockIndex,
            forceUncertain: true,
          });
        }
        if (mer === 'PM' || (!mer && hour >= 13 && hour <= 23)) {
          return makeField('Evening', 65, {
            rawText: line,
            sourceBlockIndex: blockIndex,
            forceUncertain: true,
          });
        }
      }
    }
  }

  return missingField<MilkShift>();
}

function extractMilkType(
  indexedLines: { text: string; blockIndex: number }[]
): ExtractedField<MilkType> {
  // 1. Labeled line: "MILK TYPE : MIX" or "MILK TYPE ... COW"
  for (const { text: line, blockIndex } of indexedLines) {
    if (/\b(milk\s*type|cattle|animal|type)\b/i.test(line)) {
      if (/\b(buffalo|buff|baffalo)\b/i.test(line)) {
        return makeField('Buffalo', 94, { rawText: line, sourceBlockIndex: blockIndex });
      }
      if (/\b(cow)\b/i.test(line)) {
        return makeField('Cow', 94, { rawText: line, sourceBlockIndex: blockIndex });
      }
      if (/\b(mixed|mix)\b/i.test(line)) {
        return makeField('Mixed', 94, { rawText: line, sourceBlockIndex: blockIndex });
      }
    }
  }

  // 2. Bracket tag on Quantity line: "Qty(Lt):4.46 [Buff]" / "[Cow]" / "[Buffalo]"
  for (const { text: line, blockIndex } of indexedLines) {
    const bracketMatch = line.match(/[\[(【]\s*([a-zA-Z?]+)\s*[\])】]/);
    if (bracketMatch) {
      const token = bracketMatch[1].toLowerCase();
      if (token.startsWith('buff') || token === 'b' || token === 'bf') {
        return makeField('Buffalo', 92, { rawText: line, sourceBlockIndex: blockIndex });
      }
      if (token === 'cow' || token === 'c') {
        return makeField('Cow', 92, { rawText: line, sourceBlockIndex: blockIndex });
      }
      if (token === 'mix' || token === 'mixed') {
        return makeField('Mixed', 92, { rawText: line, sourceBlockIndex: blockIndex });
      }
      // Garbled bracket like "[Ed(F?)]" -> deliberately leave missing instead of guessing
    }
  }

  // 3. Unlabeled single occurrence in body
  const joined = indexedLines.map((i) => i.text).join(' ');
  const hasBuffalo = /\b(buffalo|buff|எருமை)\b/i.test(joined);
  const hasCow = /\b(cow|பசு)\b/i.test(joined);
  const hasMixed = /\b(mixed)\b/i.test(joined);

  const count = [hasBuffalo, hasCow, hasMixed].filter(Boolean).length;
  if (count === 1) {
    if (hasBuffalo) return makeField('Buffalo', 75, { forceUncertain: true });
    if (hasCow) return makeField('Cow', 75, { forceUncertain: true });
    if (hasMixed) return makeField('Mixed', 75, { forceUncertain: true });
  }

  return missingField<MilkType>();
}

function extractSocietyName(
  indexedLines: { text: string; blockIndex: number }[],
  format: DetectedBillFormat
): ExtractedField<string> {
  // 1. AMUL / Generic "Society Name : ...", DCS "DCS NAME: ...", Dairy/Center Name
  const labeled = extractTextNearLabel(
    indexedLines,
    /\b(?:society\s*name|d\.?c\.?s\.?\s*name|dairy\s*name|center\s*name|centre\s*name)\b/i,
    {
      minLength: 3,
      joinWrappedParen: true,
      stripBracketSuffix: false,
      stopAtNextLabel: true,
    }
  );
  if (labeled.value) {
    return labeled;
  }

  // 2. Top clean organization line (avoiding noise banners or generic slip titles)
  for (const { text: line, blockIndex } of indexedLines.slice(0, 5)) {
    const clean = line.replace(/^[-=*.\s]+|[-=*.\s]+$/g, '').trim();
    if (!clean || clean.length < 4) continue;
    if (NOISE_OVERLAY_REGEX.test(clean)) continue;
    if (/^(milk\s*purchase\s*slip|duplicate\s*slip|farmer\s*collection\s*slip|unknown\s*farmer|0+)$/i.test(clean)) {
      continue;
    }

    const colonMatch = clean.match(/^(?:society|dairy|center|centre|mandali)\s*[:\-]\s*(.+)$/i);
    if (colonMatch && colonMatch[1].trim().length >= 3) {
      return makeField(colonMatch[1].trim(), 90, {
        rawText: line,
        sourceBlockIndex: blockIndex,
      });
    }

    if (
      /\b(society|dairy|sahakari|mandali|producers|milk\s*union|thermostatics|farm|amul|sangam|சங்கம்)\b/i.test(
        clean
      ) &&
      !/\b(print|user|date|code|fat|snf|qty|rate|amount)\b/i.test(clean)
    ) {
      return makeField(clean, 88, {
        rawText: line,
        sourceBlockIndex: blockIndex,
      });
    }
  }

  // 3. Mobile AMCU top organization fallback (first clean alpha header line)
  if (format.family === 'mobile_amcu') {
    for (const { text: line, blockIndex } of indexedLines.slice(0, 3)) {
      const clean = line.trim();
      if (
        clean.length >= 4 &&
        /[a-zA-Z]{3,}/.test(clean) &&
        !/^(unknown\s*farmer|date|time|qty|fat|snf)/i.test(clean)
      ) {
        return makeField(clean, 78, {
          rawText: line,
          sourceBlockIndex: blockIndex,
          forceUncertain: true,
        });
      }
    }
  }

  return missingField<string>();
}

function extractFarmerName(
  indexedLines: { text: string; blockIndex: number }[]
): ExtractedField<string> {
  // Explicitly match Farmer Name / Member Name / F. NAME / bare Name: while avoiding Society Name & DCS Name
  const matched = extractTextNearLabel(
    indexedLines,
    /\b(?:farmer\s*name|member\s*name|producer\s*name|f\.?\s*name|(?<!society\s)(?<!dcs\s)(?<!dairy\s)(?<!center\s)name)\b/i,
    {
      minLength: 2,
      stopAtNextLabel: true,
      excludedLineRegex: /\b(?:society\s*name|d\.?c\.?s\.?\s*name|dairy\s*name|center\s*name)\b/i,
    }
  );

  if (!matched.value) {
    return missingField<string>();
  }

  // Receipts like download (3).jpeg sometimes print farmer code inside Name (e.g. "000069")
  if (/^\d+$/.test(matched.value)) {
    return makeField(matched.value, 68, {
      rawText: matched.rawText,
      sourceBlockIndex: matched.sourceBlockIndex,
      forceUncertain: true,
    });
  }

  return matched;
}

/**
 * Pure multi-format parser for dairy society milk collection bill blocks.
 * Strictly digitizes printed values without inventing missing fields or calculating payments.
 */
export function parseDairyBillText(blocks: string[]): OcrBillExtraction {
  const rawText = blocks.join('\n').trim();
  const segmented = splitIntoReceiptSegments(blocks);
  const indexedLines = segmented.indexedLines;
  const lines = segmented.primaryLines;

  const format = detectBillFormat(lines);
  const warnings: string[] = [...format.warnings];

  if (lines.length === 0) {
    warnings.push(
      'No readable text was detected in this image. Please retake in bright light or enter values manually.'
    );
  }

  if (segmented.segmentCount > 1) {
    warnings.push(
      `Multiple milk slips (${segmented.segmentCount}) were detected in one photo. Showing the primary slip — verify values match the record you want.`
    );
  }

  const societyName = extractSocietyName(indexedLines, format);

  const billNumber = extractTextNearLabel(
    indexedLines,
    /\b(?:bill\s*no\.?|receipt\s*no\.?|slip\s*no\.?|challan\s*no\.?|vch\s*no\.?|record\s*no\.?|sr\.?\s*no\.?)\b/i,
    {
      minLength: 2,
      stopAtNextLabel: true,
      excludedLineRegex: /\b(?:invoice\s*no|veh\.?\s*no|card\s*no)\b/i,
    }
  );

  const farmerCode = extractTextNearLabel(
    indexedLines,
    /\b(?:farmer\s*(?:code|id)|member\s*(?:code|id)|mem\.?\s*no\.?|f\.?\s*id|(?<!sr\.?\s)code(?:\s*no\.?)?|a\/c\s*no\.?)\b/i,
    {
      minLength: 2,
      stopAtNextLabel: true,
    }
  );

  const farmerName = extractFarmerName(indexedLines);
  const collectionDate = extractDate(indexedLines);
  const shift = extractShift(indexedLines);
  const milkType = extractMilkType(indexedLines);

  const quantityLiters = extractNumberNearLabel(
    indexedLines,
    /\b(?:milk\s*qty|qty(?:\s*\(lt\))?|quantity|weight|litres|liters|ltrs?|wt\.?)\b/i,
    { min: 0.05, max: 5000 }
  );

  const fatPercent = extractNumberNearLabel(indexedLines, /\b(?:fat)\b/i, {
    min: 1.0,
    max: 16.0,
  });

  const snfPercent = extractNumberNearLabel(indexedLines, /\b(?:s\.?n\.?f\.?)\b/i, {
    min: 4.0,
    max: 16.0,
  });

  const proteinPercent = extractNumberNearLabel(
    indexedLines,
    /\b(?:protein|prot\.?|prt)\b/i,
    { min: 1.0, max: 10.0 }
  );

  const waterStatus = extractTextNearLabel(
    indexedLines,
    /\b(?:added\s*water|water(?:\s*%|content)?)\b/i,
    {
      minLength: 1,
      stopAtNextLabel: true,
    }
  );

  const ratePerLiter = extractNumberNearLabel(
    indexedLines,
    /\b(?:rate(?:\s*\/\s*l(?:tr?|t)?)?|price(?:\s*\/\s*l)?|rs\.?\s*\/\s*l|rt)\b/i,
    {
      min: 5,
      max: 500,
      excludedLineRegex: /^(?:aj\s*ka\s*rate|print\s*time)/i,
    }
  );

  let totalAmount = extractNumberNearLabel(
    indexedLines,
    /\b(?:total\s*(?:amount|amt|rs|payment)?|net\s*(?:amount|payable)|payable(?:\s*amount)?|grand\s*total|amount|amt)\b/i,
    {
      min: 1,
      max: 500000,
      excludedLineRegex: /\btaxable\s*amount\b/i,
    }
  );

  // Flag potential OCR misread if printed total differs noticeably from qty * rate,
  // without ever overwriting or calculating the society's printed total.
  if (
    quantityLiters.value !== null &&
    ratePerLiter.value !== null &&
    totalAmount.value !== null
  ) {
    const product = quantityLiters.value * ratePerLiter.value;
    const diff = Math.abs(product - totalAmount.value);
    if (diff > Math.max(2, totalAmount.value * 0.05)) {
      totalAmount = makeField(totalAmount.value, 60, {
        rawText: totalAmount.rawText,
        sourceBlockIndex: totalAmount.sourceBlockIndex,
        forceUncertain: true,
        validationStatus: 'needs_review',
      });
      warnings.push(
        'Extracted Total Amount differs noticeably from Quantity × Rate. Verify all three numbers against your printed bill.'
      );
    }
  }

  return {
    farmerName,
    farmerCode,
    societyName,
    billNumber,
    collectionDate,
    shift,
    milkType,
    quantityLiters,
    fatPercent,
    snfPercent,
    proteinPercent,
    waterStatus,
    ratePerLiter,
    totalAmount,
    rawText,
    recognizedLineCount: lines.length,
    warnings,
    detectedFormat: format.family,
    detectedFormatLabel: format.label,
    formatConfidence: format.confidence,
    isLikelyDairyBill: format.isLikelyDairyBill,
    multiReceiptCount: segmented.segmentCount,
  };
}
