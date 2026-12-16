from app.schemas import ConfidenceTier, ExtractedFieldResult, MilkBillFieldsPayload


def confidence_to_tier(confidence: float, value_present: bool) -> ConfidenceTier:
    if not value_present:
        return "missing"
    if confidence >= 0.85:
        return "high"
    if confidence >= 0.58:
        return "medium"
    return "low"


def _validate_numeric_bounds(
    field: ExtractedFieldResult,
    min_val: float,
    max_val: float,
    field_label: str,
    warnings: list[str],
    allow_zero: bool = False,
) -> ExtractedFieldResult:
    if field.value is None:
        return field

    try:
        num = float(field.value)
    except (TypeError, ValueError):
        warnings.append(f"{field_label} could not be verified as a valid number.")
        return field.model_copy(
            update={
                "validation_status": "invalid",
                "needs_review": True,
                "confidence_tier": "low",
            }
        )

    lower_ok = num >= min_val if allow_zero else num > min_val
    if not lower_ok or num > max_val:
        warnings.append(
            f"{field_label} ({num}) is outside the expected dairy range ({min_val}–{max_val}). Please check the bill."
        )
        return field.model_copy(
            update={
                "validation_status": "invalid",
                "needs_review": True,
                "confidence_tier": "low" if field.confidence < 0.75 else "medium",
            }
        )

    tier = confidence_to_tier(field.confidence, True)
    return field.model_copy(
        update={
            "validation_status": "valid" if tier == "high" else "needs_review",
            "needs_review": tier != "high",
            "confidence_tier": tier,
        }
    )


def validate_milk_bill_fields(
    fields: MilkBillFieldsPayload,
    is_likely_dairy_bill: bool,
) -> tuple[MilkBillFieldsPayload, list[str]]:
    """
    Validates extracted values against dairy domain constraints without silently
    modifying or inventing any number. Flags questionable entries for farmer review.
    """
    warnings: list[str] = []

    qty = _validate_numeric_bounds(fields.milk_quantity, 0.01, 5000.0, "Milk quantity", warnings)
    fat = _validate_numeric_bounds(fields.fat_percentage, 0.5, 20.0, "Fat %", warnings)
    snf = _validate_numeric_bounds(fields.snf_percentage, 3.0, 20.0, "SNF %", warnings)
    protein = _validate_numeric_bounds(fields.protein_percentage, 0.5, 15.0, "Protein %", warnings)
    water = _validate_numeric_bounds(
        fields.water_percentage,
        0.0,
        100.0,
        "Water %",
        warnings,
        allow_zero=True,
    )
    rate = _validate_numeric_bounds(fields.rate_per_litre, 1.0, 500.0, "Rate per litre", warnings)
    amount = _validate_numeric_bounds(
        fields.total_amount,
        0.0,
        500000.0,
        "Total amount",
        warnings,
        allow_zero=True,
    )

    # Cross-field consistency check: Quantity * Rate vs Total Amount
    # Flag divergence strictly as needs_review without changing the printed amount.
    if (
        is_likely_dairy_bill
        and qty.value is not None
        and rate.value is not None
        and amount.value is not None
    ):
        qty_f = float(qty.value)
        rate_f = float(rate.value)
        amt_f = float(amount.value)
        expected_total = qty_f * rate_f
        diff = abs(expected_total - amt_f)
        if amt_f > 0 and diff > max(2.5, amt_f * 0.05):
            amount = amount.model_copy(
                update={
                    "confidence": min(amount.confidence, 0.65),
                    "confidence_tier": "medium",
                    "validation_status": "needs_review",
                    "needs_review": True,
                }
            )
            warnings.append(
                "Extracted Total Amount differs noticeably from Quantity × Rate. Verify all three numbers against your printed bill."
            )

    updated = fields.model_copy(
        update={
            "milk_quantity": qty,
            "fat_percentage": fat,
            "snf_percentage": snf,
            "protein_percentage": protein,
            "water_percentage": water,
            "rate_per_litre": rate,
            "total_amount": amount,
        }
    )
    return updated, warnings
