"""Business logo for exported PDFs: the uploaded logo, else the SafeBase mark."""
import asyncio
import base64
import io

SAFEBASE_SVG = ('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="32" viewBox="0 0 120 32"><rect width="32" height="32" rx="6" fill="#4338ca"/>'
                '<path d="M16 6l8 3v6c0 5-3.4 9.3-8 11-4.6-1.7-8-6-8-11V9z" fill="#fff"/><text x="40" y="22" font-family="Helvetica" font-size="16" font-weight="700" fill="#16202b">SafeBase</text></svg>')


async def get_logo(db, account_id):
    """{bytes, content_type, data_url, name} for the account's uploaded raster logo, or None."""
    from routes.files_store import _get
    owner = await db.users.find_one({"user_id": account_id}, {"_id": 0, "logo_file_id": 1, "company_name": 1, "business_name": 1}) or {}
    fid = owner.get("logo_file_id")
    doc = await db.files.find_one({"file_id": fid, "is_deleted": False}, {"_id": 0}) if fid else None
    name = owner.get("business_name") or owner.get("company_name") or ""
    if not doc or doc.get("content_type") not in ("image/png", "image/jpeg", "image/webp"):
        return None if not name else {"bytes": None, "name": name, "data_url": None}
    try:
        data = await asyncio.to_thread(_get, doc["storage_path"])
    except Exception:
        return {"bytes": None, "name": name, "data_url": None}
    if doc["content_type"] == "image/webp":
        from PIL import Image as PILImage
        out = io.BytesIO()
        PILImage.open(io.BytesIO(data)).save(out, "PNG")
        data, ctype = out.getvalue(), "image/png"
    else:
        ctype = doc["content_type"]
    return {"bytes": data, "content_type": ctype, "name": name, "data_url": f"data:{ctype};base64,{base64.b64encode(data).decode()}"}


def logo_html(logo, height_px=48):
    """Header markup for WeasyPrint documents: SafeBase mark plus the business logo when uploaded."""
    mark = f'<img src="data:image/svg+xml;base64,{base64.b64encode(SAFEBASE_SVG.encode()).decode()}" style="height:{int(height_px * 0.7)}px" alt="SafeBase"/>'
    own = f'<img src="{logo["data_url"]}" style="height:{height_px}px;max-width:220px;object-fit:contain;margin-left:14px;padding-left:14px;border-left:1px solid #cbd5e1" alt="Business logo"/>' if logo and logo.get("data_url") else ""
    return f'<div class="sb-brand" style="display:flex;align-items:center;margin-bottom:14px">{mark}{own}</div>'


def logo_flowable(logo, max_w_mm=55, max_h_mm=18):
    """ReportLab image for the business logo, or None when no logo was uploaded."""
    from reportlab.lib.units import mm
    if not logo or not logo.get("bytes"):
        from reportlab.graphics.shapes import Drawing, Rect, String, Polygon
        from reportlab.lib import colors
        d = Drawing(40 * mm, 9 * mm)
        d.add(Rect(0, 0, 9 * mm, 9 * mm, rx=1.6 * mm, ry=1.6 * mm, fillColor=colors.HexColor("#4338ca"), strokeColor=None))
        d.add(Polygon([4.5 * mm, 7.6 * mm, 7 * mm, 6.6 * mm, 7 * mm, 4.4 * mm, 4.5 * mm, 1.4 * mm, 2 * mm, 4.4 * mm, 2 * mm, 6.6 * mm], fillColor=colors.white, strokeColor=None))
        d.add(String(11 * mm, 2.6 * mm, "SafeBase", fontName="Helvetica-Bold", fontSize=13, fillColor=colors.HexColor("#16202b")))
        d.hAlign = "LEFT"
        return d
    from reportlab.platypus import Image
    from reportlab.lib.utils import ImageReader
    iw, ih = ImageReader(io.BytesIO(logo["bytes"])).getSize()
    scale = min(max_w_mm * mm / iw, max_h_mm * mm / ih)
    img = Image(io.BytesIO(logo["bytes"]), width=iw * scale, height=ih * scale)
    img.hAlign = "LEFT"
    return img
