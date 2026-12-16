import asyncio
import logging
import time
from contextlib import asynccontextmanager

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

logger = logging.getLogger("my_dairy_ocr")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

_engine_singleton: PaddleStructureOcrEngine | None = None


def get_ocr_engine(settings: Settings = Depends(get_settings)) -> PaddleStructureOcrEngine:
    global _engine_singleton
    if _engine_singleton is None:
        _engine_singleton = PaddleStructureOcrEngine(settings)
    return _engine_singleton


def create_app(custom_engine: PaddleStructureOcrEngine | None = None) -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        logger.info(
            "Starting %s (profile=%s, device=%s, auth_required=%s)",
            settings.app_name,
            settings.ocr_model_profile,
            settings.ocr_device,
            settings.ocr_require_auth,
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
            allow_headers=["Authorization", "Content-Type", "X-API-Key"],
        )

    def resolve_engine() -> PaddleStructureOcrEngine:
        return custom_engine if custom_engine is not None else get_ocr_engine(settings)

    @application.exception_handler(HTTPException)
    async def http_exc_handler(_request: Request, exc: HTTPException):
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
        )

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
        file: UploadFile = File(...),
        enable_tamil: bool = Form(default=False),
        caller: AuthenticatedCaller = Depends(require_authenticated_caller),
    ) -> ScanMilkBillResponse:
        t_start = time.perf_counter()

        # Quick header check before buffering oversized payloads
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
            logger.warning("OCR request timed out after %.1fs", settings.ocr_timeout_seconds)
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail="Milk bill OCR took too long to process. Try a clearer crop or retry.",
            ) from exc
        except Exception as exc:
            logger.exception("OCR processing error (%s)", type(exc).__name__)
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
        logger.info(
            "OCR scan complete auth=%s format=%s lines=%d tables=%d time_ms=%d",
            caller.auth_method,
            detected_fmt.family,
            len(spatial_lines),
            len(parsed_tables),
            total_ms,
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

    return application


app = create_app()
