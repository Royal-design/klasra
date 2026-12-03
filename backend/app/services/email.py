import html
import logging
import re
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage as MimeEmailMessage
from email.utils import parseaddr
from typing import Protocol

import httpx

from app.core.config import Settings

logger = logging.getLogger(__name__)

_CTA_PARAGRAPH_RE = re.compile(
    r'<p>\s*<a\s+href="([^"]+)">([^<]+)</a>\s*</p>',
    re.IGNORECASE,
)


def render_branded_email_html(subject: str, body_html: str) -> str:
    """Wrap email HTML fragments in Klasra's branded responsive transactional layout."""
    stripped = body_html.strip()
    if stripped.lower().startswith("<!doctype html") or stripped.lower().startswith("<html"):
        return body_html

    fallback_links: list[str] = []

    def _style_cta(match: re.Match[str]) -> str:
        href = match.group(1)
        label = match.group(2)
        fallback_links.append(href)
        return (
            '<table role="presentation" cellspacing="0" cellpadding="0" border="0" '
            'style="margin: 24px 0 20px 0;"><tr><td style="border-radius: 10px; '
            'background-color: #10B981;">'
            f'<a href="{href}" target="_blank" rel="noopener noreferrer" '
            'style="display: inline-block; padding: 13px 24px; font-family: -apple-system, '
            'BlinkMacSystemFont, \'Segoe UI\', Roboto, Helvetica, Arial, sans-serif; '
            'font-size: 14px; font-weight: 700; color: #052E24; text-decoration: none; '
            f'border-radius: 10px;">{label}</a>'
            "</td></tr></table>"
        )

    styled_body = _CTA_PARAGRAPH_RE.sub(_style_cta, stripped)
    styled_body = re.sub(
        r"<p>",
        '<p style="margin: 0 0 14px 0; font-size: 15px; line-height: 1.65; color: #334155;">',
        styled_body,
        flags=re.IGNORECASE,
    )

    fallback_block = ""
    if fallback_links:
        link_url = html.escape(fallback_links[0], quote=True)
        fallback_block = (
            '<div style="margin-top: 20px; padding: 14px 16px; background-color: #F8FAFC; '
            'border: 1px solid #E2E8F0; border-radius: 10px;">'
            '<p style="margin: 0 0 6px 0; font-size: 12px; font-weight: 600; color: #64748B;">'
            "Button not working? Copy and paste this link into your browser:</p>"
            f'<p style="margin: 0; font-size: 12px; line-height: 1.5; word-break: break-all; '
            f'font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #0F172A;">'
            f'<a href="{link_url}" style="color: #0D9488; text-decoration: underline;">{link_url}</a></p>'
            "</div>"
        )

    safe_subject = html.escape(subject)
    return (
        "<!DOCTYPE html>"
        '<html lang="en"><head><meta charset="UTF-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1.0">'
        f"<title>{safe_subject}</title></head>"
        '<body style="margin: 0; padding: 0; background-color: #F1F5F9; '
        "font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;\">"
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" '
        'style="background-color: #F1F5F9; padding: 36px 16px;">'
        '<tr><td align="center">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" '
        'style="max-width: 560px; background-color: #FFFFFF; border: 1px solid #E2E8F0; '
        'border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06);">'
        # Brand Header
        '<tr><td style="background-color: #0B1120; padding: 22px 32px;">'
        '<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>'
        '<td style="width: 34px; height: 34px; background-color: #10B981; border-radius: 9px; '
        'text-align: center; vertical-align: middle; font-size: 17px; font-weight: 800; '
        'color: #052E24;">K</td>'
        '<td style="padding-left: 12px;">'
        '<div style="font-size: 16px; font-weight: 800; color: #F8FAFC; letter-spacing: -0.02em;">Klasra</div>'
        '<div style="font-size: 11px; color: #94A3B8; letter-spacing: 0.03em;">SCHOOL LEARNING PLATFORM</div>'
        "</td></tr></table>"
        "</td></tr>"
        # Body Content
        '<tr><td style="padding: 32px 32px 26px 32px;">'
        f'<h1 style="margin: 0 0 18px 0; font-size: 20px; font-weight: 700; line-height: 1.3; '
        f'color: #0F172A; letter-spacing: -0.01em;">{safe_subject}</h1>'
        f"{styled_body}"
        f"{fallback_block}"
        "</td></tr>"
        # Footer
        '<tr><td style="padding: 18px 32px; background-color: #F8FAFC; border-top: 1px solid #E2E8F0;">'
        '<p style="margin: 0; font-size: 12px; line-height: 1.5; color: #64748B;">'
        "Sent securely by <strong style=\"color: #0F172A;\">Klasra</strong>. "
        "If you did not expect this message, you can safely ignore it.</p>"
        "</td></tr>"
        "</table>"
        "</td></tr></table>"
        "</body></html>"
    )


@dataclass(frozen=True)
class EmailMessage:
    to: str
    subject: str
    html: str
    text: str


class EmailProvider(Protocol):
    def send_email(self, message: EmailMessage) -> None: ...


class ConsoleEmailProvider:
    """Safe local development provider — logs metadata only (never raw tokens/body)."""

    def send_email(self, message: EmailMessage) -> None:
        logger.info(
            "ConsoleEmailProvider: queued email subject=%r recipient_domain=%s",
            message.subject,
            message.to.split("@")[-1] if "@" in message.to else "unknown",
        )


class InMemoryEmailProvider:
    """Test double capturing sent emails without network calls."""

    def __init__(self) -> None:
        self.sent: list[EmailMessage] = []

    def send_email(self, message: EmailMessage) -> None:
        self.sent.append(message)


class ResendEmailProvider:
    """Transactional email delivery via Resend HTTPS API."""

    RESEND_API_URL = "https://api.resend.com/emails"

    def __init__(self, *, api_key: str, email_from: str, timeout_seconds: float = 10.0) -> None:
        self._api_key = api_key
        self._email_from = email_from
        self._timeout = timeout_seconds

    def send_email(self, message: EmailMessage) -> None:
        branded_html = render_branded_email_html(message.subject, message.html)
        response = httpx.post(
            self.RESEND_API_URL,
            headers={
                "Authorization": f"Bearer {self._api_key}",
                "Content-Type": "application/json",
            },
            json={
                "from": self._email_from,
                "to": [message.to],
                "subject": message.subject,
                "html": branded_html,
                "text": message.text,
            },
            timeout=self._timeout,
        )
        if response.status_code >= 400:
            logger.error(
                "Resend delivery failed with status=%s", response.status_code
            )
            raise RuntimeError(f"Resend API error (status={response.status_code})")


class SmtpEmailProvider:
    """SMTP email delivery (works with local Mailpit, Mailtrap, Brevo SMTP, Gmail SMTP)."""

    def __init__(
        self,
        *,
        host: str,
        port: int,
        email_from: str,
        username: str | None = None,
        password: str | None = None,
        use_tls: bool = False,
        timeout_seconds: float = 10.0,
    ) -> None:
        self._host = host
        self._port = port
        self._email_from = email_from
        self._username = username
        self._password = password
        self._use_tls = use_tls
        self._timeout = timeout_seconds

    def send_email(self, message: EmailMessage) -> None:
        mime = MimeEmailMessage()
        mime["From"] = self._email_from
        mime["To"] = message.to
        mime["Subject"] = message.subject
        mime.set_content(message.text)
        mime.add_alternative(
            render_branded_email_html(message.subject, message.html), subtype="html"
        )

        with smtplib.SMTP(self._host, self._port, timeout=self._timeout) as client:
            if self._use_tls:
                client.starttls()
            if self._username and self._password:
                client.login(self._username, self._password)
            client.send_message(mime)


class BrevoEmailProvider:
    """Transactional email delivery via Brevo HTTPS API (works on Render Free tier)."""

    BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"

    def __init__(
        self, *, api_key: str, email_from: str, timeout_seconds: float = 10.0
    ) -> None:
        self._api_key = api_key
        sender_name, sender_email = parseaddr(email_from.strip())
        self._sender_email = sender_email or email_from.strip()
        self._sender_name = sender_name or "Klasra"
        self._timeout = timeout_seconds

    def send_email(self, message: EmailMessage) -> None:
        branded_html = render_branded_email_html(message.subject, message.html)
        response = httpx.post(
            self.BREVO_API_URL,
            headers={
                "api-key": self._api_key,
                "accept": "application/json",
                "content-type": "application/json",
            },
            json={
                "sender": {
                    "name": self._sender_name,
                    "email": self._sender_email,
                },
                "to": [{"email": message.to}],
                "subject": message.subject,
                "htmlContent": branded_html,
                "textContent": message.text,
            },
            timeout=self._timeout,
        )
        if response.status_code >= 400:
            logger.error(
                "Brevo delivery failed with status=%s body=%s",
                response.status_code,
                response.text[:300],
            )
            raise RuntimeError(f"Brevo API error (status={response.status_code})")


def build_email_provider(settings: Settings) -> EmailProvider:
    if settings.email_provider == "brevo":
        assert settings.brevo_api_key and settings.email_from
        return BrevoEmailProvider(
            api_key=settings.brevo_api_key,
            email_from=settings.email_from,
        )
    if settings.email_provider == "resend":
        assert settings.resend_api_key and settings.email_from
        return ResendEmailProvider(
            api_key=settings.resend_api_key,
            email_from=settings.email_from,
        )
    if settings.email_provider == "smtp":
        assert settings.smtp_host and settings.email_from
        return SmtpEmailProvider(
            host=settings.smtp_host,
            port=settings.smtp_port,
            email_from=settings.email_from,
            username=settings.smtp_username,
            password=settings.smtp_password,
            use_tls=settings.smtp_use_tls,
        )
    return ConsoleEmailProvider()
