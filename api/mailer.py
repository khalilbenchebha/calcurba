"""Minimal SMTP sender for password resets and e-mail verification.

The app is self-hosted: e-mail is optional. When ``CALC_SMTP_HOST`` or
``CALC_SMTP_FROM`` is empty, callers must fall back to manual assistance
(admin-generated reset link) instead of pretending a message was sent.
"""

from __future__ import annotations

import smtplib
from email.message import EmailMessage

from api.settings import Settings


class MailerError(RuntimeError):
    """Raised when SMTP delivery fails."""


def send_email(settings: Settings, to: str, subject: str, body: str) -> None:
    message = EmailMessage()
    message["From"] = settings.smtp_from
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            if settings.smtp_starttls:
                smtp.starttls()
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:  # pragma: no cover - network
        raise MailerError(f"Envoi SMTP impossible : {exc}") from exc
