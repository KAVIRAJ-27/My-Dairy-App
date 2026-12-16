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
    gross = _validate_numeric_bounds(
        fields.gross_amount,
        0.0,
        500000.0,
        "Gross amount",
        warnings,
        allow_zero=True,
    )
    deductions = _validate_numeric_bounds(
        fields.deductions_amount,
        0.0,
        500000.0,
        "Deductions",
        warnings,
        allow_zero=True,
    )
    amount = _validate_numeric_bounds(
        fields.total_amount,
        0.0,
        500000.0,
        "Total amount",
        warnings,
        allow_zero=True,
    )

    # Guard against confusing Rate per Litre with Total Amount when both and Qty exist
    if (
        is_likely_dairy_bill
        and qty.value is not None
        and rate.value is not None
        and amount.value is not None
    ):
        qty_f = float(qty.value)
        rate_f = float(rate.value)
        amt_f = float(amount.value)

        if qty_f > 1.25 and amt_f > 0 and amt_f <= rate_f * 1.01 and abs(qty_f * rate_f - amt_f) > 5.0:
            rate = rate.model_copy(
                update={
                    "confidence": min(rate.confidence, 0.62),
                    "confidence_tier": "medium",
                    "validation_status": "needs_review",
                    "needs_review": True,
                }
            )
            amount = amount.model_copy(
                update={
                    "confidence": min(amount.confidence, 0.62),
                    "confidence_tier": "medium",
                    "validation_status": "needs_review",
                    "needs_review": True,
                }
            )
            warnings.append(
                "Total Amount is not higher than Rate per Litre despite quantity above 1.25 L. Verify Rate vs Total Amount."
            )
        else:
            # Cross-field consistency check: Quantity * Rate (less deductions) vs Total Amount
            expected_base = qty_f * rate_f
            ded_f = float(deductions.value) if deductions.value is not None else 0.0
            diff_raw = abs(expected_base - amt_f)
            diff_after_ded = abs((expected_base - ded_f) - amt_f)
            best_diff = min(diff_raw, diff_after_ded)
            if amt_f > 0 and best_diff > max(2.5, amt_f * 0.05):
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

    if gross.value is not None and deductions.value is not None and amount.value is not None:
        net_expected = float(gross.value) - float(deductions.value)
        amt_f = float(amount.value)
        if abs(net_expected - amt_f) > max(2.0, amt_f * 0.03):
            amount = amount.model_copy(
                update={
                    "confidence": min(amount.confidence, 0.68),
                    "confidence_tier": "medium",
                    "validation_status": "needs_review",
                    "needs_review": True,
                }
            )
            warnings.append(
                "Total Payable differs from Gross Amount minus Deductions. Verify the final payable amount."
            )

    updated = fields.model_copy(
        update={
            "milk_quantity": qty,
            "fat_percentage": fat,
            "snf_percentage": snf,
            "protein_percentage": protein,
            "water_percentage": water,
            "rate_per_litre": rate,
            "gross_amount": gross,
            "deductions_amount": deductions,
            "total_amount": amount,
        }
    )
    return updated, warnings
