"""Формы Flask-WTF для авторизации и загрузки треков."""

from datetime import datetime

from flask_wtf import FlaskForm
from flask_wtf.file import FileAllowed, FileField, FileRequired
from wtforms import IntegerField, PasswordField, SelectField, SelectMultipleField, StringField, SubmitField, TextAreaField
from wtforms.validators import DataRequired, Email, EqualTo, Length, NumberRange, Optional, ValidationError

from app.models import User

GENRE_GROUPS = [
    ("POP & DANCE", ["Pop", "K-Pop", "J-Pop", "Eurodance", "Disco", "Italo-Disco", "Electropop", "Dance-Pop"]),
    ("ROCK & PUNK", ["Rock", "Alternative Rock", "Indie", "Grunge", "Punk Rock", "Post-Punk", "Shoegaze", "Psychedelic Rock"]),
    ("METAL", ["Heavy Metal", "Black Metal", "Death Metal", "Doom Metal", "Metalcore", "Nu-Metal", "Thrash Metal", "Power Metal"]),
    ("HIP-HOP & R&B", ["Hip-Hop", "Rap", "Trap", "Drill", "Grime", "Cloud Rap", "Old School", "R&B", "Soul", "Funk"]),
    ("ELECTRONIC", ["House", "Techno", "Trance", "Dubstep", "Drum and Bass", "Jungle", "Hardstyle", "Gabber", "IDM", "Breakbeat", "Deep House"]),
    ("INTERNET & RETRO", ["Phonk", "Synthwave", "Vaporwave", "Retrowave", "Hyperpop", "Glitchcore", "Dreamcore", "Weirdcore"]),
    ("CHILL & AMBIENT", ["Chillout", "Lo-fi", "Ambient", "Downtempo", "New Age", "Meditation"]),
    ("JAZZ & BLUES", ["Jazz", "Swing", "Bebop", "Fusion", "Blues", "Soul Jazz", "Bossa Nova"]),
    ("CLASSICAL & INSTRUMENTAL", ["Classical", "Baroque", "Romantic", "Modern Classical", "Soundtrack", "Video Game Music", "Anime Music", "Epic"]),
    ("WORLD & FOLK", ["Country", "Bluegrass", "Reggae", "Ska", "Dancehall", "Folk", "Celtic", "Latin", "Afrobeat", "Flamenco"]),
    ("ALTERNATIVE", ["Experimental", "Noise", "Industrial", "Emo", "Gothic", "Darkwave"]),
]

GENRE_CHOICES = [("", "Выберите жанр")]
for _, genres in GENRE_GROUPS:
    GENRE_CHOICES.extend((genre, genre) for genre in genres)
GENRE_CHOICES.append(("other", "Custom / Other"))


class RegistrationForm(FlaskForm):
    """Форма регистрации пользователя."""

    class Meta:
        # Встраиваемый браузер может некорректно работать с CSRF-cookie.
        # Для учебного проекта отключаем CSRF на auth-формах.
        csrf = False

    username = StringField("Имя пользователя", validators=[DataRequired(), Length(min=3, max=64)])
    email = StringField("Email", validators=[DataRequired(), Email(), Length(max=120)])
    password = PasswordField("Пароль", validators=[DataRequired(), Length(min=6, max=128)])
    confirm_password = PasswordField("Повторите пароль", validators=[DataRequired(), EqualTo("password")])
    submit = SubmitField("Зарегистрироваться")

    def validate_username(self, field) -> None:
        if User.query.filter_by(username=field.data.strip()).first():
            raise ValidationError("Пользователь с таким именем уже существует.")

    def validate_email(self, field) -> None:
        if User.query.filter_by(email=field.data.strip().lower()).first():
            raise ValidationError("Этот email уже зарегистрирован.")


class LoginForm(FlaskForm):
    """Форма входа пользователя в систему."""

    class Meta:
        # Встраиваемый браузер может некорректно работать с CSRF-cookie.
        # Для учебного проекта отключаем CSRF на auth-формах.
        csrf = False

    login = StringField("Email или ник", validators=[DataRequired(), Length(min=3, max=120)])
    password = PasswordField("Пароль", validators=[DataRequired(), Length(min=6, max=128)])
    submit = SubmitField("Войти")


class TrackUploadForm(FlaskForm):
    """Форма загрузки MP3-файла и обложки."""

    title = StringField("Название трека", validators=[DataRequired(), Length(max=140)])
    artist = StringField("Исполнитель", validators=[DataRequired(), Length(max=140)])
    album = StringField("Альбом", validators=[Length(max=140)])
    genres = SelectMultipleField("Жанры", choices=GENRE_CHOICES, validators=[Optional()], validate_choice=False)
    genre_custom = StringField("Custom жанр", validators=[Optional(), Length(max=100)])
    release_year = IntegerField(
        "Год выпуска",
        default=datetime.now().year,
        validators=[Optional(), NumberRange(min=1900, max=2100)],
    )
    audio_file = FileField(
        "Аудио файл",
        validators=[FileRequired(), FileAllowed(["mp3", "wav", "flac", "ogg", "m4a"], "Только аудио: MP3/WAV/FLAC/OGG/M4A")],
    )
    cover_file = FileField(
        "Обложка",
        validators=[FileAllowed(["jpg", "jpeg", "png", "webp", "gif"], "Только изображения: JPG/JPEG/PNG/WEBP/GIF")],
    )
    submit = SubmitField("Загрузить трек")


class TrackEditForm(FlaskForm):
    """Форма редактирования метаданных трека в админ-панели."""

    title = StringField("Название трека", validators=[DataRequired(), Length(max=140)])
    artist = StringField("Исполнитель", validators=[DataRequired(), Length(max=140)])
    album = StringField("Альбом", validators=[Length(max=140)])
    genre = StringField("Жанр", validators=[Length(max=100)])
    release_year = IntegerField("Год выпуска", validators=[Optional(), NumberRange(min=1900, max=2100)])
    submit = SubmitField("Сохранить изменения")


class ProfileForm(FlaskForm):
    """Форма редактирования данных профиля."""

    username = StringField("Имя пользователя", validators=[DataRequired(), Length(min=3, max=64)])
    bio = TextAreaField("О себе", validators=[Length(max=500)])
    submit = SubmitField("Сохранить профиль")
