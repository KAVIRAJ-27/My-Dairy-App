import asyncio
import json
import logging
import math
import re
import threading
import time
import uuid
from collections import deque
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.auth import AuthenticatedCaller, require_authenticated_caller
from app.config import Settings, get_settings
from app.field_extractor import extract_milk_bill_intelligence
from app.ocr_engine import PaddleStructureOcrEngine
from app.preprocessor import preprocess_bill_image
from app.schemas import (
    ExtractedTableItem,
    HealthResponse,
    LayoutBlockItem,
    OcrTextLineItem,
    ScanMilkBillResponse,
)
from app.table_extractor import extract_tables_from_structure, reconstruct_spatial_lines

_SAFE_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_SAFE_LOG_FIELDS = (
    "event",
    "request_id",
    "method",
    "path",
    "status_code",
    "time_ms",
    "auth_method",
    "format",
    "lines",
    "tables",
    "error_type",
    "profile",
    "device",
    "auth_required",
    "retry_after",
    "engine_ready",
)


class _JsonLogFormatter(logging.Formatter):
    """Privacy-safe structured JSON formatter using an explicit field allowlist."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for key in _SAFE_LOG_FIELDS:
            if hasattr(record, key):
                payload[key] = getattr(record, key)
        return json.dumps(payload, ensure_ascii=True)


def _configure_logger(log_format: str) -> logging.Logger:
    log = logging.getLogger("my_dairy_ocr")
    log.setLevel(logging.INFO)
    log.propagate = False

    if not log.handlers:
        handler = logging.StreamHandler()
        log.addHandler(handler)

    formatter: logging.Formatter = (
        _JsonLogFormatter()
        if log_format == "json"
        else logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
    )
    for handler in log.handlers:
        handler.setFormatter(formatter)
    return log


class _SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter with bounded cleanup."""

    def __init__(self, max_requests: int, window_seconds: float = 60.0) -> None:
        self._max_requests = max(1, max_requests)
        self._window_seconds = window_seconds
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    def check(self, key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self._window_seconds

        with self._lock:
            if len(self._buckets) > 256:
                stale_keys = [
                    bucket_key
                    for bucket_key, timestamps in self._buckets.items()
                    if not timestamps or timestamps[-1] <= cutoff
                ]
                for bucket_key in stale_keys:
                    del self._buckets[bucket_key]

            bucket = self._buckets.setdefault(key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self._max_requests:
                retry_after = max(1, math.ceil(self._window_seconds - (now - bucket[0])))
                return False, retry_after

            bucket.append(now)
            return True, 0


def _resolve_request_id(request: Request) -> str:
    existing = getattr(request.state, "request_id", None)
    if existing:
        return str(existing)
    incoming = (request.headers.get("x-request-id") or "").strip()
    if incoming and _SAFE_REQUEST_ID_RE.match(incoming):
        return incoming
    return uuid.uuid4().hex


def _resolve_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first_hop = forwarded.split(",", 1)[0].strip()
        if first_hop and len(first_hop) <= 64:
            return first_hop
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


logger = _configure_logger("json")
_engine_singleton: PaddleStructureOcrEngine | None = None


def get_ocr_engine(settings: Settings = Depends(get_settings)) -> PaddleStructureOcrEngine:
    global _engine_singleton
    if _engine_singleton is None:
        _engine_singleton = PaddleStructureOcrEngine(settings)
    return _engine_singleton


def create_app(custom_engine: PaddleStructureOcrEngine | None = None) -> FastAPI:
    settings = get_settings()
    app_logger = _configure_logger(settings.log_format)
    rate_limiter = _SlidingWindowRateLimiter(max_requests=settings.rate_limit_rpm)

    def resolve_engine() -> PaddleStructureOcrEngine:
        return custom_engine if custom_engine is not None else get_ocr_engine(settings)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        app_logger.info(
            "Starting OCR service",
            extra={
                "event": "service_startup",
                "profile": settings.ocr_model_profile,
                "device": settings.ocr_device,
                "auth_required": settings.ocr_require_auth,
            },
        )
        if settings.ocr_warmup_on_startup:
            try:
                await asyncio.to_thread(resolve_engine().warmup)
                app_logger.info(
                    "OCR engine warmup completed",
                    extra={"event": "engine_warmup_ok", "engine_ready": True},
                )
            except Exception as exc:
                app_logger.error(
                    "OCR engine warmup failed; will retry lazily on first scan",
                    extra={
                        "event": "engine_warmup_failed",
                        "error_type": type(exc).__name__,
                        "engine_ready": False,
                    },
                )
        yield

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=lifespan,
    )

    cors_origins = settings.parsed_cors_origins()
    if cors_origins:
        application.add_middleware(
            CORSMiddleware,
            allow_origins=cors_origins,
            allow_credentials=False,
            allow_methods=["GET", "POST", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type", "X-API-Key", "X-Request-ID"],
            expose_headers=["X-Request-ID", "Retry-After"],
        )

    @application.middleware("http")
    async def request_context_middleware(request: Request, call_next):
        request_id = _resolve_request_id(request)
        request.state.request_id = request_id
        t0 = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = int((time.perf_counter() - t0) * 1000)

        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"

        if request.url.path != "/health":
            app_logger.info(
                "HTTP request completed",
                extra={
                    "event": "request_completed",
                    "request_id": request_id,
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": response.status_code,
                    "time_ms": elapsed_ms,
                },
            )
        return response

    @application.exception_handler(HTTPException)
    async def http_exc_handler(request: Request, exc: HTTPException):
        request_id = _resolve_request_id(request)
        headers = dict(exc.headers) if exc.headers else {}
        headers["X-Request-ID"] = request_id
        headers["X-Content-Type-Options"] = "nosniff"
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
            headers=headers,
        )

    @application.exception_handler(Exception)
    async def unhandled_exc_handler(request: Request, exc: Exception):
        request_id = _resolve_request_id(request)
        app_logger.error(
            "Unhandled server exception",
            extra={
                "event": "unhandled_exception",
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "error_type": type(exc).__name__,
            },
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Internal server error."},
            headers={
                "X-Request-ID": request_id,
                "X-Content-Type-Options": "nosniff",
            },
        )

    @application.get("/")
    async def service_info():
        return {
            "status": "ok",
            "service": settings.app_name,
            "version": settings.app_version,
            "health": "/health",
        }

    @application.get("/health", response_model=HealthResponse)
    async def health_check() -> HealthResponse:
        eng = resolve_engine()
        return HealthResponse(
            status="ok",
            service=settings.app_name,
            version=settings.app_version,
            engine="paddleocr-pp-structurev3",
            model_profile=settings.ocr_model_profile,
            engine_ready=eng.is_ready,
            auth_required=settings.ocr_require_auth,
        )

    @application.post("/api/v1/ocr/scan-milk-bill", response_model=ScanMilkBillResponse)
    async def scan_milk_bill(
        request: Request,
        file: UploadFile = File(...),
        enable_tamil: bool = Form(default=False),
        caller: AuthenticatedCaller = Depends(require_authenticated_caller),
    ) -> ScanMilkBillResponse:
        t_start = time.perf_counter()
        request_id = _resolve_request_id(request)

        rate_key = (
            f"user:{caller.subject_id}"
            if caller.subject_id
            else f"ip:{_resolve_client_ip(request)}"
        )
        allowed, retry_after = rate_limiter.check(rate_key)
        if not allowed:
            app_logger.warning(
                "OCR request rate limited",
                extra={
                    "event": "rate_limited",
                    "request_id": request_id,
                    "auth_method": caller.auth_method,
                    "retry_after": retry_after,
                },
            )
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many OCR requests. Please wait a moment and try again.",
                headers={"Retry-After": str(retry_after)},
            )

        raw_bytes: bytes | None = None
        prep = None

        try:
            # Read at most limit + 1 bytes so oversized uploads never exhaust memory
            raw_bytes = await file.read(settings.max_upload_bytes + 1)
            if len(raw_bytes) > settings.max_upload_bytes:
                raise HTTPException(
                    status_code=413,
                    detail=f"Uploaded file exceeds maximum allowed limit ({settings.max_upload_bytes // (1024 * 1024)} MB).",
                )

            try:
                prep = preprocess_bill_image(
                    raw_bytes=raw_bytes,
                    content_type=file.content_type,
                    max_upload_bytes=settings.max_upload_bytes,
                )
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=str(exc),
                ) from exc

            # Release raw upload buffer before running OCR inference
            raw_bytes = None
            engine = resolve_engine()

            try:
                raw_struct = await asyncio.wait_for(
                    asyncio.to_thread(
                        engine.run_structure_ocr,
                        prep.image_bgr,
                        enable_tamil,
                    ),
                    timeout=settings.ocr_timeout_seconds,
                )
            except asyncio.TimeoutError as exc:
                app_logger.warning(
                    "OCR request timed out",
                    extra={
                        "event": "ocr_timeout",
                        "request_id": request_id,
                        "auth_method": caller.auth_method,
                    },
                )
                raise HTTPException(
                    status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                    detail="Milk bill OCR took too long to process. Try a clearer crop or retry.",
                ) from exc
            except Exception as exc:
                app_logger.error(
                    "OCR processing error",
                    extra={
                        "event": "ocr_error",
                        "request_id": request_id,
                        "auth_method": caller.auth_method,
                        "error_type": type(exc).__name__,
                    },
                )
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="OCR engine encountered an error while reading this bill image.",
                ) from exc

            spatial_lines = reconstruct_spatial_lines(raw_struct.tokens)
            parsed_tables = extract_tables_from_structure(raw_struct.tables)

            fields, detected_fmt, segment_count, warnings = extract_milk_bill_intelligence(
                spatial_lines=spatial_lines,
                tables=parsed_tables,
            )

            total_ms = int((time.perf_counter() - t_start) * 1000)

            # Privacy-safe operational log (never logs farmer name, ID, bill numbers, or tokens)
            app_logger.info(
                "OCR scan complete",
                extra={
                    "event": "ocr_scan_complete",
                    "request_id": request_id,
                    "auth_method": caller.auth_method,
                    "format": detected_fmt.family,
                    "lines": len(spatial_lines),
                    "tables": len(parsed_tables),
                    "time_ms": total_ms,
                },
            )

            return ScanMilkBillResponse(
                engine=raw_struct.engine_name,
                model_profile=raw_struct.model_profile,
                detected_format=detected_fmt.family,
                detected_format_label=detected_fmt.label,
                format_confidence=detected_fmt.confidence,
                is_likely_dairy_bill=detected_fmt.is_likely_dairy_bill,
                multi_receipt_count=segment_count,
                processing_time_ms=total_ms,
                detected_rotation_angle=raw_struct.detected_rotation_angle,
                preprocessing_applied=prep.applied_steps,
                warnings=warnings,
                fields=fields,
                raw_text="\n".join(line.text for line in spatial_lines),
                recognized_line_count=len(spatial_lines),
                ocr_lines=[
                    OcrTextLineItem(
                        text=line.text,
                        confidence=line.confidence,
                        bbox=line.bbox,
                        block_index=line.block_index,
                    )
                    for line in spatial_lines
                ],
                layout_blocks=[
                    LayoutBlockItem(
                        block_id=b.block_id,
                        label=b.label,
                        bbox=b.bbox,
                        content=b.content,
                    )
                    for b in raw_struct.layout_blocks
                ],
                tables=[
                    ExtractedTableItem(
                        table_index=t.table_index,
                        html=t.html,
                        rows=t.rows,
                        key_value_pairs=t.key_value_pairs,
                    )
                    for t in parsed_tables
                ],
                metadata={
                    "original_size": [prep.original_width, prep.original_height],
                    "processed_size": [prep.processed_width, prep.processed_height],
                    "was_low_light": prep.was_low_light,
                    "skew_angle_deg": prep.skew_angle_deg,
                    "inference_ms": raw_struct.inference_ms,
                },
            )
        finally:
            raw_bytes = None
            prep = None
            await file.close()

    return application


app = create_app()
