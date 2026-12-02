"""Deterministic bulk question parsers for CSV, Excel (.xlsx), Word (.docx), and Quick Paste."""

import csv
import io
import re
import zipfile
from typing import Any

import defusedxml.ElementTree as ET
from openpyxl import load_workbook
from pydantic import ValidationError

from app.core.errors import AppError
from app.schemas.assessment import (
    AssessmentQuestionCreateRequest,
    BulkQuestionParseResponse,
    BulkQuestionRowError,
    QuestionOptionInput,
)

_MAX_QUESTIONS_PER_IMPORT = 200
_WORD_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

_TYPE_ALIASES = {
    "single_choice": "single_choice",
    "mcq": "single_choice",
    "multiple_choice": "single_choice",
    "single": "single_choice",
    "objective": "single_choice",
    "true_false": "true_false",
    "tf": "true_false",
    "boolean": "true_false",
    "multi_select": "multi_select",
    "multi": "multi_select",
    "checkbox": "multi_select",
    "short_answer": "short_answer",
    "essay": "short_answer",
    "theory": "short_answer",
    "written": "short_answer",
    "text": "short_answer",
}


def _normalize_header(raw: Any) -> str:
    if raw is None:
        return ""
    return re.sub(r"[^a-z0-9]+", "_", str(raw).strip().lower()).strip("_")


def _parse_points(raw: Any, default: float = 1.0) -> float:
    if raw is None or str(raw).strip() == "":
        return default
    cleaned = re.sub(r"[^0-9.]", "", str(raw).strip())
    if not cleaned:
        return default
    val = float(cleaned)
    return val if val > 0 else default


def _build_validated_question(
    *,
    row_number: int,
    question_type: str | None,
    prompt: str,
    options: list[tuple[str, str]],
    correct_raw: str,
    points: float,
) -> tuple[AssessmentQuestionCreateRequest | None, BulkQuestionRowError | None]:
    prompt_clean = prompt.strip()
    if not prompt_clean:
        return None, BulkQuestionRowError(row_number=row_number, message="Question prompt is empty.")

    raw_type = (question_type or "").strip().lower().replace("-", "_").replace(" ", "_")
    qtype = _TYPE_ALIASES.get(raw_type)

    # Infer type if omitted
    if qtype is None:
        if raw_type:
            return None, BulkQuestionRowError(
                row_number=row_number,
                message=f"Unsupported question_type '{question_type}'. Use single_choice, true_false, multi_select, or short_answer.",
            )
        if not options:
            qtype = "short_answer"
        else:
            # Check if multiple answers were provided
            keys_check = [k for k in re.split(r"[,;\s/|]+", correct_raw.strip()) if k]
            qtype = "multi_select" if len(keys_check) > 1 else "single_choice"

    if qtype == "true_false" and not options:
        options = [("A", "True"), ("B", "False")]

    parsed_options: list[QuestionOptionInput] | None = None
    parsed_correct: list[str] | None = None

    if qtype != "short_answer":
        parsed_options = [
            QuestionOptionInput(key=k.strip().upper(), label=lbl.strip())
            for k, lbl in options
            if k.strip() and lbl.strip()
        ]
        raw_tokens = [t.strip().upper() for t in re.split(r"[,;\s/|]+", correct_raw.strip()) if t.strip()]
        if qtype == "true_false":
            mapped: list[str] = []
            for t in raw_tokens:
                if t in {"TRUE", "T", "YES"}:
                    mapped.append("A")
                elif t in {"FALSE", "F", "NO"}:
                    mapped.append("B")
                else:
                    mapped.append(t)
            raw_tokens = mapped
        parsed_correct = raw_tokens

    try:
        model = AssessmentQuestionCreateRequest(
            question_type=qtype,  # type: ignore[arg-type]
            prompt=prompt_clean,
            options=parsed_options,
            correct_answers=parsed_correct,
            points=points,
            display_order=0,
        )
        return model, None
    except ValidationError as exc:
        first = exc.errors()[0]
        msg = first.get("msg", "Invalid question format.")
        return None, BulkQuestionRowError(row_number=row_number, message=msg)


def _parse_tabular_rows(headers: list[str], rows: list[list[Any]]) -> BulkQuestionParseResponse:
    col_map = {_normalize_header(h): idx for idx, h in enumerate(headers) if _normalize_header(h)}

    prompt_col = next((col_map[k] for k in ("prompt", "question", "question_text", "text") if k in col_map), None)
    if prompt_col is None:
        raise AppError(
            status_code=422,
            code="MISSING_REQUIRED_COLUMN",
            message="Spreadsheet must include a 'prompt' (or 'question') column.",
        )

    type_col = next((col_map[k] for k in ("question_type", "type") if k in col_map), None)
    ans_col = next(
        (col_map[k] for k in ("correct_answers", "correct_answer", "answer", "answers", "correct") if k in col_map),
        None,
    )
    pts_col = next((col_map[k] for k in ("points", "marks", "score", "weight") if k in col_map), None)

    option_cols: list[tuple[str, int]] = []
    for letter in ("a", "b", "c", "d", "e", "f"):
        for alias in (f"option_{letter}", f"opt_{letter}", letter):
            if alias in col_map:
                option_cols.append((letter.upper(), col_map[alias]))
                break

    valid: list[AssessmentQuestionCreateRequest] = []
    errors: list[BulkQuestionRowError] = []
    total_found = 0

    for row_idx, row in enumerate(rows, start=2):
        if not any(cell is not None and str(cell).strip() != "" for cell in row):
            continue
        total_found += 1
        if total_found > _MAX_QUESTIONS_PER_IMPORT:
            errors.append(
                BulkQuestionRowError(
                    row_number=row_idx,
                    message=f"Import limit is {_MAX_QUESTIONS_PER_IMPORT} questions per batch.",
                )
            )
            break

        def _cell(c: int | None) -> str:
            if c is None or c >= len(row) or row[c] is None:
                return ""
            return str(row[c]).strip()

        prompt_val = _cell(prompt_col)
        type_val = _cell(type_col) or None
        ans_val = _cell(ans_col)
        try:
            pts_val = _parse_points(_cell(pts_col), default=1.0)
        except ValueError:
            errors.append(BulkQuestionRowError(row_number=row_idx, message="Points must be a positive number."))
            continue

        opts = [(key, _cell(c)) for key, c in option_cols if _cell(c)]
        q, err = _build_validated_question(
            row_number=row_idx,
            question_type=type_val,
            prompt=prompt_val,
            options=opts,
            correct_raw=ans_val,
            points=pts_val,
        )
        if err:
            errors.append(err)
        elif q:
            valid.append(q)

    return BulkQuestionParseResponse(
        total_found=total_found,
        valid_count=len(valid),
        error_count=len(errors),
        questions=valid,
        errors=errors,
    )


def parse_questions_from_csv(file_bytes: bytes) -> BulkQuestionParseResponse:
    try:
        decoded = file_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        decoded = file_bytes.decode("latin-1", errors="replace")
    reader = list(csv.reader(io.StringIO(decoded)))
    if not reader:
        raise AppError(422, "EMPTY_FILE", "CSV file is empty.")
    return _parse_tabular_rows(reader[0], reader[1:])


def parse_questions_from_xlsx(file_bytes: bytes) -> BulkQuestionParseResponse:
    try:
        wb = load_workbook(filename=io.BytesIO(file_bytes), read_only=True, data_only=True)
    except Exception:
        raise AppError(422, "INVALID_XLSX", "Could not read Excel (.xlsx) workbook.")
    try:
        ws = wb.active
        all_rows = [list(r) for r in ws.iter_rows(values_only=True)]
    finally:
        wb.close()
    if not all_rows:
        raise AppError(422, "EMPTY_FILE", "Excel workbook is empty.")
    headers = [str(h) if h is not None else "" for h in all_rows[0]]
    return _parse_tabular_rows(headers, all_rows[1:])


_Q_START_RE = re.compile(r"^\s*(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[.)\]:-]\s+(.+)$", re.IGNORECASE)
_OPT_RE = re.compile(r"^\s*\(?([A-Fa-f])\s*[.)\]:-]\s+(.+)$")
_ANS_RE = re.compile(r"^\s*(?:Answer|Ans|Correct(?:\s+Answer)?|Key)\s*[:=-]\s*(.+)$", re.IGNORECASE)
_TYPE_RE = re.compile(r"^\s*Type\s*[:=-]\s*(.+)$", re.IGNORECASE)
_PTS_INLINE_RE = re.compile(r"[\[(]\s*(\d+(?:\.\d+)?)\s*(?:pts?|points?|marks?)?\s*[\])]\s*$", re.IGNORECASE)
_PTS_LINE_RE = re.compile(r"^\s*(?:Points?|Marks?)\s*[:=-]\s*(\d+(?:\.\d+)?)\s*$", re.IGNORECASE)


def parse_questions_from_text(raw_text: str) -> BulkQuestionParseResponse:
    """Parse numbered questions from plain text or extracted Word paragraphs."""
    lines = [ln.rstrip() for ln in raw_text.replace("\r\n", "\n").replace("\r", "\n").split("\n")]

    blocks: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None

    for raw_line in lines:
        line = raw_line.strip()
        if not line:
            continue

        m_q = _Q_START_RE.match(line)
        if m_q:
            if current is not None:
                blocks.append(current)
            prompt_text = m_q.group(2).strip()
            pts = 1.0
            m_pts = _PTS_INLINE_RE.search(prompt_text)
            if m_pts:
                pts = float(m_pts.group(1))
                prompt_text = prompt_text[: m_pts.start()].strip()
            current = {
                "number": int(m_q.group(1)),
                "prompt": prompt_text,
                "options": [],
                "answer": "",
                "type": None,
                "points": pts,
            }
            continue

        if current is None:
            # Skip document header/title lines before Question 1
            continue

        m_ans = _ANS_RE.match(line)
        if m_ans:
            current["answer"] = m_ans.group(1).strip()
            continue

        m_type = _TYPE_RE.match(line)
        if m_type:
            current["type"] = m_type.group(1).strip()
            continue

        m_pts_line = _PTS_LINE_RE.match(line)
        if m_pts_line:
            current["points"] = float(m_pts_line.group(1))
            continue

        m_opt = _OPT_RE.match(line)
        if m_opt:
            current["options"].append((m_opt.group(1).upper(), m_opt.group(2).strip()))
            continue

        # Continuation line for prompt (if no options yet) or last option
        if current["options"]:
            last_k, last_lbl = current["options"][-1]
            current["options"][-1] = (last_k, f"{last_lbl} {line}")
        else:
            current["prompt"] = f"{current['prompt']}\n{line}"

    if current is not None:
        blocks.append(current)

    if not blocks:
        raise AppError(
            status_code=422,
            code="NO_QUESTIONS_FOUND",
            message=(
                "No numbered questions found. Start each question with '1. ', '2. ', etc., "
                "list options as 'A. ', 'B. ', and add 'Answer: B' for objective questions."
            ),
        )

    valid: list[AssessmentQuestionCreateRequest] = []
    errors: list[BulkQuestionRowError] = []

    for idx, blk in enumerate(blocks[:_MAX_QUESTIONS_PER_IMPORT], start=1):
        q, err = _build_validated_question(
            row_number=blk.get("number") or idx,
            question_type=blk["type"],
            prompt=blk["prompt"],
            options=blk["options"],
            correct_raw=blk["answer"],
            points=blk["points"],
        )
        if err:
            errors.append(err)
        elif q:
            valid.append(q)

    if len(blocks) > _MAX_QUESTIONS_PER_IMPORT:
        errors.append(
            BulkQuestionRowError(
                row_number=_MAX_QUESTIONS_PER_IMPORT + 1,
                message=f"Only the first {_MAX_QUESTIONS_PER_IMPORT} questions can be imported per batch.",
            )
        )

    return BulkQuestionParseResponse(
        total_found=min(len(blocks), _MAX_QUESTIONS_PER_IMPORT),
        valid_count=len(valid),
        error_count=len(errors),
        questions=valid,
        errors=errors,
    )


def parse_questions_from_docx(file_bytes: bytes) -> BulkQuestionParseResponse:
    """Safely extract paragraphs from a .docx file using defusedxml and parse questions."""
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as zf:
            if "word/document.xml" not in zf.namelist():
                raise AppError(422, "INVALID_DOCX", "Word document is missing word/document.xml.")
            xml_bytes = zf.read("word/document.xml")
    except AppError:
        raise
    except Exception:
        raise AppError(422, "INVALID_DOCX", "Could not open Word (.docx) document.")

    try:
        root = ET.fromstring(xml_bytes)
    except Exception:
        raise AppError(422, "INVALID_DOCX", "Could not parse Word document XML.")

    body = root.find(f"{_WORD_NS}body")
    if body is None:
        raise AppError(422, "EMPTY_FILE", "Word document has no content.")

    paragraphs: list[str] = []
    for p in body.findall(f".//{_WORD_NS}p"):
        parts: list[str] = []
        for node in p.iter():
            if node.tag == f"{_WORD_NS}t" and node.text:
                parts.append(node.text)
            elif node.tag == f"{_WORD_NS}br":
                parts.append("\n")
        text = "".join(parts).strip()
        if text:
            paragraphs.append(text)

    if not paragraphs:
        raise AppError(422, "EMPTY_FILE", "Word document contains no readable text.")

    return parse_questions_from_text("\n".join(paragraphs))


def parse_questions_upload(
    *,
    filename: str | None,
    file_bytes: bytes | None,
    raw_text: str | None,
) -> BulkQuestionParseResponse:
    if raw_text and raw_text.strip():
        return parse_questions_from_text(raw_text)

    if not file_bytes or not filename:
        raise AppError(
            status_code=422,
            code="EMPTY_INPUT",
            message="Provide either a CSV/Excel/Word file or pasted question text.",
        )

    lower = filename.lower()
    if lower.endswith(".csv"):
        return parse_questions_from_csv(file_bytes)
    if lower.endswith(".xlsx"):
        return parse_questions_from_xlsx(file_bytes)
    if lower.endswith(".docx"):
        return parse_questions_from_docx(file_bytes)
    if lower.endswith((".txt", ".md")):
        return parse_questions_from_text(file_bytes.decode("utf-8-sig", errors="replace"))

    raise AppError(
        status_code=415,
        code="UNSUPPORTED_IMPORT_FILE",
        message="Supported question import formats are .csv, .xlsx, .docx, and .txt.",
    )
