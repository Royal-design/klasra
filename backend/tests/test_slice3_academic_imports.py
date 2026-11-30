import io
from collections.abc import Generator

import openpyxl
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import Settings
from app.core.security import hash_password
from app.db.base import Base
from app.db.session import get_db
from app.main import create_app
from app.models.audit import AuditEvent
from app.models.user import User


def _make_settings() -> Settings:
    return Settings(
        app_env="test",
        database_url="sqlite+pysqlite:///:memory:",
        cors_origins="http://localhost:3000",
        cookie_secure=False,
        rate_limit_per_minute=500,
        login_rate_limit_per_minute=100,
    )


@pytest.fixture()
def env() -> Generator[tuple[TestClient, sessionmaker[Session], dict], None, None]:
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    app = create_app(settings=_make_settings())

    def override_get_db() -> Generator[Session, None, None]:
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with SessionLocal() as db:
        db.add(
            User(
                email="platform@lms.example.com",
                full_name="Platform Admin",
                password_hash=hash_password("PlatformSecret123!"),
                is_platform_admin=True,
                is_active=True,
            )
        )
        db.commit()

    with TestClient(app) as client:
        p_csrf = client.post(
            "/api/v1/auth/login",
            json={"email": "platform@lms.example.com", "password": "PlatformSecret123!"},
        ).json()["csrf_token"]

        school_a = client.post(
            "/api/v1/schools",
            headers={"X-CSRF-Token": p_csrf},
            json={
                "name": "Alpha Secondary",
                "slug": "alpha",
                "initial_admin": {
                    "email": "admin@alpha.example.com",
                    "full_name": "Alpha Admin",
                    "password": "SchoolAdminPass123!",
                },
            },
        ).json()["school"]["id"]

        school_b = client.post(
            "/api/v1/schools",
            headers={"X-CSRF-Token": p_csrf},
            json={
                "name": "Beta Secondary",
                "slug": "beta",
                "initial_admin": {
                    "email": "admin@beta.example.com",
                    "full_name": "Beta Admin",
                    "password": "SchoolAdminPass123!",
                },
            },
        ).json()["school"]["id"]

        yield client, SessionLocal, {"school_a": school_a, "school_b": school_b}

    Base.metadata.drop_all(engine)
    engine.dispose()


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["csrf_token"]


def test_academic_hierarchy_cross_school_isolation_and_enrollments(
    env: tuple[TestClient, sessionmaker[Session], dict],
) -> None:
    client, session_local, ctx = env
    school_a = ctx["school_a"]
    school_b = ctx["school_b"]

    csrf_a = _login(client, "admin@alpha.example.com", "SchoolAdminPass123!")

    # Create teacher & student in School A
    teacher_a = client.post(
        f"/api/v1/schools/{school_a}/users",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "email": "teacher@alpha.example.com",
            "full_name": "Mr. Bello",
            "password": "TeacherPassword123!",
            "role": "teacher",
        },
    ).json()["user_id"]

    student_a = client.post(
        f"/api/v1/schools/{school_a}/users",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "email": "student@alpha.example.com",
            "full_name": "Chidi Okafor",
            "password": "StudentPassword123!",
            "role": "student",
        },
    ).json()["user_id"]

    # SCH-02: Academic Year & Term
    year_resp = client.post(
        f"/api/v1/schools/{school_a}/academic-years",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "2026-2027", "start_date": "2026-09-01", "end_date": "2027-07-15"},
    )
    assert year_resp.status_code == 201
    year_id = year_resp.json()["id"]

    # Term outside academic year -> 422
    bad_term = client.post(
        f"/api/v1/schools/{school_a}/terms",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "academic_year_id": year_id,
            "name": "Invalid Term",
            "start_date": "2026-08-01",
            "end_date": "2026-12-15",
        },
    )
    assert bad_term.status_code == 422
    assert bad_term.json()["error"]["code"] == "TERM_OUTSIDE_ACADEMIC_YEAR"

    term_id = client.post(
        f"/api/v1/schools/{school_a}/terms",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "academic_year_id": year_id,
            "name": "Term 1",
            "start_date": "2026-09-01",
            "end_date": "2026-12-15",
        },
    ).json()["id"]

    # SCH-03: Year Level, Class Groups, Subject, Subject Offering + Teacher
    level_id = client.post(
        f"/api/v1/schools/{school_a}/year-levels",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "Year 8", "display_order": 8},
    ).json()["id"]

    group_blue = client.post(
        f"/api/v1/schools/{school_a}/class-groups",
        headers={"X-CSRF-Token": csrf_a},
        json={"academic_year_id": year_id, "year_level_id": level_id, "name": "Year 8 Blue"},
    ).json()["id"]

    group_red = client.post(
        f"/api/v1/schools/{school_a}/class-groups",
        headers={"X-CSRF-Token": csrf_a},
        json={"academic_year_id": year_id, "year_level_id": level_id, "name": "Year 8 Red"},
    ).json()["id"]

    subject_id = client.post(
        f"/api/v1/schools/{school_a}/subjects",
        headers={"X-CSRF-Token": csrf_a},
        json={"code": "math", "name": "Mathematics"},
    ).json()["id"]

    # Reject assigning a student as a teacher -> 422
    bad_offering = client.post(
        f"/api/v1/schools/{school_a}/subject-offerings",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "class_group_id": group_blue,
            "subject_id": subject_id,
            "term_id": term_id,
            "teacher_user_ids": [student_a],
        },
    )
    assert bad_offering.status_code == 422
    assert bad_offering.json()["error"]["code"] == "INVALID_TEACHER_ASSIGNMENT"

    offering_resp = client.post(
        f"/api/v1/schools/{school_a}/subject-offerings",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "class_group_id": group_blue,
            "subject_id": subject_id,
            "term_id": term_id,
            "teacher_user_ids": [teacher_a],
        },
    )
    assert offering_resp.status_code == 201
    assert offering_resp.json()["teacher_user_ids"] == [teacher_a]
    assert offering_resp.json()["class_group_name"] == "Year 8 Blue"
    assert offering_resp.json()["subject_code"] == "MATH"
    assert offering_resp.json()["subject_name"] == "Mathematics"
    assert offering_resp.json()["term_name"] == "Term 1"
    assert offering_resp.json()["teachers"][0]["full_name"] == "Mr. Bello"

    # Verify enriched class-groups response avoids extra frontend calls
    groups_list = client.get(f"/api/v1/schools/{school_a}/class-groups").json()
    assert groups_list["items"][0]["academic_year_name"] == "2026-2027"
    assert groups_list["items"][0]["year_level_name"] == "Year 8"

    # SCH-04: Enroll -> Transfer (history preserved) -> Withdraw
    enroll_resp = client.post(
        f"/api/v1/schools/{school_a}/enrollments",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "student_user_id": student_a,
            "class_group_id": group_blue,
            "effective_from": "2026-09-01",
        },
    )
    assert enroll_resp.status_code == 201
    assert enroll_resp.json()["student_full_name"] == "Chidi Okafor"
    assert enroll_resp.json()["class_group_name"] == "Year 8 Blue"
    assert enroll_resp.json()["academic_year_name"] == "2026-2027"
    enroll_id = enroll_resp.json()["id"]

    transfer_resp = client.post(
        f"/api/v1/schools/{school_a}/enrollments/{enroll_id}/transfer",
        headers={"X-CSRF-Token": csrf_a},
        json={"target_class_group_id": group_red, "effective_date": "2026-10-01"},
    )
    assert transfer_resp.status_code == 200
    assert transfer_resp.json()["previous_enrollment"]["status"] == "transferred"
    assert transfer_resp.json()["previous_enrollment"]["effective_to"] == "2026-10-01"
    new_enroll_id = transfer_resp.json()["new_enrollment"]["id"]
    assert transfer_resp.json()["new_enrollment"]["status"] == "active"
    assert transfer_resp.json()["new_enrollment"]["class_group_id"] == group_red

    withdraw_resp = client.post(
        f"/api/v1/schools/{school_a}/enrollments/{new_enroll_id}/withdraw",
        headers={"X-CSRF-Token": csrf_a},
        json={"effective_date": "2026-11-15"},
    )
    assert withdraw_resp.status_code == 200
    assert withdraw_resp.json()["status"] == "withdrawn"
    assert withdraw_resp.json()["effective_to"] == "2026-11-15"

    # Both historical enrollments still exist
    all_enrollments = client.get(
        f"/api/v1/schools/{school_a}/enrollments",
        params={"student_user_id": student_a},
    ).json()
    assert len(all_enrollments["items"]) == 2
    assert all_enrollments["meta"]["total"] == 2

    # Cross-school isolation: School B Admin cannot read School A or reference School A's year
    csrf_b = _login(client, "admin@beta.example.com", "SchoolAdminPass123!")
    assert client.get(f"/api/v1/schools/{school_a}/academic-years").status_code == 403
    cross_term = client.post(
        f"/api/v1/schools/{school_b}/terms",
        headers={"X-CSRF-Token": csrf_b},
        json={
            "academic_year_id": year_id,
            "name": "Cross School Term",
            "start_date": "2026-09-01",
            "end_date": "2026-12-01",
        },
    )
    assert cross_term.status_code == 404

    with session_local() as db:
        actions = set(db.scalars(select(AuditEvent.action)).all())
    assert {"enrollment.created", "enrollment.transferred", "enrollment.withdrawn"} <= actions


def test_spreadsheet_import_validate_and_commit_csv_and_xlsx(
    env: tuple[TestClient, sessionmaker[Session], dict],
) -> None:
    client, _session_local, ctx = env
    school_a = ctx["school_a"]
    school_b = ctx["school_b"]

    # Create a teacher in School B to test AUTH-03 conflict in School A import
    csrf_b = _login(client, "admin@beta.example.com", "SchoolAdminPass123!")
    client.post(
        f"/api/v1/schools/{school_b}/users",
        headers={"X-CSRF-Token": csrf_b},
        json={
            "email": "beta.teacher@beta.example.com",
            "full_name": "Beta Teacher",
            "password": "TeacherPassword123!",
            "role": "teacher",
        },
    )

    csrf_a = _login(client, "admin@alpha.example.com", "SchoolAdminPass123!")
    year_id = client.post(
        f"/api/v1/schools/{school_a}/academic-years",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "2026-2027", "start_date": "2026-09-01", "end_date": "2027-07-15"},
    ).json()["id"]
    level_id = client.post(
        f"/api/v1/schools/{school_a}/year-levels",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "Year 9", "display_order": 9},
    ).json()["id"]
    client.post(
        f"/api/v1/schools/{school_a}/class-groups",
        headers={"X-CSRF-Token": csrf_a},
        json={"academic_year_id": year_id, "year_level_id": level_id, "name": "Year 9 Gold"},
    )

    # 1. Unsupported extension -> 415
    bad_ext = client.post(
        f"/api/v1/schools/{school_a}/imports/validate",
        headers={"X-CSRF-Token": csrf_a},
        files={"file": ("users.txt", b"hello", "text/plain")},
    )
    assert bad_ext.status_code == 415

    # 2. Forged .xlsx magic bytes -> 415
    forged_xlsx = client.post(
        f"/api/v1/schools/{school_a}/imports/validate",
        headers={"X-CSRF-Token": csrf_a},
        files={"file": ("fake.xlsx", b"not-a-zip-file", "application/octet-stream")},
    )
    assert forged_xlsx.status_code == 415

    # 3. CSV with errors -> validate returns error report; commit rejects with 422
    bad_csv = (
        "email,full_name,role,academic_year,class_group\n"
        "not-an-email,Bad Email,student,2026-2027,Year 9 Gold\n"
        "escalate@alpha.example.com,Bad Role,school_admin,,\n"
        "beta.teacher@beta.example.com,Cross Teacher,teacher,,\n"
    ).encode("utf-8")

    val_resp = client.post(
        f"/api/v1/schools/{school_a}/imports/validate",
        headers={"X-CSRF-Token": csrf_a},
        files={"file": ("bad.csv", bad_csv, "text/csv")},
    )
    assert val_resp.status_code == 200
    codes = {err["code"] for err in val_resp.json()["errors"]}
    assert "INVALID_EMAIL" in codes
    assert "INVALID_ROLE" in codes
    assert "TEACHER_SINGLE_SCHOOL_VIOLATION" in codes

    bad_commit = client.post(
        f"/api/v1/schools/{school_a}/imports/commit",
        headers={"X-CSRF-Token": csrf_a},
        files={"file": ("bad.csv", bad_csv, "text/csv")},
    )
    assert bad_commit.status_code == 422
    assert bad_commit.json()["error"]["code"] == "IMPORT_VALIDATION_FAILED"

    # 4. Valid CSV commit (teacher + enrolled student)
    good_csv = (
        "email,full_name,role,academic_year,class_group\n"
        "t1@alpha.example.com,Teacher One,teacher,,\n"
        "s1@alpha.example.com,Student One,student,2026-2027,Year 9 Gold\n"
    ).encode("utf-8")
    commit_csv = client.post(
        f"/api/v1/schools/{school_a}/imports/commit",
        headers={"X-CSRF-Token": csrf_a},
        files={"file": ("good.csv", good_csv, "text/csv")},
    )
    assert commit_csv.status_code == 201, commit_csv.text
    assert commit_csv.json()["imported_users"] == 2
    assert commit_csv.json()["imported_memberships"] == 2
    assert commit_csv.json()["imported_enrollments"] == 1

    # 5. Valid XLSX commit
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.append(["email", "full_name", "role", "academic_year", "class_group"])
    ws.append(["s2@alpha.example.com", "Student Two", "student", "2026-2027", "Year 9 Gold"])
    buf = io.BytesIO()
    wb.save(buf)
    wb.close()

    commit_xlsx = client.post(
        f"/api/v1/schools/{school_a}/imports/commit",
        headers={"X-CSRF-Token": csrf_a},
        files={
            "file": (
                "good.xlsx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert commit_xlsx.status_code == 201, commit_xlsx.text
    assert commit_xlsx.json()["imported_users"] == 1
    assert commit_xlsx.json()["imported_enrollments"] == 1


def test_academic_update_safe_delete_reorder_and_unassign(
    env: tuple[TestClient, sessionmaker[Session], dict],
) -> None:
    client, session_local, ctx = env
    school_a = ctx["school_a"]
    school_b = ctx["school_b"]

    csrf_a = _login(client, "admin@alpha.example.com", "SchoolAdminPass123!")

    # Create Academic Year, Term, 3 Year Levels, Class Group, Subject, Teacher, Offering
    year_id = client.post(
        f"/api/v1/schools/{school_a}/academic-years",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "2026-2027", "start_date": "2026-09-01", "end_date": "2027-07-15"},
    ).json()["id"]
    term_id = client.post(
        f"/api/v1/schools/{school_a}/terms",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "academic_year_id": year_id,
            "name": "First Term",
            "start_date": "2026-09-01",
            "end_date": "2026-12-18",
        },
    ).json()["id"]
    lvl_1 = client.post(
        f"/api/v1/schools/{school_a}/year-levels",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "JSS 1", "display_order": 1},
    ).json()["id"]
    lvl_2 = client.post(
        f"/api/v1/schools/{school_a}/year-levels",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "JSS 2", "display_order": 2},
    ).json()["id"]
    lvl_3 = client.post(
        f"/api/v1/schools/{school_a}/year-levels",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "JSS 3", "display_order": 3},
    ).json()["id"]

    # 1. Reorder Year Levels atomically
    reorder_resp = client.put(
        f"/api/v1/schools/{school_a}/year-levels/reorder",
        headers={"X-CSRF-Token": csrf_a},
        json={"ordered_ids": [lvl_3, lvl_1, lvl_2]},
    )
    assert reorder_resp.status_code == 200, reorder_resp.text
    reordered = reorder_resp.json()
    assert [r["id"] for r in reordered] == [lvl_3, lvl_1, lvl_2]
    assert [r["display_order"] for r in reordered] == [1, 2, 3]

    # Reject duplicate IDs on reorder
    dup_reorder = client.put(
        f"/api/v1/schools/{school_a}/year-levels/reorder",
        headers={"X-CSRF-Token": csrf_a},
        json={"ordered_ids": [lvl_1, lvl_1]},
    )
    assert dup_reorder.status_code == 422

    # 2. Update Subject (code + name) and Class Group (name + year_level_id)
    group_id = client.post(
        f"/api/v1/schools/{school_a}/class-groups",
        headers={"X-CSRF-Token": csrf_a},
        json={"academic_year_id": year_id, "year_level_id": lvl_1, "name": "JSS 1A"},
    ).json()["id"]
    patch_cg = client.patch(
        f"/api/v1/schools/{school_a}/class-groups/{group_id}",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "JSS 2A", "year_level_id": lvl_2},
    )
    assert patch_cg.status_code == 200
    assert patch_cg.json()["name"] == "JSS 2A"
    assert patch_cg.json()["year_level_id"] == lvl_2

    subj_id = client.post(
        f"/api/v1/schools/{school_a}/subjects",
        headers={"X-CSRF-Token": csrf_a},
        json={"code": "MTH101", "name": "Maths"},
    ).json()["id"]
    patch_subj = client.patch(
        f"/api/v1/schools/{school_a}/subjects/{subj_id}",
        headers={"X-CSRF-Token": csrf_a},
        json={"code": "math101", "name": "Mathematics"},
    )
    assert patch_subj.status_code == 200
    assert patch_subj.json()["code"] == "MATH101"
    assert patch_subj.json()["name"] == "Mathematics"

    # 3. Assign & Unassign teacher on a Subject Offering
    teacher_id = client.post(
        f"/api/v1/schools/{school_a}/users",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "email": "math.teacher@alpha.example.com",
            "full_name": "Ada Teacher",
            "password": "TeacherPassword123!",
            "role": "teacher",
        },
    ).json()["user_id"]
    offering_id = client.post(
        f"/api/v1/schools/{school_a}/subject-offerings",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "class_group_id": group_id,
            "subject_id": subj_id,
            "term_id": term_id,
            "teacher_user_ids": [teacher_id],
        },
    ).json()["id"]

    unassign = client.delete(
        f"/api/v1/schools/{school_a}/subject-offerings/{offering_id}/teachers/{teacher_id}",
        headers={"X-CSRF-Token": csrf_a},
    )
    assert unassign.status_code == 200
    assert unassign.json()["teacher_user_ids"] == []
    assert unassign.json()["teachers"] == []

    # 4. Safe delete blocks parents that have linked children (409 RESOURCE_IN_USE)
    assert (
        client.delete(
            f"/api/v1/schools/{school_a}/academic-years/{year_id}",
            headers={"X-CSRF-Token": csrf_a},
        ).status_code
        == 409
    )
    assert (
        client.delete(
            f"/api/v1/schools/{school_a}/terms/{term_id}",
            headers={"X-CSRF-Token": csrf_a},
        ).status_code
        == 409
    )
    assert (
        client.delete(
            f"/api/v1/schools/{school_a}/year-levels/{lvl_2}",
            headers={"X-CSRF-Token": csrf_a},
        ).status_code
        == 409
    )
    assert (
        client.delete(
            f"/api/v1/schools/{school_a}/class-groups/{group_id}",
            headers={"X-CSRF-Token": csrf_a},
        ).status_code
        == 409
    )
    assert (
        client.delete(
            f"/api/v1/schools/{school_a}/subjects/{subj_id}",
            headers={"X-CSRF-Token": csrf_a},
        ).status_code
        == 409
    )

    # 5. Cross-school isolation: School B Admin cannot delete or reorder School A records
    csrf_b = _login(client, "admin@beta.example.com", "SchoolAdminPass123!")
    assert (
        client.delete(
            f"/api/v1/schools/{school_a}/year-levels/{lvl_3}",
            headers={"X-CSRF-Token": csrf_b},
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/v1/schools/{school_b}/year-levels/reorder",
            headers={"X-CSRF-Token": csrf_b},
            json={"ordered_ids": [lvl_1]},
        ).status_code
        == 404
    )

    # 6. Deleting bottom-up succeeds once unused (204)
    csrf_a = _login(client, "admin@alpha.example.com", "SchoolAdminPass123!")
    for path in [
        f"/subject-offerings/{offering_id}",
        f"/subjects/{subj_id}",
        f"/class-groups/{group_id}",
        f"/terms/{term_id}",
        f"/year-levels/{lvl_3}",
        f"/year-levels/{lvl_2}",
        f"/year-levels/{lvl_1}",
        f"/academic-years/{year_id}",
    ]:
        del_resp = client.delete(
            f"/api/v1/schools/{school_a}{path}",
            headers={"X-CSRF-Token": csrf_a},
        )
        assert del_resp.status_code == 204, f"Failed deleting {path}: {del_resp.text}"

    with session_local() as db:
        actions = set(db.scalars(select(AuditEvent.action)).all())
    assert {
        "year_level.reordered",
        "offering_teacher.unassigned",
        "subject_offering.deleted",
        "subject.deleted",
        "class_group.deleted",
        "term.deleted",
        "year_level.deleted",
        "academic_year.deleted",
    } <= actions


def test_class_group_per_level_uniqueness_and_bulk_create(
    env: tuple[TestClient, sessionmaker[Session], dict],
) -> None:
    client, _session_local, ctx = env
    school_a = ctx["school_a"]
    csrf_a = _login(client, "admin@alpha.example.com", "SchoolAdminPass123!")

    year_id = client.post(
        f"/api/v1/schools/{school_a}/academic-years",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "2026/2027", "start_date": "2026-09-01", "end_date": "2027-07-31"},
    ).json()["id"]
    jss1 = client.post(
        f"/api/v1/schools/{school_a}/year-levels",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "JSS1", "display_order": 1},
    ).json()["id"]
    jss2 = client.post(
        f"/api/v1/schools/{school_a}/year-levels",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "JSS2", "display_order": 2},
    ).json()["id"]

    # Same arm name ("Science") is allowed across different year levels
    r1 = client.post(
        f"/api/v1/schools/{school_a}/class-groups",
        headers={"X-CSRF-Token": csrf_a},
        json={"academic_year_id": year_id, "year_level_id": jss1, "name": "Science"},
    )
    assert r1.status_code == 201
    r2 = client.post(
        f"/api/v1/schools/{school_a}/class-groups",
        headers={"X-CSRF-Token": csrf_a},
        json={"academic_year_id": year_id, "year_level_id": jss2, "name": "Science"},
    )
    assert r2.status_code == 201

    # Duplicate arm name within the SAME year level is still blocked (409)
    dup = client.post(
        f"/api/v1/schools/{school_a}/class-groups",
        headers={"X-CSRF-Token": csrf_a},
        json={"academic_year_id": year_id, "year_level_id": jss1, "name": "Science"},
    )
    assert dup.status_code == 409

    # Bulk create across JSS1 & JSS2 for Science, Art, Commercial skips the 2 existing Science arms
    bulk = client.post(
        f"/api/v1/schools/{school_a}/class-groups/bulk",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "academic_year_id": year_id,
            "year_level_ids": [jss1, jss2],
            "names": ["Science", "Art", "Commercial"],
        },
    )
    assert bulk.status_code == 201, bulk.text
    assert len(bulk.json()["created"]) == 4
    assert bulk.json()["skipped_existing"] == 2


def test_teacher_offerings_and_offering_students_roster_isolation(
    env: tuple[TestClient, sessionmaker[Session], dict],
) -> None:
    client, _session_local, ctx = env
    school_a = ctx["school_a"]
    school_b = ctx["school_b"]

    csrf_a = _login(client, "admin@alpha.example.com", "SchoolAdminPass123!")
    year_id = client.post(
        f"/api/v1/schools/{school_a}/academic-years",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "2026/2027", "start_date": "2026-09-01", "end_date": "2027-07-31"},
    ).json()["id"]
    level_id = client.post(
        f"/api/v1/schools/{school_a}/year-levels",
        headers={"X-CSRF-Token": csrf_a},
        json={"name": "SS1", "display_order": 1},
    ).json()["id"]
    group_id = client.post(
        f"/api/v1/schools/{school_a}/class-groups",
        headers={"X-CSRF-Token": csrf_a},
        json={"academic_year_id": year_id, "year_level_id": level_id, "name": "Science"},
    ).json()["id"]
    subj_id = client.post(
        f"/api/v1/schools/{school_a}/subjects",
        headers={"X-CSRF-Token": csrf_a},
        json={"code": "PHY101", "name": "Physics"},
    ).json()["id"]
    t1_id = client.post(
        f"/api/v1/schools/{school_a}/users",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "email": "phy.teacher@alpha.example.com",
            "full_name": "Physics Teacher",
            "password": "TeacherPassword123!",
            "role": "teacher",
        },
    ).json()["user_id"]
    client.post(
        f"/api/v1/schools/{school_a}/users",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "email": "other.teacher@alpha.example.com",
            "full_name": "Other Teacher",
            "password": "TeacherPassword123!",
            "role": "teacher",
        },
    )
    student_id = client.post(
        f"/api/v1/schools/{school_a}/users",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "email": "ada.student@alpha.example.com",
            "full_name": "Ada Student",
            "password": "StudentPassword123!",
            "role": "student",
        },
    ).json()["user_id"]

    offering_id = client.post(
        f"/api/v1/schools/{school_a}/subject-offerings",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "class_group_id": group_id,
            "subject_id": subj_id,
            "teacher_user_ids": [t1_id],
        },
    ).json()["id"]

    client.post(
        f"/api/v1/schools/{school_a}/enrollments",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "student_user_id": student_id,
            "class_group_id": group_id,
            "effective_from": "2026-09-02",
        },
    )

    # Assigned teacher sees their offering (with year_level_name) and enrolled student roster
    _login(client, "phy.teacher@alpha.example.com", "TeacherPassword123!")
    my_off = client.get("/api/v1/teacher/offerings")
    assert my_off.status_code == 200
    assert my_off.json()["meta"]["total"] == 1
    assert my_off.json()["items"][0]["id"] == offering_id
    assert my_off.json()["items"][0]["year_level_name"] == "SS1"

    roster = client.get(f"/api/v1/offerings/{offering_id}/students")
    assert roster.status_code == 200
    assert roster.json()["meta"]["total"] == 1
    assert roster.json()["items"][0]["user_id"] == student_id

    # Unassigned teacher in same school cannot view this offering's roster (403)
    _login(client, "other.teacher@alpha.example.com", "TeacherPassword123!")
    assert client.get("/api/v1/teacher/offerings").json()["meta"]["total"] == 0
    assert client.get(f"/api/v1/offerings/{offering_id}/students").status_code == 403

    # School B Admin cannot view School A offering roster (403)
    _login(client, "admin@beta.example.com", "SchoolAdminPass123!")
    assert client.get(f"/api/v1/offerings/{offering_id}/students").status_code == 403
    assert school_b != school_a

    # Enrolled student sees their active subject offering via /student/offerings
    _login(client, "ada.student@alpha.example.com", "StudentPassword123!")
    stu_off = client.get("/api/v1/student/offerings")
    assert stu_off.status_code == 200
    assert stu_off.json()["meta"]["total"] == 1
    assert stu_off.json()["items"][0]["id"] == offering_id
    # Student cannot access /teacher/offerings or offering roster (403)
    assert client.get("/api/v1/teacher/offerings").status_code == 403
    assert client.get(f"/api/v1/offerings/{offering_id}/students").status_code == 403
