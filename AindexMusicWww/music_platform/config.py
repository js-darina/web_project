"""Конфигурация Flask-приложения."""

import os
from pathlib import Path
from datetime import timedelta

BASE_DIR = Path(__file__).resolve().parent

class Config:
    """Базовые настройки приложения."""

    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-key-change-in-production")
    SQLALCHEMY_DATABASE_URI = os.environ.get("DATABASE_URL", f"sqlite:///{BASE_DIR / 'music.db'}")
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    # Лимит тела запроса (аудио + обложка в одной форме). None = Flask/Werkzeug не проверяет размер.
    # Для лимита в МБ задайте переменную окружения MAX_UPLOAD_MB (целое число).
    _upload_mb_raw = os.environ.get("MAX_UPLOAD_MB")
    if _upload_mb_raw is not None and str(_upload_mb_raw).strip() != "":
        MAX_CONTENT_LENGTH = int(_upload_mb_raw) * 1024 * 1024
    else:
        MAX_CONTENT_LENGTH = None
    UPLOAD_FOLDER = str(BASE_DIR / "app" / "static" / "uploads")
    LOG_LEVEL = os.environ.get("LOG_LEVEL", "INFO")
    PERMANENT_SESSION_LIFETIME = timedelta(days=30)
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_HTTPONLY = True
    ADMIN_EMAILS = {
        email.strip().lower()
        for email in os.environ.get("ADMIN_EMAILS", "").split(",")
        if email.strip()
    }

    # Флаг автосоздания таблиц при запуске приложения.
    # Для боевого сервера обычно лучше использовать только миграции.
    AUTO_CREATE_DB = os.environ.get("AUTO_CREATE_DB", "true").lower() == "true"
