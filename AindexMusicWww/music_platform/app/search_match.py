"""Поиск по трекам: кириллический запрос к латинским метаданным (транслит + нечёткое совпадение)."""

from __future__ import annotations

import re
import unicodedata
from typing import Any, Iterable, Optional, Sequence

from rapidfuzz import fuzz
from sqlalchemy import or_

from app.models import Track

# Строчные буквы кириллицы → латиница (читаемый транслит, как в тегах/чатах).
_RU_TO_LAT: dict[str, str] = {
    "а": "a",
    "б": "b",
    "в": "v",
    "г": "g",
    "д": "d",
    "е": "e",
    "ё": "e",
    "ж": "zh",
    "з": "z",
    "и": "i",
    "й": "y",
    "к": "k",
    "л": "l",
    "м": "m",
    "н": "n",
    "о": "o",
    "п": "p",
    "р": "r",
    "с": "s",
    "т": "t",
    "у": "u",
    "ф": "f",
    "х": "h",
    "ц": "c",
    "ч": "ch",
    "ш": "sh",
    "щ": "shch",
    "ъ": "",
    "ы": "y",
    "ь": "",
    "э": "e",
    "ю": "yu",
    "я": "ya",
}


def contains_cyrillic(text: str) -> bool:
    return bool(re.search(r"[\u0400-\u04FF]", text))


def transliterate_ru_to_latin(text: str) -> str:
    """Транслитерация кириллицы в латиницу; латиницу и прочие символы оставляет как есть."""
    parts: list[str] = []
    for ch in text:
        low = ch.lower()
        if low in _RU_TO_LAT:
            rep = _RU_TO_LAT[low]
            parts.append(rep.upper() if ch.isupper() and rep else rep)
        else:
            parts.append(ch)
    return "".join(parts)


def search_needle_variants(query: str) -> list[str]:
    """Варианты строки для сравнения (оригинал + транслит, без дубликатов)."""
    q = query.strip()
    if not q:
        return []
    out: list[str] = [q]
    lat = transliterate_ru_to_latin(q)
    if lat and lat.casefold() != q.casefold():
        out.append(lat)
    return list(dict.fromkeys(out))


def _norm_for_fuzz(s: str) -> str:
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    return " ".join(s.lower().split())


def track_text_match_clauses(patterns: Sequence[str]) -> Optional[Any]:
    """SQLAlchemy or_ по title/artist/album/genre для каждого паттерна (подстрока, без учёта регистра)."""
    if not patterns:
        return None
    clauses: list = []
    for p in patterns:
        if not p:
            continue
        like = f"%{p}%"
        clauses.extend(
            [
                Track.title.ilike(like),
                Track.artist.ilike(like),
                Track.album.ilike(like),
                Track.genre.ilike(like),
            ]
        )
    if not clauses:
        return None
    return or_(*clauses)


def should_run_fuzzy_supplement(query: str, sql_hit_count: int) -> bool:
    q = query.strip()
    if len(q) < 2:
        return False
    if contains_cyrillic(q):
        return True
    return sql_hit_count == 0


def fuzzy_track_ids_for_query(
    query: str,
    candidates: Iterable[Track],
    *,
    score_cutoff: int = 72,
    limit: int = 40,
) -> list[int]:
    """
    Сортирует кандидатов по rapidfuzz WRatio против вариантов запроса (оригинал + транслит).
    Возвращает id в порядке убывания релевантности.
    """
    needles = [_norm_for_fuzz(n) for n in search_needle_variants(query)]
    needles = [n for n in needles if len(n) >= 2]
    if not needles:
        return []

    scored: list[tuple[int, int, int]] = []
    for t in candidates:
        hay = _norm_for_fuzz(" ".join(filter(None, [t.title, t.artist, t.album, t.genre])))
        if len(hay) < 2:
            continue
        best = max(fuzz.WRatio(n, hay) for n in needles)
        if best >= score_cutoff:
            scored.append((best, t.listens or 0, t.id))

    scored.sort(key=lambda x: (-x[0], -x[1], x[2]))
    return [tid for _, __, tid in scored[:limit]]
