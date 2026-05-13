"""Маршруты музыкального раздела: загрузка, стрим и лайки."""

from pathlib import Path
import uuid

from flask import Blueprint, abort, current_app, flash, jsonify, redirect, render_template, request, send_from_directory, url_for
from flask_login import current_user, login_required
from werkzeug.utils import secure_filename

from app import db
from app.forms import GENRE_GROUPS, TrackEditForm, TrackUploadForm
from app.models import Like, Playlist, PlaylistItem, Track

music_bp = Blueprint("music", __name__)


def _save_file(file_obj, folder: str) -> str:
    """Сохраняет файл в подпапке uploads и возвращает относительный путь."""
    upload_root = Path(current_app.config["UPLOAD_FOLDER"])
    target_dir = upload_root / folder
    target_dir.mkdir(parents=True, exist_ok=True)

    ext = Path(file_obj.filename).suffix.lower()
    unique_name = secure_filename(f"{uuid.uuid4().hex}{ext}")
    target_path = target_dir / unique_name
    file_obj.save(target_path)
    return f"{folder}/{unique_name}"


def _extract_name(stored_name: str) -> str:
    """Выделяет имя файла без префикса папки."""
    return stored_name.split("/", 1)[1] if "/" in stored_name else stored_name


def _track_player_payload(track: Track) -> dict:
    """Данные трека для глобального плеера и JSON API."""
    audio_name = _extract_name(track.filename)
    cover_name = _extract_name(track.cover_filename) if track.cover_filename else None
    cover_url = (
        url_for("music.stream_cover", filename=cover_name)
        if cover_name
        else "https://placehold.co/64x64/181818/ffffff?text=%E2%99%AB"
    )
    return {
        "id": track.id,
        "title": track.title,
        "artist": track.artist,
        "stream_url": url_for("music.stream_audio", filename=audio_name),
        "cover_url": cover_url,
        "track_url": url_for("main.track_page", track_id=track.id),
    }


def _assert_playlist_owner(playlist: Playlist) -> None:
    if not current_user.is_authenticated or playlist.owner_id != current_user.id:
        abort(403)


def _assert_admin() -> None:
    """Проверяет, что текущий пользователь имеет права администратора."""
    if not current_user.is_authenticated or not current_user.is_admin:
        abort(403)

ALLOWED_AUDIO_EXTENSIONS = {".mp3", ".wav", ".flac", ".ogg", ".m4a"}
ALLOWED_COVER_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}


@music_bp.route("/upload", methods=["GET", "POST"])
@login_required
def upload_track():
    """Форма загрузки mp3-файла и создания записи трека."""
    _assert_admin()
    form = TrackUploadForm()

    if form.validate_on_submit():
        try:
            original_filename = Path(form.audio_file.data.filename).name
            audio_ext = Path(original_filename).suffix.lower()
            if audio_ext not in ALLOWED_AUDIO_EXTENSIONS:
                flash("В поле музыки разрешены только аудио форматы: .mp3, .wav, .flac, .ogg, .m4a.", "danger")
                return render_template("upload.html", form=form, genre_groups=GENRE_GROUPS)

            cover_name_original = Path(form.cover_file.data.filename).name if form.cover_file.data and form.cover_file.data.filename else None
            if cover_name_original:
                cover_ext = Path(cover_name_original).suffix.lower()
                if cover_ext not in ALLOWED_COVER_EXTENSIONS:
                    flash("В поле обложки разрешены только изображения: .jpg, .jpeg, .png, .webp, .gif.", "danger")
                    return render_template("upload.html", form=form, genre_groups=GENRE_GROUPS)

            selected_genres = [genre for genre in form.genres.data if genre]
            custom_genre = form.genre_custom.data.strip() if form.genre_custom.data else ""
            if "other" in selected_genres and not custom_genre:
                flash("Если выбран Custom / Other, укажите свой жанр вручную.", "warning")
                return render_template("upload.html", form=form, genre_groups=GENRE_GROUPS)
            selected_genres = [genre for genre in selected_genres if genre != "other"]
            if custom_genre:
                selected_genres.append(custom_genre)
            if not selected_genres:
                flash("Выберите хотя бы один жанр или заполните Custom жанр.", "warning")
                return render_template("upload.html", form=form, genre_groups=GENRE_GROUPS)

            genre_value = ", ".join(dict.fromkeys(selected_genres))

            audio_name = _save_file(form.audio_file.data, "audio")
            cover_name = _save_file(form.cover_file.data, "covers") if form.cover_file.data and form.cover_file.data.filename else None

            track = Track(
                title=form.title.data.strip(),
                artist=form.artist.data.strip(),
                album=form.album.data.strip() if form.album.data else None,
                genre=genre_value,
                release_year=form.release_year.data,
                filename=audio_name,
                original_filename=original_filename,
                cover_filename=cover_name,
                owner_id=current_user.id,
            )
            db.session.add(track)
            db.session.commit()

            current_app.logger.info("Трек %s загружен пользователем %s", track.title, current_user.email)
            flash("Трек загружен.", "success")
            return redirect(url_for("main.index"))
        except Exception as exc:
            db.session.rollback()
            current_app.logger.exception("Ошибка загрузки трека: %s", exc)
            flash("Не удалось загрузить трек.", "danger")

    return render_template("upload.html", form=form, genre_groups=GENRE_GROUPS)


@music_bp.route("/stream/<path:filename>")
def stream_audio(filename: str):
    """Отдает аудиофайл для HTML5 плеера."""
    try:
        return send_from_directory(Path(current_app.config["UPLOAD_FOLDER"]) / "audio", filename)
    except Exception as exc:
        current_app.logger.exception("Ошибка стриминга файла %s: %s", filename, exc)
        abort(404)


@music_bp.route("/download/<int:track_id>")
@login_required
def download_audio(track_id: int):
    """Отдает mp3 в виде скачиваемого файла через защищенный маршрут."""
    track = Track.query.get_or_404(track_id)
    filename = _extract_name(track.filename)
    download_name = track.original_filename or filename
    return send_from_directory(
        Path(current_app.config["UPLOAD_FOLDER"]) / "audio",
        filename,
        as_attachment=True,
        download_name=download_name,
    )


@music_bp.route("/cover/<path:filename>")
def stream_cover(filename: str):
    """Отдает обложку трека."""
    try:
        return send_from_directory(Path(current_app.config["UPLOAD_FOLDER"]) / "covers", filename)
    except Exception as exc:
        current_app.logger.exception("Ошибка выдачи обложки %s: %s", filename, exc)
        abort(404)


@music_bp.route("/like/<int:track_id>", methods=["POST"])
@login_required
def toggle_like(track_id: int):
    """Ставит или снимает лайк у трека."""
    try:
        track = Track.query.get_or_404(track_id)
        current_like = Like.query.filter_by(user_id=current_user.id, track_id=track.id).first()

        if current_like:
            db.session.delete(current_like)
            liked = False
        else:
            db.session.add(Like(user_id=current_user.id, track_id=track.id))
            liked = True

        db.session.commit()
        return jsonify({"liked": liked, "likes_count": track.likes_count})
    except Exception as exc:
        db.session.rollback()
        current_app.logger.exception("Ошибка лайка трека %s: %s", track_id, exc)
        return jsonify({"error": "Не удалось обновить лайк"}), 500


@music_bp.route("/listen/<int:track_id>", methods=["POST"])
def register_listen(track_id: int):
    """Увеличивает счетчик прослушиваний трека."""
    try:
        track = Track.query.get_or_404(track_id)
        track.listens += 1
        db.session.commit()
        return jsonify({"listens": track.listens})
    except Exception as exc:
        db.session.rollback()
        current_app.logger.exception("Ошибка учета прослушивания трека %s: %s", track_id, exc)
        return jsonify({"error": "Не удалось обновить прослушивания"}), 500


@music_bp.route("/random", methods=["GET"])
def random_track():
    """Возвращает случайный трек для блока 'Моя волна'."""
    try:
        track = Track.query.order_by(db.func.random()).first()
        if not track:
            return jsonify({"error": "Треки пока не загружены"}), 404

        return jsonify(_track_player_payload(track))
    except Exception as exc:
        current_app.logger.exception("Ошибка выбора случайного трека: %s", exc)
        return jsonify({"error": "Не удалось получить случайный трек"}), 500


@music_bp.route("/delete/<int:track_id>", methods=["POST"])
@login_required
def delete_track(track_id: int):
    """Удаляет трек владельца и связанные файлы."""
    try:
        track = Track.query.get_or_404(track_id)
        if track.owner_id != current_user.id:
            abort(403)

        upload_root = Path(current_app.config["UPLOAD_FOLDER"])
        audio_path = upload_root / track.filename
        cover_path = upload_root / track.cover_filename if track.cover_filename else None

        db.session.delete(track)
        db.session.commit()

        audio_path.unlink(missing_ok=True)
        if cover_path:
            cover_path.unlink(missing_ok=True)

        flash("Трек удален.", "info")
    except Exception as exc:
        db.session.rollback()
        current_app.logger.exception("Ошибка удаления трека %s: %s", track_id, exc)
        flash("Не удалось удалить трек.", "danger")

    return redirect(url_for("main.profile"))


@music_bp.route("/admin/tracks", methods=["GET"])
@login_required
def admin_tracks():
    """Админ-панель управления треками: список и форма редактирования."""
    _assert_admin()
    tracks = Track.query.order_by(Track.created_at.desc()).all()

    selected_track = None
    form = TrackEditForm(prefix="edit")
    selected_track_id = request.args.get("edit")
    if selected_track_id and selected_track_id.isdigit():
        selected_track = Track.query.get(int(selected_track_id))
        if selected_track:
            form = TrackEditForm(obj=selected_track, prefix="edit")

    return render_template("admin_tracks.html", tracks=tracks, selected_track=selected_track, form=form)


@music_bp.route("/admin/tracks/<int:track_id>/edit", methods=["POST"])
@login_required
def admin_edit_track(track_id: int):
    """Обновляет метаданные трека из админ-панели."""
    _assert_admin()
    track = Track.query.get_or_404(track_id)
    form = TrackEditForm(prefix="edit")
    if not form.validate_on_submit():
        flash("Проверьте данные формы редактирования.", "danger")
        return redirect(url_for("music.admin_tracks", edit=track_id))

    try:
        track.title = form.title.data.strip()
        track.artist = form.artist.data.strip()
        track.album = form.album.data.strip() if form.album.data else None
        track.genre = form.genre.data.strip() if form.genre.data else None
        track.release_year = form.release_year.data
        db.session.commit()
        flash("Трек обновлен.", "success")
    except Exception as exc:
        db.session.rollback()
        current_app.logger.exception("Ошибка редактирования трека %s: %s", track_id, exc)
        flash("Не удалось обновить трек.", "danger")

    return redirect(url_for("music.admin_tracks", edit=track_id))


@music_bp.route("/admin/tracks/<int:track_id>/delete", methods=["POST"])
@login_required
def admin_delete_track(track_id: int):
    """Удаляет трек и файлы из админ-панели."""
    _assert_admin()
    try:
        track = Track.query.get_or_404(track_id)
        upload_root = Path(current_app.config["UPLOAD_FOLDER"])
        audio_path = upload_root / track.filename
        cover_path = upload_root / track.cover_filename if track.cover_filename else None

        db.session.delete(track)
        db.session.commit()
        audio_path.unlink(missing_ok=True)
        if cover_path:
            cover_path.unlink(missing_ok=True)
        flash("Трек удален администратором.", "info")
    except Exception as exc:
        db.session.rollback()
        current_app.logger.exception("Ошибка админ-удаления трека %s: %s", track_id, exc)
        flash("Не удалось удалить трек.", "danger")

    return redirect(url_for("music.admin_tracks"))


@music_bp.route("/api/playlists", methods=["GET"])
@login_required
def api_playlists_list():
    """Список плейлистов текущего пользователя."""
    playlists = Playlist.query.filter_by(owner_id=current_user.id).order_by(Playlist.updated_at.desc()).all()
    return jsonify(
        [
            {
                "id": p.id,
                "name": p.name,
                "track_count": p.track_count(),
            }
            for p in playlists
        ]
    )


@music_bp.route("/api/playlists", methods=["POST"])
@login_required
def api_playlist_create():
    """Создать плейлист."""
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Укажите название плейлиста"}), 400
    if len(name) > 140:
        return jsonify({"error": "Слишком длинное название"}), 400
    try:
        playlist = Playlist(name=name, owner_id=current_user.id)
        db.session.add(playlist)
        db.session.commit()
        return jsonify({"id": playlist.id, "name": playlist.name, "track_count": 0})
    except Exception as exc:
        db.session.rollback()
        current_app.logger.exception("Ошибка создания плейлиста: %s", exc)
        return jsonify({"error": "Не удалось создать плейлист"}), 500


@music_bp.route("/api/playlists/<int:playlist_id>/tracks", methods=["POST"])
@login_required
def api_playlist_add_track(playlist_id: int):
    """Добавить трек в плейлист."""
    playlist = Playlist.query.get_or_404(playlist_id)
    _assert_playlist_owner(playlist)
    data = request.get_json(silent=True) or {}
    raw_id = data.get("track_id")
    try:
        track_id = int(raw_id)
    except (TypeError, ValueError):
        return jsonify({"error": "Некорректный track_id"}), 400
    track = Track.query.get_or_404(track_id)
    existing = PlaylistItem.query.filter_by(playlist_id=playlist.id, track_id=track.id).first()
    if existing:
        return jsonify({"ok": True, "already": True, "track_count": playlist.track_count()})
    try:
        max_pos = (
            db.session.query(db.func.coalesce(db.func.max(PlaylistItem.position), -1))
            .filter(PlaylistItem.playlist_id == playlist.id)
            .scalar()
        )
        next_pos = int(max_pos) + 1
        db.session.add(PlaylistItem(playlist_id=playlist.id, track_id=track.id, position=next_pos))
        if not playlist.cover_filename and track.cover_filename:
            playlist.cover_filename = track.cover_filename
        db.session.commit()
        return jsonify({"ok": True, "already": False, "track_count": playlist.track_count()})
    except Exception as exc:
        db.session.rollback()
        current_app.logger.exception("Ошибка добавления трека в плейлист: %s", exc)
        return jsonify({"error": "Не удалось добавить трек"}), 500


@music_bp.route("/api/playlists/<int:playlist_id>/tracks/<int:track_id>", methods=["DELETE"])
@login_required
def api_playlist_remove_track(playlist_id: int, track_id: int):
    """Убрать трек из плейлиста."""
    playlist = Playlist.query.get_or_404(playlist_id)
    _assert_playlist_owner(playlist)
    item = PlaylistItem.query.filter_by(playlist_id=playlist.id, track_id=track_id).first_or_404()
    try:
        db.session.delete(item)
        db.session.commit()
        return jsonify({"ok": True, "track_count": playlist.track_count()})
    except Exception as exc:
        db.session.rollback()
        current_app.logger.exception("Ошибка удаления трека из плейлиста: %s", exc)
        return jsonify({"error": "Не удалось удалить трек из плейлиста"}), 500


@music_bp.route("/api/playlists/<int:playlist_id>/queue", methods=["GET"])
@login_required
def api_playlist_queue(playlist_id: int):
    """Треки плейлиста в порядке воспроизведения — для очереди плеера."""
    playlist = Playlist.query.get_or_404(playlist_id)
    _assert_playlist_owner(playlist)
    rows = playlist.ordered_track_rows()
    tracks = [_track_player_payload(row.track) for row in rows]
    return jsonify({"tracks": tracks})
