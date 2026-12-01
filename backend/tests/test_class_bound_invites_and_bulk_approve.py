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
        school_a = client.post(
            "/api/v1/schools",
            headers=p_headers,
            json={
                "name": "Royal College",
                "slug": "royal",
                "initial_admin": {
                    "email": "principal@royal.edu",
                    "full_name": "Principal A",
                    "password": "SchoolAdminPass123!",
                },
            },
        ).json()["school"]["id"]
        school_b = client.post(
            "/api/v1/schools",
            headers=p_headers,
            json={
                "name": "Oak Academy",
                "slug": "oak",
                "initial_admin": {
                    "email": "principal@oak.edu",
                    "full_name": "Principal B",
                    "password": "SchoolAdminPass123!",
                },
            },
        ).json()["school"]["id"]

        a_headers = _login(client, "principal@royal.edu", "SchoolAdminPass123!")
        year_a = client.post(
            f"/api/v1/schools/{school_a}/academic-years",
            headers=a_headers,
            json={"name": "2026/2027", "start_date": "2026-09-01", "end_date": "2027-07-01"},
        ).json()["id"]
        level_a = client.post(
            f"/api/v1/schools/{school_a}/year-levels",
            headers=a_headers,
            json={"name": "SS2", "display_order": 1},
        ).json()["id"]
        class_a = client.post(
            f"/api/v1/schools/{school_a}/class-groups",
            headers=a_headers,
            json={"academic_year_id": year_a, "year_level_id": level_a, "name": "SS2 A"},
        ).json()["id"]
        class_a2 = client.post(
            f"/api/v1/schools/{school_a}/class-groups",
            headers=a_headers,
            json={"academic_year_id": year_a, "year_level_id": level_a, "name": "SS2 B"},
        ).json()["id"]

        yield client, {
            "school_a": school_a,
            "school_b": school_b,
            "class_a": class_a,
            "class_a2": class_a2,
        }


def test_class_bound_invite_auto_enrolls_on_single_and_bulk_approve(env):
    client, ids = env
    school_a = ids["school_a"]
    a_headers = _login(client, "principal@royal.edu", "SchoolAdminPass123!")

    # 1. Create a class-bound registration code for SS2 A
    code_res = client.post(
        f"/api/v1/schools/{school_a}/registrations/codes",
        headers=a_headers,
        json={
            "label": "SS2 A Intake",
            "class_group_id": ids["class_a"],
            "max_uses": 50,
            "expires_in_hours": 72,
        },
    )
    assert code_res.status_code == 201, code_res.text
    code_data = code_res.json()
    assert code_data["class_group_id"] == ids["class_a"]
    assert code_data["class_group_name"] == "SS2 A"
    assert code_data["year_level_name"] == "SS2"
    raw_code = code_data["code"]

    # 2. Three students self-register using the SS2 A code
    req_ids = []
    for i in range(1, 4):
        reg_res = client.post(
            "/api/v1/registrations/students",
            json={
                "email": f"student{i}@royal.edu",
                "full_name": f"Student {i}",
                "password": "StudentPassword123!",
                "code_or_token": raw_code,
            },
        )
        assert reg_res.status_code == 201, reg_res.text
        data = reg_res.json()
        assert data["status"] == "pending"
        assert data["class_group_id"] == ids["class_a"]
        assert data["class_group_name"] == "SS2 A"
        req_ids.append(data["id"])

    # 3. Single 1-click approve without passing class_group_id auto-enrolls into SS2 A
    approve_one = client.post(
        f"/api/v1/schools/{school_a}/registrations/students/{req_ids[0]}/approve",
        headers=a_headers,
        json={},
    )
    assert approve_one.status_code == 200, approve_one.text
    assert approve_one.json()["status"] == "approved"
    assert approve_one.json()["class_group_id"] == ids["class_a"]

    # 4. Bulk approve remaining two (plus already-approved first one to test skip!)
    bulk_res = client.post(
        f"/api/v1/schools/{school_a}/registrations/students/bulk-approve",
        headers=a_headers,
        json={"request_ids": req_ids},
    )
    assert bulk_res.status_code == 200, bulk_res.text
    bulk_data = bulk_res.json()
    assert bulk_data["approved_count"] == 2
    assert bulk_data["enrolled_count"] == 2
    assert bulk_data["skipped_count"] == 1

    # 5. Verify all 3 students are now actively enrolled in SS2 A
    enr_res = client.get(
        f"/api/v1/schools/{school_a}/enrollments?class_group_id={ids['class_a']}&status=active"
    )
    assert enr_res.status_code == 200
    assert enr_res.json()["meta"]["total"] == 3


def test_cross_school_class_group_rejected_on_invite(env):
    client, ids = env
    b_headers = _login(client, "principal@oak.edu", "SchoolAdminPass123!")

    # School B cannot bind a registration code to School A's class group
    res = client.post(
        f"/api/v1/schools/{ids['school_b']}/registrations/codes",
        headers=b_headers,
        json={
            "label": "Cross-school attempt",
            "class_group_id": ids["class_a"],
        },
    )
    assert res.status_code == 404
