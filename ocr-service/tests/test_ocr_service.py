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


def _make_jpeg_bytes(width: int = 320, height: int = 480) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (width, height), color=(245, 248, 252))
    img.save(buf, format="JPEG")
    return buf.getvalue()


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
