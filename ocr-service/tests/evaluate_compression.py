"""
Empirical evaluation of the My-Dairy adaptive <= 500 KB bill image compression
ladder (matching src/services/compressionPlanner.ts) against:
  - Existing milk bill sample images in C:\\Users\\KAVIRAJ\\Downloads\\Milk bills sample
  - Synthetic <500 KB, ~1 MB, ~5 MB, hi-res camera, low-res, English, Tamil & Hindi bills
Measures original size, compressed size, compression %, and PaddleOCR field accuracy before vs after.
"""

import io
import os
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import Settings
from app.field_extractor import extract_milk_bill_intelligence
from app.ocr_engine import PaddleStructureOcrEngine
from app.preprocessor import preprocess_bill_image
from app.table_extractor import extract_tables_from_structure, reconstruct_spatial_lines

TARGET_MAX_BYTES = 500 * 1024  # 500 KB
MIN_READABLE_LONG_SIDE = 960
MIN_READABLE_QUALITY = 48

LADDER = [
    (1800, 88),
    (1600, 82),
    (1600, 74),
    (1440, 68),
    (1280, 62),
    (1152, 56),
    (960, 52),
    (960, 48),
]

SAMPLES_DIR = Path(r"C:\Users\KAVIRAJ\Downloads\Milk bills sample")
FONT_PATH = r"C:\Windows\Fonts\Nirmala.ttc"


def compress_like_app(raw_bytes: bytes) -> dict:
    orig_bytes = len(raw_bytes)
    with Image.open(io.BytesIO(raw_bytes)) as img:
        orig_w, orig_h = img.size
        if orig_bytes <= TARGET_MAX_BYTES:
            return {
                "bytes": raw_bytes,
                "orig_bytes": orig_bytes,
                "comp_bytes": orig_bytes,
                "pct": 0.0,
                "orig_dims": (orig_w, orig_h),
                "comp_dims": (orig_w, orig_h),
                "step": "already_under_500kb",
                "met_target": True,
                "skipped": True,
            }

        rgb = img.convert("RGB")
        long_side = max(orig_w, orig_h)
        best_bytes = raw_bytes
        best_dims = (orig_w, orig_h)
        best_step = "kept_original"
        met_target = False

        for max_side, quality in LADDER:
            if long_side > max_side:
                if orig_w >= orig_h:
                    nw = max_side
                    nh = max(1, round(orig_h * (max_side / orig_w)))
                else:
                    nh = max_side
                    nw = max(1, round(orig_w * (max_side / orig_h)))
                resized = rgb.resize((nw, nh), Image.Resampling.LANCZOS)
                label = f"resize_{max_side}px_q{quality}"
            else:
                nw, nh = orig_w, orig_h
                resized = rgb
                label = f"q{quality}"

            buf = io.BytesIO()
            resized.save(buf, format="JPEG", quality=quality, optimize=True)
            cand = buf.getvalue()
            if len(cand) < len(best_bytes):
                best_bytes = cand
                best_dims = (nw, nh)
                best_step = label
            if len(cand) <= TARGET_MAX_BYTES:
                met_target = True
                break

        comp_len = len(best_bytes)
        pct = round(((orig_bytes - comp_len) / orig_bytes) * 100.0, 1) if comp_len < orig_bytes else 0.0
        return {
            "bytes": best_bytes,
            "orig_bytes": orig_bytes,
            "comp_bytes": comp_len,
            "pct": pct,
            "orig_dims": (orig_w, orig_h),
            "comp_dims": best_dims,
            "step": best_step,
            "met_target": met_target,
            "skipped": best_bytes == raw_bytes,
        }


def render_receipt(
    lines: list[str],
    size: tuple[int, int],
    fmt: str = "JPEG",
    quality: int = 98,
    paper_grain: float = 0.0,
) -> bytes:
    w, h = size
    # Smooth off-white gradient paper background + optional mild camera grain
    base = np.full((h, w, 3), 245, dtype=np.uint8)
    if paper_grain > 0:
        rng = np.random.default_rng(42)
        low_res_noise = rng.normal(0, paper_grain, size=((h + 3) // 4, (w + 3) // 4, 1))
        noise_full = np.repeat(np.repeat(low_res_noise, 4, axis=0), 4, axis=1)[:h, :w]
        base = np.clip(base.astype(np.int16) + noise_full.astype(np.int16), 215, 255).astype(np.uint8)
    img = Image.fromarray(base, mode="RGB")

    draw = ImageDraw.Draw(img)
    font_size = max(18, int(w * 0.032))
    font = ImageFont.truetype(FONT_PATH, font_size) if Path(FONT_PATH).exists() else ImageFont.load_default()

    y = int(h * 0.08)
    step_y = int(font_size * 1.65)
    for line in lines:
        draw.text((int(w * 0.08), y), line, fill=(15, 23, 42), font=font)
        y += step_y

    buf = io.BytesIO()
    if fmt == "JPEG":
        img.save(buf, format="JPEG", quality=quality, subsampling=0)
    else:
        img.save(buf, format="PNG", compress_level=1)
    return buf.getvalue()


ENGLISH_LINES = [
    "TAMIL NADU MILK PRODUCERS SOCIETY",
    "Bill No : MB-1048",
    "Farmer ID : F1025",
    "Date : 17-12-2026",
    "Session : Morning",
    "Milk Type : Cow",
    "Quantity : 10.50 L",
    "Fat : 4.6 %",
    "SNF : 8.5 %",
    "Rate/Litre : Rs. 42.00",
    "Total Amount : Rs. 441.00",
]

TAMIL_LINES = [
    "சேலம் பால் உற்பத்தியாளர் சங்கம்",
    "ரசீது எண் : TN-312",
    "உறுப்பினர் எண் : F882",
    "தேதி : 17-12-2026  மாலை",
    "பால் வகை : பசு",
    "அளவு : 5.00 L",
    "கொழுப்பு : 4.5 %",
    "எஸ்.என்.எப் : 8.6 %",
    "லிட்டர் விலை : 40.00",
    "மொத்த தொகை : 200.00",
]

HINDI_LINES = [
    "श्री कृष्ण दुग्ध डेयरी समिति",
    "बिल नं : 0458",
    "किसान कोड : K-209",
    "दिनांक : 17-12-2026  प्रातः",
    "दूध : गाय",
    "मात्रा : 8.00",
    "फैट : 6.0",
    "एस.एन.एफ : 8.8",
    "दर : 50.00",
    "सकल राशि : 400.00",
    "कटौती : 15.00",
    "देय राशि : 385.00",
]

ENGLISH_EXPECTED = {
    "bill_number": "MB-1048",
    "farmer_id": "F1025",
    "date": "2026-12-17",
    "session": "Morning",
    "milk_type": "Cow",
    "milk_quantity": 10.5,
    "fat_percentage": 4.6,
    "snf_percentage": 8.5,
    "rate_per_litre": 42.0,
    "total_amount": 441.0,
}

TAMIL_EXPECTED = {
    "bill_number": "TN-312",
    "farmer_id": "F882",
    "date": "2026-12-17",
    "milk_quantity": 5.0,
    "fat_percentage": 4.5,
    "snf_percentage": 8.6,
    "rate_per_litre": 40.0,
    "total_amount": 200.0,
}

HINDI_EXPECTED = {
    "bill_number": "0458",
    "farmer_id": "K-209",
    "date": "2026-12-17",
    "milk_quantity": 8.0,
    "fat_percentage": 6.0,
    "snf_percentage": 8.8,
    "rate_per_litre": 50.0,
    "total_amount": 385.0,
}


def eval_ocr(engine: PaddleStructureOcrEngine, img_bytes: bytes, mime: str, expected: dict) -> tuple[int, int, dict]:
    prep = preprocess_bill_image(img_bytes, mime)
    raw = engine.run_structure_ocr(prep.image_bgr)
    lines = reconstruct_spatial_lines(raw.tokens)
    tables = extract_tables_from_structure(raw.tables)
    fields, _fmt, _seg, _warn = extract_milk_bill_intelligence(lines, tables)

    matched = 0
    extracted = {}
    for k, exp in expected.items():
        val = getattr(fields, k).value
        extracted[k] = val
        if isinstance(exp, (int, float)):
            if val is not None and abs(float(val) - float(exp)) < 0.02:
                matched += 1
        elif val is not None and str(val).strip().lower() == str(exp).strip().lower():
            matched += 1
    return matched, len(expected), extracted


def main() -> None:
    os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")
    engine = PaddleStructureOcrEngine(Settings(ocr_model_profile="fast", ocr_require_auth=False))
    engine.warmup()

    # 1. Existing downloaded sample images (< 500 KB verification)
    if SAMPLES_DIR.exists():
        sample_files = sorted(SAMPLES_DIR.glob("*.jpeg"), key=lambda p: p.name.lower())
        all_skipped = True
        max_sample_kb = 0.0
        for sp in sample_files:
            comp = compress_like_app(sp.read_bytes())
            max_sample_kb = max(max_sample_kb, comp["orig_bytes"] / 1024)
            if not comp["skipped"]:
                all_skipped = False
        print(
            f"[Existing Samples] count={len(sample_files)}, max_orig_kb={max_sample_kb:.1f} KB, "
            f"all_skipped_under_500kb={all_skipped}"
        )

    # 2. Multi-size & multilingual fixtures (realistic camera & gallery photos within 10 MB upload limit)
    cases = [
        (
            "Under_500KB_English",
            render_receipt(ENGLISH_LINES, (1100, 1500), fmt="JPEG", quality=85),
            "image/jpeg",
            ENGLISH_EXPECTED,
        ),
        (
            "Around_1MB_Camera_JPEG",
            render_receipt(ENGLISH_LINES, (1580, 2100), fmt="JPEG", quality=98, paper_grain=4.5),
            "image/jpeg",
            ENGLISH_EXPECTED,
        ),
        (
            "Around_5MB_Camera_Photo",
            render_receipt(ENGLISH_LINES, (3100, 4130), fmt="JPEG", quality=99, paper_grain=8.5),
            "image/jpeg",
            ENGLISH_EXPECTED,
        ),
        (
            "HighRes_Camera_JPEG",
            render_receipt(ENGLISH_LINES, (2400, 3200), fmt="JPEG", quality=98, paper_grain=5.0),
            "image/jpeg",
            ENGLISH_EXPECTED,
        ),
        (
            "LowRes_Bill_PNG",
            render_receipt(ENGLISH_LINES, (720, 960), fmt="JPEG", quality=90, paper_grain=3.0),
            "image/jpeg",
            ENGLISH_EXPECTED,
        ),
        (
            "Tamil_HiRes_JPEG",
            render_receipt(TAMIL_LINES, (1950, 2600), fmt="JPEG", quality=98, paper_grain=5.5),
            "image/jpeg",
            TAMIL_EXPECTED,
        ),
        (
            "Hindi_HiRes_JPEG",
            render_receipt(HINDI_LINES, (1950, 2600), fmt="JPEG", quality=98, paper_grain=5.5),
            "image/jpeg",
            HINDI_EXPECTED,
        ),
    ]

    print("\nName | Orig KB | Comp KB | Reduction | Step | Met<=500KB | OCR Before | OCR After")
    print("-" * 96)
    for name, orig_bytes, mime, expected in cases:
        t0 = time.perf_counter()
        res = compress_like_app(orig_bytes)
        comp_ms = int((time.perf_counter() - t0) * 1000)

        m_before, total_f, _ = eval_ocr(engine, orig_bytes, mime, expected)
        if res["skipped"]:
            m_after = m_before
        else:
            m_after, _, _ = eval_ocr(engine, res["bytes"], "image/jpeg", expected)

        print(
            f"{name} | {res['orig_bytes']/1024:.1f} KB | {res['comp_bytes']/1024:.1f} KB | "
            f"{res['pct']:.1f}% | {res['step']} ({comp_ms}ms) | {res['met_target']} | "
            f"{m_before}/{total_f} | {m_after}/{total_f}"
        )


if __name__ == "__main__":
    main()
