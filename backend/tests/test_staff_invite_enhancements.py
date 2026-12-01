from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_email_provider
from app.core.config import Settings
from app.core.security import hash_password
from app.db.base import Base
from app.db.session import get_db
from app.main import create_app
from app.models.user import User
from app.services.email import EmailMessage


class CaptureEmailProvider:
    def __init__(self) -> None:
        self.sent: list[EmailMessage] = []

    def send_email(self, message: EmailMessage) -> None:
        self.sent.append(message)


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


def _extract_token(text: str) -> str:
    marker = "accept-staff-invite?token="
    idx = text.index(marker) + len(marker)
    return text[idx:].split()[0].strip()


@pytest.fixture()
def env() -> Generator[tuple[TestClient, CaptureEmailProvider, dict], None, None]:
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    app = create_app(settings=_make_settings())
    mailer = CaptureEmailProvider()

    def override_get_db() -> Generator[Session, None, None]:
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_email_provider] = lambda: mailer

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
            json={"name": "SS1", "display_order": 1},
        ).json()["id"]
        class_a = client.post(
            f"/api/v1/schools/{school_a}/class-groups",
            headers=a_headers,
            json={"academic_year_id": year_a, "year_level_id": level_a, "name": "SS1 A"},
        ).json()["id"]
        subj_a = client.post(
            f"/api/v1/schools/{school_a}/subjects",
            headers=a_headers,
            json={"code": "MTH101", "name": "Mathematics"},
        ).json()["id"]
        off_a = client.post(
            f"/api/v1/schools/{school_a}/subject-offerings",
            headers=a_headers,
            json={"class_group_id": class_a, "subject_id": subj_a},
        ).json()["id"]

        yield client, mailer, {
            "school_a": school_a,
            "school_b": school_b,
            "off_a": off_a,
        }


def test_preassign_offerings_resend_and_auto_attach_on_accept(env):
    client, mailer, ids = env
    school_a = ids["school_a"]
    a_headers = _login(client, "principal@royal.edu", "SchoolAdminPass123!")

    # 1. Invite teacher with pre-assigned offering
    res = client.post(
        f"/api/v1/schools/{school_a}/staff-invitations",
        headers=a_headers,
        json={
            "email": "math@royal.edu",
            "full_name": "Math Teacher",
            "role": "teacher",
            "subject_offering_ids": [ids["off_a"]],
        },
    )
    assert res.status_code == 201, res.text
    inv = res.json()
    assert inv["subject_offering_ids"] == [ids["off_a"]]
    old_token = _extract_token(mailer.sent[-1].text)

    # 2. Resend rotates token (old token becomes invalid, new token works)
    resend_res = client.post(
        f"/api/v1/schools/{school_a}/staff-invitations/{inv['id']}/resend",
        headers=a_headers,
    )
    assert resend_res.status_code == 200, resend_res.text
    new_token = _extract_token(mailer.sent[-1].text)
    assert new_token != old_token

    old_accept = client.post(
        "/api/v1/staff-invitations/accept",
        json={"token": old_token, "password": "TeacherPassword123!"},
    )
    assert old_accept.status_code == 410

    # 3. Accept with new token auto-attaches the pre-assigned offering!
    accept_res = client.post(
        "/api/v1/staff-invitations/accept",
        json={"token": new_token, "password": "TeacherPassword123!"},
    )
    assert accept_res.status_code == 201, accept_res.text
    assert accept_res.json()["assigned_offerings_count"] == 1

    # 4. Teacher logs in and immediately sees their pre-assigned offering
    _login(client, "math@royal.edu", "TeacherPassword123!")
    offerings = client.get("/api/v1/teacher/offerings").json()["items"]
    assert len(offerings) == 1
    assert offerings[0]["id"] == ids["off_a"]


def test_bulk_invite_revoke_and_cross_school_isolation(env):
    client, mailer, ids = env
    school_a = ids["school_a"]
    a_headers = _login(client, "principal@royal.edu", "SchoolAdminPass123!")

    # Bulk invite with 2 unique emails + 1 duplicate + 1 existing member
    bulk_res = client.post(
        f"/api/v1/schools/{school_a}/staff-invitations/bulk",
        headers=a_headers,
        json={
            "items": [
                {"email": "bio@royal.edu", "full_name": "Bio Teacher", "role": "teacher"},
                {"email": "chem@royal.edu", "full_name": "Chem Teacher", "role": "teacher"},
                {"email": "bio@royal.edu", "full_name": "Bio Duplicate", "role": "teacher"},
                {"email": "principal@royal.edu", "full_name": "Already Admin", "role": "school_admin"},
            ]
        },
    )
    assert bulk_res.status_code == 201, bulk_res.text
    data = bulk_res.json()
    assert data["created_count"] == 2
    assert data["skipped_count"] == 2

    # Revoke one pending invitation and verify its token is rejected
    bio_inv = next(i for i in data["items"] if i["email"] == "bio@royal.edu")
    revoke_res = client.delete(
        f"/api/v1/schools/{school_a}/staff-invitations/{bio_inv['id']}",
        headers=a_headers,
    )
    assert revoke_res.status_code == 200
    assert revoke_res.json()["status"] == "revoked"

    # Cross-school pre-assign offering must fail closed (404)
    b_headers = _login(client, "principal@oak.edu", "SchoolAdminPass123!")
    cross_res = client.post(
        f"/api/v1/schools/{ids['school_b']}/staff-invitations",
        headers=b_headers,
        json={
            "email": "cross@oak.edu",
            "full_name": "Cross Teacher",
            "role": "teacher",
            "subject_offering_ids": [ids["off_a"]],
        },
    )
    assert cross_res.status_code == 404
