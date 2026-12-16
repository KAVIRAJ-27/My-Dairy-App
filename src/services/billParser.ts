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
  /(?:\b(?:sr\.?\s*no|s\.?\s*no|bill\s*(?:no|number)|b\.?\s*no|record\s*no|receipt\s*(?:no|number)|rcpt\.?\s*no|slip\s*no|challan\s*no|vch\.?\s*no|voucher\s*no|collection\s*no|unique\s*(?:collection\s*)?no|date|dt|shift|session|time|d\.?c\.?s\.?\s*(?:id|code|no|name)|society\s*(?:id|code|no|name)|center\s*(?:id|name)|f\.?\s*(?:id|no|name)|farmer\s*(?:code|id|no|name)|member\s*(?:code|id|no|name)|mem\.?\s*no|milk\s*type|qty(?:\s*\(lt\))?|quantity|weight|fat|s\.?n\.?f\.?|snf|protein|prot\.?|prt|added\s*water|water|unit\s*rate|price\s*\/\s*l(?:tr?)?|rate(?:\s*(?:per|\/)\s*l(?:itre|iter|tr?|t)?)?|rt|gross\s*(?:amount|amt|total|value)|deductions?|other\s*charges?|advance|less|net\s*(?:payable|amount|amt|total)|final\s*(?:amount|payable)|payable(?:\s*amount)?|total\s*(?:milk\s*)?(?:amount|amt|payable)|amt|amount|cens|user|print(?:\s*time)?)\b\s*[:\-.]?|பில்\s*(?:எண்|நம்பர்)|ரசீது\s*(?:எண்|நம்பர்)|உறுப்பினர்|சங்கம்|அளவு|கொழுப்பு|விகிதம்|விலை|தொகை|बिल\s*(?:नं|नंबर|संख्या)|रसीद\s*(?:नं|नंबर)|किसान|सदस्य|मात्रा|फैट|दर|राशि)/i;

const NOISE_OVERLAY_REGEX =
  /^(?:reels|#\w+|aj\s*ka\s*rate|quality\s*milk|[-=*_.]{4,}|user\s*:\s*\d+|print(?:\s*time)?\s*:|cens\s*:|amul\s*amcs)$/i;

const COLUMN_HEADER_SIGNAL_REGEX =
  /\b(?:qty|quantity|weight|fat|snf|s\.?n\.?f|protein|prot|water|rate|rt|gross|deduction|net|payable|total|amount|amt)\b|அளவு|கொழுப்பு|விகிதம்|விலை|தொகை|मात्रा|फैट|दर|राशि|कुल/gi;

const NON_IDENTIFIER_DATE_REGEX = /^(?:\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|20\d{2}[-/]\d{1,2}[-/]\d{1,2})$/;
const NON_IDENTIFIER_TIME_REGEX = /^\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?$/i;
const NON_IDENTIFIER_QTY_PCT_REGEX = /^\d+(?:[.,]\d+)?\s*(?:l|lt|ltr|litres?|liters?|kg|%)$/i;
const NON_IDENTIFIER_AMOUNT_REGEX = /^(?:₹|rs\.?|inr)\s*[\d,]+(?:\.\d+)?$|^\d[\d,]*\.\d{1,2}$/i;

function isNonIdentifierValue(candidate: string): boolean {
  const s = candidate.trim();
  if (!s || s.includes('?')) return true;
  if (NON_IDENTIFIER_DATE_REGEX.test(s) || NON_IDENTIFIER_TIME_REGEX.test(s)) return true;
  if (NON_IDENTIFIER_QTY_PCT_REGEX.test(s) || NON_IDENTIFIER_AMOUNT_REGEX.test(s)) return true;
  return false;
}

function cleanIdentifierToken(segment: string): string | null {
  const cleaned = segment
    .replace(/\.{2,}/g, ' ')
    .replace(/^[.\s:\-#=]+|[.\s:\-]+$/g, '')
    .trim();
  if (!cleaned) return null;
  const parts = cleaned.split(/\s+/);
  const firstToken = parts[0];
  if (!isNonIdentifierValue(cleaned) && cleaned.length <= 24 && !/[₹%]/.test(cleaned)) {
    if (parts.length === 2 && parts[0].length <= 3 && parts[1].length <= 12 && /^[A-Za-z0-9\-/]+$/.test(parts[0]) && /^[A-Za-z0-9\-/]+$/.test(parts[1])) {
      return cleaned;
    }
    if (parts.every((p) => /^[A-Za-z0-9\-/]+$/.test(p)) && parts.length === 1) {
      return cleaned;
    }
  }
  if (!isNonIdentifierValue(firstToken) && /^[A-Za-z0-9\-/]{1,24}$/.test(firstToken)) {
    return firstToken;
  }
  return null;
}

function extractColumnarPairs(
  indexedLines: { text: string; blockIndex: number }[]
): { key: string; value: string; rawText: string; blockIndex: number }[] {
  const pairs: { key: string; value: string; rawText: string; blockIndex: number }[] = [];
  for (let i = 0; i < indexedLines.length - 1; i += 1) {
    const hdr = indexedLines[i];
    const val = indexedLines[i + 1];
    const sigMatches = hdr.text.match(COLUMN_HEADER_SIGNAL_REGEX);
    if (!sigMatches || sigMatches.length < 2) continue;

    const hdrCols = hdr.text
      .split(/\s*\|\s*|\s{2,}/)
      .map((s) => s.trim())
      .filter(Boolean);
    let valCols = val.text
      .split(/\s*\|\s*|\s{2,}/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (hdrCols.length < 2) continue;
    if (hdrCols.length !== valCols.length) {
      const nums = val.text.match(/(?:₹|Rs\.?|INR)?\s*\d+(?:[.,]\d+)?/gi) ?? [];
      if (nums.length >= 2 && nums.length === hdrCols.length) {
        valCols = nums.map((n) => n.trim());
      }
    }
    if (hdrCols.length === valCols.length && valCols.some((c) => /\d/.test(c))) {
      for (let c = 0; c < hdrCols.length; c += 1) {
        pairs.push({
          key: hdrCols[c],
          value: valCols[c],
          rawText: `${hdr.text} | ${val.text}`,
          blockIndex: val.blockIndex,
        });
      }
    }
  }
  return pairs;
}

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
    rejectPerLitreUnit?: boolean;
    columnarPairs?: { key: string; value: string; rawText: string; blockIndex: number }[];
  }
): ExtractedField<number> {
  if (options.columnarPairs) {
    for (const pair of options.columnarPairs) {
      if (
        options.excludedLineRegex &&
        (options.excludedLineRegex.test(pair.key) || options.excludedLineRegex.test(pair.value))
      ) {
        continue;
      }
      if (
        options.rejectPerLitreUnit &&
        /(?:\/\s*l(?:itre|iter|tr?|t)?\b|per\s*l(?:itre|iter)\b)/i.test(
          `${pair.key} ${pair.value}`
        )
      ) {
        continue;
      }
      if (!labelRegex.test(pair.key)) continue;
      if (/\?/.test(pair.value) || /^\.\d+$/.test(pair.value)) {
        return missingField<number>();
      }
      const numMatch = pair.value.match(
        /(?:Rs\.?|INR|₹)?\s*((?:\d{1,3}(?:,\d{2,3})*|\d+)(?:[.,]\d+)?)/i
      );
      if (numMatch) {
        const val = normalizeNumericToken(numMatch[1]);
        if (val !== null && val >= options.min && val <= options.max) {
          return makeField(val, 91, {
            rawText: pair.rawText,
            sourceBlockIndex: pair.blockIndex,
          });
        }
      }
    }
  }

  for (let i = 0; i < indexedLines.length; i += 1) {
    const { text: line, blockIndex } = indexedLines[i];
    const flags = labelRegex.flags.includes('g')
      ? labelRegex.flags
      : `${labelRegex.flags}g`;
    const globalRegex = new RegExp(labelRegex.source, flags);

    let labelMatch: RegExpExecArray | null;
    while ((labelMatch = globalRegex.exec(line)) !== null) {
      const sameLineSlice = sliceAfterLabelOnSameLine(
        line,
        labelMatch.index + labelMatch[0].length
      );
      const contextWindow = `${line.slice(Math.max(0, labelMatch.index - 14), labelMatch.index + labelMatch[0].length)} ${sameLineSlice}`;

      if (
        options.excludedLineRegex &&
        options.excludedLineRegex.test(line) &&
        options.excludedLineRegex.test(contextWindow)
      ) {
        continue;
      }

      if (
        options.rejectPerLitreUnit &&
        /(?:\/\s*l(?:itre|iter|tr?|t)?\b|per\s*l(?:itre|iter)\b)/i.test(contextWindow)
      ) {
        continue;
      }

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

      if (i + 1 < indexedLines.length && !dotCleanedSlice) {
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
  }

  return missingField<number>();
}

function extractIdentifierNearLabel(
  indexedLines: { text: string; blockIndex: number }[],
  labelRegex: RegExp,
  options: {
    minLength?: number;
    excludedLineRegex?: RegExp;
    columnarPairs?: { key: string; value: string; rawText: string; blockIndex: number }[];
  } = {}
): ExtractedField<string> {
  const minLength = options.minLength ?? 1;

  if (options.columnarPairs) {
    for (const pair of options.columnarPairs) {
      if (options.excludedLineRegex?.test(pair.key)) continue;
      if (!labelRegex.test(pair.key)) continue;
      const tok = cleanIdentifierToken(pair.value);
      if (tok && tok.length >= minLength && !NOISE_OVERLAY_REGEX.test(tok)) {
        return makeField(tok, 90, {
          rawText: pair.rawText,
          sourceBlockIndex: pair.blockIndex,
        });
      }
    }
  }

  for (const { text: line, blockIndex } of indexedLines) {
    if (options.excludedLineRegex?.test(line)) continue;
    const match = labelRegex.exec(line);
    if (!match) continue;
    const slice = sliceAfterLabelOnSameLine(line, match.index + match[0].length);
    const tok = cleanIdentifierToken(slice);
    if (tok && tok.length >= minLength && !NOISE_OVERLAY_REGEX.test(tok)) {
      return makeField(tok, 92, {
        rawText: line,
        sourceBlockIndex: blockIndex,
      });
    }
  }

  return missingField<string>();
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
    (item) => (/\b(date|dt)\b/i.test(item.text) || /தேதி|दिनांक|तारीख/.test(item.text)) && !isPrintFooterLine(item.text)
  );
  const nonFooter = indexedLines.filter((item) => !isPrintFooterLine(item.text));
  const prioritized = [...dateLabeled, ...nonFooter, ...indexedLines];

  for (const { text: line, blockIndex } of prioritized) {
    const hasLabel = (/\b(date|dt)\b/i.test(line) || /தேதி|दिनांक|तारीख/.test(line)) && !isPrintFooterLine(line);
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

    if (/\b(?:shift|session)\b|நேரம்|पाली|शिफ्ट/i.test(line)) {
      const mShift = /\b(?:shift|session)\b|நேரம்|पाली|शिफ्ट/i.exec(line);
      const slice = sliceAfterLabelOnSameLine(
        line,
        (mShift?.index ?? 0) + (mShift?.[0].length ?? 5)
      );
      if (/\b(?:morning|morn|am|m)\b|காலை|प्रातः|सुबह/i.test(slice)) {
        return makeField('Morning', 95, { rawText: line, sourceBlockIndex: blockIndex });
      }
      if (/\b(?:evening|eve|pm|e)\b|மாலை|சாயங்காலம்|सायं|शाम/i.test(slice)) {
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
    if (/\b(morning|morn)\b|காலை|प्रातः|सुबह/i.test(line)) {
      return makeField('Morning', 80, {
        rawText: line,
        sourceBlockIndex: blockIndex,
        forceUncertain: true,
      });
    }
    if (/\b(evening|eve)\b|மாலை|சாயங்காலம்|सायं|शाम/i.test(line)) {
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

  // 3. Unlabeled single occurrence in body (English, Tamil, Hindi)
  const joined = indexedLines.map((i) => i.text).join(' ');
  const hasBuffalo = /\b(buffalo|buff)\b|எருமை|भैंस/i.test(joined);
  const hasCow = /\b(cow)\b|பசு|गाय/i.test(joined);
  const hasMixed = /\b(mixed)\b|கலப்பு|மிக்ஸ்|मिश्रित|मिक्स/i.test(joined);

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
  // 1. AMUL / Generic "Society Name : ...", DCS "DCS NAME: ...", Dairy/Center Name (English, Tamil, Hindi)
  const labeled = extractTextNearLabel(
    indexedLines,
    /\b(?:society\s*name|d\.?c\.?s\.?\s*name|dairy\s*name|center\s*name|centre\s*name)\b|சங்கம்\s*பெயர்|சங்கம்|பால்\s*சங்கம்|डेयरी\s*नाम|समिति\s*नाम/i,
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
  // Farmer Name is strictly optional; match Farmer/Member Name without matching Society/DCS Name
  const matched = extractTextNearLabel(
    indexedLines,
    /\b(?:farmer\s*name|member\s*name|producer\s*name|f\.?\s*name|(?<!society\s)(?<!dcs\s)(?<!dairy\s)(?<!center\s)(?<!centre\s)name)\b|உறுப்பினர்\s*பெயர்|விவசாயி\s*பெயர்|(?<!சங்கம்\s)(?<!பால்\s)பெயர்|किसान\s*(?:का\s*)?नाम|सदस्य\s*(?:का\s*)?नाम/i,
    {
      minLength: 2,
      stopAtNextLabel: true,
      excludedLineRegex: /\b(?:society\s*name|d\.?c\.?s\.?\s*name|dairy\s*name|center\s*name|centre\s*name)\b/i,
    }
  );

  if (!matched.value || isNonIdentifierValue(matched.value)) {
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
  const columnarPairs = extractColumnarPairs(indexedLines);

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

  const societyId = extractIdentifierNearLabel(
    indexedLines,
    /\b(?:d\.?c\.?s\.?\s*(?:id|code|no\.?)|society\s*(?:id|code|no\.?)|soc\.?\s*(?:id|no\.?)|center\s*(?:id|code)|centre\s*(?:id|code)|booth\s*(?:id|no\.?))\b|சங்க\s*(?:எண்|ஐடி|குறியீடு)|समिति\s*(?:आईडी|कोड|सं\.?)/i,
    { minLength: 2, columnarPairs }
  );

  const explicitBillNumber = extractIdentifierNearLabel(
    indexedLines,
    /\b(?:unique\s*(?:collection\s*)?(?:no\.?|id|number)|collection\s*(?:no\.?|id|number)|coll\.?\s*no\.?|bill\s*(?:no\.?|number)|b\.?\s*no\.?|receipt\s*(?:no\.?|number)|rcpt\.?\s*no\.?|r\.?\s*no\.?|slip\s*(?:no\.?|number)|challan\s*(?:no\.?|number)|vch\.?\s*no\.?|voucher\s*(?:no\.?|number)|record\s*(?:no\.?|number)|rec\.?\s*no\.?|ref\.?\s*no\.?|sr\.?\s*no\.?|s\.?\s*no\.?)\b|பில்\s*(?:எண்|நம்பர்)|ரசீது\s*(?:எண்|நம்பர்)|சேகரிப்பு\s*(?:எண்|நம்பர்)|வரிசை\s*(?:எண்|நம்பர்)|बिल\s*(?:नं\.?|नंबर|संख्या)|रसीद\s*(?:नं\.?|नंबर|संख्या)|पर्ची\s*(?:नं\.?|संख्या)|कलेक्शन\s*(?:नं\.?|नंबर)|क्रम\s*(?:सं\.?|संख्या)/i,
    {
      minLength: 1,
      excludedLineRegex: /\b(?:invoice\s*no|veh\.?\s*no|card\s*no)\b/i,
      columnarPairs,
    }
  );

  const farmerCode = extractIdentifierNearLabel(
    indexedLines,
    /\b(?:farmer\s*(?:code|id|no\.?|number)|member\s*(?:code|id|no\.?|number)|mem\.?\s*(?:no\.?|id|code)|producer\s*(?:id|no\.?|code)|f\.?\s*(?:id|no\.?|code)|m\.?\s*(?:id|no\.?)|(?<!sr\.?\s)(?<!dcs\s)(?<!society\s)(?<!ifsc\s)(?<!pin\s)(?<!qr\s)code(?:\s*no\.?)?|a\/c\s*no\.?)\b|உறுப்பினர்\s*(?:எண்|குறியீடு|ஐடி)|விவசாயி\s*(?:எண்|குறியீடு|ஐடி)|किसान\s*(?:कोड|नं\.?|आईडी|संख्या)|सदस्य\s*(?:कोड|नं\.?|आईडी|संख्या)/i,
    {
      minLength: 1,
      excludedLineRegex: /\b(?:d\.?c\.?s\.?\s*code|society\s*code|ifsc\s*code|pin\s*code|qr\s*code)\b/i,
      columnarPairs,
    }
  );

  const extraIdentifiers: Record<string, string> = {};
  if (explicitBillNumber.value !== null) {
    extraIdentifiers['Bill / Receipt No.'] = explicitBillNumber.value;
  }
  if (societyId.value !== null) {
    extraIdentifiers['Society / DCS ID'] = societyId.value;
  }
  if (farmerCode.value !== null) {
    extraIdentifiers['Farmer / Member No.'] = farmerCode.value;
  }

  const billNumber: ExtractedField<string> =
    explicitBillNumber.value !== null
      ? explicitBillNumber
      : societyId.value !== null
        ? makeField(societyId.value, 85, {
            rawText: societyId.rawText,
            sourceBlockIndex: societyId.sourceBlockIndex,
          })
        : explicitBillNumber;

  const farmerName = extractFarmerName(indexedLines);
  const collectionDate = extractDate(indexedLines);
  const shift = extractShift(indexedLines);
  const milkType = extractMilkType(indexedLines);

  const quantityLiters = extractNumberNearLabel(
    indexedLines,
    /\b(?:milk\s*qty|qty(?:\s*\(lt\))?|quantity|weight|litres|liters|ltrs?|wt\.?)\b|அளவு|பால்\s*அளவு|எடை|मात्रा|दूध\s*मात्रा|वजन/i,
    { min: 0.05, max: 5000, columnarPairs }
  );

  const fatPercent = extractNumberNearLabel(
    indexedLines,
    /\b(?:fat)\b|கொழுப்பு|फैट|वसा/i,
    { min: 0.5, max: 20.0, columnarPairs }
  );

  const snfPercent = extractNumberNearLabel(
    indexedLines,
    /\b(?:s\.?n\.?f\.?)\b|எஸ்\.?என்\.?எப்|एस\.?एन\.?एफ/i,
    { min: 3.0, max: 20.0, columnarPairs }
  );

  const proteinPercent = extractNumberNearLabel(
    indexedLines,
    /\b(?:protein|prot\.?|prt)\b|புரதம்|प्रोटीन/i,
    { min: 0.5, max: 15.0, columnarPairs }
  );

  const waterStatus = extractTextNearLabel(
    indexedLines,
    /\b(?:added\s*water|water(?:\s*%|content)?)\b|தண்ணீர்|நீர்|पानी|जल/i,
    {
      minLength: 1,
      stopAtNextLabel: true,
    }
  );

  let ratePerLiter = extractNumberNearLabel(
    indexedLines,
    /\b(?:rate\s*(?:per|\/)\s*l(?:itre|iter|tr?|t)?|price\s*(?:per|\/)\s*l(?:itre|iter|tr?|t)?|unit\s*rate|avg\.?\s*rate|rs\.?\s*\/\s*l(?:tr?)?|rate|rt)\b|லிட்டர்\s*விலை|விகிதம்|விலை|प्रति\s*लीटर\s*दर|दर|मूल्य|रेट/i,
    {
      min: 1,
      max: 500,
      excludedLineRegex: /\b(?:aj\s*ka\s*rate|print\s*time|gross|deduction|net\s*payable|payable|total\s*amount)\b/i,
      columnarPairs,
    }
  );

  const grossAmount = extractNumberNearLabel(
    indexedLines,
    /\b(?:gross\s*(?:amount|amt|total|payable|value)|milk\s*(?:amount|value)|sub\s*total)\b|மொத்த\s*மதிப்பு|பால்\s*தொகை|सकल\s*राशि|दूध\s*राशि/i,
    { min: 0.01, max: 500000, rejectPerLitreUnit: true, columnarPairs }
  );

  const deductionsAmount = extractNumberNearLabel(
    indexedLines,
    /\b(?:total\s*deductions?|deductions?|other\s*charges?|advance|cattle\s*feed|feed|loan|less)\b|கழிவு|பிடித்தம்|முன்பணம்|कटौती|अग्रिम|अन्य\s*शुल्क/i,
    { min: 0, max: 500000, rejectPerLitreUnit: true, columnarPairs }
  );

  const netPayableAmount = extractNumberNearLabel(
    indexedLines,
    /\b(?:final\s*(?:amount|amt|payable|pay)|net\s*(?:payable|amount|amt|total|pay)|payable\s*(?:amount|amt)?|total\s*payable|grand\s*total)\b|நிகர\s*தொகை|இறுதி\s*தொகை|வழங்க\s*வேண்டிய\s*தொகை|शुद्ध\s*राशि|अंतिम\s*राशि|देय\s*राशि|कुल\s*देय/i,
    {
      min: 0.01,
      max: 500000,
      excludedLineRegex: /\b(?:gross|taxable|rate|per\s*l)\b/i,
      rejectPerLitreUnit: true,
      columnarPairs,
    }
  );

  const explicitTotalAmount = extractNumberNearLabel(
    indexedLines,
    /\b(?:total\s*(?:milk\s*)?(?:amount|amt|rs|payment|value))\b|மொத்த\s*தொகை|மொத்த\s*பணம்|कुल\s*राशि/i,
    {
      min: 0.01,
      max: 500000,
      excludedLineRegex: /\b(?:taxable|deduction|rate|per\s*l)\b/i,
      rejectPerLitreUnit: true,
      columnarPairs,
    }
  );

  const genericAmount = extractNumberNearLabel(
    indexedLines,
    /\b(?:total|amount|amt)\b|தொகை|राशि/i,
    {
      min: 0.01,
      max: 500000,
      excludedLineRegex: /\b(?:gross|deduction|other\s*charges|advance|loan|feed|taxable|rate|unit\s*rate|price\s*\/|per\s*l)\b/i,
      rejectPerLitreUnit: true,
      columnarPairs,
    }
  );

  let totalAmount: ExtractedField<number> =
    netPayableAmount.value !== null
      ? netPayableAmount
      : explicitTotalAmount.value !== null
        ? explicitTotalAmount
        : genericAmount.value !== null
          ? genericAmount
          : grossAmount.value !== null && deductionsAmount.value === null
            ? makeField(grossAmount.value, 82, {
                rawText: grossAmount.rawText,
                sourceBlockIndex: grossAmount.sourceBlockIndex,
              })
            : missingField<number>();

  // Guard against confusing Rate per Litre with Total Amount without silently overwriting either number
  if (
    quantityLiters.value !== null &&
    ratePerLiter.value !== null &&
    totalAmount.value !== null
  ) {
    if (
      quantityLiters.value > 1.25 &&
      totalAmount.value > 0 &&
      totalAmount.value <= ratePerLiter.value * 1.01 &&
      Math.abs(quantityLiters.value * ratePerLiter.value - totalAmount.value) > 5
    ) {
      ratePerLiter = makeField(ratePerLiter.value, 62, {
        rawText: ratePerLiter.rawText,
        sourceBlockIndex: ratePerLiter.sourceBlockIndex,
        forceUncertain: true,
        validationStatus: 'needs_review',
      });
      totalAmount = makeField(totalAmount.value, 62, {
        rawText: totalAmount.rawText,
        sourceBlockIndex: totalAmount.sourceBlockIndex,
        forceUncertain: true,
        validationStatus: 'needs_review',
      });
      warnings.push(
        'Total Amount is not higher than Rate per Litre despite quantity above 1.25 L. Verify Rate vs Total Amount.'
      );
    } else {
      const baseProduct = quantityLiters.value * ratePerLiter.value;
      const ded = deductionsAmount.value ?? 0;
      const bestDiff = Math.min(
        Math.abs(baseProduct - totalAmount.value),
        Math.abs(baseProduct - ded - totalAmount.value)
      );
      if (bestDiff > Math.max(2.5, totalAmount.value * 0.05)) {
        totalAmount = makeField(totalAmount.value, 65, {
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
  }

  return {
    farmerName,
    farmerCode,
    societyName,
    societyId,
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
    grossAmount,
    deductionsAmount,
    totalAmount,
    rawText,
    recognizedLineCount: lines.length,
    warnings,
    detectedFormat: format.family,
    detectedFormatLabel: format.label,
    formatConfidence: format.confidence,
    isLikelyDairyBill: format.isLikelyDairyBill,
    multiReceiptCount: segmented.segmentCount,
    extraIdentifiers: Object.keys(extraIdentifiers).length > 0 ? extraIdentifiers : undefined,
  };
}
