import io
from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_MIME_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
}

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}


@dataclass
class PreprocessedImage:
    image_bgr: np.ndarray
    original_width: int
    original_height: int
    processed_width: int
    processed_height: int
    applied_steps: list[str]
    was_low_light: bool
    skew_angle_deg: float


def validate_and_decode_image(
    raw_bytes: bytes,
    content_type: str | None = None,
    max_upload_bytes: int = 10 * 1024 * 1024,
) -> tuple[Image.Image, str]:
    if not raw_bytes:
        raise ValueError("Uploaded image file is empty.")

    if len(raw_bytes) > max_upload_bytes:
        limit_mb = max_upload_bytes / (1024 * 1024)
        raise ValueError(f"Image exceeds maximum allowed size of {limit_mb:.1f} MB.")

    if content_type:
        normalized_ct = content_type.split(";")[0].strip().lower()
        if normalized_ct and normalized_ct != "application/octet-stream":
            if normalized_ct not in ALLOWED_MIME_TYPES:
                raise ValueError(
                    f"Unsupported content type '{normalized_ct}'. Use JPG, PNG, or WebP."
                )

    try:
        pil_img = Image.open(io.BytesIO(raw_bytes))
        pil_img.load()
    except (UnidentifiedImageError, OSError) as exc:
        raise ValueError("Uploaded file could not be decoded as a valid image.") from exc

    img_format = (pil_img.format or "").upper()
    if img_format not in ALLOWED_FORMATS:
        raise ValueError(
            f"Unsupported image format '{img_format or 'unknown'}'. Please upload JPG, PNG, or WebP."
        )

    return pil_img, img_format


def _estimate_fine_skew_angle(gray: np.ndarray) -> float:
    """
    Estimates slight camera tilt (-12 to +12 degrees) using text edge contours.
    Returns 0.0 when no confident fine skew exists so PP-StructureV3's coarse
    90/180/270 orientation classifier stays undisturbed.
    """
    edges = cv2.Canny(gray, 50, 150)
    coords = np.column_stack(np.where(edges > 0))
    if len(coords) < 200:
        return 0.0

    # Sample up to 8000 points for speed on high-res photos
    if len(coords) > 8000:
        step = len(coords) // 8000
        coords = coords[::step]

    # Note: coords are (y, x); convert to (x, y)
    pts = np.fliplr(coords).astype(np.float32)
    rect = cv2.minAreaRect(pts)
    angle = float(rect[2])

    # Normalize minAreaRect angle to [-45, 45]
    if angle < -45.0:
        angle += 90.0
    elif angle > 45.0:
        angle -= 90.0

    # Apply only small fine deskew corrections (large angles handled by doc_ori)
    if 1.2 <= abs(angle) <= 10.0:
        return round(angle, 2)
    return 0.0


def _rotate_bound(image: np.ndarray, angle_deg: float) -> np.ndarray:
    h, w = image.shape[:2]
    center = (w / 2.0, h / 2.0)
    matrix = cv2.getRotationMatrix2D(center, angle_deg, 1.0)
    cos = abs(matrix[0, 0])
    sin = abs(matrix[0, 1])
    new_w = int((h * sin) + (w * cos))
    new_h = int((h * cos) + (w * sin))
    matrix[0, 2] += (new_w / 2.0) - center[0]
    matrix[1, 2] += (new_h / 2.0) - center[1]
    return cv2.warpAffine(
        image,
        matrix,
        (new_w, new_h),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_REPLICATE,
    )


def preprocess_bill_image(
    raw_bytes: bytes,
    content_type: str | None = None,
    max_upload_bytes: int = 10 * 1024 * 1024,
) -> PreprocessedImage:
    """
    Applies non-destructive preprocessing optimized for thermal & laser milk slips:
    - Magic-byte & format validation
    - EXIF orientation fix
    - Smart scaling (upscale tiny thumbnails safely, cap huge camera captures at 1400px)
    - Low-light detection + conservative CLAHE luminance contrast lift
    - Mild noise reduction for noisy captures
    """
    pil_img, _fmt = validate_and_decode_image(
        raw_bytes=raw_bytes,
        content_type=content_type,
        max_upload_bytes=max_upload_bytes,
    )

    applied_steps: list[str] = []

    transposed = ImageOps.exif_transpose(pil_img)
    if transposed.size != pil_img.size:
        applied_steps.append("exif_orientation_corrected")
    rgb_img = transposed.convert("RGB")
    orig_w, orig_h = rgb_img.size

    img_bgr = cv2.cvtColor(np.array(rgb_img), cv2.COLOR_RGB2BGR)
    h, w = img_bgr.shape[:2]
    max_dim = max(w, h)
    min_dim = min(w, h)

    # Smart scaling without inflating thumbnails into ringing artifacts
    if max_dim < 420:
        scale = min(2.4, 720.0 / max(max_dim, 1))
        img_bgr = cv2.resize(
            img_bgr,
            None,
            fx=scale,
            fy=scale,
            interpolation=cv2.INTER_CUBIC,
        )
        applied_steps.append(f"upscale_{scale:.2f}x")
    elif max_dim > 1440:
        scale = 1440.0 / max_dim
        img_bgr = cv2.resize(
            img_bgr,
            None,
            fx=scale,
            fy=scale,
            interpolation=cv2.INTER_AREA,
        )
        applied_steps.append("downscale_1440px")

    # Gentle denoise for noisy mobile shots
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    mean_luma = float(np.mean(gray))
    std_luma = float(np.std(gray))
    is_low_light = mean_luma < 108.0 or std_luma < 36.0

    if is_low_light and min_dim >= 280:
        lab = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)
        clip = 2.0 if mean_luma < 90.0 else 1.4
        l_enhanced = cv2.createCLAHE(clipLimit=clip, tileGridSize=(8, 8)).apply(l_ch)
        img_bgr = cv2.cvtColor(cv2.merge((l_enhanced, a_ch, b_ch)), cv2.COLOR_LAB2BGR)
        applied_steps.append("low_light_clahe_contrast")

    # Mild bilateral filtering suppresses paper grain while keeping thermal glyph edges
    if max(orig_w, orig_h) >= 500:
        img_bgr = cv2.bilateralFilter(img_bgr, d=5, sigmaColor=25, sigmaSpace=25)
        applied_steps.append("edge_preserving_denoise")

    skew_angle = 0.0
    if max(orig_w, orig_h) >= 500:
        skew_angle = _estimate_fine_skew_angle(gray)
        if abs(skew_angle) >= 1.2:
            img_bgr = _rotate_bound(img_bgr, skew_angle)
            applied_steps.append(f"fine_deskew_{skew_angle:+.1f}deg")

    proc_h, proc_w = img_bgr.shape[:2]
    return PreprocessedImage(
        image_bgr=img_bgr,
        original_width=orig_w,
        original_height=orig_h,
        processed_width=proc_w,
        processed_height=proc_h,
        applied_steps=applied_steps,
        was_low_light=is_low_light,
        skew_angle_deg=skew_angle,
    )
