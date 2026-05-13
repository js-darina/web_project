"""Основные публичные маршруты приложения."""

from datetime import datetime

from flask import Blueprint, abort, current_app, flash, jsonify, redirect, render_template, request, url_for
from flask_login import current_user, login_required
from sqlalchemy import false

from app import db
from app.search_match import (
    fuzzy_track_ids_for_query,
    search_needle_variants,
    should_run_fuzzy_supplement,
    track_text_match_clauses,
)
from app.forms import GENRE_GROUPS, ProfileForm
from app.models import Playlist, Track

main_bp = Blueprint("main", __name__)


@main_bp.route("/")
def index():
    """Главная страница со списком треков и поиском."""
    query = request.args.get("q", "").strip()
    artist_filter = request.args.get("artist", "").strip()
    genre_filter = request.args.get("genre", "").strip()
    year_filter = request.args.get("year", "").strip()
    sort_by = request.args.get("sort", "new").strip()
    section = request.args.get("section", "all").strip()

    liked_ids: set = set()
    user_playlists: list = []

    try:
        track_query = Track.query

        if artist_filter:
            track_query = track_query.filter(Track.artist == artist_filter)
        if genre_filter:
            track_query = track_query.filter(Track.genre.ilike(f"%{genre_filter}%"))
        if year_filter and year_filter.isdigit():
            selected_year = int(year_filter)
            if 1900 <= selected_year <= 2100:
                track_query = track_query.filter(Track.release_year == selected_year)

        liked_ids = current_user.liked_track_ids() if current_user.is_authenticated else set()
        if section == "liked" and current_user.is_authenticated:
            if liked_ids:
                track_query = track_query.filter(Track.id.in_(liked_ids))
            else:
                track_query = track_query.filter(Track.id == -1)
        elif section == "top":
            track_query = track_query.filter(Track.listens > 0)

        if sort_by == "popular":
            track_query = track_query.order_by(Track.listens.desc(), Track.created_at.desc())
        elif sort_by == "likes":
            track_query = track_query.outerjoin(Track.likes).group_by(Track.id).order_by(db.func.count().desc(), Track.created_at.desc())
        elif sort_by == "title":
            track_query = track_query.order_by(Track.title.asc())
        else:
            sort_by = "new"
            track_query = track_query.order_by(Track.created_at.desc())

        tracks = track_query.all()
        available_artists = [row[0] for row in db.session.query(Track.artist).distinct().order_by(Track.artist.asc()).all() if row[0]]
        raw_genres = [row[0] for row in db.session.query(Track.genre).distinct().all() if row[0]]
        genre_pool = set()
        for genre_value in raw_genres:
            genre_pool.update(item.strip() for item in genre_value.split(",") if item.strip())
        predefined_genres = {genre for _, genres in GENRE_GROUPS for genre in genres}
        available_genres = sorted(genre_pool | predefined_genres)
        known_genres = set(predefined_genres)
        custom_genres = sorted(genre for genre in genre_pool if genre not in known_genres)
        available_genre_groups = []
        for group_name, group_genres in GENRE_GROUPS:
            present = [genre for genre in group_genres if genre in set(available_genres)]
            if present:
                available_genre_groups.append((group_name, present))
        if custom_genres:
            available_genre_groups.append(("CUSTOM / OTHER", custom_genres))
        current_year = datetime.now().year
        available_years = [
            row[0]
            for row in db.session.query(Track.release_year)
            .filter(Track.release_year.isnot(None))
            .filter(Track.release_year >= 1900, Track.release_year <= current_year)
            .distinct()
            .order_by(Track.release_year.desc())
            .all()
            if row[0]
        ]
        top_tracks = Track.query.order_by(Track.listens.desc(), Track.created_at.desc()).limit(5).all()
        recent_tracks = Track.query.order_by(Track.created_at.desc()).limit(5).all()
        total_tracks = Track.query.count()
        user_playlists.clear()
        if current_user.is_authenticated:
            user_playlists.extend(
                Playlist.query.filter_by(owner_id=current_user.id)
                .order_by(Playlist.updated_at.desc())
                .limit(24)
                .all()
            )
    except Exception as exc:
        current_app.logger.exception("Ошибка загрузки ленты: %s", exc)
        tracks = []
        available_artists = []
        available_genres = []
        available_genre_groups = []
        available_years = []
        top_tracks = []
        recent_tracks = []
        total_tracks = 0
        liked_ids = set()
        user_playlists.clear()
        flash("Не удалось загрузить список треков.", "danger")

    return render_template(
        "index.html",
        tracks=tracks,
        query=query,
        liked_ids=liked_ids,
        available_artists=available_artists,
        available_genres=available_genres,
        available_genre_groups=available_genre_groups,
        available_years=available_years,
        artist_filter=artist_filter,
        genre_filter=genre_filter,
        year_filter=year_filter,
        sort_by=sort_by,
        section=section,
        top_tracks=top_tracks,
        recent_tracks=recent_tracks,
        total_tracks=total_tracks,
        user_playlists=user_playlists,
    )


@main_bp.route("/search_hints")
def search_hints():
    """Подсказки для живого поиска в шапке: JSON по параметру q."""
    from app.routes.music import _track_player_payload

    q = request.args.get("q", "").strip()
    if len(q) < 1 or len(q) > 120:
        return jsonify([])

    variants = search_needle_variants(q)
    text_conds = track_text_match_clauses(variants)
    rows: list[Track] = []
    if text_conds is not None:
        rows = (
            Track.query.filter(text_conds)
            .order_by(Track.listens.desc(), Track.title.asc())
            .limit(12)
            .all()
        )

    if len(rows) < 12 and should_run_fuzzy_supplement(q, len(rows)):
        seen = {t.id for t in rows}
        pool = Track.query.order_by(Track.listens.desc()).limit(400).all()
        want = 12 - len(rows)
        ordered_extra = [fid for fid in fuzzy_track_ids_for_query(q, pool, limit=want + len(seen)) if fid not in seen][:want]
        if ordered_extra:
            extra = Track.query.filter(Track.id.in_(ordered_extra)).all()
            order_map = {tid: i for i, tid in enumerate(ordered_extra)}
            extra.sort(key=lambda t: order_map.get(t.id, 99))
            rows.extend(extra)

    return jsonify([_track_player_payload(t) for t in rows[:12]])


@main_bp.route("/profile", methods=["GET", "POST"])
@login_required
def profile():
    """Страница профиля и управление личными данными."""
    form = ProfileForm(obj=current_user)

    if form.validate_on_submit():
        try:
            current_user.username = form.username.data.strip()
            current_user.bio = form.bio.data.strip() if form.bio.data else None
            db.session.commit()
            flash("Профиль обновлен.", "success")
            return redirect(url_for("main.profile"))
        except Exception as exc:
            db.session.rollback()
            current_app.logger.exception("Ошибка обновления профиля: %s", exc)
            flash("Не удалось обновить профиль.", "danger")

    tracks = current_user.tracks.order_by(Track.created_at.desc()).all()
    liked_ids = current_user.liked_track_ids()
    return render_template("profile.html", form=form, user_tracks=tracks, liked_ids=liked_ids)


@main_bp.route("/playlist/<int:playlist_id>")
@login_required
def playlist_page(playlist_id: int):
    """Страница плейлиста пользователя с размытым фоном по обложке."""
    playlist = Playlist.query.get_or_404(playlist_id)
    if playlist.owner_id != current_user.id:
        abort(404)

    rows = playlist.ordered_track_rows()
    tracks = [row.track for row in rows]
    liked_ids = current_user.liked_track_ids()

    cover_bg_url = None
    if playlist.cover_filename:
        cname = playlist.cover_filename.split("/", 1)[1] if "/" in playlist.cover_filename else playlist.cover_filename
        cover_bg_url = url_for("music.stream_cover", filename=cname)
    elif tracks:
        first = tracks[0]
        if first.cover_filename:
            cname = first.cover_filename.split("/", 1)[1] if "/" in first.cover_filename else first.cover_filename
            cover_bg_url = url_for("music.stream_cover", filename=cname)

    return render_template(
        "playlist_detail.html",
        playlist=playlist,
        tracks=tracks,
        liked_ids=liked_ids,
        cover_bg_url=cover_bg_url,
    )


@main_bp.route("/track/<int:track_id>")
def track_page(track_id: int):
    """Отдельная страница трека с расширенным представлением."""
    track = Track.query.get_or_404(track_id)
    liked = False
    if current_user.is_authenticated:
        liked = track_id in current_user.liked_track_ids()

    related_tracks = (
        Track.query.filter(Track.id != track.id, Track.artist == track.artist)
        .order_by(Track.created_at.desc())
        .limit(6)
        .all()
    )

    if len(related_tracks) < 6:
        extra_tracks = (
            Track.query.filter(Track.id != track.id)
            .order_by(Track.created_at.desc())
            .limit(6 - len(related_tracks))
            .all()
        )
        related_tracks.extend(item for item in extra_tracks if item.id not in {row.id for row in related_tracks})

    return render_template("track_detail.html", track=track, liked=liked, related_tracks=related_tracks)


@main_bp.route("/settings")
@login_required
def settings():
    """Страница пользовательских настроек интерфейса и плеера."""
    return render_template("settings.html")
