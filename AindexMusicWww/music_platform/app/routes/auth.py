"""Маршруты авторизации: регистрация, вход и выход."""

from flask import Blueprint, current_app, flash, redirect, render_template, request, session, url_for
from flask_login import current_user, login_user, logout_user
from sqlalchemy import or_

from app import db
from app.forms import LoginForm, RegistrationForm
from app.models import User

auth_bp = Blueprint("auth", __name__)


@auth_bp.route("/register", methods=["GET", "POST"])
def register():
    """Регистрация нового пользователя с хэшированием пароля."""
    if current_user.is_authenticated:
        return redirect(url_for("main.index"))

    form = RegistrationForm()
    if form.validate_on_submit():
        try:
            email = form.email.data.strip().lower()
            first_user_admin = User.query.count() == 0
            user = User(
                username=form.username.data.strip(),
                email=email,
                is_admin=first_user_admin or email in current_app.config.get("ADMIN_EMAILS", set()),
            )
            user.set_password(form.password.data)
            db.session.add(user)
            db.session.commit()
            flash("Регистрация успешна. Теперь войдите.", "success")
            if user.is_admin:
                flash("Вы назначены администратором.", "info")
            current_app.logger.info("Новый пользователь: %s", user.email)
            return redirect(url_for("auth.login"))
        except Exception as exc:
            db.session.rollback()
            current_app.logger.exception("Ошибка регистрации: %s", exc)
            flash("Не удалось завершить регистрацию.", "danger")

    return render_template("register.html", form=form)


@auth_bp.route("/login", methods=["GET", "POST"])
def login():
    """Авторизация существующего пользователя."""
    if current_user.is_authenticated:
        return redirect(url_for("main.index"))

    form = LoginForm()
    if form.validate_on_submit():
        try:
            login_value = form.login.data.strip()
            normalized_value = login_value.lower()
            user = User.query.filter(
                or_(
                    User.email == normalized_value,
                    User.username == login_value,
                )
            ).first()
            if user and user.check_password(form.password.data):
                login_user(user, remember=True)
                session.permanent = True
                flash("Вы успешно вошли.", "success")
                current_app.logger.info("Успешный вход: %s", user.email)
                return redirect(request.args.get("next") or url_for("main.index"))

            flash("Неверные данные для входа.", "danger")
        except Exception as exc:
            current_app.logger.exception("Ошибка входа: %s", exc)
            flash("Ошибка авторизации. Попробуйте позже.", "danger")
    elif request.method == "POST":
        current_app.logger.warning("Валидация формы входа не пройдена: %s", form.errors)
        flash("Проверьте корректность логина (email/ник) и пароля.", "warning")

    return render_template("login.html", form=form)


@auth_bp.route("/logout")
def logout():
    """Выход из аккаунта с очисткой сессии."""
    if current_user.is_authenticated:
        current_app.logger.info("Выход пользователя: %s", current_user.email)
    logout_user()
    flash("Вы вышли из аккаунта.", "info")
    return redirect(url_for("main.index"))
