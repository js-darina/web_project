"""Модели базы данных музыкальной платформы."""

from __future__ import annotations

from datetime import datetime

from flask_login import UserMixin
from werkzeug.security import check_password_hash, generate_password_hash

from app import db, login_manager


class TimestampMixin:
    """Добавляет поля времени создания и изменения записи."""

    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class Like(db.Model, TimestampMixin):
    """Лайк пользователя у конкретного трека."""

    __tablename__ = "likes"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    track_id = db.Column(db.Integer, db.ForeignKey("tracks.id"), nullable=False)

    __table_args__ = (db.UniqueConstraint("user_id", "track_id", name="uq_like_user_track"),)


class User(UserMixin, db.Model, TimestampMixin):
    """Пользователь музыкальной платформы."""

    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(64), unique=True, nullable=False, index=True)
    email = db.Column(db.String(120), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(256), nullable=False)
    bio = db.Column(db.Text, nullable=True)
    is_admin = db.Column(db.Boolean, nullable=False, default=False)

    tracks = db.relationship("Track", backref="author", lazy="dynamic", cascade="all, delete-orphan")
    playlists = db.relationship("Playlist", backref="owner", lazy="dynamic", cascade="all, delete-orphan")
    likes = db.relationship("Like", backref="user", lazy="dynamic", cascade="all, delete-orphan")

    def set_password(self, password: str) -> None:
        self.password_hash = generate_password_hash(password)

    def check_password(self, password: str) -> bool:
        return check_password_hash(self.password_hash, password)

    def liked_track_ids(self) -> set[int]:
        return {entry.track_id for entry in self.likes.all()}


class Track(db.Model, TimestampMixin):
    """Музыкальный трек, загруженный на платформу."""

    __tablename__ = "tracks"

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(140), nullable=False, index=True)
    artist = db.Column(db.String(140), nullable=False, index=True)
    album = db.Column(db.String(140), nullable=True)
    genre = db.Column(db.String(100), nullable=True)
    release_year = db.Column(db.Integer, nullable=True, index=True)
    filename = db.Column(db.String(255), nullable=False, unique=True)
    original_filename = db.Column(db.String(255), nullable=True)
    cover_filename = db.Column(db.String(255), nullable=True)
    duration = db.Column(db.Integer, nullable=True)
    listens = db.Column(db.Integer, default=0, nullable=False)
    owner_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)

    likes = db.relationship("Like", backref="track", lazy="dynamic", cascade="all, delete-orphan")
    playlist_items = db.relationship("PlaylistItem", back_populates="track", lazy="dynamic", passive_deletes=True)

    @property
    def likes_count(self) -> int:
        return self.likes.count()


class PlaylistItem(db.Model, TimestampMixin):
    """Связь плейлист ↔ трек с сохранением порядка."""

    __tablename__ = "playlist_items"

    id = db.Column(db.Integer, primary_key=True)
    playlist_id = db.Column(db.Integer, db.ForeignKey("playlists.id"), nullable=False, index=True)
    track_id = db.Column(db.Integer, db.ForeignKey("tracks.id", ondelete="CASCADE"), nullable=False, index=True)
    position = db.Column(db.Integer, nullable=False, default=0)

    playlist = db.relationship("Playlist", back_populates="items")
    track = db.relationship("Track", back_populates="playlist_items")

    __table_args__ = (db.UniqueConstraint("playlist_id", "track_id", name="uq_playlist_track_item"),)


class Playlist(db.Model, TimestampMixin):
    """Пользовательский плейлист."""

    __tablename__ = "playlists"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(140), nullable=False)
    description = db.Column(db.Text, nullable=True)
    cover_filename = db.Column(db.String(255), nullable=True)
    owner_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)

    items = db.relationship(
        "PlaylistItem",
        back_populates="playlist",
        lazy="dynamic",
        cascade="all, delete-orphan",
        order_by="PlaylistItem.position",
    )

    def ordered_track_rows(self) -> list[PlaylistItem]:
        """Элементы плейлиста в порядке воспроизведения."""
        return (
            PlaylistItem.query.filter_by(playlist_id=self.id)
            .order_by(PlaylistItem.position.asc(), PlaylistItem.id.asc())
            .all()
        )

    def track_count(self) -> int:
        return self.items.count()


@login_manager.user_loader
def load_user(user_id: str):
    """Загрузка пользователя для Flask-Login."""
    try:
        return User.query.get(int(user_id))
    except (TypeError, ValueError):
        return None
