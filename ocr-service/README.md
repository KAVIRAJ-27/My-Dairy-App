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

# PaddleOCR PP-StructureV3 configuration
OCR_DEVICE=cpu
OCR_MODEL_PROFILE=fast
OCR_USE_TABLE_RECOGNITION=true
OCR_USE_DOC_ORIENTATION=true
OCR_USE_TEXTLINE_ORIENTATION=false
OCR_ENABLE_TAMIL_FALLBACK=false
OCR_TIMEOUT_SECONDS=45.0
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
- Put HTTPS/TLS in front of port `8000`.
- Keep `OCR_REQUIRE_AUTH=true` with `SUPABASE_URL` and `SUPABASE_ANON_KEY` configured.

---

## 8. Troubleshooting

| Issue | Cause / Fix |
|---|---|
| `401 Authentication is required` | Caller did not send a valid Supabase Bearer JWT or `X-API-Key`. Sign in with Google inside the app or verify `SUPABASE_URL` & `SUPABASE_ANON_KEY`. |
| `504 Milk bill OCR took too long` | CPU inference exceeded `OCR_TIMEOUT_SECONDS`. Use `OCR_MODEL_PROFILE=fast`, increase `OCR_TIMEOUT_SECONDS=60`, or allocate more vCPU/GPU. |
| First request takes 20–40s | Models are initializing or downloading into `~/.paddlex/official_models`. Subsequent requests reuse cached weights. |
| `400 Unsupported image format` | Ensure uploads are JPG, PNG, or WebP (`<= 10 MB`). |
| Phone on Wi-Fi cannot reach `localhost:8000` | On Android devices, `localhost` refers to the phone itself. Set `EXPO_PUBLIC_OCR_SERVICE_URL` to your computer's LAN IP (e.g. `http://192.168.x.x:8000`) or an HTTPS domain. |
