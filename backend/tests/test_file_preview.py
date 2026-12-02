import io
import zipfile

from app.services.lesson import _extract_docx_blocks


def test_extract_docx_blocks_parses_headings_paragraphs_and_tables():
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>"
        '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Chapter 1: Motion</w:t></w:r></w:p>'
        "<w:p><w:r><w:t>Force equals mass times acceleration.</w:t></w:r></w:p>"
        "<w:tbl><w:tr>"
        "<w:tc><w:p><w:r><w:t>Unit</w:t></w:r></w:p></w:tc>"
        "<w:tc><w:p><w:r><w:t>Symbol</w:t></w:r></w:p></w:tc>"
        "</w:tr></w:tbl>"
        "</w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("word/document.xml", xml)

    blocks, truncated = _extract_docx_blocks(buf.getvalue())
    assert not truncated
    assert blocks == [
        {"type": "heading", "level": 1, "text": "Chapter 1: Motion"},
        {"type": "paragraph", "text": "Force equals mass times acceleration."},
        {"type": "table", "rows": [["Unit", "Symbol"]]},
    ]
