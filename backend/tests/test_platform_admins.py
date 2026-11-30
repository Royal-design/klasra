import re
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_email_provider
from app.core.config import Settings
from app.core.security import hash_password
from app.db.base import Base
from app.db.session import get_db
from app.main import create_app
from app.models.audit import AuditEvent
from app.models.user import User
from app.services.email import InMemoryEmailProvider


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
def env() -> Generator[tuple[TestClient, sessionmaker[Session], InMemoryEmailProvider], None, None]:
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    email_provider = InMemoryEmailProvider()
    app = create_app(settings=_make_settings())

    def override_get_db() -> Generator[Session, None, None]:
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_email_provider] = lambda: email_provider

    with SessionLocal() as db:
        db.add(
            User(
                email="admin@klasra.com",
                full_name="Primary Platform Admin",
                password_hash=hash_password("PlatformSecret123!"),
                is_platform_admin=True,
                is_active=True,
            )
        )
        db.commit()

    with TestClient(app) as client:
        yield client, SessionLocal, email_provider

    Base.metadata.drop_all(engine)
    engine.dispose()


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["csrf_token"]


def test_platform_admin_invite_accept_revoke_and_guards(
    env: tuple[TestClient, sessionmaker[Session], InMemoryEmailProvider],
) -> None:
    client, session_local, email_provider = env
    csrf = _login(client, "admin@klasra.com", "PlatformSecret123!")

    # 1. Invite a second platform admin
    inv = client.post(
        "/api/v1/platform/admins/invitations",
        headers={"X-CSRF-Token": csrf},
        json={"email": "ops2@klasra.com", "full_name": "Ops Two"},
    )
    assert inv.status_code == 201, inv.text
    assert inv.json()["status"] == "pending"
    assert len(email_provider.sent) == 1
    match = re.search(r"platform/accept\?token=([A-Za-z0-9_\-]+)", email_provider.sent[0].text)
    assert match is not None
    raw_token = match.group(1)

    # 2. Accept invitation & set password
    accept = client.post(
        "/api/v1/platform/admins/invitations/accept",
        json={"token": raw_token, "password": "SecondAdminPassword123!"},
    )
    assert accept.status_code == 201, accept.text
    second_id = accept.json()["id"]
    assert accept.json()["email"] == "ops2@klasra.com"

    # 3. Replay fails with 410
    replay = client.post(
        "/api/v1/platform/admins/invitations/accept",
        json={"token": raw_token, "password": "SecondAdminPassword123!"},
    )
    assert replay.status_code == 410

    # 4. New platform admin can sign in and list platform admins
    csrf2 = _login(client, "ops2@klasra.com", "SecondAdminPassword123!")
    admins = client.get("/api/v1/platform/admins").json()
    assert admins["meta"]["total"] == 2

    # 5. Cannot self-revoke (409)
    self_revoke = client.delete(
        f"/api/v1/platform/admins/{second_id}",
        headers={"X-CSRF-Token": csrf2},
    )
    assert self_revoke.status_code == 409
    assert self_revoke.json()["error"]["code"] == "CANNOT_REVOKE_SELF"

    # 6. Primary admin revokes second admin
    csrf = _login(client, "admin@klasra.com", "PlatformSecret123!")
    revoked = client.delete(
        f"/api/v1/platform/admins/{second_id}",
        headers={"X-CSRF-Token": csrf},
    )
    assert revoked.status_code == 200
    assert client.get("/api/v1/platform/admins").json()["meta"]["total"] == 1

    # 7. Revoked user can no longer access /platform/admins (403)
    _login(client, "ops2@klasra.com", "SecondAdminPassword123!")
    assert client.get("/api/v1/platform/admins").status_code == 403

    with session_local() as db:
        actions = set(db.scalars(select(AuditEvent.action)).all())
    assert {
        "platform_admin_invitation.created",
        "platform_admin.granted",
        "platform_admin.revoked",
    } <= actions


def test_branded_html_email_template_and_safe_delete_school_member(
    env: tuple[TestClient, sessionmaker[Session], InMemoryEmailProvider],
) -> None:
    from app.services.email import render_branded_email_html

    rendered = render_branded_email_html(
        "Welcome to Royal College",
        '<p>Hello Student 1,</p><p><a href="http://localhost:3000/reset-password?token=abc">Set your password</a></p>',
    )
    assert "<!DOCTYPE html>" in rendered
    assert "Klasra" in rendered
    assert "background-color: #10B981" in rendered
    assert "http://localhost:3000/reset-password?token=abc" in rendered

    client, _session_local, _email_provider = env
    p_csrf = _login(client, "admin@klasra.com", "PlatformSecret123!")
    school_id = client.post(
        "/api/v1/schools",
        headers={"X-CSRF-Token": p_csrf},
        json={
            "name": "Royal College",
            "slug": "royal-college",
            "initial_admin": {
                "email": "principal@royal.edu",
                "full_name": "Principal",
                "password": "SchoolAdminPass123!",
            },
        },
    ).json()["school"]["id"]

    s_csrf = _login(client, "principal@royal.edu", "SchoolAdminPass123!")
    created = client.post(
        f"/api/v1/schools/{school_id}/users",
        headers={"X-CSRF-Token": s_csrf},
        json={
            "email": "temp.student@royal.edu",
            "full_name": "Temp Student",
            "password": "StudentPassword123!",
            "role": "student",
        },
    ).json()
    membership_id = created["membership_id"]

    # Active user cannot be deleted before suspending (409 MUST_SUSPEND_FIRST)
    del_active = client.delete(
        f"/api/v1/schools/{school_id}/memberships/{membership_id}",
        headers={"X-CSRF-Token": s_csrf},
    )
    assert del_active.status_code == 409
    assert del_active.json()["error"]["code"] == "MUST_SUSPEND_FIRST"

    # Suspend user, then safe-delete succeeds (204)
    rev = client.patch(
        f"/api/v1/schools/{school_id}/memberships/{membership_id}",
        headers={"X-CSRF-Token": s_csrf},
        json={"status": "revoked"},
    )
    assert rev.status_code == 200
    del_revoked = client.delete(
        f"/api/v1/schools/{school_id}/memberships/{membership_id}",
        headers={"X-CSRF-Token": s_csrf},
    )
    assert del_revoked.status_code == 204, del_revoked.text

    # Email can now be cleanly reused since orphan user was cleaned up
    recreate = client.post(
        f"/api/v1/schools/{school_id}/users",
        headers={"X-CSRF-Token": s_csrf},
        json={
            "email": "temp.student@royal.edu",
            "full_name": "Temp Student Re-Added",
            "password": "StudentPassword123!",
            "role": "student",
        },
    )
    assert recreate.status_code == 201
