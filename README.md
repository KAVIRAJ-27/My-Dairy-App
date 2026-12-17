# My Dairy

**My Dairy** (`com.mydairy.app`) is an offline-first **React Native + Expo** Android application (with static Web support) built for individual dairy farmers to scan printed milk society collection bills, verify extracted quality and payment fields, store records locally in **SQLite**, sync privately to **Supabase**, and track earnings and milk quality over time.

> **Important design principle:** My Dairy strictly digitizes values printed on the milk society's bill—it never independently fabricates or overrides society rates, missing quality measurements, or payable totals.

## Live Demo

- **Web App (GitHub Pages):** https://kaviraj-27.github.io/My-Dairy-App/
  > Browser mode previews the full multilingual UI, language onboarding, Google Sign-In, Analytics, History, CSV export, and manual/cloud bill workflows. Native hardware camera capture, image cropping, on-device ML Kit OCR, and native SQLite storage require installing the Android APK.

---

## Features

- **Multilingual UI with First-Launch Selector**
  - Supports **English**, **தமிழ் (Tamil)**, and **हिन्दी (Hindi)** in native scripts.
  - Prompts for language selection before Sign-In / Offline entry on first launch, persists the choice locally (`expo-secure-store` on native, `localStorage` on web), and allows instant switching anytime in **Profile → Settings**.
- **Google OAuth & Offline App Mode**
  - Sign in with Google via **Supabase Auth** (PKCE flow using `mydairyapp://auth/callback`), or use **Use App Offline** immediately without signing in.
- **Multi-Format Milk Bill Scanning & OCR**
  - Capture bills with the device camera or pick/crop existing photos (`expo-camera`, `expo-image-picker`, `expo-image-manipulator`).
  - Supports a hybrid OCR pipeline:
    1. **Cloud FastAPI + PaddleOCR PP-StructureV3 microservice** (`ocr-service/`) when `EXPO_PUBLIC_OCR_SERVICE_URL` is configured and reachable.
    2. **On-device OCR fallback** (`expo-text-extractor`: ML Kit on Android / Vision on iOS) when offline or when no OCR server URL is configured.
  - Handles AMUL AMCS slips, DCS farmer collection slips, Mobile AMCU analyzer slips, tabular column receipts, and English/Tamil/Hindi bill labels.
- **Farmer Verification & Confidence Highlighting**
  - Review screen displays extracted fields alongside the bill photo, confidence badges (`Low OCR`, `Verify`, `Missing`), raw OCR text inspection, and duplicate-bill detection.
  - Keeps printed farmer name optional (falling back to the farmer's profile name when unprinted), separates multiple unique identifiers (`Bill / Receipt No.`, `Society / DCS ID`, `Farmer / Member No.`), and clearly distinguishes **Rate per Litre** from **Gross / Deductions / Total Payable Amount**.
- **Offline SQLite + Private Supabase Cloud Sync**
  - Saves confirmed records and local receipt images on-device in SQLite (`pending` → `syncing` → `synced` / `failed`).
  - Automatically syncs to `public.milk_records` (protected by Row Level Security with `auth.uid() = user_id`) and uploads bill photos to the private `milk-bills` Storage bucket (`<user_uuid>/<year>/<month>/<filename>`).
- **History, Analytics & CSV Export**
  - Daily, Monthly, and Yearly milk history views with edit/delete support.
  - Earnings trends, total milk metrics, and Fat/SNF quality charts (`AnalyticsScreen`).
  - One-tap spreadsheet export (`ExportRecordsScreen`, CSV download/share).

---

## Tech Stack

- **Mobile & Web App:** React Native `0.88`, Expo SDK `58`, TypeScript, Expo Router (`src/app/`)
- **Local Storage:** `expo-sqlite`, `expo-secure-store`, `expo-file-system`
- **Backend & Storage:** Supabase (`@supabase/supabase-js` v2 — Auth, PostgreSQL with RLS, Private Storage bucket)
- **Camera & OCR:** `expo-camera`, `expo-image-picker`, `expo-image-manipulator`, `expo-text-extractor`
- **Optional OCR Microservice:** Python FastAPI + PaddleOCR PP-StructureV3 (`ocr-service/`)

---

## Project Structure

```text
My-Dairy-App/
├── assets/                     # App icons, splash screen, and brand artwork
├── docs/                       # OCR sample analysis and test reports
├── ocr-service/                # Optional FastAPI + PaddleOCR PP-StructureV3 service
│   ├── app/                    # API routes, image preprocessor, table & field extractors, validators
│   ├── tests/                  # Pytest unit tests and sample evaluation script
│   ├── Dockerfile
│   └── requirements.txt
├── src/
│   ├── app/                    # Expo Router file-based routes (_layout, index, language-select, (tabs), auth/callback, ...)
│   ├── components/             # Reusable UI cards, headers, form inputs, charts, state views
│   ├── constants/              # Blue-and-white theme palette, typography, defaults
│   ├── context/                # AuthContext, DairyContext, LanguageContext
│   ├── i18n/                   # English (en.ts), Tamil (ta.ts), Hindi (hi.ts), helpers & types
│   ├── screens/                # Welcome, LanguageSelection, Home, ScanBill, ReviewBill, History, Analytics, Export, Profile
│   ├── services/               # SQLite, Supabase client/auth/sync, OCR orchestrator, parsers, CSV exporter
│   └── types/                  # TypeScript types for dairy records, DB schema, auth, and OCR payloads
├── supabase/
│   └── migrations/             # SQL migrations 001–004 (tables, private bucket, sync indexes, RLS & grants)
├── tests/                      # TypeScript test suites (i18n, multi-format OCR parser, cloud OCR mapper)
├── app.json                    # Expo config (package: com.mydairy.app, scheme: mydairyapp, EAS project ID)
├── eas.json                    # EAS Build profiles (development, preview APK, production)
├── .env.example                # Public environment variable template
└── OCR_UPGRADE_REPORT.md       # Multi-format & PaddleOCR integration report
```

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your public Supabase values:

```env
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY

# Optional: FastAPI PaddleOCR PP-StructureV3 endpoint
EXPO_PUBLIC_OCR_SERVICE_URL=
EXPO_PUBLIC_OCR_ENABLE_TAMIL=false
```

> **Security:** Never place Supabase `service_role`/secret keys, database passwords, or Google OAuth client secrets in `.env` or any `EXPO_PUBLIC_*` variable.

### 3. Supabase Database & Storage Setup

Run the migrations inside `supabase/migrations/` in order in the Supabase SQL Editor (or via Supabase CLI):

1. [`001_create_milk_records.sql`](supabase/migrations/001_create_milk_records.sql) — `public.milk_records` table and RLS policies (`auth.uid() = user_id`)
2. [`002_create_milk_bills_storage.sql`](supabase/migrations/002_create_milk_bills_storage.sql) — private `milk-bills` storage bucket and user-scoped path policies
3. [`003_milk_records_sync_enhancements.sql`](supabase/migrations/003_milk_records_sync_enhancements.sql) — cloud sync columns & duplicate-prevention index
4. [`004_grant_milk_records_authenticated.sql`](supabase/migrations/004_grant_milk_records_authenticated.sql) — explicit `authenticated` role privileges on `public.milk_records`

In **Supabase Dashboard → Authentication**, enable the **Google** provider and add `mydairyapp://auth/callback` (plus your web URL if deploying Expo Web) to **Redirect URLs**.

### 4. Run the Application

```bash
# Start Metro dev server
npm start

# Run native Android dev build
npm run android

# Start Expo Web in browser
npm run web
```

### 5. Build Standalone Android APK (EAS)

```bash
npx eas-cli build --profile preview --platform android
```

Make sure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` are configured in your EAS `preview` environment.

### 6. Optional: Run the PaddleOCR Microservice

See [`ocr-service/README.md`](ocr-service/README.md) for Python environment setup, running FastAPI locally (`uvicorn app.main:app`), Docker deployment, and configuring `EXPO_PUBLIC_OCR_SERVICE_URL`.

---

## Verification & Tests

Run all static checks and unit tests from the project root:

```bash
# TypeScript type check
npx tsc --noEmit

# ESLint
npm run lint

# Translation key, placeholder, & onboarding state tests (en / ta / hi)
npx tsx tests/i18n.test.ts

# Multi-format milk bill parser & accuracy tests
npx tsx tests/ocrMultiFormat.test.ts

# Cloud PaddleOCR response mapper tests
npx tsx tests/ocrCloudIntegration.test.ts

# Bundle verification
npx expo export --platform android
```

To run the Python OCR service tests:

```bash
cd ocr-service
pytest tests/test_ocr_service.py -v
```

---

## Additional Documentation

- [`OCR_UPGRADE_REPORT.md`](OCR_UPGRADE_REPORT.md) — Architecture and evaluation report for the PaddleOCR PP-StructureV3 upgrade
- [`docs/OCR_SAMPLE_ANALYSIS.md`](docs/OCR_SAMPLE_ANALYSIS.md) — Sample society bill layout analysis
- [`docs/OCR_TEST_REPORT.md`](docs/OCR_TEST_REPORT.md) — Field-level extraction benchmarks
- [`ocr-service/README.md`](ocr-service/README.md) — FastAPI OCR service setup and API reference

## License

See [`LICENSE`](LICENSE).
