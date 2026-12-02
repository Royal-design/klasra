"""Tests for bulk question parsing/import (CSV, DOCX, Quick Paste) and assessment attachments."""

import io
import zipfile

from app.services.assessment_import import (
    parse_questions_from_csv,
    parse_questions_from_docx,
    parse_questions_from_text,
)


def test_parse_questions_from_csv_all_types():
    csv_data = (
        "question_type,prompt,option_a,option_b,option_c,option_d,correct_answers,points\n"
        'single_choice,"What is 2 + 2?",3,4,5,6,B,2\n'
        'true_false,"The Earth orbits the Sun.",,,,,TRUE,1\n'
        'multi_select,"Select prime numbers",2,3,4,5,"A,B,D",3\n'
        'short_answer,"Define osmosis.",,,,,,5\n'
    ).encode("utf-8")

    res = parse_questions_from_csv(csv_data)
    assert res.total_found == 4
    assert res.valid_count == 4
    assert res.error_count == 0
    assert res.questions[0].correct_answers == ["B"]
    assert res.questions[1].question_type == "true_false"
    assert res.questions[1].correct_answers == ["A"]
    assert res.questions[2].correct_answers == ["A", "B", "D"]
    assert res.questions[3].question_type == "short_answer"
    assert res.questions[3].points == 5.0


def test_parse_questions_from_quick_paste_and_errors():
    raw = """
    Mid-Term Biology Quiz

    1. What is the powerhouse of the cell? [2]
    A. Nucleus
    B. Mitochondria
    C. Ribosome
    D. Vacuole
    Answer: B

    2. Explain photosynthesis in your own words. [5]

    3. Broken objective question with missing answer key
    A. Yes
    B. No
    """
    res = parse_questions_from_text(raw)
    assert res.total_found == 3
    assert res.valid_count == 2
    assert res.error_count == 1
    assert res.questions[0].points == 2.0
    assert res.questions[0].correct_answers == ["B"]
    assert res.questions[1].question_type == "short_answer"
    assert res.questions[1].points == 5.0
    assert res.errors[0].row_number == 3


def test_parse_questions_from_docx():
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>"
        "<w:p><w:r><w:t>1. Chemical symbol for water? [2 pts]</w:t></w:r></w:p>"
        "<w:p><w:r><w:t>A. CO2</w:t></w:r></w:p>"
        "<w:p><w:r><w:t>B. H2O</w:t></w:r></w:p>"
        "<w:p><w:r><w:t>Answer: B</w:t></w:r></w:p>"
        "</w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("word/document.xml", doc_xml)

    res = parse_questions_from_docx(buf.getvalue())
    assert res.total_found == 1
    assert res.valid_count == 1
    assert res.error_count == 0
    assert res.questions[0].prompt == "Chemical symbol for water?"
    assert res.questions[0].points == 2.0
    assert res.questions[0].correct_answers == ["B"]
