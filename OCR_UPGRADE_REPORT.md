# My Dairy — PaddleOCR PP-StructureV3 Upgrade & Accuracy Report

**Date:** 2026-12-16  
**Project:** `My-Dairy-App`  
**Service Stack:** FastAPI + Python 3.10 + PaddlePaddle 3.0.0 (CPU) + PaddleOCR 3.8.0 (`PPStructureV3`)  
**Sample Dataset:** `C:\Users\KAVIRAJ\Downloads\Milk bills sample` (25 `.jpeg` images, originals unmodified)

---

## 1. Architecture Summary

The upgrade adds a modular Python OCR service (`ocr-service/`) alongside the existing Expo React Native application (`src/services/ocrService.ts`, `src/services/paddleOcrMapper.ts`) with automatic fallback:

1. **Primary OCR (`ocr-service/`):** Uses **PaddleOCR PP-StructureV3** (`use_doc_orientation_classify=True`, `use_table_recognition=True`) combined with OpenCV preprocessing (EXIF fix, smart scaling, fine deskew, low-light CLAHE contrast lift, bilateral denoise), bounding-box spatial row clustering (`reconstruct_spatial_lines`), HTML `<table>` header-to-cell parsing (`parse_html_table`), semantic dairy bill field intelligence (`extract_milk_bill_intelligence`), and dairy domain validation (`validate_milk_bill_fields`).
2. **Mobile Client Integration (`src/services/ocrService.ts`):**
   - When `EXPO_PUBLIC_OCR_SERVICE_URL` is configured and the device is online, `runMilkBillOcr` uploads a compressed normalized JPEG with the farmer's authenticated Supabase Bearer JWT (`Authorization: Bearer <token>`, zero static API secrets in the APK).
   - When offline, unconfigured, timed out (`35s`), or unreachable, Android/iOS builds automatically fall back to `runOnDeviceBillOcr` (`expo-text-extractor` ML Kit / Apple Vision) without running duplicate passes when primary succeeds.

---

## 2. Dataset & Ground-Truth Scope

- **Total sample images run through live `PPStructureV3` (`fast` profile):** **25** `.jpeg` files.
- **Files evaluated against verified ground truth:** **15** files matched to verified expectations in `tests/ocrMultiFormat.test.ts` (spanning `AMUL AMCS`, `DCS Collection Slip`, `Mobile AMCU`, and 4 negative non-dairy receipts: fuel, PDS ration, GST restaurant, retail grocery).
- **Important Resolution Context:** All 25 downloaded `.jpeg` samples are **low-resolution web thumbnails (~6–12 KB, ~157×320 px)** where printed dot-matrix digits are only ~5–7 px tall. Phone camera captures (`1000–1600 px`) are expected to yield higher glyph fidelity, which remains to be measured on physical device captures.

---

## 3. Measured Results (`PPStructureV3` `fast` Profile on CPU)

### Processing Time & Robustness
- **Engine warmup time (cached models on CPU):** `19.40s`
- **Per-image end-to-end processing time (25 images):**
  - **Average:** `9,753 ms` (~9.8s)
  - **Minimum:** `6,974 ms` (~7.0s)
  - **Maximum:** `16,081 ms` (~16.1s)
- **Layout / Format classification accuracy:** `8 / 15` (`53.3%`) across ground-truth files, including **4 / 4 (`100%`)** rejection of non-dairy negative receipts (`images.jpeg`, `images (1).jpeg`, `images (4).jpeg`, `images (7).jpeg`) as `non_dairy_or_unknown`.
- **90° Rotated & Low-Light Synthetic Checks (on `download (8).jpeg`):**
  - `90° rotated`: `PP-LCNet_x1_0_doc_ori` detected `90°`, correctly extracted `fat=7.6`, `snf=9.8`, `qty=18.66`, `rate=62.81` (`dcs_collection_slip`).
  - `Low-light (45% luminance)`: `was_low_light=True`, correctly extracted `fat=7.6`, `snf=9.8`, `qty=18.66`, `rate=62.81` (`dcs_collection_slip`).

### Field-Level Accuracy (Live Image-to-Field PaddleOCR vs Verified Ground Truth)

Measured by `ocr-service/tests/evaluate_samples.py` on the 15 ground-truth-annotated `.jpeg` thumbnails:

| Field | Cases Tested | Correct | Incorrect | Missing | Live Thumbnail Accuracy |
| --- | ---: | ---: | ---: | ---: | ---: |
| `societyName` | 12 | 3 | 1 | 8 | 25.0% |
| `farmerCode` | 14 | 3 | 3 | 8 | 21.4% |
| `farmerName` | 14 | 4 | 4 | 6 | 28.6% |
| `billNumber` | 12 | 2 | 3 | 7 | 16.7% |
| `collectionDate` | 15 | 8 | 1 | 6 | 53.3% |
| `shift` | 15 | 10 | 0 | 5 | 66.7% |
| `milkType` | 15 | 4 | 0 | 11 | 26.7% |
| `quantityLiters` | 15 | 3 | 2 | 10 | 20.0% |
| `fatPercent` | 15 | 8 | 2 | 5 | 53.3% |
| `snfPercent` | 15 | 4 | 2 | 9 | 26.7% |
| `proteinPercent` | 3 | 3 | 0 | 0 | 100.0% |
| `waterStatus` | 14 | 4 | 0 | 10 | 28.6% |
| `ratePerLiter` | 14 | 5 | 3 | 6 | 35.7% |
| `totalAmount` | 14 | 3 | 2 | 9 | 21.4% |

---

## 4. Existing OCR vs. PaddleOCR PP-StructureV3 Comparison

| Capability | Existing On-Device OCR (`expo-text-extractor` + `billParser.ts`) | Upgraded Primary (`PaddleOCR PP-StructureV3` + `field_extractor.py`) |
| --- | --- | --- |
| **Transcribed-text parser accuracy (`tests/ocrMultiFormat.test.ts`)** | `100%` across 17 transcribed test fixtures | `8 / 8` FastAPI/intelligence unit tests pass (spatial pairs, HTML tables, Tamil headers, blurred amounts, domain validation) |
| **Live image benchmark in Windows workspace** | Cannot run on Windows/Node (requires Android ML Kit or iOS Vision hardware; unmeasured live on the 25 JPEGs) | Executed live on all **25 `.jpeg` thumbnails** (`avg 9.75s`, exact metrics above) |
| **2D Bounding-Box & Table Structure** | Text block strings only (`expo-text-extractor` omits 2D coordinates on Android) | Full token bounding boxes (`rec_boxes`), confidence scores (`rec_scores`), layout blocks (`parsing_res_list`), and HTML table recognition (`table_res_list`) |
| **Automatic Rotation & Low-Light Handling** | 90° fallback pass only when `< 3` lines recognized | Built-in `PP-LCNet_x1_0_doc_ori` 0/90/180/270° classifier + fine deskew + automatic low-light CLAHE contrast lift |
| **Tamil Printed Script Support** | iOS Vision only (ML Kit Latin on Android) | Optional Tamil recognizer pass (`PaddleOCR(lang="ta")`) + Tamil/Hindi field keywords |
| **Offline Availability** | Fully offline on Android/iOS builds | Requires network + hosted FastAPI server (automatically falls back to on-device OCR when offline) |

---

## 5. Common Extraction Errors Observed & Known Limitations

1. **Low-resolution thumbnail dot-matrix degradation:** On `~157×320 px` (`7 KB`) thermal slip thumbnails, `PP-OCRv5_mobile_rec` frequently confused `0` vs `8` (e.g., `000030` → `888838`, `4.46` → `4.45` without `.`), `Qty` → `0ty`, `Name` → `Hane`, and `WATER` → `HATER`/`AATER`.
2. **Severe flash glare / crumpling (`images (2).jpeg`):** Only 2 text lines were detectable (`lines=2`), leaving core fields `null` / `missing` rather than inventing values.
3. **Masked / partial amounts (`download (8).jpeg`):** A masked region (`AMOUNT ...50`) produced noisy digits (`70005`), which cross-field validation (`Quantity × Rate`) correctly flagged `needs_review=True` rather than letting an unverified figure pass silently.
4. **CPU vs. Server model latency trade-off:** `PP-OCRv5_server_det/rec` (`accurate` profile) took `~48–77s` per image on CPU and still struggled with `157×320 px` thumbnail artifacts, whereas `fast` (`PP-OCRv5_mobile_det/rec`) runs in `~7–16s` on CPU. GPU hosting is recommended if switching `OCR_MODEL_PROFILE=accurate`.
5. **Unsupported formats & scope limits:** Only `JPG`, `PNG`, and `WEBP` images (`<= 10 MB`) are accepted; PDF upload, handwritten cursive slips, and real-device Realme P4 camera capture accuracy with hosted PaddleOCR have not yet been evaluated on physical hardware.
