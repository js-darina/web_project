"""Инициализация Flask-приложения и расширений."""

import logging
from pathlib import Path

from flask import Flask, current_app, render_template
from werkzeug.exceptions import RequestEntityTooLarge
from flask_login import LoginManager
from flask_migrate import Migrate
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import inspect, text

from config import Config

db = SQLAlchemy()
migrate = Migrate()
login_manager = LoginManager()
login_manager.login_view = "auth.login"
login_manager.login_message = "Сначала войдите в аккаунт, чтобы получить доступ."


def configure_logging(app: Flask) -> None:
    """Настраивает единый формат логов."""
    level_name = app.config.get("LOG_LEVEL", "INFO").upper()
    logging.basicConfig(
        level=getattr(logging, level_name, logging.INFO),
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )


def ensure_upload_folder(app: Flask) -> None:
    """Гарантирует, что папка загрузок существует."""
    Path(app.config["UPLOAD_FOLDER"]).mkdir(parents=True, exist_ok=True)


def register_blueprints(app: Flask) -> None:
    """Регистрирует все blueprint-модули приложения."""
    from app.routes.auth import auth_bp
    from app.routes.main import main_bp
    from app.routes.music import music_bp

    app.register_blueprint(main_bp)
    app.register_blueprint(auth_bp, url_prefix="/auth")
    app.register_blueprint(music_bp, url_prefix="/music")


def create_database_tables(app: Flask) -> None:
    """Автоматически создает таблицы БД при старте приложения.

    Важно: этот подход удобен на ранних этапах разработки и для демо.
    В production-проектах обычно применяют миграции как основной механизм.
    """
    if not app.config.get("AUTO_CREATE_DB", True):
        app.logger.info("AUTO_CREATE_DB отключен, авто-создание таблиц пропущено.")
        return

    with app.app_context():
        db.create_all()
        _ensure_sqlite_schema_updates(app)
        app.logger.info("Проверка/создание таблиц через db.create_all() завершена.")


def _ensure_sqlite_schema_updates(app: Flask) -> None:
    """Добавляет новые колонки в SQLite без ручной миграции.

    Нужен для локального демо-проекта, чтобы обновления моделей
    не требовали удаления существующей базы при каждом изменении.
    """
    engine = db.engine
    if engine.url.get_backend_name() != "sqlite":
        return

    inspector = inspect(engine)
    existing_columns = {column["name"] for column in inspector.get_columns("tracks")}
    user_columns = {column["name"] for column in inspector.get_columns("users")}

    statements = []
    if "release_year" not in existing_columns:
        statements.append("ALTER TABLE tracks ADD COLUMN release_year INTEGER")
    if "original_filename" not in existing_columns:
        statements.append("ALTER TABLE tracks ADD COLUMN original_filename VARCHAR(255)")
    if "is_admin" not in user_columns:
        statements.append("ALTER TABLE users ADD COLUMN is_admin BOOLEAN NOT NULL DEFAULT 0")

    playlist_columns = set()
    if "playlists" in inspector.get_table_names():
        playlist_columns = {column["name"] for column in inspector.get_columns("playlists")}
        if "cover_filename" not in playlist_columns:
            statements.append("ALTER TABLE playlists ADD COLUMN cover_filename VARCHAR(255)")

    if not statements:
        return

    with engine.begin() as connection:
        for statement in statements:
            connection.execute(text(statement))
    app.logger.info("SQLite схема автоматически обновлена: %s", ", ".join(statements))


def register_error_handlers(app: Flask) -> None:
    """Страницы ошибок в стиле приложения (вместо «голого» ответа Werkzeug)."""

    @app.errorhandler(413)
    @app.errorhandler(RequestEntityTooLarge)
    def handle_request_too_large(_error):
        limit = app.config.get("MAX_CONTENT_LENGTH") or 0
        max_mb = round(limit / (1024 * 1024), 1) if limit else None
        return render_template("errors/413.html", max_upload_mb=max_mb), 413


def create_app(config_class: type[Config] = Config) -> Flask:
    """Фабрика Flask-приложения."""
    app = Flask(__name__)
    app.config.from_object(config_class)

    configure_logging(app)

    @app.context_processor
    def inject_upload_limit():
        limit = current_app.config.get("MAX_CONTENT_LENGTH")
        return {"max_upload_mb": round(limit / (1024 * 1024), 1) if limit else None}

    register_error_handlers(app)

    try:
        db.init_app(app)
        migrate.init_app(app, db)
        login_manager.init_app(app)
        ensure_upload_folder(app)
        register_blueprints(app)
        create_database_tables(app)
        app.logger.info("Приложение успешно инициализировано")
    except Exception as exc:
        app.logger.exception("Ошибка инициализации: %s", exc)
        raise

    return app
