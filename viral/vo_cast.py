"""Seslendirme dizileri için ElevenLabs oyuncu (ses) seçimi.

Her rol için ElevenLabs ses kütüphanesinde (shared voices) anadili Türkçe sesler aranır, role göre puanlanır,
en uygunu hesaba eklenir ve `voices.lock.json` dosyasına yazılır. Kilit dosyası sayesinde bütün bölümlerde
aynı karakter aynı sesle konuşur; seçimi değiştirmek için series.yaml'da role `voice_id:` yazmak yeterlidir.

  python -m viral.voiceover cast content/series/47-saniye
"""
from __future__ import annotations

import json
import math
import urllib.parse
from pathlib import Path

from .tts import _el_request

# Hazır (premade) çok dilli sesler — kütüphaneden ses eklenemezse son çare (Türkçe aksanı yabancı olabilir)
PREMADE = {
    "male": ["nPczCjzI2devNBz1zQrb", "pNInz6obpgDQGcFmaJgB", "onwK4e9ZLuTAKqWW03F9", "JBFqnCBsd6RMkjVDRZzb",
             "pqHfZKP75CFOyRkHLnhB", "N2lVS1w4EtoT3dr4eOWO", "TX3LPaxmHKxFdv7VOQHJ", "cjVigY5qzO86Huf0OWal"],
    "female": ["EXAVITQu4vr4xnSDxMaL", "FGY2WhTYpPnrIDTdsKH5", "XrExE9yKIg1WjnnlVkGX", "Xb7hH8MSUJpSbSDYk0k2",
               "cgSgspJ2msm6clMCkdW9", "pFZP5JQG7iQjIQuC4Bku", "XB0fDUnXU5powFXDhCwa", "9BWtsMINqrJLrRacOk9x"],
}
# Önemli roller önce seçilir (en iyi sesler onlara gider)
PRIORITY = ["kerem", "murat", "rustem", "ayla", "zeynep", "defne", "spiker", "hemsire", "memur", "doktor"]

_LIB_CACHE: dict = {}


def _shared(params: dict) -> list[dict]:
    key = json.dumps(params, sort_keys=True)
    if key not in _LIB_CACHE:
        try:
            r = _el_request("GET", "/v1/shared-voices?" + urllib.parse.urlencode(params, doseq=True), retries=3)
            _LIB_CACHE[key] = r.get("voices", []) or []
        except Exception as e:  # kütüphane erişimi yoksa (paket) boş dön
            print(f"[cast] kütüphane araması başarısız ({params}): {str(e)[:160]}")
            _LIB_CACHE[key] = []
    return _LIB_CACHE[key]


def library_pool(gender: str, lang: str = "tr", extra_search: list[str] | None = None, age: list[str] | None = None) -> list[dict]:
    pool: dict[str, dict] = {}
    queries = [{"language": lang, "gender": gender, "page_size": 100, "sort": "cloned_by_count"},
               {"language": lang, "gender": gender, "page_size": 100, "sort": "usage_character_count_1y"},
               {"language": lang, "gender": gender, "page_size": 100, "sort": "trending"}]
    for a in age or []:
        queries.append({"language": lang, "gender": gender, "age": a, "page_size": 100, "sort": "cloned_by_count"})
    for s in extra_search or []:
        queries.append({"language": lang, "search": s, "page_size": 100})
    for q in queries:
        for v in _shared(q):
            if v.get("voice_id"):
                pool.setdefault(v["voice_id"], v)
    return list(pool.values())


def _text(v: dict) -> str:
    vl = " ".join(f"{x.get('language', '')} {x.get('accent', '')} {x.get('locale', '')}" for x in (v.get("verified_languages") or []))
    return " ".join(str(v.get(k) or "") for k in ("name", "description", "descriptive", "use_case", "accent", "category", "age")).lower() + " " + vl.lower()


def is_native(v: dict, lang: str = "tr") -> bool:
    """Sesin ANA dili `lang` mı? (verified_languages'ta Türkçe olması yetmez: yabancı sesler de Türkçe konuşabiliyor.)"""
    return (v.get("language") or "").lower().startswith(lang) or (v.get("locale") or "").lower().startswith(lang)


def score(spec: dict, v: dict, lang: str = "tr") -> float:
    if spec.get("gender") and (v.get("gender") or "").lower() not in ("", spec["gender"]):
        return -1e9
    rate = v.get("rate")
    if rate not in (None, 0, 1, 1.0) and float(rate) > 1.0:
        return -1e9                       # özel fiyatlı (kredi çarpanlı) ses: atla
    txt = _text(v)
    s = min(60.0, math.sqrt(float(v.get("cloned_by_count") or 0))) + min(25.0, float(v.get("usage_character_count_1y") or 0) ** 0.2)
    s += 50 if is_native(v, lang) else -40
    ages = spec.get("age") or []
    va = (v.get("age") or "").lower()
    if ages:
        s += 30 if va == ages[0] else (18 if va in ages else -12)
    for kw in spec.get("want") or []:
        if kw.lower() in txt:
            s += 12
    for kw in spec.get("avoid") or []:
        if kw.lower() in txt:
            s -= 25
    uc = (v.get("use_case") or "").lower()
    if any(u in uc for u in spec.get("use_cases") or []):
        s += 20
    if v.get("free_users_allowed") is False:
        s -= 3
    if (v.get("notice_period") or 0) > 0:
        s -= 2
    return s


def _describe(v: dict) -> str:
    return (f"{v.get('voice_id')} {v.get('name')!r} cinsiyet={v.get('gender')} yaş={v.get('age')} aksan={v.get('accent')} "
            f"dil={v.get('language')} kullanım={v.get('use_case')} tanım={v.get('descriptive')} klon={v.get('cloned_by_count')} | "
            f"{(v.get('description') or '')[:100]}")


def account_voices() -> dict[str, dict]:
    try:
        return {v["voice_id"]: v for v in _el_request("GET", "/v1/voices").get("voices", [])}
    except Exception as e:
        print(f"[cast] hesap sesleri okunamadı: {str(e)[:160]}")
        return {}


def cast(series: dict, lock_path: Path, *, recast: list[str] | None = None, lang: str = "tr") -> dict:
    roles: dict = series.get("roles") or {}
    lock: dict = json.loads(lock_path.read_text(encoding="utf-8")) if lock_path.exists() else {}
    recast = set(recast or [])
    mine = account_voices()
    used: set[str] = set()
    order = [r for r in PRIORITY if r in roles] + [r for r in roles if r not in PRIORITY]
    # önce sabitlenmiş ve kilitli olanları işaretle (başka role verilmesinler)
    for role in order:
        spec = roles[role] or {}
        if spec.get("voice_id"):
            used.add(spec["voice_id"])
        elif role in lock and role not in recast:
            used.add(lock[role]["voice_id"])
    for role in order:
        spec = roles[role] or {}
        if spec.get("voice_id"):
            lock[role] = {"voice_id": spec["voice_id"], "name": spec.get("voice_name") or "(series.yaml)", "source": "series.yaml"}
            print(f"[cast] {role:8s} → {spec['voice_id']} (series.yaml'da sabit)")
            continue
        if role in lock and role not in recast:
            vid = lock[role]["voice_id"]
            if vid in mine or lock[role].get("source") == "premade":
                print(f"[cast] {role:8s} → {vid} {lock[role].get('name')!r} (kilitli)")
                continue
            print(f"[cast] {role:8s}: kilitli ses ({vid}) hesapta yok, yeniden eklenecek")
            if lock[role].get("public_owner_id"):
                try:
                    r = _el_request("POST", f"/v1/voices/add/{lock[role]['public_owner_id']}/{lock[role]['library_voice_id']}",
                                    {"new_name": lock[role].get("account_name") or f"47S {role}"}, retries=2)
                    lock[role]["voice_id"] = r.get("voice_id") or lock[role]["voice_id"]
                    used.add(lock[role]["voice_id"])
                    continue
                except Exception as e:
                    print(f"[cast]   yeniden eklenemedi: {str(e)[:160]}")
        old = lock.get(role) or {}
        used.discard(old.get("voice_id"))
        gender = spec.get("gender", "male")
        pool = library_pool(gender, lang, spec.get("search"), spec.get("age"))
        ranked = sorted(pool, key=lambda v: score(spec, v, lang), reverse=True)
        ranked = [v for v in ranked if score(spec, v, lang) > -1e8 and v["voice_id"] not in used]
        native = [v for v in ranked if is_native(v, lang)]
        if native and not spec.get("allow_foreign"):
            ranked = native          # anadili Türkçe olmayan sesler (aksan) elenir
        print(f"[cast] {role:8s} ({spec.get('label', '')}) — {len(pool)} aday, en iyi 6:")
        for v in ranked[:6]:
            print(f"         {score(spec, v, lang):7.1f}  {_describe(v)}")
        chosen = None
        for v in ranked[:10]:
            name = f"47S {role.capitalize()} - {v.get('name', '')}"[:40]
            # aynı ses daha önce hesaba eklenmişse tekrar ekleme
            existing = next((m for m in mine.values() if m.get("name") == name), None)
            if existing:
                chosen = {"voice_id": existing["voice_id"], "name": v.get("name"), "account_name": name, "source": "library",
                          "library_voice_id": v["voice_id"], "public_owner_id": v.get("public_owner_id"), "preview_url": v.get("preview_url"),
                          "age": v.get("age"), "accent": v.get("accent"), "language": v.get("language"),
                          "description": (v.get("description") or "")[:200]}
                break
            try:
                r = _el_request("POST", f"/v1/voices/add/{v['public_owner_id']}/{v['voice_id']}", {"new_name": name}, retries=2)
                chosen = {"voice_id": r.get("voice_id") or v["voice_id"], "name": v.get("name"), "account_name": name, "source": "library",
                          "library_voice_id": v["voice_id"], "public_owner_id": v.get("public_owner_id"), "preview_url": v.get("preview_url"),
                          "age": v.get("age"), "accent": v.get("accent"), "language": v.get("language"),
                          "description": (v.get("description") or "")[:200]}
                print(f"[cast]   eklendi: {name} → {chosen['voice_id']}")
                break
            except Exception as e:
                print(f"[cast]   eklenemedi ({v.get('name')}): {str(e)[:200]}")
        if not chosen:
            vid = next(x for x in PREMADE.get(gender, PREMADE["male"]) if x not in used)
            chosen = {"voice_id": vid, "name": "premade", "source": "premade"}
            print(f"[cast]   kütüphaneden ses alınamadı; hazır ses kullanılacak: {vid}")
        lock[role] = chosen
        used.add(chosen["voice_id"])
        # yeniden seçimde, bu aracın eklediği eski sesi hesaptan kaldır (ses yuvası boşalsın)
        if old and old.get("voice_id") != chosen["voice_id"] and str(old.get("account_name", "")).startswith("47S ") \
                and old.get("voice_id") not in used:
            try:
                _el_request("DELETE", f"/v1/voices/{old['voice_id']}", retries=1)
                print(f"[cast]   eski ses hesaptan kaldırıldı: {old.get('account_name')}")
            except Exception as e:
                print(f"[cast]   eski ses kaldırılamadı ({old.get('account_name')}): {str(e)[:120]}")
    lock_path.write_text(json.dumps(lock, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return lock
