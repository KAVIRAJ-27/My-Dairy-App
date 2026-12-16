import type { BillFormatFamily } from '@/types/ocr';

export interface DetectedBillFormat {
  family: BillFormatFamily;
  label: string;
  confidence: number; // 0..100
  isLikelyDairyBill: boolean;
  warnings: string[];
}

export interface SegmentedLinesResult {
  primaryLines: string[];
  indexedLines: { text: string; blockIndex: number }[];
  segmentCount: number;
  hasLeadingPreviousTail: boolean;
}

const SLIP_HEADER_REGEX =
  /\b(?:milk\s*purchase\s*slip|duplicate\s*slip|farmer\s*collection\s*slip|milk\s*collection\s*slip|milk\s*bill|d\.?c\.?s\.?\s*slip)\b/i;

const RECEIPT_CORE_SCORE_REGEX =
  /\b(?:society\s*name|dcs\s*name|qty|weight|fat|snf|rt|rate|amt|amount|code|f\.?\s*id|record\s*no)\b/i;

/**
 * Splits continuous thermal roll scans (or photos where a prior receipt footer
 * sits above the target slip) into separate receipt segments and selects the
 * most complete segment for primary parsing.
 */
export function splitIntoReceiptSegments(blocks: string[]): SegmentedLinesResult {
  const allIndexed: { text: string; blockIndex: number }[] = [];
  blocks.forEach((block, blockIdx) => {
    const split = block.split(/\r?\n/);
    for (const rawLine of split) {
      const cleaned = rawLine.replace(/\s+/g, ' ').trim();
      if (cleaned) {
        allIndexed.push({ text: cleaned, blockIndex: blockIdx });
      }
    }
  });

  const headerIndices: number[] = [];
  allIndexed.forEach((item, idx) => {
    if (SLIP_HEADER_REGEX.test(item.text)) {
      headerIndices.push(idx);
    }
  });

  if (headerIndices.length === 0) {
    return {
      primaryLines: allIndexed.map((i) => i.text),
      indexedLines: allIndexed,
      segmentCount: allIndexed.length > 0 ? 1 : 0,
      hasLeadingPreviousTail: false,
    };
  }

  // Detect if lines above the first slip header look like the footer of an earlier cut slip
  const firstHeaderIdx = headerIndices[0];
  const leadingSlice = allIndexed.slice(0, firstHeaderIdx);
  const hasLeadingTail =
    leadingSlice.length > 0 &&
    leadingSlice.some((item) => /\b(?:print\s*time|user\s*:|amul\s*amcs)\b/i.test(item.text));

  if (headerIndices.length === 1) {
    const startIdx = hasLeadingTail ? firstHeaderIdx : 0;
    const chosen = allIndexed.slice(startIdx);
    return {
      primaryLines: chosen.map((i) => i.text),
      indexedLines: chosen,
      segmentCount: 1,
      hasLeadingPreviousTail: hasLeadingTail,
    };
  }

  // Multiple slip headers found on one roll -> score each segment cleanly and pick best.
  const segments: { text: string; blockIndex: number }[][] = [];
  for (let i = 0; i < headerIndices.length; i += 1) {
    const start = headerIndices[i];
    const end = i + 1 < headerIndices.length ? headerIndices[i + 1] : allIndexed.length;
    segments.push(allIndexed.slice(start, end));
  }

  let bestSegment = segments[0];
  let bestScore = -1;

  for (const seg of segments) {
    const signalCount = seg.filter((l) => RECEIPT_CORE_SCORE_REGEX.test(l.text)).length;
    const score = signalCount * 10 + seg.length;
    if (score > bestScore) {
      bestScore = score;
      bestSegment = seg;
    }
  }

  return {
    primaryLines: bestSegment.map((i) => i.text),
    indexedLines: bestSegment,
    segmentCount: segments.length,
    hasLeadingPreviousTail: hasLeadingTail,
  };
}

export function detectBillFormat(lines: string[]): DetectedBillFormat {
  if (lines.length === 0) {
    return {
      family: 'non_dairy_or_unknown',
      label: 'Unrecognized Receipt',
      confidence: 0,
      isLikelyDairyBill: false,
      warnings: [],
    };
  }

  const joined = lines.join('\n').toLowerCase();

  let amulScore = 0;
  let dcsScore = 0;
  let amcuScore = 0;
  let genericDairyScore = 0;
  let negativeNonDairyScore = 0;

  // AMUL AMCS signals
  if (/milk purchase slip|duplicate slip/i.test(joined)) amulScore += 30;
  if (/amul\s*amcs/i.test(joined)) amulScore += 40;
  if (/\bsociety\s*name\b/i.test(joined)) amulScore += 20;
  if (/\bqty\s*\(lt\)/i.test(joined)) amulScore += 20;
  if (/\brecord\s*no\b/i.test(joined)) amulScore += 15;
  if (/\bcens\b/i.test(joined)) amulScore += 15;
  if (/\brt\s*[:\-]/i.test(joined) && /\bamt\s*[:\-]/i.test(joined)) amulScore += 20;

  // DCS Farmer Collection Slip signals
  if (/farmer collection slip/i.test(joined)) dcsScore += 45;
  if (/\bdcs\s*name\b/i.test(joined) || /\bdcs\s*id\b/i.test(joined)) dcsScore += 35;
  if (/\bf\.?\s*id\b/i.test(joined) || /\bf\.?\s*name\b/i.test(joined)) dcsScore += 20;
  if (/\bshift\s*[:\-]/i.test(joined)) dcsScore += 15;
  if (/\bweight\s*[:\-]/i.test(joined)) dcsScore += 15;

  // Mobile AMCU dotted analyzer format signals
  if (/mobile\s*amcu|amcu\.in/i.test(joined)) amcuScore += 45;
  if (/added\s*water/i.test(joined)) amcuScore += 25;
  if (/freezing\s*point|lactose|clr/i.test(joined)) amcuScore += 25;
  if (/\.{4,}/.test(joined)) amcuScore += 15;
  if (/hindustan\s*thermostatics/i.test(joined)) amcuScore += 20;

  // General dairy signals (English, Tamil, Hindi)
  if (/\bfat\b|கொழுப்பு|फैट|वसा/i.test(joined)) genericDairyScore += 30;
  if (/\bs\.?n\.?f\.?\b|எஸ்\.?என்\.?எப்|एस\.?एन\.?एफ/i.test(joined)) genericDairyScore += 30;
  if (/\bprotein\b|புரதம்|प्रोटीन/i.test(joined)) genericDairyScore += 15;
  if (/\b(cow|buffalo|buff|mixed|milk\s*type)\b|பசு|எருமை|பால்|गाय|भैंस|दूध/i.test(joined)) {
    genericDairyScore += 20;
  }
  if (/\b(milk|dairy|society|collection)\b|சங்கம்|பால்\s*சங்கம்|डेयरी|समिति|संकलन/i.test(joined)) {
    genericDairyScore += 15;
  }

  // Strong non-dairy receipt signals (fuel pumps, restaurants, grocery stores, ration slips)
  if (/\b(cgst|sgst|igst|gstin|taxable\s*amount)\b/i.test(joined)) negativeNonDairyScore += 45;
  if (/\b(indianoil|iocl|petrol|diesel|veh\.?\s*no)\b/i.test(joined)) negativeNonDairyScore += 55;
  if (/\b(impds\s*receipt|fpsid|card\s*no|pmgkay|ration)\b/i.test(joined)) negativeNonDairyScore += 55;
  if (/\b(rava\s*idli|masala\s*dosa|waiter|table\s*:|change\s*due|subtotal|invoice\s*no)\b/i.test(joined)) {
    negativeNonDairyScore += 50;
  }

  const maxDairySpecific = Math.max(amulScore, dcsScore, amcuScore);
  const totalDairyEvidence = maxDairySpecific + genericDairyScore;

  if (negativeNonDairyScore >= 45 && genericDairyScore < 40 && maxDairySpecific < 30) {
    return {
      family: 'non_dairy_or_unknown',
      label: 'Non-Milk Receipt Detected',
      confidence: Math.max(10, 100 - negativeNonDairyScore),
      isLikelyDairyBill: false,
      warnings: [
        'This photo appears to be a retail, restaurant, fuel, or ration receipt rather than a milk collection bill. Check every field carefully.',
      ],
    };
  }

  if (amulScore >= dcsScore && amulScore >= amcuScore && amulScore >= 35) {
    return {
      family: 'amul_amcs',
      label: 'AMUL AMCS Milk Slip',
      confidence: Math.min(100, amulScore + Math.min(genericDairyScore, 30)),
      isLikelyDairyBill: true,
      warnings: [],
    };
  }

  if (dcsScore >= amulScore && dcsScore >= amcuScore && dcsScore >= 35) {
    return {
      family: 'dcs_collection_slip',
      label: 'DCS Farmer Collection Slip',
      confidence: Math.min(100, dcsScore + Math.min(genericDairyScore, 30)),
      isLikelyDairyBill: true,
      warnings: [],
    };
  }

  if (amcuScore >= 35) {
    return {
      family: 'mobile_amcu',
      label: 'Mobile AMCU Analyzer Slip',
      confidence: Math.min(100, amcuScore + Math.min(genericDairyScore, 30)),
      isLikelyDairyBill: true,
      warnings: [],
    };
  }

  if (totalDairyEvidence >= 45) {
    return {
      family: 'generic_dairy',
      label: 'Generic Milk Society Slip',
      confidence: Math.min(90, totalDairyEvidence),
      isLikelyDairyBill: true,
      warnings: [],
    };
  }

  return {
    family: 'non_dairy_or_unknown',
    label: 'Unclear Milk Bill Format',
    confidence: Math.min(45, totalDairyEvidence),
    isLikelyDairyBill: false,
    warnings: [
      'Could not clearly confirm a dairy society bill layout. Verify all numbers carefully against your printed receipt.',
    ],
  };
}
