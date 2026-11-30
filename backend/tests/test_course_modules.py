from collections.abc import Generator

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
                email="admin@klasra.com",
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
            json={"email": "admin@klasra.com", "password": "PlatformSecret123!"},
        ).json()["csrf_token"]
        school_id = client.post(
            "/api/v1/schools",
            headers={"X-CSRF-Token": p_csrf},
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
        yield client, SessionLocal, {"school_id": school_id}

    Base.metadata.drop_all(engine)
    engine.dispose()


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["csrf_token"]


def test_course_modules_reorder_delete_and_copy_lesson_across_arms(
    env: tuple[TestClient, sessionmaker[Session], dict],
) -> None:
    client, session_local, ctx = env
    school_id = ctx["school_id"]
    a_csrf = _login(client, "principal@royal.edu", "SchoolAdminPass123!")

    year_id = client.post(
        f"/api/v1/schools/{school_id}/academic-years",
        headers={"X-CSRF-Token": a_csrf},
        json={"name": "2026/2027", "start_date": "2026-09-01", "end_date": "2027-07-31"},
    ).json()["id"]
    level_id = client.post(
        f"/api/v1/schools/{school_id}/year-levels",
        headers={"X-CSRF-Token": a_csrf},
        json={"name": "SS1", "display_order": 1},
    ).json()["id"]
    cg_a = client.post(
        f"/api/v1/schools/{school_id}/class-groups",
        headers={"X-CSRF-Token": a_csrf},
        json={"academic_year_id": year_id, "year_level_id": level_id, "name": "Science A"},
    ).json()["id"]
    cg_b = client.post(
        f"/api/v1/schools/{school_id}/class-groups",
        headers={"X-CSRF-Token": a_csrf},
        json={"academic_year_id": year_id, "year_level_id": level_id, "name": "Science B"},
    ).json()["id"]
    subj_id = client.post(
        f"/api/v1/schools/{school_id}/subjects",
        headers={"X-CSRF-Token": a_csrf},
        json={"code": "PHY101", "name": "Physics"},
    ).json()["id"]
    teacher_id = client.post(
        f"/api/v1/schools/{school_id}/users",
        headers={"X-CSRF-Token": a_csrf},
        json={
            "email": "phy@royal.edu",
            "full_name": "Physics Teacher",
            "password": "TeacherPassword123!",
            "role": "teacher",
        },
    ).json()["user_id"]
    off_a = client.post(
        f"/api/v1/schools/{school_id}/subject-offerings",
        headers={"X-CSRF-Token": a_csrf},
        json={"class_group_id": cg_a, "subject_id": subj_id, "teacher_user_ids": [teacher_id]},
    ).json()["id"]
    off_b = client.post(
        f"/api/v1/schools/{school_id}/subject-offerings",
        headers={"X-CSRF-Token": a_csrf},
        json={"class_group_id": cg_b, "subject_id": subj_id, "teacher_user_ids": [teacher_id]},
    ).json()["id"]

    # Teacher creates 2 modules and reorders them
    t_csrf = _login(client, "phy@royal.edu", "TeacherPassword123!")
    m1 = client.post(
        f"/api/v1/offerings/{off_a}/modules",
        headers={"X-CSRF-Token": t_csrf},
        json={"title": "Week 1: Kinematics", "display_order": 1},
    ).json()["id"]
    m2 = client.post(
        f"/api/v1/offerings/{off_a}/modules",
        headers={"X-CSRF-Token": t_csrf},
        json={"title": "Week 2: Forces", "display_order": 2},
    ).json()["id"]

    reordered = client.put(
        f"/api/v1/offerings/{off_a}/modules/reorder",
        headers={"X-CSRF-Token": t_csrf},
        json={"ordered_ids": [m2, m1]},
    )
    assert reordered.status_code == 200
    assert [m["id"] for m in reordered.json()] == [m2, m1]

    # Create lesson inside Week 1 module
    lesson = client.post(
        f"/api/v1/offerings/{off_a}/lessons",
        headers={"X-CSRF-Token": t_csrf},
        json={
            "title": "Speed & Velocity",
            "content": "Velocity is speed with direction.",
            "module_id": m1,
            "status": "published",
        },
    )
    assert lesson.status_code == 201, lesson.text
    lesson_id = lesson.json()["id"]
    assert lesson.json()["module_id"] == m1
    assert lesson.json()["module_title"] == "Week 1: Kinematics"

    # Copy lesson to Science B arm
    copied = client.post(
        f"/api/v1/offerings/{off_a}/lessons/{lesson_id}/copy",
        headers={"X-CSRF-Token": t_csrf},
        json={"target_offering_ids": [off_b]},
    )
    assert copied.status_code == 201, copied.text
    assert copied.json()["copied_count"] == 1
    b_lessons = client.get(f"/api/v1/offerings/{off_b}/lessons").json()
    assert b_lessons["meta"]["total"] == 1
    assert b_lessons["items"][0]["title"] == "Speed & Velocity"

    # Deleting module keeps lesson intact (module_id becomes None)
    del_m = client.delete(
        f"/api/v1/offerings/{off_a}/modules/{m1}",
        headers={"X-CSRF-Token": t_csrf},
    )
    assert del_m.status_code == 204
    a_lessons = client.get(f"/api/v1/offerings/{off_a}/lessons").json()
    assert a_lessons["meta"]["total"] == 1
    assert a_lessons["items"][0]["module_id"] is None

    with session_local() as db:
        actions = set(db.scalars(select(AuditEvent.action)).all())
    assert {
        "course_module.created",
        "course_module.reordered",
        "course_module.deleted",
        "lesson.copied",
    } <= actions
