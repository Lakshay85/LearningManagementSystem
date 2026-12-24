"""Readable text from uploaded files. Office files are zip archives, so decoding them as text gives noise."""
import io
import os
import re
import zipfile
from xml.etree import ElementTree

OFFICE_EXTENSIONS = (".docx", ".pptx", ".xlsx")
UNSUPPORTED_EXTENSIONS = (".doc", ".ppt", ".xls")
MAX_XML_BYTES = 50 * 1024 * 1024  # a small archive can unpack to a huge file


def _numbered(names, pattern):
    found = [(int(m.group(1)), n) for n in names if (m := re.fullmatch(pattern, n))]
    return [name for _, name in sorted(found)]


def _paragraphs(xml: bytes, paragraph: str, piece: str) -> str:
    lines = []
    for p in ElementTree.fromstring(xml).iter():
        if p.tag.endswith("}" + paragraph):
            line = "".join(t.text or "" for t in p.iter() if t.tag.endswith("}" + piece)).strip()
            if line:
                lines.append(line)
    return "\n".join(lines)


def extract_text(file_name: str, data: bytes) -> str:
    extension = os.path.splitext(file_name or "")[1].lower()
    if extension in UNSUPPORTED_EXTENSIONS:
        raise ValueError(f"{extension} files cannot be read. Save the file as {extension}x or PDF.")
    if extension not in OFFICE_EXTENSIONS:
        return data.decode("utf-8", errors="ignore")

    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        if sum(i.file_size for i in archive.infolist() if i.filename.endswith(".xml")) > MAX_XML_BYTES:
            raise ValueError("This file is too large to read")
        names = archive.namelist()
        if extension == ".docx":
            return _paragraphs(archive.read("word/document.xml"), "p", "t")
        if extension == ".pptx":
            slides = _numbered(names, r"ppt/slides/slide(\d+)\.xml")
            return "\n\n".join(f"Slide {i}\n{_paragraphs(archive.read(name), 'p', 't')}"
                               for i, name in enumerate(slides, 1))
        shared = []
        if "xl/sharedStrings.xml" in names:
            root = ElementTree.fromstring(archive.read("xl/sharedStrings.xml"))
            shared = ["".join(t.text or "" for t in si.iter() if t.tag.endswith("}t")) for si in root]
        rows = []
        for name in _numbered(names, r"xl/worksheets/sheet(\d+)\.xml"):
            for row in ElementTree.fromstring(archive.read(name)).iter():
                if not row.tag.endswith("}row"):
                    continue
                cells = []
                for cell in row:
                    value = "".join(v.text or "" for v in cell.iter() if v.tag.endswith(("}v", "}t")))
                    if cell.get("t") == "s" and value:
                        value = shared[int(value)]
                    if value:
                        cells.append(value)
                if cells:
                    rows.append(" | ".join(cells))
        return "\n".join(rows)
