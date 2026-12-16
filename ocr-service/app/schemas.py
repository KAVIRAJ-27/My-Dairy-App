from typing import Any, Literal

from pydantic import BaseModel, Field

ConfidenceTier = Literal["high", "medium", "low", "missing"]
ValidationStatus = Literal["valid", "needs_review", "invalid", "missing"]
BillFormatFamily = Literal[
    "amul_amcs",
    "dcs_collection_slip",
    "mobile_amcu",
    "generic_dairy",
    "non_dairy_or_unknown",
]


class ExtractedFieldResult(BaseModel):
    value: str | float | None = None
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    confidence_tier: ConfidenceTier = "missing"
    raw_text: str | None = None
    bbox: list[float] | None = None
    source_block_index: int | None = None
    validation_status: ValidationStatus = "missing"
    needs_review: bool = False


class OcrTextLineItem(BaseModel):
    text: str
    confidence: float
    bbox: list[float]
    block_index: int


class LayoutBlockItem(BaseModel):
    block_id: int
    label: str
    bbox: list[float]
    content: str


class ExtractedTableItem(BaseModel):
    table_index: int
    html: str
    rows: list[list[str]]
    key_value_pairs: dict[str, str]


class MilkBillFieldsPayload(BaseModel):
    farmer_name: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    farmer_id: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    society_name: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    society_id: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    bill_number: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    date: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    session: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    milk_type: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    milk_quantity: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    fat_percentage: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    snf_percentage: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    protein_percentage: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    water_percentage: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    rate_per_litre: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    gross_amount: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    deductions_amount: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    total_amount: ExtractedFieldResult = Field(default_factory=ExtractedFieldResult)
    extra_identifiers: dict[str, str] = Field(default_factory=dict)
    extra_quality_metrics: dict[str, str] = Field(default_factory=dict)


class ScanMilkBillResponse(BaseModel):
    engine: str = "paddleocr-pp-structurev3"
    model_profile: str
    detected_format: BillFormatFamily
    detected_format_label: str
    format_confidence: int = Field(ge=0, le=100)
    is_likely_dairy_bill: bool
    multi_receipt_count: int = Field(ge=0)
    processing_time_ms: int = Field(ge=0)
    detected_rotation_angle: int = 0
    preprocessing_applied: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    fields: MilkBillFieldsPayload
    raw_text: str
    recognized_line_count: int = Field(ge=0)
    ocr_lines: list[OcrTextLineItem] = Field(default_factory=list)
    layout_blocks: list[LayoutBlockItem] = Field(default_factory=list)
    tables: list[ExtractedTableItem] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    engine: str
    model_profile: str
    engine_ready: bool
    auth_required: bool
