from flask import Flask

app = Flask(__name__)


@app.route('/')
@app.route('/index')
def index():
    return '''
<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>AIdnex</title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <style>
        body { background-color: #f8f9fa; padding-bottom: 100px; }
        .navbar-brand { font-weight: bold; font-size: 1.5rem; }
        .track-card { transition: transform 0.2s; cursor: pointer; }
        .track-card:hover { transform: translateY(-5px); }
        .player-container {
            position: fixed;
            bottom: 0;
            left: 0;
            right: 0;
            background: white;
            padding: 15px 0;
            border-top: 1px solid #dee2e6;
            z-index: 1000;
        }
        .filter-section {
            background: #fff;
            padding: 15px;
            border-radius: 10px;
            margin-bottom: 25px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.05);
        }
    </style>
</head>
<body>

<nav class="navbar navbar-dark bg-dark mb-4">
    <div class="container">
        <a class="navbar-brand" href="#">AIdnex</a>
    </div>
</nav>

<div class="container">
    <!-- Секция фильтрации и сортировки -->
    <div class="filter-section d-flex flex-wrap gap-2">
        <!-- Сортировка по автору -->
        <div class="dropdown">
            <button class="btn btn-outline-secondary dropdown-toggle" type="button" data-bs-toggle="dropdown">
                Автор
            </button>
            <ul class="dropdown-menu">
                <li><a class="dropdown-item" href="#">Автор 1</a></li>
                <li><a class="dropdown-item" href="#">Автор 2</a></li>
                <li><a class="dropdown-item" href="#">Автор 3</a></li>
            </ul>
        </div>

        <!-- Сортировка по году -->
        <div class="dropdown"> 
            <button class="btn btn-outline-secondary dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                Год
            </button>
            <ul class="dropdown-menu">
                <li><a class="dropdown-item" href="#">2024</a></li>
                <li><a class="dropdown-item" href="#">2023</a></li>
                <li><a class="dropdown-item" href="#">Архив</a></li>
            </ul>
        </div>

        <!-- Сортировка по жанру -->
        <div class="dropdown">
            <button class="btn btn-outline-secondary dropdown-toggle" type="button" data-bs-toggle="dropdown">
                Жанр
            </button>
            <ul class="dropdown-menu">
                <li><a class="dropdown-item" href="#">Рок</a></li>
                <li><a class="dropdown-item" href="#">Поп</a></li>
                <li><a class="dropdown-item" href="#">Электроника</a></li>
            </ul>
        </div>
    </div>

    <!-- Сетка треков -->
    <div class="row row-cols-1 row-cols-md-3 row-cols-lg-4 g-4">
        {% for track in tracks %}
        <div class="col">
            <div class="card h-100 track-card shadow-sm" onclick="playTrack('{{ track.file_url }}', '{{ track.title }}')">
                <div class="card-body">
                    <h5 class="card-title text-truncate">{{ track.title }}</h5>
                    <p class="card-text text-muted small">{{ track.artist }}</p>
                    <button class="btn btn-primary btn-sm">Слушать</button>
                </div>
            </div>
        </div>
        {% endfor %}
    </div>
</div>

<div class="player-container shadow-lg">
    <div class="container d-flex align-items-center">
        <div class="me-3 d-none d-md-block">
            <small class="text-muted">Сейчас играет:</small>
            <div id="current-title" class="fw-bold">Выберите трек</div>
        </div>
        <audio id="audio-player" controls class="w-100">
            <source id="audio-source" src="" type="audio/mpeg">
            Ваш браузер не поддерживает аудио элемент.
        </audio>
    </div>
</div>

<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>
<script>
    function playTrack(url, title) {
        const audio = document.getElementById('audio-player');
        const source = document.getElementById('audio-source');
        const titleDisplay = document.getElementById('current-title');

        source.src = url;
        audio.load();
        audio.play();
        titleDisplay.innerText = title;
    }
</script>

</body>
</html>
'''


if __name__ == '__main__':
    app.run(port=8080, host='127.0.0.1')
