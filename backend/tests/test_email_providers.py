"""Unit tests for transactional email providers (including Brevo HTTPS API)."""

import httpx
import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.services.email import BrevoEmailProvider, EmailMessage, build_email_provider


def test_settings_requires_brevo_api_key_and_email_from():
    with pytest.raises(ValidationError):
        Settings(
            database_url="postgresql+psycopg://u:p@127.0.0.1:5432/db",
            email_provider="brevo",
            email_from="Klasra <sender@gmail.com>",
        )

    settings = Settings(
        database_url="postgresql+psycopg://u:p@127.0.0.1:5432/db",
        email_provider="brevo",
        brevo_api_key="xkeysib-test-key",
        email_from="Klasra <sender@gmail.com>",
    )
    provider = build_email_provider(settings)
    assert isinstance(provider, BrevoEmailProvider)


def test_brevo_email_provider_sends_expected_payload(monkeypatch):
    captured: dict = {}

    def fake_post(url, *, headers, json, timeout):
        captured["url"] = url
        captured["headers"] = headers
        captured["json"] = json
        captured["timeout"] = timeout
        return httpx.Response(201, json={"messageId": "<abc@brevo>"})

    monkeypatch.setattr(httpx, "post", fake_post)

    provider = BrevoEmailProvider(
        api_key="xkeysib-secret",
        email_from="Klasra School <teacher@gmail.com>",
    )
    provider.send_email(
        EmailMessage(
            to="student@example.com",
            subject="Welcome to Klasra",
            html="<p>Hello!</p>",
            text="Hello!",
        )
    )

    assert captured["url"] == "https://api.brevo.com/v3/smtp/email"
    assert captured["headers"]["api-key"] == "xkeysib-secret"
    assert captured["json"]["sender"] == {
        "name": "Klasra School",
        "email": "teacher@gmail.com",
    }
    assert captured["json"]["to"] == [{"email": "student@example.com"}]
    assert captured["json"]["subject"] == "Welcome to Klasra"
    assert "Klasra" in captured["json"]["htmlContent"]
    assert captured["json"]["textContent"] == "Hello!"
