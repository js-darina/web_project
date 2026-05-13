"""Точка входа для локального запуска приложения."""

import click
from app import create_app, db
from app.models import Like, Playlist, Track, User

app = create_app()

@app.shell_context_processor
def make_shell_context():
    """Добавляет модели в shell Flask."""
    return {"db": db, "User": User, "Track": Track, "Playlist": Playlist, "Like": Like}


@app.cli.command("set-admin")
@click.argument("email")
def set_admin(email: str):
    """Выдает пользователю роль администратора по email."""
    user = User.query.filter_by(email=email.strip().lower()).first()
    if not user:
        click.echo("Пользователь не найден.")
        return
    user.is_admin = True
    db.session.commit()
    click.echo(f"{user.email} теперь администратор.")

if __name__ == "__main__":
    app.run(debug=True)
