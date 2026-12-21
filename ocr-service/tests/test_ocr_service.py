import io

from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.field_extractor import extract_milk_bill_intelligence
from app.main import create_app
from app.ocr_engine import RawOcrToken, RawStructureResult, RawTableResult
from app.preprocessor import preprocess_bill_image
from app.table_extractor import (
    extract_tables_from_structure,
    parse_html_table,
    reconstruct_spatial_lines,
)


def _make_image_bytes(fmt: str = "JPEG", width: int = 320, height: int = 480) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (width, height), color=(245, 248, 252))
    img.save(buf, format=fmt)
    return buf.getvalue()


def _make_jpeg_bytes(width: int = 320, height: int = 480) -> bytes:
    return _make_image_bytes("JPEG", width, height)


def _lines_from_texts(texts: list[str]):
    tokens = [
        RawOcrToken(
            text=txt,
            confidence=0.95,
            bbox=[10, 10 + i * 30, 300, 30 + i * 30],
            block_index=i,
        )
        for i, txt in enumerate(texts)
    ]
    return reconstruct_spatial_lines(tokens)


def test_spatial_line_clustering_pairs_columns():
    tokens = [
        RawOcrToken(text="FAT", confidence=0.98, bbox=[10, 100, 60, 120], block_index=0),
        RawOcrToken(text="7.60", confidence=0.97, bbox=[150, 101, 210, 121], block_index=1),
        RawOcrToken(text="SNF", confidence=0.96, bbox=[10, 140, 60, 160], block_index=2),
        RawOcrToken(text="9.80", confidence=0.95, bbox=[150, 139, 210, 159], block_index=3),
    ]
    lines = reconstruct_spatial_lines(tokens)
    assert len(lines) == 2
    assert "FAT" in lines[0].text and "7.60" in lines[0].text
    assert "SNF" in lines[1].text and "9.80" in lines[1].text


def test_html_table_extraction_maps_headers_and_kv():
    html = """
    <table>
      <tr><th>Qty</th><th>Fat</th><th>SNF</th><th>Protein</th><th>Water</th><th>Rate</th><th>Amount</th></tr>
      <tr><td>5.00</td><td>4.5</td><td>8.6</td><td>3.2</td><td>0</td><td>19.60</td><td>98.00</td></tr>
    </table>
    """
    parsed = parse_html_table(0, html)
    assert parsed.key_value_pairs["Fat"] == "4.5"
    assert parsed.key_value_pairs["SNF"] == "8.6"
    assert parsed.key_value_pairs["Protein"] == "3.2"
    assert parsed.key_value_pairs["Water"] == "0"
    assert parsed.key_value_pairs["Amount"] == "98.00"


def test_field_intelligence_does_not_confuse_or_invent_fields():
    tokens = [
        RawOcrToken(text="Mobile AMCU ( www.amcu.in )", confidence=0.95, bbox=[10, 10, 300, 30], block_index=0),
        RawOcrToken(text="Hindustan Thermostatics", confidence=0.93, bbox=[10, 35, 250, 55], block_index=1),
        RawOcrToken(text="Date : 04 01 10", confidence=0.90, bbox=[10, 60, 180, 80], block_index=2),
        RawOcrToken(text="Time : PM", confidence=0.91, bbox=[10, 85, 130, 105], block_index=3),
        RawOcrToken(text="QTY", confidence=0.96, bbox=[10, 120, 60, 140], block_index=4),
        RawOcrToken(text="4.98 lt", confidence=0.94, bbox=[180, 120, 260, 140], block_index=5),
        RawOcrToken(text="FAT", confidence=0.97, bbox=[10, 150, 60, 170], block_index=6),
        RawOcrToken(text="4.6 %", confidence=0.95, bbox=[180, 150, 250, 170], block_index=7),
        RawOcrToken(text="SNF", confidence=0.97, bbox=[10, 180, 60, 200], block_index=8),
        RawOcrToken(text="8.4 %", confidence=0.94, bbox=[180, 180, 250, 200], block_index=9),
        RawOcrToken(text="PROTEIN", confidence=0.95, bbox=[10, 210, 100, 230], block_index=10),
        RawOcrToken(text="3.1", confidence=0.92, bbox=[180, 210, 230, 230], block_index=11),
        RawOcrToken(text="ADDED WATER", confidence=0.93, bbox=[10, 240, 130, 260], block_index=12),
        RawOcrToken(text="5.9", confidence=0.91, bbox=[180, 240, 230, 260], block_index=13),
        RawOcrToken(text="MILK TYPE", confidence=0.94, bbox=[10, 270, 110, 290], block_index=14),
        RawOcrToken(text="COW", confidence=0.95, bbox=[180, 270, 240, 290], block_index=15),
        RawOcrToken(text="RATE", confidence=0.96, bbox=[10, 300, 70, 320], block_index=16),
        RawOcrToken(text="43.74", confidence=0.94, bbox=[180, 300, 250, 320], block_index=17),
        RawOcrToken(text="TOTAL AMOUNT", confidence=0.95, bbox=[10, 330, 140, 350], block_index=18),
        RawOcrToken(text="Rs. 218.26", confidence=0.93, bbox=[180, 330, 280, 350], block_index=19),
    ]
    lines = reconstruct_spatial_lines(tokens)
    fields, fmt, seg_count, _warnings = extract_milk_bill_intelligence(lines, [])

    assert fmt.family == "mobile_amcu"
    assert fmt.is_likely_dairy_bill is True
    assert seg_count == 1
    assert fields.date.value == "2010-01-04"
    assert fields.session.value == "Evening"
    assert fields.milk_type.value == "Cow"
    assert fields.milk_quantity.value == 4.98
    assert fields.fat_percentage.value == 4.6
    assert fields.snf_percentage.value == 8.4
    assert fields.protein_percentage.value == 3.1
    assert fields.water_percentage.value == 5.9
    assert fields.rate_per_litre.value == 43.74
    assert fields.total_amount.value == 218.26
    assert fields.bill_number.value is None
    assert fields.bill_number.confidence_tier == "missing"


def test_partial_blurred_amount_is_never_invented():
    tokens = [
        RawOcrToken(text="Farmer Collection Slip", confidence=0.96, bbox=[10, 10, 260, 30], block_index=0),
        RawOcrToken(text="DATE:01/11/26  SHIFT:E", confidence=0.95, bbox=[10, 40, 260, 60], block_index=1),
        RawOcrToken(text="DCS NAME: SHIVPUR", confidence=0.95, bbox=[10, 70, 240, 90], block_index=2),
        RawOcrToken(text="FAT : 7.60", confidence=0.98, bbox=[10, 100, 150, 120], block_index=3),
        RawOcrToken(text="SNF : 9.80", confidence=0.98, bbox=[10, 130, 150, 150], block_index=4),
        RawOcrToken(text="RATE : 62.81", confidence=0.98, bbox=[10, 160, 160, 180], block_index=5),
        RawOcrToken(text="WEIGHT : 18.66 L", confidence=0.98, bbox=[10, 190, 200, 210], block_index=6),
        RawOcrToken(text="AMOUNT : .50", confidence=0.62, bbox=[10, 220, 170, 240], block_index=7),
    ]
    lines = reconstruct_spatial_lines(tokens)
    fields, fmt, _seg, _w = extract_milk_bill_intelligence(lines, [])
    assert fmt.family == "dcs_collection_slip"
    assert fields.total_amount.value is None
    assert fields.total_amount.confidence_tier == "missing"
    assert fields.protein_percentage.value is None


def test_tamil_and_table_extraction():
    tbl = RawTableResult(
        table_index=0,
        html="<table><tr><th>அளவு</th><th>கொழுப்பு</th><th>SNF</th><th>தொகை</th></tr><tr><td>6.50</td><td>4.4</td><td>8.5</td><td>247.00</td></tr></table>",
        cell_boxes=[],
    )
    tables = extract_tables_from_structure([tbl])
    tokens = [
        RawOcrToken(text="பால் சங்கம்: கோவை பால் உற்பத்தியாளர் சங்கம்", confidence=0.92, bbox=[10, 10, 300, 30], block_index=0),
        RawOcrToken(text="தேதி: 08-12-2026 (மாலை)", confidence=0.90, bbox=[10, 40, 260, 60], block_index=1),
    ]
    lines = reconstruct_spatial_lines(tokens)
    fields, fmt, _s, _w = extract_milk_bill_intelligence(lines, tables)
    assert fmt.is_likely_dairy_bill is True
    assert fields.date.value == "2026-12-08"
    assert fields.session.value == "Evening"
    assert fields.milk_quantity.value == 6.5
    assert fields.fat_percentage.value == 4.4
    assert fields.snf_percentage.value == 8.5
    assert fields.total_amount.value == 247.0


def test_validation_flags_out_of_range_and_total_mismatch_without_mutating():
    tokens = [
        RawOcrToken(text="Milk Purchase Slip", confidence=0.95, bbox=[10, 10, 200, 30], block_index=0),
        RawOcrToken(text="Qty(Lt): 10.00", confidence=0.96, bbox=[10, 40, 160, 60], block_index=1),
        RawOcrToken(text="FAT: 25.5", confidence=0.92, bbox=[10, 70, 120, 90], block_index=2),
        RawOcrToken(text="SNF: 8.5", confidence=0.96, bbox=[10, 100, 120, 120], block_index=3),
        RawOcrToken(text="Rt: 40.00", confidence=0.95, bbox=[10, 130, 120, 150], block_index=4),
        RawOcrToken(text="Amt: 900.00", confidence=0.95, bbox=[10, 160, 140, 180], block_index=5),
    ]
    lines = reconstruct_spatial_lines(tokens)
    fields, _fmt, _s, warnings = extract_milk_bill_intelligence(lines, [])
    # Never silently modifies invalid/mismatched values
    assert fields.fat_percentage.value == 25.5
    assert fields.fat_percentage.validation_status == "invalid"
    assert fields.fat_percentage.needs_review is True
    assert fields.total_amount.value == 900.0
    assert fields.total_amount.needs_review is True
    assert len(warnings) >= 2


def test_preprocessor_rejects_invalid_bytes():
    try:
        preprocess_bill_image(b"not an image", content_type="image/jpeg")
        assert False, "Expected ValueError"
    except ValueError as exc:
        assert "decoded" in str(exc).lower()


class _FakeOcrEngine:
    is_ready = True

    def run_structure_ocr(self, image_bgr, enable_tamil=False):
        return RawStructureResult(
            tokens=[
                RawOcrToken(text="Milk Purchase Slip", confidence=0.95, bbox=[10, 10, 200, 30], block_index=0),
                RawOcrToken(text="Qty(Lt): 5.00 [Cow]", confidence=0.96, bbox=[10, 40, 200, 60], block_index=1),
                RawOcrToken(text="FAT: 4.50  SNF: 8.60", confidence=0.94, bbox=[10, 70, 240, 90], block_index=2),
                RawOcrToken(text="Rt: 30.00  Amt: 150.00", confidence=0.94, bbox=[10, 100, 240, 120], block_index=3),
            ],
            inference_ms=42,
            model_profile="fast",
        )


def test_fastapi_auth_validation_and_error_handling(monkeypatch):
    from app import main as main_mod

    test_settings = Settings(
        ocr_require_auth=True,
        ocr_api_key="test-key-12345",
        max_upload_bytes=50_000,
    )
    monkeypatch.setattr(main_mod, "get_settings", lambda: test_settings)

    app = create_app(custom_engine=_FakeOcrEngine())
    # Override settings dependency for require_authenticated_caller
    from app.config import get_settings

    app.dependency_overrides[get_settings] = lambda: test_settings
    client = TestClient(app)

    # 1. Health endpoint works
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    # 2. Rejects unauthenticated request
    jpg = _make_jpeg_bytes()
    unauth = client.post(
        "/api/v1/ocr/scan-milk-bill",
        files={"file": ("bill.jpg", jpg, "image/jpeg")},
    )
    assert unauth.status_code == 401

    # 3. Rejects invalid mime / corrupt file when authenticated
    bad_file = client.post(
        "/api/v1/ocr/scan-milk-bill",
        headers={"X-API-Key": "test-key-12345"},
        files={"file": ("bill.txt", b"hello", "text/plain")},
    )
    assert bad_file.status_code == 400

    # 4. Rejects oversized upload
    big = b"x" * 60_000
    too_big = client.post(
        "/api/v1/ocr/scan-milk-bill",
        headers={"X-API-Key": "test-key-12345"},
        files={"file": ("big.jpg", big, "image/jpeg")},
    )
    assert too_big.status_code == 413

    # 5. Succeeds with valid image and API key
    ok = client.post(
        "/api/v1/ocr/scan-milk-bill",
        headers={"X-API-Key": "test-key-12345"},
        files={"file": ("bill.jpg", jpg, "image/jpeg")},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["fields"]["milk_quantity"]["value"] == 5.0
    assert body["fields"]["fat_percentage"]["value"] == 4.5
    assert body["fields"]["snf_percentage"]["value"] == 8.6
    assert body["fields"]["total_amount"]["value"] == 150.0


def test_optional_farmer_name_and_society_unique_id_extraction():
    # Scenario 1 & 3: Bill without farmer name, only DCS/Society ID (no Bill No.) + date/amount separation
    lines = _lines_from_texts(
        [
            "FARMER COLLECTION SLIP",
            "DCS ID : 00904204022",
            "DCS NAME : PANCHALA DAIRY",
            "Date : 14-12-2026",
            "Shift : M",
            "Weight : 10.50 L",
            "Fat : 4.8 %",
            "SNF : 8.5 %",
            "Rate/Litre : Rs. 42.00",
            "Total Amount : Rs. 441.00",
        ]
    )
    fields, fmt, _, warnings = extract_milk_bill_intelligence(lines, [])
    assert fmt.is_likely_dairy_bill is True
    assert fields.farmer_name.value is None
    assert fields.farmer_name.validation_status == "missing"
    assert fields.farmer_name.needs_review is False
    assert fields.society_id.value == "00904204022"
    assert fields.bill_number.value == "00904204022"
    assert fields.rate_per_litre.value == 42.0
    assert fields.total_amount.value == 441.0
    assert warnings == []


def test_farmer_name_and_multiple_identifiers_preserved():
    # Scenario 2 & identifier non-confusion: preserves Bill No., Society ID, Farmer No. + Farmer Name
    lines = _lines_from_texts(
        [
            "Sri Lakshmi Milk Producers Society",
            "Receipt No : RCPT-0092",
            "Society ID : SOC-402",
            "Member No : M-1045",
            "Farmer Name : Karthikeyan S",
            "Date : 15-12-2026 (E)",
            "Qty : 6.00 L",
            "Fat : 5.0 %",
            "SNF : 8.7 %",
            "Total Amount : 270.00",
        ]
    )
    fields, fmt, _, warnings = extract_milk_bill_intelligence(lines, [])
    assert fmt.is_likely_dairy_bill is True
    assert fields.farmer_name.value == "Karthikeyan S"
    assert fields.bill_number.value == "RCPT-0092"
    assert fields.society_id.value == "SOC-402"
    assert fields.farmer_id.value == "M-1045"
    # Scenario 6: Total amount without printed rate leaves rate_per_litre None cleanly
    assert fields.rate_per_litre.value is None
    assert fields.total_amount.value == 270.0
    assert warnings == []


def test_multiple_amount_columns_and_columnar_layout():
    # Scenario 4, 5 & 8: Both Rate & multiple amount columns (Gross, Deductions, Net Payable)
    lines = _lines_from_texts(
        [
            "KAVERI MILK SOCIETY",
            "Unique Collection No : UCN-7741",
            "Date : 16-12-2026  Shift : Morning",
            "Qty(L)  |  Fat  |  SNF  |  Rate/L  |  Gross Amt  |  Deduction  |  Net Payable",
            "10.00   |  4.5  |  8.5  |  52.00   |  520.00     |  20.00      |  500.00",
        ]
    )
    fields, fmt, _, warnings = extract_milk_bill_intelligence(lines, [])
    assert fields.bill_number.value == "UCN-7741"
    assert fields.milk_quantity.value == 10.0
    assert fields.rate_per_litre.value == 52.0
    assert fields.gross_amount.value == 520.0
    assert fields.deductions_amount.value == 20.0
    assert fields.total_amount.value == 500.0
    assert warnings == []


def test_hindi_and_tamil_labels_and_swapped_rate_guard():
    # Scenario 7a: Hindi bill labels with deductions
    hindi_lines = _lines_from_texts(
        [
            "श्री कृष्ण दुग्ध डेयरी समिति",
            "बिल नं : 0458",
            "किसान कोड : K-209",
            "किसान का नाम : रमेश यादव",
            "दिनांक : 12-12-2026  पाली : प्रातः",
            "मात्रा : 8.00",
            "फैट : 6.0",
            "एस.एन.एफ : 8.8",
            "दर : 50.00",
            "सकल राशि : 400.00",
            "कटौती : 15.00",
            "देय राशि : 385.00",
        ]
    )
    h_fields, h_fmt, _, h_warn = extract_milk_bill_intelligence(hindi_lines, [])
    assert h_fmt.is_likely_dairy_bill is True
    assert h_fields.bill_number.value == "0458"
    assert h_fields.farmer_id.value == "K-209"
    assert h_fields.farmer_name.value == "रमेश यादव"
    assert h_fields.session.value == "Morning"
    assert h_fields.rate_per_litre.value == 50.0
    assert h_fields.gross_amount.value == 400.0
    assert h_fields.deductions_amount.value == 15.0
    assert h_fields.total_amount.value == 385.0
    assert h_warn == []

    # Scenario 7b: Tamil labels with per-litre rate and total payable
    tamil_lines = _lines_from_texts(
        [
            "சேலம் பால் உற்பத்தியாளர் சங்கம்",
            "ரசீது எண் : TN-312",
            "உறுப்பினர் எண் : F882",
            "தேதி : 10-12-2026  மாலை",
            "அளவு : 5.00 L",
            "கொழுப்பு : 4.5 %",
            "எஸ்.என்.எப் : 8.6 %",
            "லிட்டர் விலை : 40.00",
            "மொத்த தொகை : 200.00",
        ]
    )
    t_fields, t_fmt, _, t_warn = extract_milk_bill_intelligence(tamil_lines, [])
    assert t_fmt.is_likely_dairy_bill is True
    assert t_fields.bill_number.value == "TN-312"
    assert t_fields.farmer_id.value == "F882"
    assert t_fields.farmer_name.value is None
    assert t_fields.rate_per_litre.value == 40.0
    assert t_fields.total_amount.value == 200.0
    assert t_warn == []

    # Uncertain Rate vs Amount distinction guard (amount <= rate when qty > 1.25)
    swapped_lines = _lines_from_texts(
        [
            "AMUL AMCS",
            "Qty : 10.00 L",
            "FAT : 4.5  SNF : 8.5",
            "Rate : 450.00",
            "Total Amount : 45.00",
        ]
    )
    s_fields, _, _, s_warn = extract_milk_bill_intelligence(swapped_lines, [])
    assert s_fields.rate_per_litre.needs_review is True
    assert s_fields.total_amount.needs_review is True
    assert any("Rate per Litre" in w for w in s_warn)


def test_fastapi_formats_headers_rate_limit_timeout_and_sanitization(monkeypatch):
    import json
    import logging
    import time

    from app import main as main_mod
    from app.config import get_settings

    # 1. JSON log formatter allowlist drops sensitive fields
    formatter = main_mod._JsonLogFormatter()
    rec = logging.LogRecord(
        name="my_dairy_ocr",
        level=logging.INFO,
        pathname="",
        lineno=0,
        msg="OCR scan complete",
        args=(),
        exc_info=None,
    )
    rec.event = "ocr_scan_complete"
    rec.time_ms = 123
    rec.raw_text = "SECRET FARMER NAME 9999"
    rec.farmer_name = "Should Never Log"
    parsed_log = json.loads(formatter.format(rec))
    assert parsed_log["event"] == "ocr_scan_complete"
    assert parsed_log["time_ms"] == 123
    assert "raw_text" not in parsed_log
    assert "farmer_name" not in parsed_log

    # 2. PNG, WebP, empty file, corrupt image, large image, headers, and rate limit (429)
    test_settings = Settings(
        ocr_require_auth=True,
        ocr_api_key="test-key-prod",
        max_upload_bytes=120_000,
        rate_limit_rpm=2,
        ocr_timeout_seconds=5.0,
        log_format="json",
    )
    monkeypatch.setattr(main_mod, "get_settings", lambda: test_settings)

    app = create_app(custom_engine=_FakeOcrEngine())
    app.dependency_overrides[get_settings] = lambda: test_settings
    client = TestClient(app)

    root = client.get("/")
    assert root.status_code == 200
    assert root.json()["health"] == "/health"
    assert "x-request-id" in root.headers
    assert root.headers.get("x-content-type-options") == "nosniff"

    # Empty file rejected with 400
    empty_resp = client.post(
        "/api/v1/ocr/scan-milk-bill",
        headers={"X-API-Key": "test-key-prod", "X-Request-ID": "req-empty-1"},
        files={"file": ("empty.jpg", b"", "image/jpeg")},
    )
    assert empty_resp.status_code == 400
    assert empty_resp.headers.get("x-request-id") == "req-empty-1"
    assert empty_resp.headers.get("cache-control") == "no-store"

    # Corrupt JPEG rejected with 400 (rate-limit bucket consumed: 1/2)
    corrupt_resp = client.post(
        "/api/v1/ocr/scan-milk-bill",
        headers={"X-API-Key": "test-key-prod"},
        files={"file": ("corrupt.jpg", b"\xff\xd8\xffcorrupt", "image/jpeg")},
    )
    assert corrupt_resp.status_code == 400

    # 3rd request within 1 minute hits rate limit 429 + Retry-After
    limited = client.post(
        "/api/v1/ocr/scan-milk-bill",
        headers={"X-API-Key": "test-key-prod"},
        files={"file": ("bill.png", _make_image_bytes("PNG"), "image/png")},
    )
    assert limited.status_code == 429
    assert int(limited.headers.get("retry-after", "0")) >= 1

    # Fresh app instance with higher RPM to verify PNG, WebP, and large-image preprocessing
    ok_settings = Settings(
        ocr_require_auth=True,
        ocr_api_key="test-key-prod",
        max_upload_bytes=1_000_000,
        rate_limit_rpm=20,
        ocr_timeout_seconds=5.0,
    )
    monkeypatch.setattr(main_mod, "get_settings", lambda: ok_settings)
    app_ok = create_app(custom_engine=_FakeOcrEngine())
    app_ok.dependency_overrides[get_settings] = lambda: ok_settings
    client_ok = TestClient(app_ok)

    png_resp = client_ok.post(
        "/api/v1/ocr/scan-milk-bill",
        headers={"X-API-Key": "test-key-prod"},
        files={"file": ("bill.png", _make_image_bytes("PNG"), "image/png")},
    )
    assert png_resp.status_code == 200
    assert png_resp.headers.get("cache-control") == "no-store"

    webp_resp = client_ok.post(
        "/api/v1/ocr/scan-milk-bill",
        headers={"X-API-Key": "test-key-prod"},
        files={"file": ("bill.webp", _make_image_bytes("WEBP"), "image/webp")},
    )
    assert webp_resp.status_code == 200

    large_jpg = _make_image_bytes("JPEG", width=2400, height=1600)
    large_resp = client_ok.post(
        "/api/v1/ocr/scan-milk-bill",
        headers={"X-API-Key": "test-key-prod"},
        files={"file": ("large.jpg", large_jpg, "image/jpeg")},
    )
    assert large_resp.status_code == 200
    assert "downscale_1440px" in large_resp.json()["preprocessing_applied"]
    assert max(large_resp.json()["metadata"]["processed_size"]) == 1440

    # 3. Internal OCR exception is sanitized (no internal stack or message leaked)
    class _CrashingEngine:
        is_ready = True

        def run_structure_ocr(self, image_bgr, enable_tamil=False):
            raise RuntimeError("sensitive internal path /secret/db")

    app_err = create_app(custom_engine=_CrashingEngine())
    app_err.dependency_overrides[get_settings] = lambda: ok_settings
    client_err = TestClient(app_err, raise_server_exceptions=False)
    err_resp = client_err.post(
        "/api/v1/ocr/scan-milk-bill",
        headers={"X-API-Key": "test-key-prod"},
        files={"file": ("bill.jpg", _make_jpeg_bytes(), "image/jpeg")},
    )
    assert err_resp.status_code == 500
    assert "sensitive internal path" not in err_resp.text
    assert err_resp.json()["detail"] == "OCR engine encountered an error while reading this bill image."

    # 4. Timeout handling returns 504
    class _SlowEngine:
        is_ready = True

        def run_structure_ocr(self, image_bgr, enable_tamil=False):
            time.sleep(0.35)
            return RawStructureResult()

    slow_settings = Settings(
        ocr_require_auth=True,
        ocr_api_key="test-key-prod",
        ocr_timeout_seconds=0.1,  # bypassed via model_construct below
    ) if False else Settings.model_construct(
        app_name="test",
        app_version="1.0.0",
        ocr_require_auth=True,
        ocr_api_key="test-key-prod",
        supabase_url="",
        supabase_anon_key="",
        cors_allowed_origins="",
        max_upload_bytes=1_000_000,
        ocr_timeout_seconds=0.1,
        rate_limit_rpm=20,
        log_format="json",
        ocr_warmup_on_startup=False,
        ocr_model_profile="fast",
        ocr_device="cpu",
    )
    monkeypatch.setattr(main_mod, "get_settings", lambda: slow_settings)
    app_slow = create_app(custom_engine=_SlowEngine())
    app_slow.dependency_overrides[get_settings] = lambda: slow_settings
    client_slow = TestClient(app_slow)
    slow_resp = client_slow.post(
        "/api/v1/ocr/scan-milk-bill",
        headers={"X-API-Key": "test-key-prod"},
        files={"file": ("bill.jpg", _make_jpeg_bytes(), "image/jpeg")},
    )
    assert slow_resp.status_code == 504
