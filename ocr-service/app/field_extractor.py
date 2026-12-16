import re
from dataclasses import dataclass

from app.schemas import (
    BillFormatFamily,
    ExtractedFieldResult,
    MilkBillFieldsPayload,
)
from app.table_extractor import ParsedTable, SpatialLine
from app.validators import confidence_to_tier, validate_milk_bill_fields

SLIP_HEADER_RE = re.compile(
    r"\b(?:milk\s*purchase\s*slip|duplicate\s*slip|farmer\s*collection\s*slip|milk\s*collection\s*slip|milk\s*bill|d\.?c\.?s\.?\s*slip)\b",
    re.IGNORECASE,
)

CORE_SCORE_RE = re.compile(
    r"\b(?:society\s*(?:name|id)|dcs\s*(?:name|id)|qty|weight|fat|snf|rt|rate|amt|amount|gross|net|payable|deduction|code|f\.?\s*id|record\s*no|bill\s*no|receipt\s*no)\b|கொழுப்பு|அளவு|தொகை|விகிதம்|फैट|मात्रा|दर|राशि",
    re.IGNORECASE,
)

NEXT_LABEL_BOUNDARY_RE = re.compile(
    r"(?:\b(?:sr\.?\s*no|s\.?\s*no|bill\s*(?:no|number)|b\.?\s*no|record\s*no|receipt\s*(?:no|number)|rcpt\.?\s*no|"
    r"slip\s*no|challan\s*no|vch\.?\s*no|voucher\s*no|collection\s*no|unique\s*(?:collection\s*)?no|"
    r"date|dt|shift|session|time|"
    r"d\.?c\.?s\.?\s*(?:id|code|no|name)|society\s*(?:id|code|no|name)|center\s*(?:id|name)|"
    r"f\.?\s*(?:id|no|name)|farmer\s*(?:code|id|no|name)|member\s*(?:code|id|no|name)|mem\.?\s*no|"
    r"milk\s*type|qty(?:\s*\(lt\))?|quantity|weight|fat|s\.?n\.?f\.?|snf|protein|prot\.?|prt|"
    r"added\s*water|water|unit\s*rate|price\s*\/\s*l(?:tr?)?|rate(?:\s*(?:per|\/)\s*l(?:itre|iter|tr?|t)?)?|rt|"
    r"gross\s*(?:amount|amt|total|value)|deductions?|other\s*charges?|advance|less|"
    r"net\s*(?:payable|amount|amt|total)|final\s*(?:amount|payable)|payable(?:\s*amount)?|"
    r"total\s*(?:milk\s*)?(?:amount|amt|payable)|amount|amt|"
    r"cens|user|print(?:\s*time)?)\b\s*[:\-.]?|"
    r"பில்\s*(?:எண்|நம்பர்)|ரசீது\s*(?:எண்|நம்பர்)|உறுப்பினர்|சங்கம்|அளவு|கொழுப்பு|விகிதம்|விலை|தொகை|"
    r"बिल\s*(?:नं|नंबर|संख्या)|रसीद\s*(?:नं|नंबर)|किसान|सदस्य|मात्रा|फैट|दर|राशि)",
    re.IGNORECASE,
)

NOISE_OVERLAY_RE = re.compile(
    r"^(?:reels|#\w+|aj\s*ka\s*rate|quality\s*milk|[-=*_.]{4,}|user\s*:\s*\d+|print(?:\s*time)?\s*:|cens\s*:|amul\s*amcs)$",
    re.IGNORECASE,
)

MONTH_MAP = {
    "jan": "01",
    "feb": "02",
    "mar": "03",
    "apr": "04",
    "may": "05",
    "jun": "06",
    "jul": "07",
    "aug": "08",
    "sep": "09",
    "oct": "10",
    "nov": "11",
    "dec": "12",
}


@dataclass
class FormatDetectionResult:
    family: BillFormatFamily
    label: str
    confidence: int
    is_likely_dairy_bill: bool
    warnings: list[str]


def normalize_ocr_line(text: str) -> str:
    """Normalizes fullwidth Unicode punctuation emitted by multilingual OCR models."""
    normalized = (
        text.replace("\uff1a", ":")
        .replace("\uff08", "(")
        .replace("\uff09", ")")
        .replace("\uff0e", ".")
        .replace("\uff0c", ",")
        .replace("\u2014", "-")
        .replace("\u2013", "-")
    )
    return " ".join(normalized.split()).strip()


def _make_field(
    value: str | float | None,
    confidence: float,
    raw_text: str | None = None,
    bbox: list[float] | None = None,
    block_index: int | None = None,
    force_needs_review: bool = False,
) -> ExtractedFieldResult:
    if value is None:
        return ExtractedFieldResult(
            value=None,
            confidence=0.0,
            confidence_tier="missing",
            raw_text=raw_text,
            bbox=bbox,
            source_block_index=block_index,
            validation_status="missing",
            needs_review=False,
        )

    conf = max(0.01, min(1.0, round(float(confidence), 3)))
    tier = confidence_to_tier(conf, True)
    if force_needs_review and tier == "high":
        tier = "medium"
    return ExtractedFieldResult(
        value=value,
        confidence=conf,
        confidence_tier=tier,
        raw_text=raw_text,
        bbox=bbox,
        source_block_index=block_index,
        validation_status="valid" if tier == "high" and not force_needs_review else "needs_review",
        needs_review=tier != "high" or force_needs_review,
    )


def _split_receipt_segments(lines: list[SpatialLine]) -> tuple[list[SpatialLine], int]:
    header_indices = [i for i, line in enumerate(lines) if SLIP_HEADER_RE.search(line.text)]
    if not header_indices:
        return lines, 1 if lines else 0

    first_header = header_indices[0]
    leading = lines[:first_header]
    has_leading_tail = any(
        re.search(r"\b(?:print\s*time|user\s*:|amul\s*amcs)\b", l.text, re.IGNORECASE)
        for l in leading
    )

    if len(header_indices) == 1:
        chosen = lines[first_header:] if has_leading_tail else lines
        return chosen, 1

    segments: list[list[SpatialLine]] = []
    for idx, start in enumerate(header_indices):
        end = header_indices[idx + 1] if idx + 1 < len(header_indices) else len(lines)
        segments.append(lines[start:end])

    best_seg = segments[0]
    best_score = -1
    for seg in segments:
        signal_count = sum(1 for l in seg if CORE_SCORE_RE.search(l.text))
        score = signal_count * 10 + len(seg)
        if score > best_score:
            best_score = score
            best_seg = seg

    return best_seg, len(segments)


def detect_bill_format(
    lines: list[SpatialLine],
    tables: list[ParsedTable] | None = None,
) -> FormatDetectionResult:
    table_text_parts: list[str] = []
    for tbl in tables or []:
        for row in tbl.rows:
            table_text_parts.append(" ".join(row))
    if not lines and not table_text_parts:
        return FormatDetectionResult(
            family="non_dairy_or_unknown",
            label="Unrecognized Receipt",
            confidence=0,
            is_likely_dairy_bill=False,
            warnings=["No readable text was detected in this image."],
        )

    joined = "\n".join([l.text for l in lines] + table_text_parts).lower()

    amul_score = 0
    dcs_score = 0
    amcu_score = 0
    generic_dairy = 0
    non_dairy = 0

    if re.search(r"milk\s*purchase\s*slip|m[il]r?\s*purchase\s*slip|dupl[1il]cate", joined):
        amul_score += 30
    if re.search(r"amul\s*a[mn]cs|amll\s*ancs|auan[cs]", joined):
        amul_score += 40
    if re.search(r"\bsociety\s*na[mn]e\b|soc[it]e[ty]+\s*na", joined):
        amul_score += 20
    if re.search(r"\bqty\s*\(lt\)|0ty\s*\(lt\)", joined):
        amul_score += 20
    if re.search(r"\brec[oe]rd\s*n[oa]\b", joined):
        amul_score += 15
    if re.search(r"\bcens\b", joined):
        amul_score += 15
    if re.search(r"\brt\b", joined) and re.search(r"\bamt\b", joined):
        amul_score += 20

    if re.search(r"farmer\s*collection\s*slip", joined):
        dcs_score += 45
    if re.search(r"\bdcs\s*(?:na[mn]e|id)\b", joined):
        dcs_score += 35
    if re.search(r"\bf\.?\s*(?:id|na[mn]e)\b", joined):
        dcs_score += 20
    if re.search(r"(?<![a-z])shift\s*[:\-]?", joined):
        dcs_score += 15
    if re.search(r"\bweight\b", joined):
        dcs_score += 15

    if re.search(r"mobile\s*amcu|[mn]obile\s*am[cg]|amcu\.in", joined):
        amcu_score += 45
    if re.search(r"ad[do]ed\s*wat[ef]r", joined):
        amcu_score += 25
    if re.search(r"f[ar]eezing\s*poin|lactos[ei]|salts|\bclr\b", joined):
        amcu_score += 25
    if re.search(r"\.{4,}", joined):
        amcu_score += 15
    if re.search(r"hindustan\s*thermostatics", joined):
        amcu_score += 20

    # Generic / multilingual (English, Tamil, Hindi) dairy indicators
    if re.search(r"\bfat\b|கொழுப்பு|फैट|वसा", joined):
        generic_dairy += 30
    if re.search(r"\bs\.?n\.?f\.?\b|எஸ்\.?என்\.?எப்|एस\.?एन\.?एफ", joined):
        generic_dairy += 30
    if re.search(r"\bprotein\b|புரதம்|प्रोटीन", joined):
        generic_dairy += 15
    if re.search(r"\b(cow|buffalo|buff|mixed|milk\s*type)\b|பசு|எருமை|பால்|गाय|भैंस|दूध", joined):
        generic_dairy += 20
    if re.search(r"\b(milk|dairy|society|collection)\b|பால்\s*சங்கம்|சங்கம்|डेयरी|समिति|संकलन", joined):
        generic_dairy += 15

    if re.search(r"\b(cgst|sgst|igst|gstin|taxable\s*amount)\b", joined):
        non_dairy += 45
    if re.search(r"\b(indianoil|iocl|petrol|diesel|veh\.?\s*no)\b", joined):
        non_dairy += 55
    if re.search(r"\b(impds\s*receipt|fpsid|card\s*no|pmgkay|ration)\b", joined):
        non_dairy += 55
    if re.search(r"\b(rava\s*idli|masala\s*dosa|waiter|change\s*due|subtotal|invoice\s*no)\b", joined):
        non_dairy += 50

    max_specific = max(amul_score, dcs_score, amcu_score)
    if non_dairy >= 45 and max_specific < 40 and generic_dairy < 45:
        return FormatDetectionResult(
            family="non_dairy_or_unknown",
            label="Unverified / Non-Dairy Receipt",
            confidence=min(95, non_dairy),
            is_likely_dairy_bill=False,
            warnings=[
                "This photo appears to be a retail, restaurant, fuel, or ration receipt rather than a milk collection bill. Check every field carefully."
            ],
        )

    if max_specific >= 40:
        if amcu_score >= amul_score and amcu_score >= dcs_score:
            return FormatDetectionResult(
                family="mobile_amcu",
                label="Mobile AMCU Analyzer Slip",
                confidence=min(98, amcu_score),
                is_likely_dairy_bill=True,
                warnings=[],
            )
        if dcs_score >= amul_score:
            return FormatDetectionResult(
                family="dcs_collection_slip",
                label="Farmer Collection Slip (DCS)",
                confidence=min(98, dcs_score),
                is_likely_dairy_bill=True,
                warnings=[],
            )
        return FormatDetectionResult(
            family="amul_amcs",
            label="AMUL / AMCS Milk Collection Slip",
            confidence=min(98, amul_score),
            is_likely_dairy_bill=True,
            warnings=[],
        )

    if generic_dairy >= 30:
        return FormatDetectionResult(
            family="generic_dairy",
            label="Dairy Collection Bill",
            confidence=min(85, generic_dairy),
            is_likely_dairy_bill=True,
            warnings=[],
        )

    return FormatDetectionResult(
        family="non_dairy_or_unknown",
        label="Unrecognized Layout",
        confidence=25,
        is_likely_dairy_bill=False,
        warnings=[
            "Could not clearly confirm a dairy society bill layout. Verify all numbers carefully against your printed receipt."
        ],
    )


def _normalize_numeric_token(raw: str) -> float | None:
    cleaned = re.sub(r"[₹$]", "", raw)
    cleaned = re.sub(r"\b(?:Rs\.?|INR)\b", "", cleaned, flags=re.IGNORECASE).strip()

    if re.fullmatch(r"\d{1,3},\d{1,2}", cleaned) and "." not in cleaned:
        cleaned = cleaned.replace(",", ".")
    else:
        cleaned = cleaned.replace(",", "")

    if not re.fullmatch(r"\d+(?:\.\d+)?", cleaned):
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _slice_after_label(line: str, match_end: int) -> str:
    remainder = line[match_end:]
    # Preserve a leading decimal dot like ".50" so partial blurred numbers are caught cleanly.
    cleaned_lead = re.sub(r"^[\s:\-]+", "", remainder)
    if cleaned_lead.startswith("."):
        return cleaned_lead.strip()
    cleaned_lead = re.sub(r"^[\s:\-.]+", "", remainder)
    # Stop if another field label starts cleanly mid-line (English, Tamil, or Hindi)
    next_match = re.search(
        r"\s+(?:sr\.?\s*no|s\.?\s*no|bill\s*(?:no|number)|b\.?\s*no|record\s*no|receipt\s*(?:no|number)|rcpt\.?\s*no|"
        r"slip\s*no|challan\s*no|vch\.?\s*no|voucher\s*no|collection\s*no|unique\s*(?:collection\s*)?no|"
        r"date|shift|session|time|d\.?c\.?s\.?\s*(?:id|name)|society\s*(?:id|name)|"
        r"f\.?\s*(?:id|no|name)|farmer\s*(?:id|no|code|name)|member\s*(?:id|no|code|name)|milk\s*type|"
        r"qty(?:\s*\(lt\))?|quantity|weight|fat|s\.?n\.?f\.?|snf|protein|added\s*water|water|"
        r"unit\s*rate|price\s*\/\s*l(?:tr?)?|rate(?:\s*(?:per|\/)\s*l(?:itre|iter|tr?|t)?)?|rt|"
        r"gross\s*(?:amount|amt|total|value)|deductions?|other\s*charges?|advance|less|"
        r"net\s*(?:payable|amount|amt|total)|final\s*(?:amount|payable)|payable(?:\s*amount)?|"
        r"total\s*(?:milk\s*)?(?:amount|amt)|amt|amount|"
        r"பில்\s*(?:எண்|நம்பர்)|ரசீது\s*(?:எண்|நம்பர்)|அளவு|கொழுப்பு|விகிதம்|விலை|தொகை|"
        r"बिल\s*(?:नं|नंबर|संख्या)|रसीद\s*(?:नं|नंबर)|मात्रा|फैट|दर|राशि)\b\s*[:\-.(]?",
        cleaned_lead,
        re.IGNORECASE,
    )
    if next_match and next_match.start() > 0:
        return cleaned_lead[: next_match.start()].strip()
    return cleaned_lead.strip()


_COLUMN_HEADER_SIGNAL_RE = re.compile(
    r"\b(?:qty|quantity|weight|fat|snf|s\.?n\.?f|protein|prot|water|rate|rt|gross|deduction|net|payable|total|amount|amt)\b|"
    r"அளவு|கொழுப்பு|விகிதம்|விலை|தொகை|मात्रा|फैट|दर|राशि|कुल",
    re.IGNORECASE,
)

_IDENTIFIER_DATE_RE = re.compile(r"^(?:\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|20\d{2}[-/]\d{1,2}[-/]\d{1,2})$")
_IDENTIFIER_TIME_RE = re.compile(r"^\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?$", re.IGNORECASE)
_IDENTIFIER_QTY_OR_PCT_RE = re.compile(r"^\d+(?:[.,]\d+)?\s*(?:l|lt|ltr|litres?|liters?|kg|%)$", re.IGNORECASE)
_IDENTIFIER_AMOUNT_RE = re.compile(r"^(?:₹|rs\.?|inr)\s*[\d,]+(?:\.\d+)?$|^\d[\d,]*\.\d{1,2}$", re.IGNORECASE)


def _is_non_identifier_value(candidate: str) -> bool:
    s = candidate.strip()
    if not s or "?" in s:
        return True
    if _IDENTIFIER_DATE_RE.match(s) or _IDENTIFIER_TIME_RE.match(s):
        return True
    if _IDENTIFIER_QTY_OR_PCT_RE.match(s) or _IDENTIFIER_AMOUNT_RE.match(s):
        return True
    return False


def _clean_identifier_token(segment: str) -> str | None:
    cleaned = re.sub(r"^[.\s:\-]+|[.\s:\-]+$", "", segment)
    if not cleaned:
        return None
    # Strip trailing non-ID label noise if an identifier sits cleanly at start (e.g. "00421 Date ...")
    first_token = cleaned.split()[0] if len(cleaned.split()) > 1 else cleaned
    # If there are multiple space-separated tokens, keep compact alphanumeric/hyphen/slash token or hyphenated code
    if not _is_non_identifier_value(cleaned) and len(cleaned) <= 24 and not re.search(r"[₹%]", cleaned):
        if len(cleaned.split()) <= 2 and all(re.fullmatch(r"[A-Za-z0-9\-/]+", p) for p in cleaned.split()):
            # Avoid keeping two unrelated tokens unless first is short prefix like "F 1025"
            if len(cleaned.split()) == 2 and len(cleaned.split()[0]) <= 3 and len(cleaned.split()[1]) <= 12:
                return cleaned
            return first_token if not _is_non_identifier_value(first_token) else None
    if not _is_non_identifier_value(first_token) and re.fullmatch(r"[A-Za-z0-9\-/]{2,24}", first_token):
        return first_token
    return None


def _extract_identifier_near_label(
    lines: list[SpatialLine],
    tables: list[ParsedTable],
    label_re: re.Pattern[str],
    min_len: int = 2,
    excluded_re: re.Pattern[str] | None = None,
) -> ExtractedFieldResult:
    tbl_hit = _lookup_table_value(tables, label_re)
    if tbl_hit:
        val_str, raw_pair = tbl_hit
        token = _clean_identifier_token(val_str)
        if token and len(token) >= min_len:
            return _make_field(token, 0.91, raw_text=raw_pair)

    for line in lines:
        if excluded_re and excluded_re.search(line.text):
            continue
        m = label_re.search(line.text)
        if not m:
            continue
        segment = _slice_after_label(line.text, m.end())
        token = _clean_identifier_token(segment)
        if token and len(token) >= min_len and not NOISE_OVERLAY_RE.match(token):
            return _make_field(
                token,
                max(line.confidence, 0.80),
                raw_text=line.text,
                bbox=line.bbox,
                block_index=line.block_index,
            )

    return _make_field(None, 0.0)


def _extract_synthetic_columnar_tables(lines: list[SpatialLine]) -> list[ParsedTable]:
    """
    Detects horizontal multi-column header rows followed immediately by value rows
    (e.g., `Qty(L)   Fat   SNF   Rate/L   Amount` above `10.0   4.5   8.5   42.50   425.00`)
    even when PP-StructureV3 or on-device OCR outputs lines instead of HTML <table> tags.
    """
    synthetic: list[ParsedTable] = []
    for idx in range(len(lines) - 1):
        hdr = lines[idx]
        val = lines[idx + 1]
        hdr_matches = _COLUMN_HEADER_SIGNAL_RE.findall(hdr.text)
        if len(hdr_matches) < 2:
            continue

        # Split headers cleanly by pipes or >=2 spaces (multi-column OCR gap)
        hdr_cols = [c.strip() for c in re.split(r"\s*\|\s*|\s{2,}", hdr.text) if c.strip()]
        val_cols = [c.strip() for c in re.split(r"\s*\|\s*|\s{2,}", val.text) if c.strip()]

        if len(hdr_cols) < 2:
            continue

        # Fallback: single-space separated headers matched against numeric tokens when counts align cleanly
        if len(hdr_cols) != len(val_cols):
            val_nums = re.findall(r"(?:₹|Rs\.?|INR)?\s*\d+(?:[.,]\d+)?", val.text, re.IGNORECASE)
            if len(val_nums) >= 2 and len(hdr_cols) == len(val_nums):
                val_cols = [v.strip() for v in val_nums]

        # Spatial X-center alignment fallback using token bounding boxes when available
        if len(hdr_cols) != len(val_cols) and hdr.tokens and val.tokens and len(val.tokens) >= 2:
            hdr_clusters: list[tuple[float, str]] = []
            for tok in hdr.tokens:
                xc = (tok.bbox[0] + tok.bbox[2]) * 0.5
                if _COLUMN_HEADER_SIGNAL_RE.search(tok.text):
                    hdr_clusters.append((xc, tok.text.strip()))
            if len(hdr_clusters) >= 2:
                kv: dict[str, str] = {}
                for vtok in val.tokens:
                    vtxt = vtok.text.strip()
                    if not re.search(r"\d", vtxt):
                        continue
                    vxc = (vtok.bbox[0] + vtok.bbox[2]) * 0.5
                    nearest_xc, nearest_hdr = min(hdr_clusters, key=lambda h: abs(h[0] - vxc))
                    if abs(nearest_xc - vxc) <= 95:
                        kv.setdefault(nearest_hdr, vtxt)
                if len(kv) >= 2:
                    synthetic.append(
                        ParsedTable(
                            table_index=-(idx + 1),
                            html="",
                            rows=[list(kv.keys()), list(kv.values())],
                            key_value_pairs=kv,
                        )
                    )
            continue

        if len(hdr_cols) == len(val_cols) and any(re.search(r"\d", c) for c in val_cols):
            kv = {h: v for h, v in zip(hdr_cols, val_cols) if h and v}
            if len(kv) >= 2:
                synthetic.append(
                    ParsedTable(
                        table_index=-(idx + 1),
                        html="",
                        rows=[hdr_cols, val_cols],
                        key_value_pairs=kv,
                    )
                )

    return synthetic


def _is_print_footer(text: str) -> bool:
    return bool(re.search(r"\b(?:print\s*time|print\s*:|printed\s*on)\b", text, re.IGNORECASE))


def _lookup_table_value(
    tables: list[ParsedTable],
    label_re: re.Pattern[str],
    excluded_re: re.Pattern[str] | None = None,
) -> tuple[str, str] | None:
    for tbl in tables:
        for key, val in tbl.key_value_pairs.items():
            norm_k = normalize_ocr_line(key)
            norm_v = normalize_ocr_line(val)
            if excluded_re and (excluded_re.search(norm_k) or excluded_re.search(norm_v)):
                continue
            if label_re.search(norm_k) and norm_v:
                return norm_v, f"{norm_k}: {norm_v}"
    return None


def _extract_number_near_label(
    lines: list[SpatialLine],
    tables: list[ParsedTable],
    label_re: re.Pattern[str],
    min_val: float,
    max_val: float,
    allow_zero: bool = False,
    excluded_re: re.Pattern[str] | None = None,
    reject_per_litre_unit: bool = False,
) -> ExtractedFieldResult:
    tbl_hit = _lookup_table_value(tables, label_re, excluded_re=excluded_re)
    if tbl_hit:
        val_str, raw_pair = tbl_hit
        per_unit_hit = reject_per_litre_unit and bool(
            re.search(r"(?:\/\s*l(?:itre|iter|tr?|t)?|per\s*l(?:itre|iter))", val_str, re.IGNORECASE)
        )
        if not per_unit_hit and "?" not in val_str and not re.fullmatch(r"\.\d+", val_str):
            num_m = re.search(r"\d[\d,]*(?:[.,]\d+)?|\d+(?:[.,]\d+)?", val_str)
            if num_m:
                num = _normalize_numeric_token(num_m.group(0))
                lower_ok = num is not None and (num >= min_val if allow_zero else num > min_val)
                if lower_ok and num <= max_val:
                    return _make_field(num, 0.91, raw_text=raw_pair)

    for line in lines:
        for m in label_re.finditer(line.text):
            segment = _slice_after_label(line.text, m.end())
            context_window = f"{line.text[max(0, m.start() - 14):m.end()]} {segment}"
            if excluded_re and (excluded_re.search(line.text) and excluded_re.search(context_window)):
                continue
            if reject_per_litre_unit and re.search(
                r"(?:\/\s*l(?:itre|iter|tr?|t)?\b|per\s*l(?:itre|iter)\b)",
                context_window,
                re.IGNORECASE,
            ):
                continue

            # Never invent obscured/partial values like `.50` or `???.50` or `??`
            if "?" in segment or re.match(r"^(?:Rs\.?|INR)?\s*\.\d+", segment, re.IGNORECASE):
                return _make_field(None, 0.0, raw_text=line.text, bbox=line.bbox, block_index=line.block_index)

            num_m = re.search(
                r"(?:₹|Rs\.?|INR)?\s*(\d[\d,]*(?:[.,]\d+)?|\d+(?:[.,]\d+)?)",
                segment,
                re.IGNORECASE,
            )
            if num_m:
                num = _normalize_numeric_token(num_m.group(1))
                lower_ok = num is not None and (num >= min_val if allow_zero else num > min_val)
                if lower_ok and num <= max_val:
                    return _make_field(
                        num,
                        max(line.confidence, 0.78),
                        raw_text=line.text,
                        bbox=line.bbox,
                        block_index=line.block_index,
                    )

    return _make_field(None, 0.0)


def _extract_text_near_label(
    lines: list[SpatialLine],
    tables: list[ParsedTable],
    label_re: re.Pattern[str],
    min_len: int = 1,
    excluded_re: re.Pattern[str] | None = None,
) -> ExtractedFieldResult:
    tbl_hit = _lookup_table_value(tables, label_re)
    if tbl_hit:
        val_str, raw_pair = tbl_hit
        cleaned = re.sub(r"^[.\s:\-]+|[.\s:\-]+$", "", val_str)
        if len(cleaned) >= min_len and "?" not in cleaned:
            return _make_field(cleaned, 0.90, raw_text=raw_pair)

    for idx, line in enumerate(lines):
        if excluded_re and excluded_re.search(line.text):
            continue
        m = label_re.search(line.text)
        if not m:
            continue

        segment = _slice_after_label(line.text, m.end())
        cleaned = re.sub(r"^[.\s:\-]+|[.\s:\-]+$", "", segment)
        if len(cleaned) >= min_len and not NOISE_OVERLAY_RE.match(cleaned) and "?" not in cleaned:
            return _make_field(
                cleaned,
                max(line.confidence, 0.78),
                raw_text=line.text,
                bbox=line.bbox,
                block_index=line.block_index,
            )

        if idx + 1 < len(lines):
            nxt = lines[idx + 1]
            if not NOISE_OVERLAY_RE.match(nxt.text) and not NEXT_LABEL_BOUNDARY_RE.match(nxt.text):
                nxt_clean = nxt.text.strip(" .:-")
                if len(nxt_clean) >= min_len and "?" not in nxt_clean:
                    return _make_field(
                        nxt_clean,
                        min(nxt.confidence, 0.74),
                        raw_text=nxt.text,
                        bbox=nxt.bbox,
                        block_index=nxt.block_index,
                        force_needs_review=True,
                    )

    return _make_field(None, 0.0)


def _extract_society_name(lines: list[SpatialLine], tables: list[ParsedTable], fmt: FormatDetectionResult) -> ExtractedFieldResult:
    tbl_hit = _lookup_table_value(
        tables,
        re.compile(r"\b(?:society\s*na[mn]e|d\.?c\.?s\.?\s*na[mn]e|dairy\s*na[mn]e|center\s*na[mn]e)\b|சங்கம்", re.IGNORECASE),
    )
    if tbl_hit:
        val_str, raw_pair = tbl_hit
        return _make_field(val_str, 0.91, raw_text=raw_pair)

    for idx, line in enumerate(lines):
        m = re.search(
            r"\b(?:society\s*na[mn]e|d\.?c\.?s\.?\s*na[mn]e|dairy\s*na[mn]e|center\s*na[mn]e|collection\s*cent(?:er|re))\b|சங்கம்",
            line.text,
            re.IGNORECASE,
        )
        if not m:
            continue
        val = _slice_after_label(line.text, m.end()).strip(" :-.")
        if idx + 1 < len(lines):
            nxt = lines[idx + 1].text.strip()
            # Rejoin wrapped code `(16\n699)`
            if val.endswith(("(16", "(")) or re.fullmatch(r"\d{2,5}\)?", nxt):
                if re.search(r"\(\d+$", val) and re.fullmatch(r"\d+\)", nxt):
                    val = f"{val}{nxt}"
                elif re.fullmatch(r"\(\d+\)", nxt) and "(" not in val:
                    val = f"{val} {nxt}"
        if len(val) >= 3:
            return _make_field(
                val,
                max(line.confidence, 0.80),
                raw_text=line.text,
                bbox=line.bbox,
                block_index=line.block_index,
            )

    if fmt.family == "mobile_amcu":
        for line in lines[:5]:
            if (
                not NOISE_OVERLAY_RE.match(line.text)
                and not re.search(r"unknown\s*farmer|date|time|^\d+$", line.text, re.IGNORECASE)
                and len(line.text) >= 4
            ):
                return _make_field(
                    line.text.strip(),
                    min(line.confidence, 0.82),
                    raw_text=line.text,
                    bbox=line.bbox,
                    block_index=line.block_index,
                )

    return _make_field(None, 0.0)


def _format_iso_date(day: str, month: str, year_raw: str) -> str | None:
    y = int(year_raw)
    if len(year_raw) == 2:
        y += 2000
    m = int(month)
    d = int(day)
    if y < 2000 or y > 2099 or m < 1 or m > 12 or d < 1 or d > 31:
        return None
    return f"{y:04d}-{m:02d}-{d:02d}"


def _extract_date(lines: list[SpatialLine]) -> ExtractedFieldResult:
    non_footer = [l for l in lines if not _is_print_footer(l.text)]
    ordered = non_footer + [l for l in lines if _is_print_footer(l.text)]

    for line in ordered:
        iso_m = re.search(r"(?<!\d)(20\d{2})[-/](\d{1,2})[-/](\d{1,2})(?=\d{2}:|\D|$)", line.text)
        if iso_m:
            norm = _format_iso_date(iso_m.group(3), iso_m.group(2), iso_m.group(1))
            if norm:
                return _make_field(
                    norm,
                    line.confidence * (0.72 if _is_print_footer(line.text) else 1.0),
                    raw_text=line.text,
                    bbox=line.bbox,
                    block_index=line.block_index,
                    force_needs_review=_is_print_footer(line.text),
                )

        dmy_m = re.search(r"(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?!\d)", line.text)
        if dmy_m:
            norm = _format_iso_date(dmy_m.group(1), dmy_m.group(2), dmy_m.group(3))
            if norm:
                return _make_field(
                    norm,
                    max(line.confidence, 0.82) * (0.72 if _is_print_footer(line.text) else 1.0),
                    raw_text=line.text,
                    bbox=line.bbox,
                    block_index=line.block_index,
                    force_needs_review=_is_print_footer(line.text),
                )

        if re.search(r"\bdate\b|தேதி", line.text, re.IGNORECASE):
            sp_m = re.search(r"\b(\d{2})\s+(\d{2})\s+(\d{2,4})\b", line.text)
            if sp_m:
                norm = _format_iso_date(sp_m.group(1), sp_m.group(2), sp_m.group(3))
                if norm:
                    return _make_field(
                        norm,
                        min(line.confidence, 0.82),
                        raw_text=line.text,
                        bbox=line.bbox,
                        block_index=line.block_index,
                    )

        mon_m = re.search(r"\b(\d{1,2})[-\s]([A-Za-z]{3})[-\s](\d{2,4})\b", line.text)
        if mon_m:
            mon_num = MONTH_MAP.get(mon_m.group(2).lower())
            if mon_num:
                norm = _format_iso_date(mon_m.group(1), mon_num, mon_m.group(3))
                if norm:
                    return _make_field(
                        norm,
                        max(line.confidence, 0.82),
                        raw_text=line.text,
                        bbox=line.bbox,
                        block_index=line.block_index,
                    )

    return _make_field(None, 0.0)


def _extract_session(lines: list[SpatialLine]) -> ExtractedFieldResult:
    non_footer = [l for l in lines if not _is_print_footer(l.text)]

    for line in non_footer:
        if re.search(r"\(\s*E\s*(?:\)|$)|(?<![a-z])SHIFT\s*[:\-]?\s*E(?![a-z])|\bEVENING\b|\bEVE\b|மாலை|सायं", line.text, re.IGNORECASE):
            return _make_field("Evening", max(line.confidence, 0.88), raw_text=line.text, bbox=line.bbox, block_index=line.block_index)
        if re.search(r"\(\s*M\s*(?:\)|$)|(?<![a-z])SHIFT\s*[:\-]?\s*M(?![a-z])|\bMORNING\b|\bMORN\b|காலை|प्रातः", line.text, re.IGNORECASE):
            return _make_field("Morning", max(line.confidence, 0.88), raw_text=line.text, bbox=line.bbox, block_index=line.block_index)
        if re.search(r"\bTIME\b", line.text, re.IGNORECASE):
            if re.search(r"\bPM\b", line.text, re.IGNORECASE):
                return _make_field("Evening", max(line.confidence, 0.86), raw_text=line.text, bbox=line.bbox, block_index=line.block_index)
            if re.search(r"\bAM\b", line.text, re.IGNORECASE):
                return _make_field("Morning", max(line.confidence, 0.86), raw_text=line.text, bbox=line.bbox, block_index=line.block_index)

    for line in lines:
        if _is_print_footer(line.text):
            hm = re.search(r"\b(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?\b", line.text, re.IGNORECASE)
            if hm:
                hour = int(hm.group(1))
                ampm = (hm.group(3) or "").upper()
                is_eve = ampm == "PM" or hour >= 13
                return _make_field(
                    "Evening" if is_eve else "Morning",
                    0.68,
                    raw_text=line.text,
                    bbox=line.bbox,
                    block_index=line.block_index,
                    force_needs_review=True,
                )

    return _make_field(None, 0.0)


def _extract_milk_type(lines: list[SpatialLine]) -> ExtractedFieldResult:
    for line in lines:
        if re.search(r"\b(?:buffalo|buff)\b|\[(?:buff|buf)\]|எருமை|भैंस", line.text, re.IGNORECASE):
            return _make_field("Buffalo", max(line.confidence, 0.88), raw_text=line.text, bbox=line.bbox, block_index=line.block_index)
        if re.search(r"\bcow\b|\[cow\]|பசு|गाय", line.text, re.IGNORECASE):
            return _make_field("Cow", max(line.confidence, 0.88), raw_text=line.text, bbox=line.bbox, block_index=line.block_index)
        if re.search(r"\b(?:mixed|mix)\b|கலப்பு|மிக்ஸ்", line.text, re.IGNORECASE):
            return _make_field("Mixed", max(line.confidence, 0.86), raw_text=line.text, bbox=line.bbox, block_index=line.block_index)
        if re.search(r"\bmilk\s*type\b", line.text, re.IGNORECASE):
            if re.search(r"\b(?:cm|c)\s*$", line.text, re.IGNORECASE):
                return _make_field("Cow", 0.72, raw_text=line.text, bbox=line.bbox, block_index=line.block_index, force_needs_review=True)
            if re.search(r"\b(?:bm|b)\s*$", line.text, re.IGNORECASE):
                return _make_field("Buffalo", 0.72, raw_text=line.text, bbox=line.bbox, block_index=line.block_index, force_needs_review=True)

    return _make_field(None, 0.0)


def _extract_extra_quality_metrics(lines: list[SpatialLine], tables: list[ParsedTable]) -> dict[str, str]:
    extras: dict[str, str] = {}
    candidates = [
        ("CLR", re.compile(r"\bclr\b", re.IGNORECASE)),
        ("Density", re.compile(r"\bdensity\b", re.IGNORECASE)),
        ("Lactose", re.compile(r"\blactose\b", re.IGNORECASE)),
        ("Salts", re.compile(r"\bsalts\b", re.IGNORECASE)),
        ("Temp", re.compile(r"\btemp(?:erature)?\b", re.IGNORECASE)),
        ("Freezing Point", re.compile(r"\bfreezing\s*point\b", re.IGNORECASE)),
    ]
    for label, pat in candidates:
        res = _extract_number_near_label(lines, tables, pat, 0.0, 1000.0, allow_zero=True)
        if res.value is not None:
            extras[label] = str(res.value)
    return extras


def extract_milk_bill_intelligence(
    spatial_lines: list[SpatialLine],
    tables: list[ParsedTable],
) -> tuple[MilkBillFieldsPayload, FormatDetectionResult, int, list[str]]:
    """
    Combines PP-StructureV3 table structure and coordinate-sorted OCR lines to
    extract structured milk bill fields with per-field confidence and validation.
    """
    normalized_lines = [
        SpatialLine(
            text=normalize_ocr_line(l.text),
            confidence=l.confidence,
            bbox=l.bbox,
            block_index=l.block_index,
            tokens=l.tokens,
        )
        for l in spatial_lines
        if normalize_ocr_line(l.text)
    ]

    primary_lines, segment_count = _split_receipt_segments(normalized_lines)
    synthetic_tables = _extract_synthetic_columnar_tables(primary_lines)
    all_tables = list(tables) + synthetic_tables

    fmt = detect_bill_format(primary_lines, all_tables)
    warnings = list(fmt.warnings)

    if segment_count > 1:
        warnings.append(
            f"Multiple milk slips ({segment_count}) were detected in one photo. Showing the primary slip — verify values match the record you want."
        )

    society_name = _extract_society_name(primary_lines, all_tables, fmt)

    # Identifiers extracted independently without confusing dates, quantities, or amounts
    society_id = _extract_identifier_near_label(
        primary_lines,
        all_tables,
        re.compile(
            r"\b(?:d\.?c\.?s\.?\s*(?:id|code|no\.?)|society\s*(?:id|code|no\.?)|soc\.?\s*(?:id|no\.?)|center\s*(?:id|code)|centre\s*(?:id|code)|booth\s*(?:id|no\.?))\b|"
            r"சங்க\s*(?:எண்|ஐடி|குறியீடு)|समिति\s*(?:आईडी|कोड|सं\.?)",
            re.IGNORECASE,
        ),
        min_len=2,
    )

    explicit_bill_number = _extract_identifier_near_label(
        primary_lines,
        all_tables,
        re.compile(
            r"\b(?:unique\s*(?:collection\s*)?(?:no\.?|id|number)|collection\s*(?:no\.?|id|number)|coll\.?\s*no\.?|"
            r"bill\s*(?:no\.?|number)|b\.?\s*no\.?|receipt\s*(?:no\.?|number)|rcpt\.?\s*no\.?|r\.?\s*no\.?|"
            r"slip\s*(?:no\.?|number)|challan\s*(?:no\.?|number)|vch\.?\s*no\.?|voucher\s*(?:no\.?|number)|"
            r"record\s*(?:no\.?|number)|rec\.?\s*no\.?|ref\.?\s*no\.?|sr\.?\s*no\.?|s\.?\s*no\.?)\b|"
            r"பில்\s*(?:எண்|நம்பர்)|ரசீது\s*(?:எண்|நம்பர்)|சேகரிப்பு\s*(?:எண்|நம்பர்)|வரிசை\s*(?:எண்|நம்பர்)|"
            r"बिल\s*(?:नं\.?|नंबर|संख्या)|रसीद\s*(?:नं\.?|नंबर|संख्या)|पर्ची\s*(?:नं\.?|संख्या)|कलेक्शन\s*(?:नं\.?|नंबर)|क्रम\s*(?:सं\.?|संख्या)",
            re.IGNORECASE,
        ),
        min_len=1,
        excluded_re=re.compile(r"\b(?:invoice\s*no|veh\.?\s*no|card\s*no)\b", re.IGNORECASE),
    )

    farmer_id = _extract_identifier_near_label(
        primary_lines,
        all_tables,
        re.compile(
            r"\b(?:farmer\s*(?:code|id|no\.?|number)|member\s*(?:code|id|no\.?|number)|mem\.?\s*(?:no\.?|id|code)|"
            r"producer\s*(?:id|no\.?|code)|f\.?\s*(?:id|no\.?|code)|m\.?\s*(?:id|no\.?)|"
            r"(?<!sr\. )(?<!sr )(?<!dcs )(?<!society )(?<!ifsc )(?<!pin )(?<!qr )code(?:\s*no\.?)?|a\/c\s*no\.?)\b|"
            r"உறுப்பினர்\s*(?:எண்|குறியீடு|ஐடி)|விவசாயி\s*(?:எண்|குறியீடு|ஐடி)|"
            r"किसान\s*(?:कोड|नं\.?|आईडी|संख्या)|सदस्य\s*(?:कोड|नं\.?|आईडी|संख्या)",
            re.IGNORECASE,
        ),
        min_len=1,
        excluded_re=re.compile(r"\b(?:d\.?c\.?s\.?\s*code|society\s*code|ifsc\s*code|pin\s*code|qr\s*code)\b", re.IGNORECASE),
    )

    # Preserve distinct identifiers and fall back bill_number to society_id or farmer_id only if bill/receipt number itself was not printed
    extra_identifiers: dict[str, str] = {}
    if explicit_bill_number.value is not None:
        extra_identifiers["Bill / Receipt No."] = str(explicit_bill_number.value)
    if society_id.value is not None:
        extra_identifiers["Society / DCS ID"] = str(society_id.value)
    if farmer_id.value is not None:
        extra_identifiers["Farmer / Member No."] = str(farmer_id.value)

    if explicit_bill_number.value is not None:
        bill_number = explicit_bill_number
    elif society_id.value is not None:
        bill_number = _make_field(
            society_id.value,
            min(society_id.confidence, 0.86),
            raw_text=society_id.raw_text,
            bbox=society_id.bbox,
            block_index=society_id.source_block_index,
        )
    else:
        bill_number = explicit_bill_number

    # Farmer name is strictly optional; if omitted on the slip, keep missing (never error/warning)
    farmer_name = _extract_text_near_label(
        primary_lines,
        all_tables,
        re.compile(
            r"\b(?:farmer\s*name|member\s*name|producer\s*name|f\.?\s*name|"
            r"(?<!society )(?<!dcs )(?<!dairy )(?<!center )(?<!centre )name)\b|"
            r"உறுப்பினர்\s*பெயர்|விவசாயி\s*பெயர்|(?<!சங்கம் )(?<!பால் )பெயர்|"
            r"किसान\s*(?:का\s*)?नाम|सदस्य\s*(?:का\s*)?नाम",
            re.IGNORECASE,
        ),
        min_len=2,
        excluded_re=re.compile(r"\b(?:society\s*name|d\.?c\.?s\.?\s*name|dairy\s*name|center\s*name|centre\s*name)\b", re.IGNORECASE),
    )
    if isinstance(farmer_name.value, str) and _is_non_identifier_value(farmer_name.value):
        farmer_name = _make_field(None, 0.0, raw_text=farmer_name.raw_text)
    elif isinstance(farmer_name.value, str) and farmer_name.value.isdigit():
        farmer_name = _make_field(
            farmer_name.value,
            min(farmer_name.confidence, 0.68),
            raw_text=farmer_name.raw_text,
            bbox=farmer_name.bbox,
            block_index=farmer_name.source_block_index,
            force_needs_review=True,
        )

    date = _extract_date(primary_lines)
    session = _extract_session(primary_lines)
    milk_type = _extract_milk_type(primary_lines)

    milk_quantity = _extract_number_near_label(
        primary_lines,
        all_tables,
        re.compile(r"\b(?:milk\s*qty|qty(?:\s*\(lt\))?|quantity|weight|litres|liters|ltrs?|wt\.?)\b|அளவு|பால்\s*அளவு|எடை|मात्रा|दूध\s*मात्रा|वजन", re.IGNORECASE),
        0.05,
        5000.0,
    )
    fat_percentage = _extract_number_near_label(
        primary_lines,
        all_tables,
        re.compile(r"\b(?:fat)\b|கொழுப்பு|फैट|वसा", re.IGNORECASE),
        0.1,
        100.0,
    )
    snf_percentage = _extract_number_near_label(
        primary_lines,
        all_tables,
        re.compile(r"\b(?:s\.?n\.?f\.?)\b|எஸ்\.?என்\.?எப்|एस\.?एन\.?एफ", re.IGNORECASE),
        0.1,
        100.0,
    )
    protein_percentage = _extract_number_near_label(
        primary_lines,
        all_tables,
        re.compile(r"\b(?:protein|prot\.?|prt)\b|புரதம்|प्रोटीन", re.IGNORECASE),
        0.1,
        100.0,
    )
    water_percentage = _extract_number_near_label(
        primary_lines,
        all_tables,
        re.compile(r"\b(?:ad[do]ed\s*wat[ef]r|water(?:\s*%|content)?)\b|தண்ணீர்|நீர்|पानी|जल", re.IGNORECASE),
        0.0,
        100.0,
        allow_zero=True,
    )

    # Rate per litre (strictly separate from total/net/gross amount)
    rate_per_litre = _extract_number_near_label(
        primary_lines,
        all_tables,
        re.compile(
            r"\b(?:rate\s*(?:per|\/)\s*l(?:itre|iter|tr?|t)?|price\s*(?:per|\/)\s*l(?:itre|iter|tr?|t)?|"
            r"unit\s*rate|avg\.?\s*rate|rs\.?\s*\/\s*l(?:tr?)?|rate|rt)\b|"
            r"லிட்டர்\s*விலை|விகிதம்|விலை|प्रति\s*लीटर\s*दर|दर|मूल्य|रेट",
            re.IGNORECASE,
        ),
        1.0,
        500.0,
        excluded_re=re.compile(r"\b(?:aj\s*ka\s*rate|print\s*time|gross|deduction|net\s*payable|payable|total\s*amount)\b", re.IGNORECASE),
    )

    gross_amount = _extract_number_near_label(
        primary_lines,
        all_tables,
        re.compile(
            r"\b(?:gross\s*(?:amount|amt|total|payable|value)|milk\s*(?:amount|value)|sub\s*total)\b|"
            r"மொத்த\s*மதிப்பு|பால்\s*தொகை|सकल\s*राशि|दूध\s*राशि",
            re.IGNORECASE,
        ),
        0.01,
        500000.0,
        reject_per_litre_unit=True,
    )

    deductions_amount = _extract_number_near_label(
        primary_lines,
        all_tables,
        re.compile(
            r"\b(?:total\s*deductions?|deductions?|other\s*charges?|advance|cattle\s*feed|feed|loan|less)\b|"
            r"கழிவு|பிடித்தம்|முன்பணம்|कटौती|अग्रिम|अन्य\s*शुल्क",
            re.IGNORECASE,
        ),
        0.0,
        500000.0,
        allow_zero=True,
        reject_per_litre_unit=True,
    )

    # Tiered Total / Final Payable Amount (Net/Final Payable > Total Milk Amount > Generic Amount)
    net_payable_amount = _extract_number_near_label(
        primary_lines,
        all_tables,
        re.compile(
            r"\b(?:final\s*(?:amount|amt|payable|pay)|net\s*(?:payable|amount|amt|total|pay)|"
            r"payable\s*(?:amount|amt)?|total\s*payable|grand\s*total)\b|"
            r"நிகர\s*தொகை|இறுதி\s*தொகை|வழங்க\s*வேண்டிய\s*தொகை|शुद्ध\s*राशि|अंतिम\s*राशि|देय\s*राशि|कुल\s*देय",
            re.IGNORECASE,
        ),
        0.01,
        500000.0,
        excluded_re=re.compile(r"\b(?:gross|taxable|rate|per\s*l)\b", re.IGNORECASE),
        reject_per_litre_unit=True,
    )
    explicit_total_amount = _extract_number_near_label(
        primary_lines,
        all_tables,
        re.compile(
            r"\b(?:total\s*(?:milk\s*)?(?:amount|amt|rs|payment|value))\b|"
            r"மொத்த\s*தொகை|மொத்த\s*பணம்|कुल\s*राशि",
            re.IGNORECASE,
        ),
        0.01,
        500000.0,
        excluded_re=re.compile(r"\b(?:taxable|deduction|rate|per\s*l)\b", re.IGNORECASE),
        reject_per_litre_unit=True,
    )
    generic_amount = _extract_number_near_label(
        primary_lines,
        all_tables,
        re.compile(r"\b(?:total|amount|amt)\b|தொகை|राशि", re.IGNORECASE),
        0.01,
        500000.0,
        excluded_re=re.compile(
            r"\b(?:gross|deduction|other\s*charges|advance|loan|feed|taxable|rate|unit\s*rate|price\s*\/|per\s*l)\b",
            re.IGNORECASE,
        ),
        reject_per_litre_unit=True,
    )

    if net_payable_amount.value is not None:
        total_amount = net_payable_amount
    elif explicit_total_amount.value is not None:
        total_amount = explicit_total_amount
    elif generic_amount.value is not None:
        total_amount = generic_amount
    elif gross_amount.value is not None and deductions_amount.value is None:
        total_amount = _make_field(
            gross_amount.value,
            min(gross_amount.confidence, 0.82),
            raw_text=gross_amount.raw_text,
            bbox=gross_amount.bbox,
            block_index=gross_amount.source_block_index,
        )
    else:
        total_amount = _make_field(None, 0.0)

    extras = _extract_extra_quality_metrics(primary_lines, all_tables)

    raw_payload = MilkBillFieldsPayload(
        farmer_name=farmer_name,
        farmer_id=farmer_id,
        society_name=society_name,
        society_id=society_id,
        bill_number=bill_number,
        date=date,
        session=session,
        milk_type=milk_type,
        milk_quantity=milk_quantity,
        fat_percentage=fat_percentage,
        snf_percentage=snf_percentage,
        protein_percentage=protein_percentage,
        water_percentage=water_percentage,
        rate_per_litre=rate_per_litre,
        gross_amount=gross_amount,
        deductions_amount=deductions_amount,
        total_amount=total_amount,
        extra_identifiers=extra_identifiers,
        extra_quality_metrics=extras,
    )

    validated_fields, val_warnings = validate_milk_bill_fields(
        raw_payload,
        is_likely_dairy_bill=fmt.is_likely_dairy_bill,
    )
    warnings.extend(val_warnings)

    return validated_fields, fmt, segment_count, warnings
