import statistics
from dataclasses import dataclass

from bs4 import BeautifulSoup

from app.ocr_engine import RawOcrToken, RawTableResult


@dataclass
class SpatialLine:
    text: str
    confidence: float
    bbox: list[float]  # [x1, y1, x2, y2]
    block_index: int
    tokens: list[RawOcrToken]


@dataclass
class ParsedTable:
    table_index: int
    html: str
    rows: list[list[str]]
    key_value_pairs: dict[str, str]


def _y_center(bbox: list[float]) -> float:
    return (bbox[1] + bbox[3]) * 0.5


def _height(bbox: list[float]) -> float:
    return max(1.0, bbox[3] - bbox[1])


def _vertical_overlap_ratio(a: list[float], b: list[float]) -> float:
    overlap = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    min_h = min(_height(a), _height(b))
    return overlap / max(1.0, min_h)


def reconstruct_spatial_lines(tokens: list[RawOcrToken]) -> list[SpatialLine]:
    """
    Rebuilds reading-order horizontal text lines from PaddleOCR token bounding boxes.
    Pairs split key/value boxes sitting on the same visual row (e.g. `FAT` on left
    and `7.60` on right) while respecting multi-column ordering left-to-right.
    """
    valid_tokens = [t for t in tokens if t.text.strip()]
    if not valid_tokens:
        return []

    heights = [_height(t.bbox) for t in valid_tokens if _height(t.bbox) > 1.5]
    median_h = statistics.median(heights) if heights else 16.0
    y_tol = max(6.0, median_h * 0.52)

    # Sort top-to-bottom first, then left-to-right
    sorted_tokens = sorted(
        valid_tokens,
        key=lambda t: (_y_center(t.bbox), t.bbox[0]),
    )

    row_clusters: list[list[RawOcrToken]] = []
    for tok in sorted_tokens:
        placed = False
        for cluster in row_clusters:
            anchor = cluster[0]
            center_diff = abs(_y_center(tok.bbox) - _y_center(anchor.bbox))
            overlap = _vertical_overlap_ratio(tok.bbox, anchor.bbox)
            if center_diff <= y_tol or overlap >= 0.45:
                cluster.append(tok)
                placed = True
                break
        if not placed:
            row_clusters.append([tok])

    # Sort clusters vertically and tokens inside each cluster left-to-right
    row_clusters.sort(key=lambda c: min(_y_center(t.bbox) for t in c))

    lines: list[SpatialLine] = []
    for line_idx, cluster in enumerate(row_clusters):
        cluster.sort(key=lambda t: t.bbox[0])
        pieces: list[str] = []
        for idx, tok in enumerate(cluster):
            txt = tok.text.strip()
            if not txt:
                continue
            if idx == 0:
                pieces.append(txt)
            else:
                prev_tok = cluster[idx - 1]
                gap = tok.bbox[0] - prev_tok.bbox[2]
                # Insert a separator when two distinct column boxes are separated horizontally
                if gap > max(6.0, median_h * 0.45):
                    prev_text = pieces[-1]
                    if prev_text.endswith((":", "-", "=")) or txt.startswith((":", "%")):
                        pieces.append(f" {txt}")
                    else:
                        pieces.append(f"  {txt}")
                else:
                    pieces.append(f" {txt}")

        merged = "".join(pieces).strip()
        if not merged:
            continue

        avg_conf = sum(t.confidence for t in cluster) / len(cluster)
        merged_bbox = [
            min(t.bbox[0] for t in cluster),
            min(t.bbox[1] for t in cluster),
            max(t.bbox[2] for t in cluster),
            max(t.bbox[3] for t in cluster),
        ]
        lines.append(
            SpatialLine(
                text=merged,
                confidence=round(avg_conf, 4),
                bbox=merged_bbox,
                block_index=cluster[0].block_index if cluster else line_idx,
                tokens=cluster,
            )
        )

    return lines


def parse_html_table(table_index: int, html: str) -> ParsedTable:
    """
    Parses PP-StructureV3 table HTML into 2D cell rows and semantic key->value pairs,
    handling both 2-column key-value tables and header-over-row tables.
    """
    soup = BeautifulSoup(html, "html.parser")
    rows: list[list[str]] = []
    has_th_header = bool(soup.find("th"))

    for tr in soup.find_all("tr"):
        row_cells: list[str] = []
        for cell in tr.find_all(["th", "td"]):
            text = " ".join(cell.get_text(" ", strip=True).split())
            colspan = 1
            try:
                colspan = max(1, int(cell.get("colspan", 1)))
            except (TypeError, ValueError):
                colspan = 1
            row_cells.append(text)
            for _ in range(colspan - 1):
                row_cells.append("")
        if any(c for c in row_cells):
            rows.append(row_cells)

    kv: dict[str, str] = {}

    # 1. Check header row -> data row mapping first so multi-column tables don't get treated as paired K/V rows
    is_header_table = False
    if len(rows) >= 2:
        headers = rows[0]
        values = rows[1]
        if len(headers) == len(values) and len(headers) >= 2:
            header_joined = " ".join(headers).lower()
            looks_like_header = has_th_header or any(
                kw in header_joined
                for kw in (
                    "fat", "snf", "qty", "weight", "rate", "amt", "amount",
                    "gross", "net", "payable", "deduction", "bill", "receipt",
                    "milk", "water", "protein", "அளவு", "கொழுப்பு", "தொகை",
                    "விகிதம்", "விலை", "फैट", "मात्रा", "दर", "राशि", "कुल",
                )
            )
            if looks_like_header:
                is_header_table = True
                for h_cell, v_cell in zip(headers, values):
                    h_clean = h_cell.strip()
                    v_clean = v_cell.strip()
                    if h_clean and v_clean:
                        kv.setdefault(h_clean, v_clean)

                # Also extract trailing summary key/value pairs (e.g. Total / Net Payable / Deduction rows)
                for extra_row in rows[2:]:
                    non_empty = [c.strip() for c in extra_row if c.strip()]
                    if len(non_empty) == 2:
                        kv.setdefault(non_empty[0], non_empty[1])

    # 2. Pair 2-column (or 4-column key/value) non-header rows
    if not is_header_table:
        for row in rows:
            non_empty = [c for c in row if c]
            if len(row) == 2 and row[0] and row[1]:
                kv.setdefault(row[0].strip(), row[1].strip())
            elif len(row) == 4 and row[0] and row[1]:
                kv.setdefault(row[0].strip(), row[1].strip())
                if row[2] and row[3]:
                    kv.setdefault(row[2].strip(), row[3].strip())
            elif len(non_empty) == 2:
                kv.setdefault(non_empty[0].strip(), non_empty[1].strip())

    return ParsedTable(
        table_index=table_index,
        html=html,
        rows=rows,
        key_value_pairs=kv,
    )


def extract_tables_from_structure(tables: list[RawTableResult]) -> list[ParsedTable]:
    return [parse_html_table(t.table_index, t.html) for t in tables if t.html]
