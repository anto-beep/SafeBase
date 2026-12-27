"""Checks every upload before it is stored: real file type from its content, size limits and a virus scan."""
import io
import os
import re
import socket
import zipfile

from fastapi import HTTPException

MB = 1024 * 1024
LIMITS = {"image": 8 * MB, "audio": 15 * MB, "other": 20 * MB}
EICAR = b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
OOXML = {"word/": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
         "xl/": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
EXECUTABLE = (b"MZ", b"\x7fELF", b"\xca\xfe\xba\xbe", b"\xcf\xfa\xed\xfe", b"#!")
PDF_DANGER = re.compile(rb"/(JavaScript|JS|Launch|EmbeddedFile|OpenAction\s*<<[^>]*?/JS)\b")
SVG_DANGER = re.compile(rb"<script|javascript:|on[a-z]+\s*=", re.I)


def sniff(data: bytes) -> str | None:
    h = data[:16]
    if h.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if h.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if h[:4] == b"RIFF" and h[8:12] == b"WEBP":
        return "image/webp"
    if h[:4] == b"RIFF" and h[8:12] == b"WAVE":
        return "audio/wav"
    if h[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if h.startswith(b"%PDF-"):
        return "application/pdf"
    if h[4:8] == b"ftyp":
        brand = h[8:12]
        if brand in (b"M4A ", b"M4B "):
            return "audio/mp4"
        return "video/quicktime" if brand == b"qt  " else "video/mp4"
    if h.startswith(b"ID3") or h[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
        return "audio/mpeg"
    if h.startswith(b"OggS"):
        return "audio/ogg"
    if h.startswith(b"\xd0\xcf\x11\xe0"):
        return "application/msword"
    if h.startswith(b"PK\x03\x04"):
        try:
            names = zipfile.ZipFile(io.BytesIO(data)).namelist()
        except zipfile.BadZipFile:
            return None
        if any(n.lower().endswith("vbaproject.bin") for n in names):
            return "macro"
        for prefix, ctype in OOXML.items():
            if any(n.startswith(prefix) for n in names):
                return ctype
        return None
    head = data[:2048].lstrip().lower()
    if head.startswith((b"<svg", b"<?xml")) and b"<svg" in head:
        return "image/svg+xml"
    try:
        data[:65536].decode("utf-8")
    except UnicodeDecodeError:
        return None
    return "text/csv" if b"," in data[:2048] and b"\n" in data[:4096] else "text/plain"


CLAMD_SOCKET = os.environ.get("CLAMD_SOCKET") or "/var/run/clamav/clamd.ctl"


def _clamd_conn():
    """Connect to the full ClamAV antivirus: CLAMD_HOST over the network, else the local ClamAV socket. None when no scanner is installed."""
    if os.environ.get("CLAMD_HOST"):
        return socket.create_connection((os.environ["CLAMD_HOST"], int(os.environ.get("CLAMD_PORT", "3310"))), timeout=30)
    if os.path.exists(CLAMD_SOCKET):
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        s.settimeout(30)
        s.connect(CLAMD_SOCKET)
        return s
    return None


def scanner_status() -> dict:
    try:
        s = _clamd_conn()
        if not s:
            return {"full_scanner": False, "detail": "Built-in checks only. The full ClamAV scanner is not installed on this server."}
        with s:
            s.sendall(b"zVERSION\0")
            v = s.recv(512).decode(errors="ignore").strip("\0 \n")
        return {"full_scanner": True, "detail": v}
    except OSError:
        return {"full_scanner": False, "detail": "The ClamAV scanner is installed but not responding. Uploads are refused until it is back."}


def _clamd(data: bytes) -> str | None:
    """Full antivirus scan with ClamAV. Returns the virus name, or None when clean. Fails closed when the scanner is down."""
    try:
        s = _clamd_conn()
        if not s:
            return None
        with s:
            s.sendall(b"zINSTREAM\0")
            for i in range(0, len(data), 65536):
                chunk = data[i:i + 65536]
                s.sendall(len(chunk).to_bytes(4, "big") + chunk)
            s.sendall(b"\0\0\0\0")
            reply = s.recv(4096).decode(errors="ignore")
    except OSError:
        raise HTTPException(503, "We could not check this file for viruses just now, so it was not saved. Please try again shortly.")
    if "ERROR" in reply and "FOUND" not in reply:
        raise HTTPException(503, "We could not check this file for viruses just now, so it was not saved. Please try again shortly.")
    return reply.split("FOUND")[0].split(":")[-1].strip() if "FOUND" in reply else None


def threat(data: bytes, ctype: str) -> str | None:
    if EICAR in data[:4096]:
        return "EICAR test virus"
    if data.startswith(EXECUTABLE):
        return "Program file disguised as a document"
    if ctype == "macro":
        return "Office file with macros"
    if ctype == "application/pdf" and PDF_DANGER.search(data):
        return "PDF containing scripts or embedded programs"
    if ctype == "image/svg+xml" and SVG_DANGER.search(data):
        return "Image containing scripts"
    return _clamd(data)


def check(data: bytes, filename: str, allowed: set[str]) -> str:
    """Return the real content type, or raise a friendly 400 explaining why the file was refused."""
    if not data:
        raise HTTPException(400, "That file is empty.")
    ctype = sniff(data)
    found = threat(data, ctype or "")
    if found:
        raise MalwareFound(found)
    if not ctype or ctype not in allowed:
        raise HTTPException(400, f"'{filename}' is not a supported file. Use an image, PDF, Word, Excel, text, audio or video file.")
    kind = ctype.split("/")[0]
    cap = LIMITS.get(kind, LIMITS["other"])
    if len(data) > cap:
        label = {"image": "Images", "audio": "Audio files"}.get(kind, "Files")
        raise HTTPException(400, f"{label} must be {cap // MB} MB or smaller.")
    return ctype


class MalwareFound(Exception):
    pass
