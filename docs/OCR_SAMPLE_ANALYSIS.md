# Sample Milk Bill Format Analysis Report

**Sample Folder Inspected:** `C:\Users\KAVIRAJ\Downloads\Milk bills sample` (original files untouched)  
**Total Files Inspected:** 25 `.jpeg` images (0 PDFs; 4 exact visual duplicates present in folder, 4 non-dairy negative receipts)

---

## 1. Layout Families Identified

### Family A — `AMUL AMCS` 58mm Thermal Purchase Slip (15 files, including 2 duplicates)
**Representative files:** `download.jpeg`, `download (1).jpeg` (= `images (5).jpeg`), `download (2).jpeg`, `download (3).jpeg`, `download (4).jpeg`, `download (5).jpeg`, `download (6).jpeg`, `download (7).jpeg`, `download (9).jpeg` (= `download (12).jpeg`), `download (11).jpeg` (= `download (14).jpeg`), `images (2).jpeg`, `images (3).jpeg`, `images (8).jpeg`, `images (9).jpeg`

- **Header variations:**
  - `---------Milk Purchase Slip---------`
  - `---------Duplicate Slip---------` (`download (4).jpeg`)
  - Regional Hindi center header above slip (`----- मंझनपुर डेयरी फार्म -----` in `download (9).jpeg`)
- **Labels & Structure:**
  - `Society Name :DHARNIDHAR PUR DUA (13998)` (long society codes sometimes wrap across lines, e.g., `(16` + `699)` in `download (2)/(9)`)
  - `Date:04-11-2026 (E)` or `(M)` — session coded inline in parentheses `(M)` / `(E)`
  - `Record No:9067` (numeric bill/record ID)
  - `Code: 000051 Sr.No:0018` — Farmer ID with leading zeros; `Sr.No` on the same horizontal row
  - `Cens:0000000000000051`
  - `Name:DHIRENDRA SINGH` (sometimes numeric-only member code like `Name:000069` in `download (3).jpeg`)
  - `Qty(Lt):4.46 [Buff]` / `[Buffalo]` / `[Cow]` (corrupted bracket in `download (7).jpeg`: `Ed(F?)`)
  - `FAT:8.80  SNF:9.80` (two key-value fields sharing one line)
  - `WATER :0` / `WATER :1` / `WATER :5` / `WATER :8` (omitted completely in `download (4).jpeg` & `images (8).jpeg`)
  - `Rt:77.16  Amt:344.13` (abbreviations `Rt:` and `Amt:` sharing one line)
  - Footer: `----------AMUL AMCS----------`, `User: 1` (or `User: 14085`), `Print Time:04-11-2026 18:44`
- **Noisy / Hard Cases Observed:**
  - `download (6).jpeg`: Two slips on one continuous thermal roll (`Record No:594` Buff + `Record No:595` Cow).
  - `images (9).jpeg`: Previous slip's `Print Time:07-11-2026 07:34` appears at the top edge above `Milk Purchase Slip` (`Date:08-11-2026 (M)`), creating a date-collision trap if `Print Time` is not excluded.
  - `download (3).jpeg`, `download (4).jpeg`, `download (7).jpeg`: Social-media caption banners overlaid above/below the receipt (`Aj ka Rate`, `Quality Milk`, Hindi lines).
  - `images (2).jpeg`: Heavily crumpled receipt with specular flash glare obscuring center values.
  - `images (8).jpeg`: Top cut off right above `Society Name : allhedapur (4791)` (missing `Milk Purchase Slip` header & `WATER`).

---

### Family B — `Farmer Collection Slip` / DCS Thermal Format (5 files, including 1 duplicate)
**Representative files:** `download (8).jpeg`, `download (10).jpeg` (= `download (13).jpeg`)

- **Labels & Structure:**
  - Header: `Farmer Collection Slip`
  - `DATE:01/11/26  SHIFT:E` — **2-digit year** (`DD/MM/YY`) and single-letter **`SHIFT:E` / `SHIFT:M`** on the same line
  - `DCS ID: 00904204022`
  - `DCS NAME: SHIVPUR` (uses `DCS NAME:` instead of `Society Name:`)
  - `F. ID: 0002` and `F. NAME: Ankit Kumar` (`download (8).jpeg`; **both omitted** in `download (10).jpeg`)
  - `MILK TYPE : MIX` (uses `MIX` abbreviation)
  - Single-column colon-aligned metrics:
    - `FAT : 7.60`
    - `SNF : 9.80`
    - `Water : 14.50` (or `2`)
    - `RATE : 62.81`
    - `WEIGHT : 18.66 L` (**Quantity labeled `WEIGHT`** with trailing `L`)
    - `AMOUNT : ...` (partially masked/blurred in both samples, e.g., `...50` while `Weight × Rate` remains visible -> must flag **uncertain/missing** rather than silently calculating!)
  - Footer: `PRINT: 01/11/26 17:46 PM`

---

### Family C — `Mobile AMCU` Analyzer Dotted-Leader Slip (1 file)
**Representative file:** `images (6).jpeg`

- **Labels & Structure:**
  - Vendor / Society header: `Hindustan Thermostatics` (`Unknown Farmer (1)`, `00000000`)
  - `Date : 04 01 10` — **space-separated `DD MM YY`** (`10` = `2010`, confirmed by ISO footer `2010-01-04 19:01:40`)
  - `Time : PM` — session expressed via `AM` / `PM`
  - Dotted-leader (`........`) key-value rows:
    - `QTY ................... 4.98 lt` (`lt` unit)
    - `FAT .................... 4.6 %`
    - `SNF .................... 8.4 %`
    - `CLR`, `DENSITY 27.7`, `LACTOSE 4.0`, `SALTS 0.6`, `TEMP 33.5`, `FREEZING POINT 0.5`
    - **`PROTEIN ................ 3.1`** (only family in the sample set with Protein printed)
    - **`ADDED WATER ............ 5.9`**
    - `MILK TYPE .............. COW`
    - `RATE .................. 43.74` & `RATE/LT ............... 43.74`
    - `TOTAL AMOUNT ...... Rs. 218.26`
    - `STATUS ............. ACCEPTED`
    - Footer: `2010-01-04 19:01:40`, `Mobile AMCU ( www.amcu.in )`

---

### Non-Dairy Negative Receipts Present in Sample Folder (4 files)
- `images.jpeg`: Restaurant / hotel thermal receipt (`RAVA IDLI`, `MASALA DOSA`, `COFFEE`, `CGST`, `SGST`, `TOTAL: 566.64`).
- `images (1).jpeg`: Retail grocery store receipt + Amul Pure Ghee carton (`SUBTOTAL`, `CGST%`, `SGST%`, `CHANGE DUE`).
- `images (4).jpeg`: `IMPDS RECEIPT` (Government PDS ration slip: `Rice`, `Shop ID`, `Card No`, `Total Amount : 76.00`).
- `images (7).jpeg`: `COCO HITECH CITY IOCL` fuel pump receipt (`INVOICE NO`, `VEH. NO`, `DENSITY: 0.3 kg/m3`, `RATE: 79.91 INR/Ltr`, `VOLUME: 6.38 Ltr`, `AMOUNT: 510.00 INR`).

> **Why negative detection matters:** Petrol (`RATE`, `VOLUME`, `AMOUNT`, `DENSITY`), ration, and grocery receipts contain `Rate`, `Volume`, `Total Amount`, and `Date`. Detecting dairy-specific structure prevents non-milk receipts from silently extracting bogus records.

---

## 2. Field Consistency Matrix Across Dairy Families

| Field | AMUL AMCS | DCS Slip | Mobile AMCU | Extraction Strategy Needed |
| --- | --- | --- | --- | --- |
| Society / Org | `Society Name` | `DCS NAME` | Top vendor header | Semantic labels + skip social banner noise + join wrapped `(12345)` |
| Farmer ID | `Code` | `F. ID` (optional) | Numeric line / `(1)` (optional) | Preserve leading zeros (`000051`), stop before `Sr.No` |
| Farmer Name | `Name` | `F. NAME` (optional) | Usually absent (`Unknown Farmer`) | Avoid matching `Society Name` or `DCS Name` |
| Bill / Record No | `Record No` / `Sr.No` | Absent | Absent | Accept `Record No`, keep leading zeros; leave empty if absent |
| Bill Date | `DD-MM-YYYY` | `DD/MM/YY` | `DD MM YY` (+ ISO footer) | Ignore `Print Time:` unless no `Date:` exists |
| Session | `(M)` / `(E)` on Date | `SHIFT:M` / `SHIFT:E` | `Time : AM` / `PM` | Handle `(E)`, `SHIFT:E`, `PM`, or soft 24h fallback |
| Milk Type | `[Buff]` / `[Cow]` | `MIX` | `COW` | Normalize `[Buff]` -> `Buffalo`, `MIX` -> `Mixed`, corrupt -> missing/uncertain |
| Quantity (L) | `Qty(Lt)` | `WEIGHT : ... L` | `QTY ... lt` | Handle `Qty(Lt)`, `Weight`, `lt`, and dotted leaders |
| Fat % | `FAT:` | `FAT :` | `FAT ... %` | Split multi-field rows before next label (`SNF`) |
| SNF % | `SNF:` | `SNF :` | `SNF ... %` | Stop before `Water` / `Rate` |
| Protein % | Absent | Absent | `PROTEIN ...` | Leave null/missing unless explicitly printed |
| Water % | `WATER :` (often omitted) | `Water :` | `ADDED WATER ...` | Support both `WATER` and `ADDED WATER`; optional |
| Rate / L | `Rt:` | `RATE :` | `RATE` / `RATE/LT` | Support `Rt:`, `Rate/Lt`, dotted leaders |
| Total Amount | `Amt:` | `AMOUNT :` | `TOTAL AMOUNT Rs.` | Flag mismatch vs `Qty × Rate`; never invent when blurred |
