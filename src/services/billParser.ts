import type { MilkShift, MilkType } from '@/types/dairy';
import type { ExtractedField, OcrBillExtraction } from '@/types/ocr';

function missingField<T>(): ExtractedField<T> {
  return { value: null, confidence: 'missing' };
}

function normalizeNumericToken(raw: string): number | null {
  const cleaned = raw
    .replace(/[₹$]/g, '')
    .replace(/\bRs\.?\b/gi, '')
    .replace(/,/g, '')
    .trim();
  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function extractNumberNearLabel(
  lines: string[],
  labelRegex: RegExp,
  options: { min: number; max: number }
): ExtractedField<number> {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const labelMatch = labelRegex.exec(line);
    if (!labelMatch) continue;

    const afterLabel = line.slice(labelMatch.index + labelMatch[0].length);
    const sameLineNumMatch = afterLabel.match(/(?:Rs\.?|₹)?\s*(\d[\d,]*\.?\d*)/i);
    if (sameLineNumMatch) {
      const val = normalizeNumericToken(sameLineNumMatch[1]);
      if (val !== null && val >= options.min && val <= options.max) {
        return { value: val, confidence: 'high' };
      }
    }

    if (i + 1 < lines.length) {
      const nextLineNumMatch = lines[i + 1].match(
        /^(?:Rs\.?|₹)?\s*(\d[\d,]*\.?\d*)\s*(?:L|Ltr|Litre|Litres|%|\/L)?$/i
      );
      if (nextLineNumMatch) {
        const val = normalizeNumericToken(nextLineNumMatch[1]);
        if (val !== null && val >= options.min && val <= options.max) {
          return { value: val, confidence: 'uncertain' };
        }
      }
    }
  }

  return missingField<number>();
}

function extractTextNearLabel(
  lines: string[],
  labelRegex: RegExp,
  minLength = 2
): ExtractedField<string> {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const match = labelRegex.exec(line);
    if (!match) continue;

    const after = line
      .slice(match.index + match[0].length)
      .replace(/^[\s:\-#.]+/, '')
      .trim();

    if (after.length >= minLength) {
      return { value: after, confidence: 'high' };
    }

    if (i + 1 < lines.length) {
      const next = lines[i + 1].trim();
      if (
        next.length >= minLength &&
        !/^(bill|receipt|slip|date|dt|shift|session|farmer|member|milk|fat|snf|protein|qty|quantity|rate|total|amount)/i.test(
          next
        )
      ) {
        return { value: next, confidence: 'uncertain' };
      }
    }
  }

  return missingField<string>();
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

function toIsoDate(yearStr: string, monthStr: string, dayStr: string): string | null {
  const year = yearStr.length === 2 ? `20${yearStr}` : yearStr;
  const month = Number.parseInt(monthStr, 10);
  const day = Number.parseInt(dayStr, 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function extractDate(lines: string[]): ExtractedField<string> {
  const prioritized = [
    ...lines.filter((line) => /\b(date|dt)\b/i.test(line)),
    ...lines,
  ];

  for (const line of prioritized) {
    const hasLabel = /\b(date|dt)\b/i.test(line);

    const isoMatch = line.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
    if (isoMatch) {
      const iso = toIsoDate(isoMatch[1], isoMatch[2], isoMatch[3]);
      if (iso) return { value: iso, confidence: hasLabel ? 'high' : 'uncertain' };
    }

    const dmyMatch = line.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2}|\d{2})\b/);
    if (dmyMatch) {
      const iso = toIsoDate(dmyMatch[3], dmyMatch[2], dmyMatch[1]);
      if (iso) return { value: iso, confidence: hasLabel ? 'high' : 'uncertain' };
    }

    const namedMatch = line.match(
      /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]+(20\d{2}|\d{2})\b/i
    );
    if (namedMatch) {
      const month = MONTH_MAP[namedMatch[2].toLowerCase().slice(0, 3)];
      if (month) {
        const iso = toIsoDate(namedMatch[3], month, namedMatch[1]);
        if (iso) return { value: iso, confidence: hasLabel ? 'high' : 'uncertain' };
      }
    }
  }

  return missingField<string>();
}

function extractShift(lines: string[]): ExtractedField<MilkShift> {
  for (const line of lines) {
    if (/\b(shift|session)\b/i.test(line)) {
      if (/\b(morning|morn|am)\b/i.test(line)) {
        return { value: 'Morning', confidence: 'high' };
      }
      if (/\b(evening|eve|pm)\b/i.test(line)) {
        return { value: 'Evening', confidence: 'high' };
      }
    }
  }

  const joined = lines.join(' ');
  const hasMorning = /\b(morning|morn)\b/i.test(joined);
  const hasEvening = /\b(evening|eve)\b/i.test(joined);

  if (hasMorning && !hasEvening) {
    return { value: 'Morning', confidence: 'uncertain' };
  }
  if (hasEvening && !hasMorning) {
    return { value: 'Evening', confidence: 'uncertain' };
  }

  return missingField<MilkShift>();
}

function extractMilkType(lines: string[]): ExtractedField<MilkType> {
  for (const line of lines) {
    if (/\b(milk\s*type|cattle|animal|type)\b/i.test(line)) {
      if (/\b(buffalo|buff)\b/i.test(line)) {
        return { value: 'Buffalo', confidence: 'high' };
      }
      if (/\b(cow)\b/i.test(line)) {
        return { value: 'Cow', confidence: 'high' };
      }
      if (/\b(mixed|mix)\b/i.test(line)) {
        return { value: 'Mixed', confidence: 'high' };
      }
    }
  }

  const joined = lines.join(' ');
  const hasBuffalo = /\b(buffalo|buff)\b/i.test(joined);
  const hasCow = /\b(cow)\b/i.test(joined);
  const hasMixed = /\b(mixed)\b/i.test(joined);

  const count = [hasBuffalo, hasCow, hasMixed].filter(Boolean).length;
  if (count === 1) {
    if (hasBuffalo) return { value: 'Buffalo', confidence: 'uncertain' };
    if (hasCow) return { value: 'Cow', confidence: 'uncertain' };
    if (hasMixed) return { value: 'Mixed', confidence: 'uncertain' };
  }

  return missingField<MilkType>();
}

function extractSocietyName(lines: string[]): ExtractedField<string> {
  // Prefer explicit labeled rows like "Society Name: Shree Ganesh Dairy"
  const labeled = extractTextNearLabel(
    lines,
    /\b(?:society\s*name|dairy\s*name|center\s*name|centre\s*name)\s*[:\-]/i,
    4
  );
  if (labeled.value) {
    return labeled;
  }

  for (const line of lines.slice(0, 4)) {
    const colonMatch = line.match(/^(?:society|dairy|center|centre|mandali)\s*[:\-]\s*(.+)$/i);
    if (colonMatch && colonMatch[1].trim().length >= 4) {
      return { value: colonMatch[1].trim(), confidence: 'high' };
    }

    if (
      /\b(society|dairy|sahakari|mandali|producers|milk\s*union|collection)\b/i.test(
        line
      ) &&
      line.length >= 5
    ) {
      return { value: line.trim(), confidence: 'high' };
    }
  }

  return missingField<string>();
}

/**
 * Pure parser for dairy society bill text blocks.
 * Strictly digitizes printed values without inventing missing fields
 * or calculating total payment amounts.
 */
export function parseDairyBillText(blocks: string[]): OcrBillExtraction {
  const rawText = blocks.join('\n').trim();
  const lines = blocks
    .flatMap((block) => block.split(/\r?\n/))
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const societyName = extractSocietyName(lines);
  const billNumber = extractTextNearLabel(
    lines,
    /\b(?:bill\s*no\.?|receipt\s*no\.?|slip\s*no\.?|challan\s*no\.?|vch\s*no\.?|sr\.?\s*no\.?)\b/i,
    2
  );
  const farmerCode = extractTextNearLabel(
    lines,
    /\b(?:farmer\s*(?:code|id)|member\s*(?:code|id)|mem\.?\s*no\.?|code\s*no\.?|a\/c\s*no\.?|id\s*no\.?)\b/i,
    2
  );
  const farmerName = extractTextNearLabel(
    lines,
    /\b(?:farmer\s*name|member\s*name|producer\s*name|name)\b/i,
    3
  );

  const collectionDate = extractDate(lines);
  const shift = extractShift(lines);
  const milkType = extractMilkType(lines);

  const quantityLiters = extractNumberNearLabel(
    lines,
    /\b(?:milk\s*qty|quantity|qty|litres|liters|ltrs?|wt\.?)\b/i,
    { min: 0.1, max: 5000 }
  );

  const fatPercent = extractNumberNearLabel(lines, /\b(?:fat)\b/i, {
    min: 1.0,
    max: 15.0,
  });

  const snfPercent = extractNumberNearLabel(lines, /\b(?:s\.?n\.?f\.?)\b/i, {
    min: 4.0,
    max: 15.0,
  });

  const proteinPercent = extractNumberNearLabel(
    lines,
    /\b(?:protein|prot\.?|prt)\b/i,
    { min: 1.0, max: 10.0 }
  );

  const waterStatus = extractTextNearLabel(
    lines,
    /\b(?:added\s*water|water(?:\s*%|content)?)\b/i,
    2
  );

  const ratePerLiter = extractNumberNearLabel(
    lines,
    /\b(?:rate(?:\s*\/\s*l(?:tr)?)?|price(?:\s*\/\s*l)?|rs\.?\s*\/\s*l)\b/i,
    { min: 5, max: 500 }
  );

  let totalAmount = extractNumberNearLabel(
    lines,
    /\b(?:total\s*(?:amount|amt|rs|payment)?|net\s*(?:amount|payable)|payable(?:\s*amount)?|grand\s*total|amount|amt)\b/i,
    { min: 1, max: 500000 }
  );

  const warnings: string[] = [];

  if (lines.length === 0) {
    warnings.push(
      'No readable text was detected in this image. Please retake in bright light or enter values manually.'
    );
  }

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
      totalAmount = { value: totalAmount.value, confidence: 'uncertain' };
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
  };
}
