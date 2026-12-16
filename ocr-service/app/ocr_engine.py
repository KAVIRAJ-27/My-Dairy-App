import os
import threading
import time
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from app.config import Settings


@dataclass
class RawOcrToken:
    text: str
    confidence: float
    bbox: list[float]  # [x1, y1, x2, y2]
    block_index: int


@dataclass
class RawLayoutBlock:
    block_id: int
    label: str
    bbox: list[float]
    content: str


@dataclass
class RawTableResult:
    table_index: int
    html: str
    cell_boxes: list[list[float]]


@dataclass
class RawStructureResult:
    tokens: list[RawOcrToken] = field(default_factory=list)
    layout_blocks: list[RawLayoutBlock] = field(default_factory=list)
    tables: list[RawTableResult] = field(default_factory=list)
    detected_rotation_angle: int = 0
    inference_ms: int = 0
    model_profile: str = "fast"
    engine_name: str = "paddleocr-pp-structurev3"


def _to_bbox4(poly_or_box: Any) -> list[float]:
    arr = np.asarray(poly_or_box, dtype=float)
    if arr.shape == (4,):
        return [float(arr[0]), float(arr[1]), float(arr[2]), float(arr[3])]
    if arr.ndim == 2 and arr.shape[1] >= 2:
        xs = arr[:, 0]
        ys = arr[:, 1]
        return [float(xs.min()), float(ys.min()), float(xs.max()), float(ys.max())]
    flat = arr.flatten().tolist()
    if len(flat) >= 4:
        return [float(flat[0]), float(flat[1]), float(flat[2]), float(flat[3])]
    return [0.0, 0.0, 0.0, 0.0]


def _extract_json_dict(page_result: Any) -> dict[str, Any]:
    raw = page_result.json() if callable(getattr(page_result, "json", None)) else getattr(page_result, "json", page_result)
    if isinstance(raw, dict):
        return raw.get("res", raw)
    return {}


class PaddleStructureOcrEngine:
    """Thread-safe lazy singleton wrapper around PaddleOCR PP-StructureV3."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._lock = threading.Lock()
        self._pipeline: Any = None
        self._tamil_ocr: Any = None
        self._is_ready = False

    @property
    def is_ready(self) -> bool:
        return self._is_ready

    def _build_pipeline_kwargs(self) -> dict[str, Any]:
        kwargs: dict[str, Any] = {
            "device": self._settings.ocr_device,
            "use_doc_orientation_classify": self._settings.ocr_use_doc_orientation,
            "use_doc_unwarping": False,
            "use_textline_orientation": self._settings.ocr_use_textline_orientation,
            "use_table_recognition": self._settings.ocr_use_table_recognition,
            "use_formula_recognition": False,
            "use_chart_recognition": False,
            "use_seal_recognition": False,
        }

        profile = self._settings.ocr_model_profile
        if profile == "fast":
            kwargs["text_detection_model_name"] = "PP-OCRv5_mobile_det"
            kwargs["text_recognition_model_name"] = "PP-OCRv5_mobile_rec"
        elif profile == "balanced":
            kwargs["text_detection_model_name"] = "PP-OCRv5_mobile_det"
            kwargs["text_recognition_model_name"] = "PP-OCRv5_server_rec"
        elif self._settings.ocr_lang and self._settings.ocr_lang != "en":
            kwargs["lang"] = self._settings.ocr_lang

        return kwargs

    def warmup(self) -> None:
        if self._pipeline is not None:
            return
        with self._lock:
            if self._pipeline is not None:
                return
            if self._settings.paddle_disable_model_source_check:
                os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")

            from paddleocr import PPStructureV3

            self._pipeline = PPStructureV3(**self._build_pipeline_kwargs())
            self._is_ready = True

    def _ensure_tamil_ocr(self) -> Any:
        if self._tamil_ocr is not None:
            return self._tamil_ocr
        from paddleocr import PaddleOCR

        self._tamil_ocr = PaddleOCR(
            device=self._settings.ocr_device,
            lang="ta",
            use_doc_orientation_classify=False,
            use_doc_unwarping=False,
            use_textline_orientation=False,
        )
        return self._tamil_ocr

    def run_structure_ocr(
        self,
        image_bgr: np.ndarray,
        enable_tamil: bool = False,
    ) -> RawStructureResult:
        self.warmup()
        t0 = time.perf_counter()

        with self._lock:
            pages = self._pipeline.predict(image_bgr)

        inference_ms = int((time.perf_counter() - t0) * 1000)

        if not pages:
            return RawStructureResult(
                inference_ms=inference_ms,
                model_profile=self._settings.ocr_model_profile,
            )

        res_dict = _extract_json_dict(pages[0])
        doc_pre = res_dict.get("doc_preprocessor_res") or {}
        rot_angle = int(doc_pre.get("angle") or 0) if isinstance(doc_pre, dict) else 0

        overall = res_dict.get("overall_ocr_res") or {}
        rec_texts = overall.get("rec_texts") or []
        rec_scores = overall.get("rec_scores") or []
        rec_boxes = overall.get("rec_boxes")
        if rec_boxes is None or len(rec_boxes) == 0:
            rec_boxes = overall.get("rec_polys") or overall.get("dt_polys") or []

        tokens: list[RawOcrToken] = []
        for idx, raw_text in enumerate(rec_texts):
            text = str(raw_text).strip()
            if not text:
                continue
            score = float(rec_scores[idx]) if idx < len(rec_scores) else 0.0
            bbox = _to_bbox4(rec_boxes[idx]) if idx < len(rec_boxes) else [0.0, 0.0, 0.0, 0.0]
            tokens.append(
                RawOcrToken(
                    text=text,
                    confidence=max(0.0, min(1.0, score)),
                    bbox=bbox,
                    block_index=idx,
                )
            )

        layout_blocks: list[RawLayoutBlock] = []
        for idx, block in enumerate(res_dict.get("parsing_res_list") or []):
            if not isinstance(block, dict):
                continue
            layout_blocks.append(
                RawLayoutBlock(
                    block_id=int(block.get("block_id", idx)),
                    label=str(block.get("block_label", "text")),
                    bbox=_to_bbox4(block.get("block_bbox", [0, 0, 0, 0])),
                    content=str(block.get("block_content", "")).strip(),
                )
            )

        tables: list[RawTableResult] = []
        for idx, tbl in enumerate(res_dict.get("table_res_list") or []):
            if not isinstance(tbl, dict):
                continue
            html = str(tbl.get("pred_html") or "").strip()
            raw_cells = tbl.get("cell_box_list") or []
            cell_boxes = [_to_bbox4(cb) for cb in raw_cells] if raw_cells else []
            if html:
                tables.append(
                    RawTableResult(
                        table_index=idx,
                        html=html,
                        cell_boxes=cell_boxes,
                    )
                )

        # Optional secondary Tamil pass when Tamil text recognition is requested
        if (enable_tamil or self._settings.ocr_enable_tamil_fallback) and len(tokens) > 0:
            avg_conf = sum(t.confidence for t in tokens) / len(tokens)
            if avg_conf < 0.72 or enable_tamil:
                try:
                    with self._lock:
                        ta_ocr = self._ensure_tamil_ocr()
                        ta_pages = ta_ocr.predict(image_bgr)
                    if ta_pages:
                        ta_json = _extract_json_dict(ta_pages[0])
                        ta_texts = ta_json.get("rec_texts") or []
                        ta_scores = ta_json.get("rec_scores") or []
                        ta_boxes = ta_json.get("rec_boxes") or ta_json.get("rec_polys") or []
                        for idx, txt in enumerate(ta_texts):
                            t_str = str(txt).strip()
                            if not t_str:
                                continue
                            # Include Tamil Unicode lines from the Tamil model
                            if any("\u0B80" <= ch <= "\u0BFF" for ch in t_str):
                                sc = float(ta_scores[idx]) if idx < len(ta_scores) else 0.7
                                box = _to_bbox4(ta_boxes[idx]) if idx < len(ta_boxes) else [0.0, 0.0, 0.0, 0.0]
                                tokens.append(
                                    RawOcrToken(
                                        text=t_str,
                                        confidence=max(0.0, min(1.0, sc)),
                                        bbox=box,
                                        block_index=len(tokens),
                                    )
                                )
                except Exception:
                    # Secondary Tamil recognizer is best-effort; never fail primary extraction.
                    pass

        return RawStructureResult(
            tokens=tokens,
            layout_blocks=layout_blocks,
            tables=tables,
            detected_rotation_angle=rot_angle,
            inference_ms=inference_ms,
            model_profile=self._settings.ocr_model_profile,
        )
