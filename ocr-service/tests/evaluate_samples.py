"""
End-to-end evaluation of the PaddleOCR PP-StructureV3 service against the real
sample milk bill dataset in C:\\Users\\KAVIRAJ\\Downloads\\Milk bills sample.

Ground-truth expectations are strictly limited to the verified annotations
established in ../../tests/ocrMultiFormat.test.ts (plus visual duplicates).
"""

import json
import os
import re
import time
from pathlib import Path

import cv2
import numpy as np

from app.config import Settings
from app.field_extractor import extract_milk_bill_intelligence
from app.ocr_engine import PaddleStructureOcrEngine
from app.preprocessor import preprocess_bill_image
from app.table_extractor import extract_tables_from_structure, reconstruct_spatial_lines

SAMPLES_DIR = Path(r"C:\Users\KAVIRAJ\Downloads\Milk bills sample")


def _load_ground_truth_from_ts() -> dict[str, dict]:
    ts_path = Path(__file__).resolve().parents[2] / "tests" / "ocrMultiFormat.test.ts"
    text = ts_path.read_text(encoding="utf-8")
    # Parse each SampleTestCase block cleanly
    entries: dict[str, dict] = {}
    blocks = re.split(r"\n  \{\n    id: '", text)
    for blk in blocks[1:]:
        src_m = re.search(r"sourceFile: '([^']+)'", blk)
        fmt_m = re.search(r"expectedFormat: '([^']+)'", blk)
        likely_m = re.search(r"expectedLikelyDairy: (true|false)", blk)
        exp_m = re.search(r"expected: \{([\s\S]*?)\n    \},", blk)
        if not src_m or not fmt_m or not likely_m or not exp_m:
            continue
        expected: dict = {}
        for line in exp_m.group(1).splitlines():
            kv_m = re.match(r"\s*([a-zA-Z0-9_]+):\s*(.+?),(?:\s*//.*)?$", line)
            if not kv_m:
                continue
            k, v_raw = kv_m.group(1), kv_m.group(2).strip()
            if v_raw == "null":
                expected[k] = None
            elif v_raw.startswith("'") and v_raw.endswith("'"):
                expected[k] = v_raw[1:-1]
            else:
                expected[k] = float(v_raw)
        entries[src_m.group(1)] = {
            "expectedFormat": fmt_m.group(1),
            "expectedLikelyDairy": likely_m.group(1) == "true",
            "expected": expected,
        }
    return entries


FIELD_MAP = {
    "societyName": "society_name",
    "farmerCode": "farmer_id",
    "farmerName": "farmer_name",
    "billNumber": "bill_number",
    "collectionDate": "date",
    "shift": "session",
    "milkType": "milk_type",
    "quantityLiters": "milk_quantity",
    "fatPercent": "fat_percentage",
    "snfPercent": "snf_percentage",
    "proteinPercent": "protein_percentage",
    "waterStatus": "water_percentage",
    "ratePerLiter": "rate_per_litre",
    "totalAmount": "total_amount",
}


def _values_match(ts_key: str, actual, expected) -> bool:
    if expected is None:
        return actual is None
    if actual is None:
        return False
    if ts_key == "waterStatus":
        try:
            return abs(float(actual) - float(expected)) < 0.01
        except (TypeError, ValueError):
            return str(actual).strip().lower() == str(expected).strip().lower()
    if isinstance(expected, (int, float)):
        try:
            return abs(float(actual) - float(expected)) < 0.02
        except (TypeError, ValueError):
            return False
    return str(actual).strip().lower() == str(expected).strip().lower()


def main() -> None:
    os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")
    settings = Settings(ocr_model_profile="fast", ocr_require_auth=False)
    engine = PaddleStructureOcrEngine(settings)
    t_init = time.perf_counter()
    engine.warmup()
    init_s = time.perf_counter() - t_init
    print(f"Engine warmed up in {init_s:.2f}s (profile={settings.ocr_model_profile})", flush=True)

    gt = _load_ground_truth_from_ts()
    # Known exact duplicate files in folder documented in OCR_SAMPLE_ANALYSIS.md
    if "download (1).jpeg" in gt:
        gt["images (5).jpeg"] = gt["download (1).jpeg"]
    if "download (9).jpeg" in gt:
        gt["download (12).jpeg"] = gt["download (9).jpeg"]
    if "download (11).jpeg" in gt:
        gt["download (14).jpeg"] = gt["download (11).jpeg"]
    if "download (10).jpeg" in gt:
        gt["download (13).jpeg"] = gt["download (10).jpeg"]

    files = sorted(SAMPLES_DIR.glob("*.jpeg"), key=lambda p: p.name.lower())
    print(f"Found {len(files)} sample images, ground-truth specs for {len(gt)} files.", flush=True)

    stats = {
        k: {"tested": 0, "correct": 0, "incorrect": 0, "missing": 0}
        for k in FIELD_MAP
    }
    format_correct = 0
    format_tested = 0
    timings_ms: list[int] = []
    per_file_results: list[dict] = []

    for img_path in files:
        raw_bytes = img_path.read_bytes()
        t0 = time.perf_counter()
        prep = preprocess_bill_image(raw_bytes, "image/jpeg")
        raw_struct = engine.run_structure_ocr(prep.image_bgr)
        lines = reconstruct_spatial_lines(raw_struct.tokens)
        tables = extract_tables_from_structure(raw_struct.tables)
        fields, fmt, seg_count, warnings = extract_milk_bill_intelligence(lines, tables)
        elapsed_ms = int((time.perf_counter() - t0) * 1000)
        timings_ms.append(elapsed_ms)

        file_summary = {
            "file": img_path.name,
            "orig_size": [prep.original_width, prep.original_height],
            "elapsed_ms": elapsed_ms,
            "detected_format": fmt.family,
            "is_likely_dairy": fmt.is_likely_dairy_bill,
            "lines": len(lines),
            "tables": len(tables),
            "fields": {k: getattr(fields, py_k).value for k, py_k in FIELD_MAP.items()},
            "mismatches": [],
        }

        if img_path.name in gt:
            spec = gt[img_path.name]
            format_tested += 1
            if fmt.family == spec["expectedFormat"]:
                format_correct += 1
            else:
                file_summary["mismatches"].append(
                    f"format: expected {spec['expectedFormat']} got {fmt.family}"
                )

            for ts_key, py_key in FIELD_MAP.items():
                if ts_key not in spec["expected"]:
                    continue
                exp_val = spec["expected"][ts_key]
                act_val = getattr(fields, py_key).value
                bucket = stats[ts_key]
                bucket["tested"] += 1
                if _values_match(ts_key, act_val, exp_val):
                    bucket["correct"] += 1
                elif act_val is None:
                    bucket["missing"] += 1
                    file_summary["mismatches"].append(f"{ts_key}: expected {exp_val} got None")
                else:
                    bucket["incorrect"] += 1
                    file_summary["mismatches"].append(f"{ts_key}: expected {exp_val} got {act_val}")

        per_file_results.append(file_summary)
        print(
            f"[{img_path.name:18s}] {elapsed_ms:5d}ms | fmt={fmt.family:20s} | lines={len(lines):2d} | misses={len(file_summary['mismatches'])}",
            flush=True,
        )

    # Also test synthetic rotated 90deg and low-light variant on a clear DCS bill (download (8).jpeg)
    robustness = {}
    sample_8 = SAMPLES_DIR / "download (8).jpeg"
    if sample_8.exists():
        img = cv2.imread(str(sample_8))
        rot = cv2.rotate(img, cv2.ROTATE_90_CLOCKWISE)
        _, rot_buf = cv2.imencode(".jpg", rot)
        prep_r = preprocess_bill_image(rot_buf.tobytes(), "image/jpeg")
        st_r = engine.run_structure_ocr(prep_r.image_bgr)
        f_r, fmt_r, _, _ = extract_milk_bill_intelligence(
            reconstruct_spatial_lines(st_r.tokens),
            extract_tables_from_structure(st_r.tables),
        )
        robustness["rotated_90_deg"] = {
            "detected_angle": st_r.detected_rotation_angle,
            "format": fmt_r.family,
            "fat": f_r.fat_percentage.value,
            "snf": f_r.snf_percentage.value,
            "qty": f_r.milk_quantity.value,
            "rate": f_r.rate_per_litre.value,
        }

        dark = np.clip(img.astype(np.float32) * 0.45, 0, 255).astype(np.uint8)
        _, dark_buf = cv2.imencode(".jpg", dark)
        prep_d = preprocess_bill_image(dark_buf.tobytes(), "image/jpeg")
        st_d = engine.run_structure_ocr(prep_d.image_bgr)
        f_d, fmt_d, _, _ = extract_milk_bill_intelligence(
            reconstruct_spatial_lines(st_d.tokens),
            extract_tables_from_structure(st_d.tables),
        )
        robustness["low_light"] = {
            "was_low_light": prep_d.was_low_light,
            "applied_steps": prep_d.applied_steps,
            "format": fmt_d.family,
            "fat": f_d.fat_percentage.value,
            "snf": f_d.snf_percentage.value,
            "qty": f_d.milk_quantity.value,
            "rate": f_d.rate_per_litre.value,
        }

    out = {
        "total_samples": len(files),
        "ground_truth_evaluated": format_tested,
        "format_accuracy_pct": round(format_correct / max(1, format_tested) * 100, 1),
        "avg_ms": round(sum(timings_ms) / max(1, len(timings_ms))),
        "min_ms": min(timings_ms) if timings_ms else 0,
        "max_ms": max(timings_ms) if timings_ms else 0,
        "field_stats": stats,
        "robustness": robustness,
        "per_file": per_file_results,
    }
    out_path = Path(__file__).resolve().parent / "eval_results.json"
    out_path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print("\n=== SUMMARY ===", flush=True)
    print(f"Samples: {len(files)}, Format Acc: {format_correct}/{format_tested} ({out['format_accuracy_pct']}%)", flush=True)
    print(f"Timing avg={out['avg_ms']}ms min={out['min_ms']}ms max={out['max_ms']}ms", flush=True)
    for k, s in stats.items():
        if s["tested"] > 0:
            acc = round(s["correct"] / s["tested"] * 100, 1)
            print(f"  {k:16s}: tested={s['tested']:2d} correct={s['correct']:2d} incorrect={s['incorrect']:2d} missing={s['missing']:2d} acc={acc}%", flush=True)


if __name__ == "__main__":
    main()
