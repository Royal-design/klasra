from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import Settings
from app.core.security import hash_password
from app.db.base import Base
from app.db.session import get_db
from app.main import create_app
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


def _login(client: TestClient, email: str, password: str) -> dict[str, str]:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return {"X-CSRF-Token": res.json()["csrf_token"]}


@pytest.fixture()
def env() -> Generator[tuple[TestClient, dict], None, None]:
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
                email="admin@klasra.com",
                full_name="Platform Admin",
                password_hash=hash_password("PlatformSecret123!"),
                is_platform_admin=True,
                is_active=True,
            )
        )
        db.commit()

    with TestClient(app) as client:
        p_headers = _login(client, "admin@klasra.com", "PlatformSecret123!")
        school_id = client.post(
            "/api/v1/schools",
            headers=p_headers,
            json={
                "name": "Royal College",
                "slug": "royal",
                "initial_admin": {
                    "email": "principal@royal.edu",
                    "full_name": "Principal",
                    "password": "SchoolAdminPass123!",
                },
            },
        ).json()["school"]["id"]

        admin_headers = _login(client, "principal@royal.edu", "SchoolAdminPass123!")

        year_id = client.post(
            f"/api/v1/schools/{school_id}/academic-years",
            headers=admin_headers,
            json={"name": "2026/2027", "start_date": "2026-09-01", "end_date": "2027-07-01"},
        ).json()["id"]
        level_id = client.post(
            f"/api/v1/schools/{school_id}/year-levels",
            headers=admin_headers,
            json={"name": "SS2", "display_order": 1},
        ).json()["id"]
        class_id = client.post(
            f"/api/v1/schools/{school_id}/class-groups",
            headers=admin_headers,
            json={"academic_year_id": year_id, "year_level_id": level_id, "name": "SS2 A"},
        ).json()["id"]
        subject_id = client.post(
            f"/api/v1/schools/{school_id}/subjects",
            headers=admin_headers,
            json={"code": "MTH201", "name": "Mathematics"},
        ).json()["id"]

        t1_id = client.post(
            f"/api/v1/schools/{school_id}/users",
            headers=admin_headers,
            json={
                "email": "teacher1@royal.edu",
                "full_name": "Teacher One",
                "password": "TeacherPass123!",
                "role": "teacher",
            },
        ).json()["user_id"]
        t2_id = client.post(
            f"/api/v1/schools/{school_id}/users",
            headers=admin_headers,
            json={
                "email": "teacher2@royal.edu",
                "full_name": "Teacher Two",
                "password": "TeacherPass123!",
                "role": "teacher",
            },
        ).json()["user_id"]
        student_id = client.post(
            f"/api/v1/schools/{school_id}/users",
            headers=admin_headers,
            json={
                "email": "student1@royal.edu",
                "full_name": "Student One",
                "password": "StudentPass123!",
                "role": "student",
            },
        ).json()["user_id"]

        client.post(
            f"/api/v1/schools/{school_id}/enrollments",
            headers=admin_headers,
            json={
                "student_user_id": student_id,
                "academic_year_id": year_id,
                "class_group_id": class_id,
                "effective_from": "2026-09-01",
            },
        )

        yield client, {
            "school_id": school_id,
            "class_id": class_id,
            "subject_id": subject_id,
            "t1_id": t1_id,
            "t2_id": t2_id,
            "student_id": student_id,
        }


def test_admin_create_update_and_clear_offering_description(env):
    client, ids = env
    admin_headers = _login(client, "principal@royal.edu", "SchoolAdminPass123!")
    school_id = ids["school_id"]

    # Create with optional description (whitespace trimmed)
    res = client.post(
        f"/api/v1/schools/{school_id}/subject-offerings",
        headers=admin_headers,
        json={
            "class_group_id": ids["class_id"],
            "subject_id": ids["subject_id"],
            "description": "  Covers algebra, trigonometry, and weekly quizzes.  ",
            "teacher_user_ids": [ids["t1_id"]],
        },
    )
    assert res.status_code == 201, res.text
    offering = res.json()
    assert offering["description"] == "Covers algebra, trigonometry, and weekly quizzes."
    offering_id = offering["id"]

    # Updating status alone must preserve existing description
    res = client.patch(
        f"/api/v1/schools/{school_id}/subject-offerings/{offering_id}",
        headers=admin_headers,
        json={"status": "archived"},
    )
    assert res.status_code == 200
    assert res.json()["status"] == "archived"
    assert res.json()["description"] == "Covers algebra, trigonometry, and weekly quizzes."

    # Admin can update and then clear description with empty string
    res = client.patch(
        f"/api/v1/schools/{school_id}/subject-offerings/{offering_id}",
        headers=admin_headers,
        json={"status": "active", "description": "   "},
    )
    assert res.status_code == 200
    assert res.json()["status"] == "active"
    assert res.json()["description"] is None


def test_assigned_teacher_can_update_description_and_unauthorized_blocked(env):
    client, ids = env
    admin_headers = _login(client, "principal@royal.edu", "SchoolAdminPass123!")
    school_id = ids["school_id"]

    offering_id = client.post(
        f"/api/v1/schools/{school_id}/subject-offerings",
        headers=admin_headers,
        json={
            "class_group_id": ids["class_id"],
            "subject_id": ids["subject_id"],
            "teacher_user_ids": [ids["t1_id"]],
        },
    ).json()["id"]

    # Assigned teacher updates description
    t1_headers = _login(client, "teacher1@royal.edu", "TeacherPass123!")
    res = client.patch(
        f"/api/v1/teacher/offerings/{offering_id}",
        headers=t1_headers,
        json={"description": "Bring a scientific calculator every Monday and Wednesday."},
    )
    assert res.status_code == 200, res.text
    assert res.json()["description"] == "Bring a scientific calculator every Monday and Wednesday."

    # Reflected in teacher offerings list
    t_list = client.get("/api/v1/teacher/offerings").json()["items"]
    assert t_list[0]["description"] == "Bring a scientific calculator every Monday and Wednesday."

    # Unassigned teacher in same school is blocked (403)
    t2_headers = _login(client, "teacher2@royal.edu", "TeacherPass123!")
    res_unassigned = client.patch(
        f"/api/v1/teacher/offerings/{offering_id}",
        headers=t2_headers,
        json={"description": "Unauthorized edit"},
    )
    assert res_unassigned.status_code == 403

    # Student can read description in /student/offerings, but cannot edit (403)
    s_headers = _login(client, "student1@royal.edu", "StudentPass123!")
    s_list = client.get("/api/v1/student/offerings").json()["items"]
    assert s_list[0]["description"] == "Bring a scientific calculator every Monday and Wednesday."

    res_student = client.patch(
        f"/api/v1/teacher/offerings/{offering_id}",
        headers=s_headers,
        json={"description": "Student edit"},
    )
    assert res_student.status_code == 403


def test_admin_can_edit_offering_class_subject_and_term(env):
    client, ids = env
    admin_headers = _login(client, "principal@royal.edu", "SchoolAdminPass123!")
    school_id = ids["school_id"]

    # Fetch year & level to create a second class group, subject, and term
    year_id = client.get(f"/api/v1/schools/{school_id}/academic-years").json()["items"][0]["id"]
    level_id = client.get(f"/api/v1/schools/{school_id}/year-levels").json()["items"][0]["id"]
    class2_id = client.post(
        f"/api/v1/schools/{school_id}/class-groups",
        headers=admin_headers,
        json={"academic_year_id": year_id, "year_level_id": level_id, "name": "SS2 B"},
    ).json()["id"]
    subject2_id = client.post(
        f"/api/v1/schools/{school_id}/subjects",
        headers=admin_headers,
        json={"code": "PHY201", "name": "Physics"},
    ).json()["id"]
    term_id = client.post(
        f"/api/v1/schools/{school_id}/terms",
        headers=admin_headers,
        json={
            "academic_year_id": year_id,
            "name": "Term 1",
            "start_date": "2026-09-01",
            "end_date": "2026-12-15",
        },
    ).json()["id"]

    offering_id = client.post(
        f"/api/v1/schools/{school_id}/subject-offerings",
        headers=admin_headers,
        json={"class_group_id": ids["class_id"], "subject_id": ids["subject_id"]},
    ).json()["id"]

    # Edit class_group_id, subject_id, and term_id
    res = client.patch(
        f"/api/v1/schools/{school_id}/subject-offerings/{offering_id}",
        headers=admin_headers,
        json={
            "class_group_id": class2_id,
            "subject_id": subject2_id,
            "term_id": term_id,
        },
    )
    assert res.status_code == 200, res.text
    updated = res.json()
    assert updated["class_group_id"] == class2_id
    assert updated["class_group_name"] == "SS2 B"
    assert updated["subject_id"] == subject2_id
    assert updated["subject_code"] == "PHY201"
    assert updated["term_id"] == term_id
    assert updated["term_name"] == "Term 1"

    # Clearing term_id back to None works
    res_clear = client.patch(
        f"/api/v1/schools/{school_id}/subject-offerings/{offering_id}",
        headers=admin_headers,
        json={"term_id": None},
    )
    assert res_clear.status_code == 200
    assert res_clear.json()["term_id"] is None


def test_delete_non_active_enrollment_and_block_active_delete(env):
    client, ids = env
    admin_headers = _login(client, "principal@royal.edu", "SchoolAdminPass123!")
    school_id = ids["school_id"]

    # Fetch the active enrollment created in fixture
    enr_list = client.get(
        f"/api/v1/schools/{school_id}/enrollments?status=active"
    ).json()["items"]
    assert len(enr_list) == 1
    enr_id = enr_list[0]["id"]

    # Deleting an active enrollment must be blocked (409)
    del_active = client.delete(
        f"/api/v1/schools/{school_id}/enrollments/{enr_id}",
        headers=admin_headers,
    )
    assert del_active.status_code == 409

    # Withdraw first, then delete succeeds (204)
    withdraw = client.post(
        f"/api/v1/schools/{school_id}/enrollments/{enr_id}/withdraw",
        headers=admin_headers,
        json={"effective_date": "2026-09-02"},
    )
    assert withdraw.status_code == 200, withdraw.text

    del_withdrawn = client.delete(
        f"/api/v1/schools/{school_id}/enrollments/{enr_id}",
        headers=admin_headers,
    )
    assert del_withdrawn.status_code == 204

    remaining = client.get(f"/api/v1/schools/{school_id}/enrollments").json()["items"]
    assert all(e["id"] != enr_id for e in remaining)
