# My Dairy — PaddleOCR PP-StructureV3 Service

FastAPI microservice powering document layout analysis, table recognition, and structured field extraction for **My Dairy** using **PaddleOCR PP-StructureV3**.

---

## 1. Architecture

- `app/main.py`: FastAPI entrypoint (`/health`, `/api/v1/ocr/scan-milk-bill`), upload-size guard, timeout guard (`asyncio.wait_for`), CORS, and privacy-safe operational logging.
- `app/auth.py`: Verifies incoming requests using either the farmer's **Supabase Auth JWT** (`Authorization: Bearer <token>` validated against `SUPABASE_URL/auth/v1/user` without any service-role key) or an optional server-side `X-API-Key`.
- `app/preprocessor.py`: Magic-byte image validation (JPG/PNG/WebP), EXIF orientation normalization, safe aspect-preserving resizing, fine deskew, edge-preserving denoise, and low-light contrast lift.
- `app/ocr_engine.py`: Thread-safe `PPStructureV3` wrapper (`use_doc_orientation_classify=True`, `use_table_recognition=True`) preserving token coordinates (`rec_boxes`), confidence scores (`rec_scores`), layout blocks (`parsing_res_list`), and HTML tables (`table_res_list`). Supports configurable profiles (`fast`, `balanced`, `accurate`) and optional Tamil (`lang="ta"`) secondary pass.
- `app/table_extractor.py`: Reconstructs spatial reading rows from bounding-box coordinates and parses HTML `<table>` structures (`BeautifulSoup`) into structured key-value pairs and column headers.
- `app/field_extractor.py`: Multi-format semantic dairy bill intelligence supporting AMUL/AMCS slips, DCS Farmer Collection slips, Mobile AMCU analyzer slips, Tamil/Hindi labels, dotted leaders, and multi-slip strips.
- `app/validators.py`: Non-mutating dairy domain checks (`milk_quantity`, `fat_percentage`, `snf_percentage`, `protein_percentage`, `water_percentage`, `rate_per_litre`, `total_amount`) plus `Quantity × Rate` cross-verification.

---

## 2. Python Setup & Installation (Windows / Linux)

Python **3.10** (64-bit) is recommended for PaddlePaddle 3.0 CPU wheels.

```bash
cd ocr-service
python -m venv .venv

# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

python -m pip install --upgrade pip
python -m pip install paddlepaddle==3.0.0 -i https://www.paddlepaddle.org.cn/packages/stable/cpu/
python -m pip install -r requirements.txt
```

> **Note:** On the first OCR run, PaddleOCR automatically downloads official PP-StructureV3 models into `~/.paddlex/official_models`. Set `PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK=True` to skip model-hoster checks after caching.

---

## 3. Environment Configuration

Copy `.env.example` to `.env` inside `ocr-service/` and fill in your values:

```env
HOST=0.0.0.0
PORT=8000

# Authentication (recommended: true in production)
OCR_REQUIRE_AUTH=true
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY

# Optional static key for automated tests / server callers (never embed in mobile APK)
OCR_API_KEY=

# Security, limits & structured logging
CORS_ALLOWED_ORIGINS=http://localhost:8081,http://localhost:19006,https://kaviraj-27.github.io
MAX_UPLOAD_BYTES=10485760
OCR_TIMEOUT_SECONDS=45.0
RATE_LIMIT_RPM=30
LOG_FORMAT=json
OCR_WARMUP_ON_STARTUP=false

# PaddleOCR PP-StructureV3 configuration
OCR_DEVICE=cpu
OCR_MODEL_PROFILE=fast
OCR_USE_TABLE_RECOGNITION=true
OCR_USE_DOC_ORIENTATION=true
OCR_USE_TEXTLINE_ORIENTATION=false
OCR_ENABLE_TAMIL_FALLBACK=false
```

Never commit `.env` or real keys to Git.

---

## 4. Running the FastAPI Server

```bash
cd ocr-service
.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Verify health:

```bash
curl http://127.0.0.1:8000/health
```

Interactive Swagger docs are available locally at `http://127.0.0.1:8000/docs`.

---

## 5. Connecting the Expo Mobile App

In the project root `.env` (and EAS environment variables for standalone APK builds):

```env
EXPO_PUBLIC_OCR_SERVICE_URL=http://YOUR_SERVER_OR_LAN_IP:8000
EXPO_PUBLIC_OCR_ENABLE_TAMIL=false
```

- When signed in with Google, the mobile app sends `Authorization: Bearer <supabase_access_token>` — no static OCR secret is bundled into the mobile app.
- If the device is offline, `EXPO_PUBLIC_OCR_SERVICE_URL` is blank, or the server times out/errors, Android/iOS builds automatically fall back to on-device ML Kit / Apple Vision OCR (`runOnDeviceBillOcr`).

---

## 6. Testing the OCR API & Suite

Run unit & API tests:

```bash
cd ocr-service
.venv\Scripts\python.exe -m pytest -v tests/test_ocr_service.py
```

Manual `curl` test (with an authenticated JWT or local `OCR_API_KEY`):

```bash
curl -X POST "http://127.0.0.1:8000/api/v1/ocr/scan-milk-bill" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -F "file=@sample_bill.jpg" \
  -F "enable_tamil=false"
```

---

## 7. Docker Deployment

```bash
cd ocr-service
docker build -t my-dairy-ocr:latest .
docker run -d \
  --name my-dairy-ocr \
  -p 8000:8000 \
  --env-file .env \
  my-dairy-ocr:latest
```

For production cloud hosting (Cloud Run, Fly.io, Railway, Render, EC2/VM):
- Provision at least **2 vCPU / 4 GB RAM** for PP-StructureV3 CPU inference (or GPU for sub-second `accurate` server models).
- Put HTTPS/TLS in front of port `8000` (Render terminates HTTPS automatically).
- Keep `OCR_REQUIRE_AUTH=true` with `SUPABASE_URL` and `SUPABASE_ANON_KEY` configured.
- Keep `--workers 1` so PP-StructureV3 model memory is never duplicated across worker processes.

### Deploying to Render (Blueprint: `render.yaml`)

Empirically measured footprint for `PP-StructureV3` (`OCR_MODEL_PROFILE=fast`, CPU):

| Metric | Measured Value |
|---|---|
| 10 cached PP-StructureV3 model weights | `886.7 MB` on disk |
| Python virtual environment / dependencies | `1,037.8 MB` on disk |
| Active working set RAM (RSS) | `2,121.1 MB` (`2,153.6 MB` peak) |
| Private committed memory | `3,349.4 MB` |
| Cold model load + first scan (CPU) | `52–84 s` (first-ever run also downloads weights) |
| Warm single-bill inference (CPU) | `~17.6 s` |

Render Web Service compute plan compatibility (compute billed separately from workspace plan):

| Render Plan | Plan ID | vCPU | RAM | Monthly Cost | PP-StructureV3 Fit |
|---|---|---|---|---|---|
| Free | `free` | 0.1 | 512 MB | `$0` | **Incompatible (OOM)** |
| Starter | `0.5c-512mb` | 0.5 | 512 MB | `$7` | **Incompatible (OOM)** |
| Standard | `1c-2g` | 1 | 2 GB | `$25` | **High OOM risk** (`peak 2.15 GB > 2 GB`) |
| **Pro** | `2c-4g` | 2 | 4 GB | `$85` | **Minimum safe tier** |

Steps to deploy using the root [`render.yaml`](../render.yaml) Blueprint:

1. In the Render Dashboard, choose **New + → Blueprint** and connect `KAVIRAJ-27/My-Dairy-App`.
2. Review the `my-dairy-ocr` service (`rootDir: ocr-service`, Docker runtime, `healthCheckPath: /health`, `plan: pro`).
3. Supply the two prompted secret/config env vars:
   - `SUPABASE_URL` (your Supabase project URL)
   - `SUPABASE_ANON_KEY` (your Supabase publishable/anon key — **never** the service-role key)
4. Wait for the Docker build & deploy to report **Live**, then confirm `GET https://<your-service>.onrender.com/health` returns `{"status":"ok",...}`.
5. Set the live HTTPS URL in the Expo EAS `preview` environment (never using plain `http://` for public hosts):
   ```bash
   npx eas-cli env:create --environment preview --name EXPO_PUBLIC_OCR_SERVICE_URL --value https://<your-service>.onrender.com
   ```
6. Rebuild the Android APK with `npx eas-cli build --platform android --profile preview --non-interactive`.

> **Note on HTTPS & Privacy:** The mobile app enforces `https://` for all non-local `EXPO_PUBLIC_OCR_SERVICE_URL` hosts (plain `http://` is permitted only for local development IPs such as `localhost`, `10.0.2.2`, and private LAN addresses). Uploaded bill photos are compressed to `<= 500 KB`, processed in memory only, never stored permanently on the OCR server, and automatically fall back to on-device ML Kit / Apple Vision OCR if the cloud service is offline, slow, or unconfigured.

> **Lower-cost note:** If `$85/mo` on Render Pro exceeds your budget, options include running a smaller **PP-OCRv5 detection+recognition-only** mode (without the heavy layout/table models) on a smaller container, or hosting on a pay-per-request serverless container / personal 4 GB VPS while keeping on-device OCR fallback active.

---

## 8. Troubleshooting

| Issue | Cause / Fix |
|---|---|
| `401 Authentication is required` | Caller did not send a valid Supabase Bearer JWT or `X-API-Key`. Sign in with Google inside the app or verify `SUPABASE_URL` & `SUPABASE_ANON_KEY`. |
| `504 Milk bill OCR took too long` | CPU inference exceeded `OCR_TIMEOUT_SECONDS`. Use `OCR_MODEL_PROFILE=fast`, increase `OCR_TIMEOUT_SECONDS=60`, or allocate more vCPU/GPU. |
| First request takes 20–40s | Models are initializing or downloading into `~/.paddlex/official_models`. Subsequent requests reuse cached weights. |
| `400 Unsupported image format` | Ensure uploads are JPG, PNG, or WebP (`<= 10 MB`). |
| Phone on Wi-Fi cannot reach `localhost:8000` | On Android devices, `localhost` refers to the phone itself. Set `EXPO_PUBLIC_OCR_SERVICE_URL` to your computer's LAN IP (e.g. `http://192.168.x.x:8000`) or an HTTPS domain. |
