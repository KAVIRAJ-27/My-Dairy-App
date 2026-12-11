# Multi-Format Milk Bill OCR Test Report

## 1. Dataset Overview
- **Source Samples Inspected:** 25 `.jpeg` images in `C:\Users\KAVIRAJ\Downloads\Milk bills sample` (0 PDFs; original files left untouched).
- **Distinct Dairy Formats Verified:** 3 layout families + generic fallback + non-dairy negative rejection:
  1. `amul_amcs` — AMUL AMCS 58mm thermal slip (`Milk Purchase Slip` / `Duplicate Slip`)
  2. `dcs_collection_slip` — `Farmer Collection Slip` (`DCS NAME`, `F. ID`, `WEIGHT`, 2-digit year)
  3. `mobile_amcu` — `Mobile AMCU` dotted-leader analyzer slip (`Hindustan Thermostatics`, `PROTEIN`, `ADDED WATER`, `DD MM YY`, `Time : PM`)
  4. `generic_dairy` — General formatted milk receipts (including European comma decimals & Tamil labels)
  5. `non_dairy_or_unknown` — Non-milk negative receipts (fuel pump, PDS ration slip, GST restaurant bill, retail Amul Ghee shopping receipt)
- **Repeatable Test Suite:** `tests/ocrMultiFormat.test.ts` (17 format & negative/edge sample cases + European decimal/leading-zero verification) + `test_ocr_parser.ts` (legacy baseline tests).

---

## 2. Field-Level Parser Accuracy (Transcribed Sample Fixtures)

> **Important Scope Note:** These results measure our multi-format semantic parser & format detector running deterministically on transcribed OCR text blocks from the 17 representative sample scenarios. Live Android ML Kit glyph recognition (`expo-text-extractor`) runs on-device in the Android build and must be validated on physical phone hardware.

| Field | Cases Tested | Correct | Incorrect | Missing | Accuracy |
| --- | --- | --- | --- | --- | --- |
| `societyName` | 11 | 11 | 0 | 0 | 100% |
| `farmerCode` | 12 | 12 | 0 | 0 | 100% |
| `farmerName` | 12 | 12 | 0 | 0 | 100% |
| `billNumber` | 11 | 11 | 0 | 0 | 100% |
| `collectionDate` | 13 | 13 | 0 | 0 | 100% |
| `shift` | 13 | 13 | 0 | 0 | 100% |
| `milkType` | 13 | 13 | 0 | 0 | 100% |
| `quantityLiters` | 13 | 13 | 0 | 0 | 100% |
| `fatPercent` | 13 | 13 | 0 | 0 | 100% |
| `snfPercent` | 13 | 13 | 0 | 0 | 100% |
| `proteinPercent` | 3 | 3 | 0 | 0 | 100% |
| `waterStatus` | 12 | 12 | 0 | 0 | 100% |
| `ratePerLiter` | 12 | 12 | 0 | 0 | 100% |
| `totalAmount` | 12 | 12 | 0 | 0 | 100% |

---

## 3. Difficult Cases Explicitly Validated
- **Multi-column lines (`FAT:8.80  SNF:9.80`, `Rt:77.16  Amt:344.13`, `Code: 000051 Sr.No:0018`, `DATE:01/11/26  SHIFT:E`):** Segmented before next label boundary so columns never bleed across fields.
- **Previous-slip `Print Time` above active slip (`images (9).jpeg`):** `Print Time:07-11-2026` at the top is ignored in favor of active slip `Date:08-11-2026 (M)`.
- **Two slips on one continuous strip (`download (6).jpeg`):** Detected (`multiReceiptCount: 2`), surfaces a clear warning banner, and extracts the complete slip without mixing rows.
- **Blurred / obscured Total Amount (`download (8).jpeg`, `download (10).jpeg`, `images (2).jpeg`):** Partial/garbled amounts (`.50`, `???.50`, `Amt:??`) return `null` / missing rather than inventing or calculating a total.
- **Garbled Milk Type (`download (7).jpeg`: `Ed(F?)`):** Stays `null` / missing rather than guessing `Buffalo` or `Cow`.
- **Negative Non-Dairy Receipts (`images.jpeg`, `images (1).jpeg`, `images (4).jpeg`, `images (7).jpeg`):** Fuel, ration, restaurant, and retail receipts are flagged `non_dairy_or_unknown` (`isLikelyDairyBill: false`).

---

## 4. Known Engine & Environment Limitations
1. **`expo-text-extractor` Native Scope:** Uses Google ML Kit Latin script recognition on Android (`TextRecognizerOptions.DEFAULT_OPTIONS`) and returns block strings without 2D bounding-box coordinates or Tamil/Devanagari script packs on Android unless custom native modules are added. iOS Vision handles Unicode scripts when available.
2. **Preprocessing Scope (`expo-image-manipulator`):** Performs EXIF orientation normalization, safe downscaling (`<= 1600px`), adaptive center-margin cropping, and 90° fallback rotation. True grayscale/CLAHE/adaptive-thresholding and 4-point perspective dewarp are not available in `expo-image-manipulator` without native OpenCV dependencies.
3. **Device Verification Pending:** Live ML Kit bitmap extraction accuracy on physical Realme P4 camera/gallery captures must be tested after building/installing the Android APK.
