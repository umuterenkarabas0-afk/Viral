"""Çok sesli (anlatıcı + karakterler) diyalog seslendirmesi — YouTube Shorts mini dizileri için.

Hikâye senaryosu (content/series/<dizi>/eNN.yaml) satır satır ElevenLabs ile seslendirilir; her karakterin kendi
sesi vardır (vo_cast.py ile kütüphaneden seçilir, voices.lock.json ile sabitlenir). Sonra:

  • İLK 2 SANİYE: kanca cümlesi 0,10 sn'de başlar (logo/giriş/sessizlik yok), ilk karede bir motif efekti +
    sinematik vuruş; kanca cümlesi 2. saniyeyi geçerse o satır otomatik hızlandırılarak yeniden üretilir.
  • Satırlar arası duraklamalar, görüntü yönergeleri (`note`) ve efektler zaman çizelgesine yerleşir.
  • Miks: ses (EQ + kompresör) · gerilim müziği (sese göre kısılır) · efekt/atmosfer · −14 LUFS.
  • Çıktılar: miks / yalnız ses / fon (müzik+efekt) MP3, kelime senkronlu altyazı (SRT + ASS), kurgu tablosu
    (her satır ve görüntünün saniyesi), altyazılı 9:16 önizleme videosu, paylaşım metni (başlık + sabit yorum).
  • Kalite kontrolü (isteğe bağlı): ElevenLabs Speech-to-Text ile geri dinleme; yanlış okunan satırlar başka
    bir seed ile yeniden üretilir.

  python -m viral.voiceover run content/series/47-saniye                       # ElevenLabs (ELEVENLABS_API_KEY)
  python -m viral.voiceover run content/series/47-saniye --episodes 1 --engine piper   # ücretsiz yerel deneme
  python -m viral.voiceover cast content/series/47-saniye                      # yalnızca oyuncu seçimi
  python -m viral.voiceover status                                             # kredi durumu
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import yaml

from . import sound as S
from . import story_sound as SS
from . import vo_media as M
from . import vo_sfx as FX
from .align import align_words, speech_bounds
from .pipeline import write_wav
from .script import number_words
from .tts import EL_API, SR, TTSAuthError, _el_key, _el_request, synthesize_elevenlabs, synthesize_piper, synthesize_silent

TAG_RE = re.compile(r"^\[[^\]]+\]$")


def _jsonable(o):
    return o.item() if hasattr(o, "item") else str(o)


def log(msg: str):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


# ----------------------------------------------------------------- yükleme
def load_series(sdir: Path) -> tuple[dict, list[dict]]:
    series = yaml.safe_load((sdir / "series.yaml").read_text(encoding="utf-8"))
    eps = []
    for f in series["episodes"]:
        ep = yaml.safe_load((sdir / f).read_text(encoding="utf-8"))
        ep["_file"] = f
        eps.append(ep)
    return series, eps


def spoken_lines(ep: dict) -> list[dict]:
    return [x for x in ep["lines"] if "say" in x]


def role_of(series: dict, ep: dict, who: str) -> str:
    return (ep.get("voices") or {}).get(who) or series["speakers"].get(who) or who.lower()


def tts_text(ln: dict) -> str:
    t = (ln.get("tts") or ln["say"]).strip()
    t = re.sub(r"^(\.\.\.|…)\s*", "", t)
    return t


def display_words(ln: dict) -> list[str]:
    return ln["say"].split()


# ----------------------------------------------------------------- ses motoru
@dataclass
class Clip:
    audio: np.ndarray                 # mono, SR, efekt (fx) uygulanmış
    spans: list[tuple[float, float]]  # görünen kelimelerin klip içi zamanları
    speech_end: float                 # konuşmanın bittiği an (klip içi); yankı kuyruğu sonrasında sürebilir
    voice_id: str
    model: str
    speed: float
    attempt: int = 0
    chars: int = 0
    note: str = ""


class Engine:
    def __init__(self, kind: str, series: dict, lock: dict):
        self.kind = kind
        self.series = series
        self.lock = lock
        self.chars = 0
        self.model = series.get("model") or os.environ.get("ELEVENLABS_MODEL") or "eleven_multilingual_v2"
        if kind == "piper":   # paralel işçiler modeli aynı anda indirmeye çalışmasın
            from .tts import PIPER_DEFAULT_VOICE, _piper_model
            _piper_model(os.environ.get("PIPER_VOICE") or PIPER_DEFAULT_VOICE)

    def voice_id(self, role: str) -> str:
        if self.kind != "elevenlabs":
            return f"{self.kind}:{role}"
        if role not in self.lock:
            raise RuntimeError(f"'{role}' rolüne ses atanmamış (önce: python -m viral.voiceover cast)")
        return self.lock[role]["voice_id"]

    def settings(self, role: str) -> dict:
        return dict((self.series["roles"].get(role) or {}).get("settings") or {})

    def speed(self, role: str) -> float:
        return float((self.series["roles"].get(role) or {}).get("speed") or self.series.get("speed") or 1.0)

    def synth(self, role: str, text: str, speed: float, prev: str | None, nxt: str | None, seed: int, fx: str | None):
        """(TTSResult, api_words, model)"""
        if self.kind == "none":
            words = text.split()
            return synthesize_silent(text, words, speed), words, "none"
        if self.kind == "piper":
            words = text.split()
            return synthesize_piper(text, rate=speed), words, "piper"
        vid = self.voice_id(role)
        if fx == "whisper" and self.series.get("whisper_model", "eleven_v3"):
            m3 = self.series.get("whisper_model", "eleven_v3")
            t3 = "[whispers] " + text
            try:
                r = synthesize_elevenlabs(t3, t3.split(), vid, speed, model=m3, settings=self.settings(role), seed=seed)
                self.chars += len(t3)
                return r, t3.split(), m3
            except (RuntimeError, TTSAuthError) as e:
                log(f"  v3 fısıltı başarısız, {self.model} ile devam: {str(e)[:120]}")
        words = text.split()
        r = synthesize_elevenlabs(text, words, vid, speed, model=self.model, settings=self.settings(role),
                                  prev_text=prev, next_text=nxt, seed=seed)
        self.chars += len(text)
        return r, words, self.model


def _seed(role: str, text: str, attempt: int) -> int:
    return int(hashlib.sha1(f"{role}|{text}|{attempt}".encode()).hexdigest()[:8], 16)


# ----------------------------------------------------------------- sesli efektler (satır filtresi)
def apply_fx(a: np.ndarray, fx: str | None, model: str) -> np.ndarray:
    if not fx:
        return a
    pad = lambda x, s: np.concatenate([x, np.zeros(int(s * SR))])
    if fx == "phone":
        y = S.bp(a, 320, 3400, 2)
        y = S.soft_clip(y * 2.2, 1.8) * 0.5
        return y
    if fx == "message":
        y = S.bp(pad(a, 0.6), 260, 5200, 2)
        y = S.reverb(y, 0.3, 1.2, 5000).mean(axis=1)
        return y * 0.85
    if fx == "tv":
        y = S.bp(pad(a, 0.8), 180, 6500, 2)
        y = S.reverb(y, 0.45, 1.4, 4500).mean(axis=1)
        return y * 0.6
    if fx == "megaphone":
        y = S.bp(pad(a, 1.6), 450, 3200, 2)
        y = S.soft_clip(y * 5.0, 3.0) * 0.45
        y = S.reverb(y, 0.55, 2.6, 3500).mean(axis=1)
        return y
    if fx == "whisper":
        return a * (0.95 if model.startswith("eleven_v3") else 0.7)
    if fx == "ethereal":
        y = pad(a, 2.0)
        y = S.reverb(y, 0.75, 3.6, 7000).mean(axis=1)
        return S.lp(y, 7500, 2) * 0.95
    if fx == "underwater":
        y = S.lp(pad(a, 0.6), 700, 2)
        return S.reverb(y, 0.4, 1.6, 1500).mean(axis=1) * 1.2
    raise KeyError(f"bilinmeyen ses filtresi: {fx}")


def retime(a: np.ndarray, tempo: float = 1.0, semitones: float = 0.0) -> np.ndarray:
    """ffmpeg rubberband: tempo (perde korunur) ve/veya perde (süre korunur; formant da kayar → daha genç tını).

    Yeniden seslendirme (kredi) gerektirmeden temponun ince ayarı için."""
    opts = [f"tempo={tempo:.5f}"] if abs(tempo - 1) > 1e-3 else []
    if abs(semitones) > 1e-3:
        opts += [f"pitch={2 ** (semitones / 12):.5f}", "formant=shifted"]
    if not opts:
        return a
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "pipe:0",
                        "-af", "rubberband=" + ":".join(opts + ["transients=smooth", "pitchq=quality"]),
                        "-f", "f32le", "-ar", str(SR), "-ac", "1", "pipe:1"], input=a.astype(np.float32).tobytes(), capture_output=True)
    if r.returncode != 0 or not r.stdout:
        log(f"  tempo/perde ayarı yapılamadı (rubberband yok?): {r.stderr.decode()[:160]}")
        return a
    y = np.frombuffer(r.stdout, np.float32).astype(np.float64)
    n = int(round(len(a) / tempo))
    return y[:n] if len(y) >= n else np.concatenate([y, np.zeros(n - len(y))])


def pitch_shift(a: np.ndarray, semitones: float) -> np.ndarray:
    return retime(a, 1.0, semitones)


# ----------------------------------------------------------------- satır üretimi
def make_clip(engine: Engine, series: dict, ep: dict, idx: int, attempt: int = 0, speed_override: float | None = None) -> Clip:
    lines = spoken_lines(ep)
    ln = lines[idx]
    role = role_of(series, ep, ln["who"])
    text = tts_text(ln)
    prev = tts_text(lines[idx - 1]) if idx > 0 and role_of(series, ep, lines[idx - 1]["who"]) == role else None
    nxt = tts_text(lines[idx + 1]) if idx + 1 < len(lines) and role_of(series, ep, lines[idx + 1]["who"]) == role else None
    if speed_override:
        speed = speed_override
    elif ln.get("speed"):
        speed = float(ln["speed"])
    else:
        speed = engine.speed(role)
        if idx == 0:  # kanca satırı bir tık daha hızlı ve dik okunur
            speed *= float((series.get("hook") or {}).get("speed", 1.0))
    r, api_words, model = engine.synth(role, text, speed, prev, nxt, _seed(role, text, attempt), ln.get("fx"))
    a = r.audio.astype(np.float64)
    if r.word_starts and r.word_ends and len(r.word_starts) == len(api_words):
        spans = list(zip(r.word_starts, r.word_ends))
    else:
        spans = align_words(a, SR, api_words, r.word_starts if r.word_starts and len(r.word_starts) == len(api_words) else None)
    # [whispers] gibi etiket kelimelerini çıkar
    keep = [i for i, w in enumerate(api_words) if not TAG_RE.match(w)]
    spans = [spans[i] for i in keep] if len(spans) == len(api_words) else spans
    dw = display_words(ln)
    if len(spans) != len(dw):
        n_t = max(1, len(spans))
        spans = [spans[min(n_t - 1, round(i * (n_t - 1) / max(1, len(dw) - 1)))] for i in range(len(dw))] if spans else \
            [(0.0, len(a) / SR)] * len(dw)
    s, e = speech_bounds(a.astype(np.float32), SR)
    s = min(s, spans[0][0]) if spans else s
    e = max(e, spans[-1][1]) if spans else e
    a0 = max(0.0, s - 0.03)
    a1 = min(len(a) / SR, e + 0.10)
    clip = a[int(a0 * SR): int(a1 * SR)]
    fade = min(len(clip), int(0.006 * SR))
    if fade:
        clip[:fade] *= np.linspace(0, 1, fade)
        clip[-fade:] *= np.linspace(1, 0, fade)
    spans = [(max(0.0, x - a0), max(0.0, y - a0)) for x, y in spans]
    speech_end = e - a0
    spec = series["roles"].get(role) or {}
    st = float(spec.get("pitch") or 0) if engine.kind == "elevenlabs" else 0.0
    tempo = float(ln.get("tempo") or spec.get("tempo") or series.get("tempo") or 1.0) if engine.kind != "none" else 1.0
    if abs(tempo - 1) > 1e-3 or st:
        clip = retime(clip, tempo, st)
        spans = [(x / tempo, y / tempo) for x, y in spans]
        speech_end /= tempo
    clip = apply_fx(clip, ln.get("fx"), model)
    return Clip(clip, spans, speech_end, engine.voice_id(role), model, speed, attempt, len(text))


def first_sentence_end(ln: dict, clip: Clip) -> float:
    for w, (s, e) in zip(display_words(ln), clip.spans):
        if w.rstrip("\"'”»)").endswith((".", "!", "?", "…")):
            return e
    return clip.speech_end


def synth_episode(engine: Engine, series: dict, ep: dict, attempts: dict[int, int], workers: int = 3,
                  prev_clips: dict[int, Clip] | None = None) -> dict[int, Clip]:
    lines = spoken_lines(ep)
    clips: dict[int, Clip] = {}
    todo = []
    for i in range(len(lines)):
        att = attempts.get(i, 0)
        if prev_clips and i in prev_clips and prev_clips[i].attempt == att:
            clips[i] = prev_clips[i]
        else:
            todo.append(i)
    with ThreadPoolExecutor(max_workers=max(1, workers)) as ex:
        futs = {i: ex.submit(make_clip, engine, series, ep, i, attempts.get(i, 0)) for i in todo}
        for i, f in futs.items():
            clips[i] = f.result()
    # KANCA: ilk cümle 2. saniyede bitmiş olmalı
    hk = series.get("hook") or {}
    t0, max_end = float(hk.get("first_word_at", 0.1)), float(hk.get("max_end", 2.0))
    if engine.kind == "elevenlabs":
        for _ in range(2):
            c = clips[0]
            fe = t0 + first_sentence_end(lines[0], c)
            if fe <= max_end + 0.02:
                break
            need = (fe - t0) / (max_end - t0 - 0.03)
            sp = float(min(1.2, c.speed * need * 1.02))
            if sp <= c.speed + 0.005:
                break
            log(f"  kanca {fe:.2f} sn'de bitiyor (> {max_end}); hız {c.speed:.2f} → {sp:.2f} ile yeniden üretiliyor")
            clips[0] = make_clip(engine, series, ep, 0, attempts.get(0, 0), speed_override=sp)
    return clips


# ----------------------------------------------------------------- zaman çizelgesi
def _sfx_list(v) -> list[dict]:
    out = []
    for s in v or []:
        out.append({"type": s} if isinstance(s, str) else dict(s))
    return out


def layout(series: dict, ep: dict, clips: dict[int, Clip]) -> dict:
    hk = series.get("hook") or {}
    t = 0.0
    k = 0
    prev_who = None
    note_gap = False
    lines_out, notes_out, sfx = [], [], []
    for s in _sfx_list(ep.get("hook_sfx")):
        # ilk kare: vuruş + motif; kanca cümlesinin üstüne çıkmasın diye varsayılan seviye düşük
        sfx.append({"gain": 0.5 if s["type"] == "braam" else 0.8, **s, "t": float(s.get("at", 0.0))})
    for it in ep["lines"]:
        if "say" in it:
            c = clips[k]
            if k == 0:
                start = float(hk.get("first_word_at", 0.1))
            else:
                g = it.get("gap")
                if g is None:
                    g = 0.12 if note_gap else (0.24 if it["who"] == prev_who else 0.36)
                start = t + float(g)
            spans = [(start + a, start + b) for a, b in c.spans]
            ln = {"i": k, "who": it["who"], "role": role_of(series, ep, it["who"]), "text": it["say"], "start": start,
                  "end": start + c.speech_end, "display_words": display_words(it), "word_spans": spans, "fx": it.get("fx"),
                  "hook": k == 0, "cliff": bool(it.get("cliff")), "voice_note": it.get("note"), "voice_id": c.voice_id,
                  "model": c.model, "speed": round(c.speed, 3), "attempt": c.attempt}
            lines_out.append(ln)
            for s in _sfx_list(it.get("sfx")):
                if s.get("word"):
                    key = str(s["word"]).lower()
                    clean = [w.strip("“”\"'.,!?…:;").lower() for w in ln["display_words"]]
                    wi = next((j for j, w in enumerate(clean) if w == key), None)
                    if wi is None:
                        wi = next((j for j, w in enumerate(clean) if w.startswith(key)), 0)
                    tt = spans[wi][0] + float(s.get("at", 0.0))
                elif s.get("after"):
                    tt = ln["end"] + 0.05 + float(s.get("at", 0.0))
                else:
                    tt = start + float(s.get("at", 0.0))
                sfx.append({**s, "t": tt})
            t = ln["end"]
            prev_who = it["who"]
            note_gap = False
            k += 1
        elif "note" in it:
            notes_out.append({"t": t, "text": it["note"]})
            for s in _sfx_list(it.get("sfx")):
                sfx.append({**s, "t": t + float(s.get("at", 0.0))})
            g = float(it.get("gap", 0.0))
            t += g
            note_gap = g > 0
    last = lines_out[-1]
    end_sfx = ep.get("end_sfx", True)
    tail = 2.6 if (last["cliff"] and end_sfx) else 1.8
    if ep.get("next") is None and end_sfx is False:
        tail = 2.2
    return {"lines": lines_out, "notes": notes_out, "sfx": sfx, "duration": round(last["end"] + tail, 3), "end_sfx": end_sfx}


# ----------------------------------------------------------------- miks
def voice_track(tl: dict, clips: dict[int, Clip]) -> np.ndarray:
    n = int((tl["duration"] + 3) * SR)
    v = np.zeros(n)
    for ln in tl["lines"]:
        a = clips[ln["i"]].audio
        i = int(ln["start"] * SR)
        j = min(n, i + len(a))
        v[i:j] += a[: j - i]
    return v[: int(tl["duration"] * SR)]


def music_bed(tl: dict, mood: str, seed: int) -> np.ndarray:
    dur = tl["duration"]
    n = int(dur * SR)
    t = np.arange(n) / SR
    dr = SS.drone(dur + 0.5, SS.ROOT, dark=0.0 if mood == "calm" else 1.0, seed=seed)[:n]
    rms = math.sqrt(float(np.mean(dr ** 2)) + 1e-12)
    dr = dr * (10 ** (-30 / 20) / rms)
    # gerilim bölüm boyunca yavaşça artar, kancada tam seviyede başlar
    env = 0.75 + 0.35 * (t / max(1.0, dur))
    env[: int(0.08 * SR)] *= np.linspace(0, 1, int(0.08 * SR))
    out = dr * env[:, None]
    # alt nabız (kalp atışı gibi derin, her 1,6 sn) — gerilim bölümlerinde
    if mood != "calm":
        for st in np.arange(0.0, dur - 0.5, 1.6):
            S.add_at(out, S.stereo(S.lp(S._kick(), 160)), st, 0.12)
    else:
        for st in np.arange(2.0, dur - 3.0, 7.0):
            S.add_at(out, FX.musicbox(), st, 0.05)
    return out


def sfx_bus(tl: dict) -> tuple[np.ndarray, np.ndarray]:
    n = int(tl["duration"] * SR)
    shots = np.zeros((n + int(4 * SR), 2))
    amb = np.zeros_like(shots)
    for s in tl["sfx"]:
        kind = s["type"]
        x = FX.render(kind, s)
        g = float(s.get("gain", 1.0))
        S.add_at(amb if kind in FX.AMBIENT else shots, x, s["t"], g)
    # bölüm sonu merak kancası: yükselen gerilim → son cümleden sonra vuruş + sub-drop + saat tıkırtısı
    last = tl["lines"][-1]
    if last["cliff"] and tl["end_sfx"]:
        S.add_at(shots, FX.render("riser", {"dur": 1.5}), last["start"] - 1.5, 0.45)
        S.add_at(shots, FX.render("braam"), last["end"] + 0.06, 0.95)
        S.add_at(shots, FX.render("subdrop"), last["end"] + 0.06, 0.7)
        S.add_at(shots, FX.render("ticks", {"count": 3, "every": 0.5}), last["end"] + 0.85, 0.45)
    return shots[:n], amb[:n]


def measure_lufs(x: np.ndarray, tmp: Path) -> float:
    write_wav(tmp, x)
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(tmp), "-af", "loudnorm=I=-14:TP=-1:LRA=11:print_format=json",
                        "-f", "null", "-"], capture_output=True, text=True)
    txt = r.stderr
    try:
        js = json.loads(txt[txt.rindex("{"): txt.rindex("}") + 1])
        return float(js["input_i"])
    except Exception:
        return -23.0
    finally:
        tmp.unlink(missing_ok=True)


def mix(tl: dict, vox_mono: np.ndarray, mood: str, seed: int, target: float, tmpdir: Path) -> dict[str, np.ndarray]:
    n = len(vox_mono)
    vox = S.process_voice(vox_mono)[:n]
    mus = music_bed(tl, mood, seed)[:n]
    shots, amb = sfx_bus(tl)
    env = S.envelope_follow(vox_mono, 0.02, 0.4)
    thr = np.percentile(env[env > 1e-4], 55) if np.any(env > 1e-4) else 0.05
    duck = np.clip(env / (thr + 1e-9), 0, 1)
    mus_b = mus * (1 - 0.6 * duck)[:, None]
    amb_b = amb * 0.55 * (1 - 0.45 * duck)[:, None]
    shots_b = shots * 0.42 * (1 - 0.55 * duck)[:, None]   # efektler konuşmanın altında kısılır (kanca anlaşılsın)
    bed = mus_b + amb_b + shots_b
    full = vox + bed
    full = S.hp(full, 28, 2)
    li = measure_lufs(full, tmpdir / "_m.wav")
    g = 10 ** ((target - li) / 20)
    fo = int(0.35 * SR)
    out = {}
    for name, x in (("miks", full), ("ses", vox), ("fon", bed)):
        y = x * g
        y[-fo:] *= np.linspace(1, 0, fo)[:, None]
        out[name] = S.limiter(y, 0.89)
    return out


def encode_mp3(x: np.ndarray, path: Path, tmpdir: Path, kbps: int = 192):
    w = tmpdir / (path.stem + ".wav")
    write_wav(w, x)
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(w), "-c:a", "libmp3lame", "-b:a", f"{kbps}k",
                    "-ar", "48000", str(path)], check=True)
    return w


# ----------------------------------------------------------------- kalite kontrolü (Speech-to-Text)
def _norm_tr(w: str) -> str:
    w = w.replace("İ", "i").replace("I", "ı").lower()
    w = re.sub(r"[\"“”'’`.,!?…:;()\-–—\[\]]", "", w)
    if w.isdigit():
        w = number_words(w).replace(" ", "")
    return w


def _wer(ref: list[str], hyp: list[str]) -> float:
    r = [x for x in (_norm_tr(w) for w in ref) if x]
    h = [x for x in (_norm_tr(w) for w in hyp) if x]
    if not r:
        return 0.0
    # sayıların yazımı STT'de birleşik/ayrık olabilir → harf dizisi üzerinden de karşılaştır
    d = np.zeros((len(r) + 1, len(h) + 1), int)
    d[:, 0] = np.arange(len(r) + 1); d[0, :] = np.arange(len(h) + 1)
    for i in range(1, len(r) + 1):
        for j in range(1, len(h) + 1):
            d[i, j] = min(d[i - 1, j] + 1, d[i, j - 1] + 1, d[i - 1, j - 1] + (0 if r[i - 1] == h[j - 1] else 1))
    wer = d[len(r), len(h)] / len(r)
    if "".join(r) == "".join(h):
        wer = 0.0
    return float(wer)


def stt_words(mp3: Path) -> list[dict]:
    data = mp3.read_bytes()
    last = None
    for model in ("scribe_v2", "scribe_v1"):
        b = uuid.uuid4().hex
        body = io.BytesIO()
        for k, v in (("model_id", model), ("language_code", "tr"), ("timestamps_granularity", "word"), ("tag_audio_events", "false"),
                     ("diarize", "false")):
            body.write(f"--{b}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode())
        body.write(f"--{b}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{mp3.name}\"\r\nContent-Type: audio/mpeg\r\n\r\n".encode())
        body.write(data)
        body.write(f"\r\n--{b}--\r\n".encode())
        req = urllib.request.Request(EL_API + "/v1/speech-to-text", data=body.getvalue(), method="POST")
        req.add_header("Content-Type", f"multipart/form-data; boundary={b}")
        req.add_header("xi-api-key", _el_key() or "proxy-injected")
        for attempt in range(4):
            try:
                with urllib.request.urlopen(req, timeout=300) as r:
                    js = json.loads(r.read())
                return [w for w in js.get("words", []) if w.get("type", "word") == "word"]
            except urllib.error.HTTPError as e:
                last = f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:300]}"
                if e.code in (429,) or e.code >= 500:
                    time.sleep(5 * 2 ** attempt)
                    continue
                break
            except (urllib.error.URLError, TimeoutError) as e:
                last = str(e)
                time.sleep(5 * 2 ** attempt)
        log(f"  STT ({model}) olmadı: {last}")
    raise RuntimeError(f"Speech-to-Text başarısız: {last}")


def qa_lines(tl: dict, words: list[dict]) -> dict[int, dict]:
    res = {}
    for ln in tl["lines"]:
        a, b = ln["start"] - 0.15, ln["end"] + 0.15
        hyp = [w["text"] for w in words if a <= (w.get("start", 0) + w.get("end", 0)) / 2 <= b]
        ref = ln["display_words"]
        wer = _wer(ref, hyp)
        n_ref = len([x for x in (_norm_tr(w) for w in ref) if x])
        bad = (wer > 0.34 and n_ref >= 3) or (n_ref < 3 and not hyp)
        res[ln["i"]] = {"wer": round(wer, 3), "heard": " ".join(hyp), "bad": bool(bad)}
    return res


# ----------------------------------------------------------------- bölüm üretimi
def produce_episode(engine: Engine, series: dict, ep: dict, out_root: Path, *, qa: bool, max_attempts: int, video: bool,
                    fonts: Path | None, bg: Path | None, workers: int) -> dict:
    sid = series.get("short_id", "47s")
    n = ep["n"]
    tag = f"{sid}-b{n:02d}"
    od = out_root / f"b{n:02d}"
    od.mkdir(parents=True, exist_ok=True)
    tmp = od / "_tmp"; tmp.mkdir(exist_ok=True)
    log(f"Bölüm {n} — {ep['title']} ({len(spoken_lines(ep))} satır)")
    c0 = engine.chars
    attempts: dict[int, int] = {}
    clips = synth_episode(engine, series, ep, attempts, workers)
    qa_res: dict[int, dict] = {}
    best: dict[int, tuple[float, int, dict]] = {}
    if qa and engine.kind == "elevenlabs":
        for rnd in range(max_attempts):
            tl = layout(series, ep, clips)
            v = voice_track(tl, clips)
            mp3 = tmp / "qa.mp3"
            encode_mp3(np.stack([v, v], axis=1) * 0.9 / (np.max(np.abs(v)) + 1e-9), mp3, tmp, 96)
            try:
                words = stt_words(mp3)
            except Exception as e:
                log(f"  kalite kontrolü atlandı: {str(e)[:200]}")
                qa_res = {}
                break
            qa_res = qa_lines(tl, words)
            for i, r in qa_res.items():
                if i not in best or r["wer"] < best[i][0]:
                    best[i] = (r["wer"], clips[i].attempt, {**r, "attempt": clips[i].attempt})
            bad = [i for i, r in qa_res.items() if r["bad"] and attempts.get(i, 0) + 1 < max_attempts]
            log(f"  kalite kontrolü tur {rnd + 1}: ort. WER {np.mean([r['wer'] for r in qa_res.values()]):.3f}; "
                f"yeniden üretilecek: {[i + 1 for i in bad] or 'yok'}")
            if not bad:
                break
            for i in bad:
                log(f"    satır {i + 1}: beklenen “{spoken_lines(ep)[i]['say']}” · duyulan “{qa_res[i]['heard']}”")
                attempts[i] = attempts.get(i, 0) + 1
            clips = synth_episode(engine, series, ep, attempts, workers, prev_clips=clips)
        # her satırın en iyi denemesini kullan (önbellekte, ek kredi yok)
        if best:
            final_att = {i: b[1] for i, b in best.items()}
            if any(clips[i].attempt != a for i, a in final_att.items()):
                clips = synth_episode(engine, series, ep, final_att, workers, prev_clips=clips)
            qa_res = {i: b[2] for i, b in best.items()}
    tl = layout(series, ep, clips)
    vox = voice_track(tl, clips)
    mood = ep.get("mood", "tension")
    stems = mix(tl, vox, mood, n, float(series.get("loudness", -14)), tmp)
    files = {}
    for name, x in stems.items():
        p = od / f"{tag}-{name}.mp3"
        w = encode_mp3(x, p, tmp)
        files[name] = p
        if name == "miks":
            shutil.move(str(w), od / f"{tag}-miks.wav")
    # altyazı + kurgu tablosu + paylaşım
    M.write_srt(tl["lines"], od / f"{tag}-altyazi.srt")
    label = ep.get("label") or (f"BÖLÜM {n} · {ep.get('day', '')}" if n <= 15 else ep.get("title", ""))
    nxt = ep.get("next")
    end_text = f"DEVAMI → BÖLÜM {n + 1}\n{M.turkish_upper(nxt)}" if nxt else ("SON" if n == 15 else None)
    M.write_ass(ep, tl["lines"], tl["duration"], od / f"{tag}.ass", label, end_text)
    rows = []
    for nt in tl["notes"]:
        rows.append({"t0": nt["t"], "t1": None, "kind": "goruntu", "text": nt["text"]})
    for ln in tl["lines"]:
        role = ln["role"]
        rows.append({"t0": ln["start"], "t1": ln["end"], "kind": "satir", "who": ln["who"], "voice": role, "text": ln["text"],
                     "voice_note": ln.get("voice_note") if ln.get("voice_note") and "(" in str(ln.get("voice_note")) else None})
    for s in tl["sfx"]:
        rows.append({"t0": s["t"], "t1": None, "kind": "efekt", "text": s["type"]})
    order = {"goruntu": 0, "efekt": 1, "satir": 2}
    rows.sort(key=lambda r: (round(r["t0"], 2), order[r["kind"]]))
    M.write_cue_sheet(rows, od / f"{tag}-kurgu.csv", od / f"{tag}-kurgu.txt",
                      f"{series['title']} — Bölüm {n}: {ep['title']} · {tl['duration']:.1f} sn")
    hook_text = tl["lines"][0]["text"]
    title = M.write_post(ep, series, hook_text, od / f"{tag}-paylasim.txt", 15)
    if video and fonts is not None and bg is not None:
        log("  önizleme videosu (9:16, altyazılı) kodlanıyor")
        M.render_preview(od / f"{tag}-miks.wav", od / f"{tag}.ass", fonts, bg, od / f"{tag}-onizleme.mp4")
        M.still(od / f"{tag}-onizleme.mp4", 0.0, od / f"{tag}-ilk-kare.jpg")
    (od / f"{tag}-miks.wav").unlink(missing_ok=True)
    shutil.rmtree(tmp, ignore_errors=True)
    l0 = tl["lines"][0]
    fe = l0["start"] + first_sentence_end(spoken_lines(ep)[0], clips[0])
    rep = {
        "n": n, "title": ep["title"], "tag": tag, "youtube_title": title, "duration": tl["duration"], "lines": len(tl["lines"]),
        "hook": {"text": l0["text"], "start": round(l0["start"], 2), "first_sentence_end": round(fe, 2), "end": round(l0["end"], 2),
                 "speed": l0["speed"], "ok": fe <= float((series.get("hook") or {}).get("max_end", 2.0)) + 0.05},
        "chars": engine.chars - c0, "qa": {str(k + 1): v for k, v in qa_res.items()},
        "wer_mean": round(float(np.mean([v["wer"] for v in qa_res.values()])), 3) if qa_res else None,
        "roles": sorted({ln["role"] for ln in tl["lines"]}),
    }
    (od / "timeline.json").write_text(json.dumps({**tl, "report": rep}, ensure_ascii=False, indent=1, default=_jsonable), encoding="utf-8")
    log(f"  tamam: {tl['duration']:.1f} sn · kanca ilk cümle {fe:.2f} sn'de bitiyor · {rep['chars']} karakter")
    return rep


def write_report(series: dict, reps: list[dict], lock: dict, path_md: Path, path_json: Path, credits: dict | None):
    path_json.write_text(json.dumps({"episodes": reps, "voices": lock, "credits": credits}, ensure_ascii=False, indent=2, default=_jsonable), encoding="utf-8")
    L = [f"# {series['title']} — seslendirme raporu", "",
         f"Üretim: {time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime())} · model `{series.get('model')}` · hedef {series.get('loudness', -14)} LUFS", ""]
    if credits:
        L += [f"ElevenLabs kredisi: bu çalıştırmada ~{credits.get('used_this_run', '?')} karakter · kalan {credits.get('remaining', '?')}", ""]
    L += ["## Bölümler", "", "| # | Bölüm | Süre | Kanca (ilk cümle biter) | Satır | Ort. WER | Karakter |", "|---|---|---|---|---|---|---|"]
    for r in reps:
        hk = r["hook"]
        mark = "✅" if hk["ok"] else "⚠️"
        L.append(f"| {r['n']} | {r['title']} | {r['duration']:.1f} sn | {mark} {hk['first_sentence_end']:.2f} sn — “{hk['text']}” | {r['lines']} | "
                 f"{'' if r['wer_mean'] is None else r['wer_mean']} | {r['chars']} |")
    L += ["", "## Oyuncular (ElevenLabs sesleri)", "", "| Rol | Ses | Kaynak | Ön dinleme |", "|---|---|---|---|"]
    for role, v in lock.items():
        spec = (series.get("roles") or {}).get(role) or {}
        prev = f"[dinle]({v['preview_url']})" if v.get("preview_url") else ""
        L.append(f"| {spec.get('label', role)} | {v.get('name')} (`{v.get('voice_id')}`) | {v.get('source')} | {prev} |")
    bad = [(r["n"], k, q) for r in reps for k, q in (r.get("qa") or {}).items() if q.get("bad")]
    if bad:
        L += ["", "## Kontrol edilmesi önerilen satırlar (STT ile farklı duyuldu)", ""]
        for n, k, q in bad:
            L.append(f"- Bölüm {n}, satır {k}: duyulan “{q['heard']}” (WER {q['wer']})")
    L += ["", "Bir sesi değiştirmek için `series.yaml` → `roles.<rol>.voice_id` yazıp yeniden çalıştırın; "
          "değişmeyen satırlar önbellekten gelir (yeniden kredi harcanmaz)."]
    path_md.write_text("\n".join(L) + "\n", encoding="utf-8")


def subscription() -> dict | None:
    try:
        s = _el_request("GET", "/v1/user/subscription", retries=2)
        used, limit = s.get("character_count", 0), s.get("character_limit", 0)
        return {"tier": s.get("tier"), "used": used, "limit": limit, "remaining": limit - used,
                "voice_slots": f"{s.get('voice_slots_used', '?')}/{s.get('voice_limit', '?')}"}
    except Exception as e:
        log(f"abonelik bilgisi alınamadı: {str(e)[:200]}")
        return None


FX_KINDS = {"phone", "message", "tv", "megaphone", "whisper", "ethereal", "underwater"}


def validate(series: dict, eps: list[dict]) -> list[str]:
    """Kredi harcamadan önce senaryo hatalarını bulur (bilinmeyen rol / efekt / filtre, boş satır)."""
    errs = []
    roles = set((series.get("roles") or {}).keys())
    for ep in eps:
        where = f"{ep['_file']}"
        if not spoken_lines(ep):
            errs.append(f"{where}: hiç konuşma satırı yok")
            continue
        if "say" not in next(x for x in ep["lines"] if "say" in x or "note" in x) and ep["lines"][0].get("gap"):
            errs.append(f"{where}: ilk görüntü yönergesinde gap olmamalı (kanca 0,1 sn'de başlar)")
        for s in _sfx_list(ep.get("hook_sfx")):
            if s["type"] not in FX.REGISTRY:
                errs.append(f"{where}: hook_sfx bilinmeyen efekt '{s['type']}'")
        for k, it in enumerate(ep["lines"], 1):
            if "say" not in it and "note" not in it:
                errs.append(f"{where} öğe {k}: 'say' ya da 'note' gerekli")
            if "say" in it:
                if not str(it["say"]).strip():
                    errs.append(f"{where} öğe {k}: boş satır")
                r = role_of(series, ep, it.get("who", ""))
                if r not in roles:
                    errs.append(f"{where} öğe {k}: '{it.get('who')}' → '{r}' rolü series.yaml'da yok")
                if it.get("fx") and it["fx"] not in FX_KINDS:
                    errs.append(f"{where} öğe {k}: bilinmeyen ses filtresi '{it['fx']}'")
                if it.get("tts") and len(it["tts"].split()) != len(it["say"].split()):
                    errs.append(f"{where} öğe {k}: 'tts' ile 'say' kelime sayısı aynı olmalı (altyazı senkronu)")
            for s in _sfx_list(it.get("sfx")):
                if s["type"] not in FX.REGISTRY:
                    errs.append(f"{where} öğe {k}: bilinmeyen efekt '{s['type']}'")
    return errs


def run(sdir: Path, episodes: list[int] | None, engine_kind: str, out: Path, qa: bool, max_attempts: int, video: bool,
        workers: int, recast: list[str] | None = None) -> list[dict]:
    series, eps = load_series(sdir)
    errs = validate(series, eps)
    if errs:
        raise SystemExit("Senaryo hataları:\n  " + "\n  ".join(errs))
    lock_path = sdir / "voices.lock.json"
    lock = json.loads(lock_path.read_text(encoding="utf-8")) if lock_path.exists() else {}
    sub0 = None
    if engine_kind == "elevenlabs":
        sub0 = subscription()
        if sub0:
            log(f"ElevenLabs: paket={sub0['tier']} kalan={sub0['remaining']} / {sub0['limit']} · ses yuvası {sub0['voice_slots']}")
        from .vo_cast import cast
        lock = cast(series, lock_path, recast=recast)
    engine = Engine(engine_kind, series, lock)
    out_root = out / series["id"]
    out_root.mkdir(parents=True, exist_ok=True)
    fonts = bg = None
    if video:
        fonts = M.prepare_fonts(out_root / "_fonts")
        bg = out_root / "_bg.png"
        M.background_png(bg)
    sel = [e for e in eps if not episodes or e["n"] in episodes]
    need = sum(len(tts_text(x)) for e in sel for x in spoken_lines(e))
    log(f"{len(sel)} bölüm · ~{need} karakter seslendirilecek (önbellekte olanlar kredi harcamaz)")
    reps = []
    for ep in sel:
        if engine_kind == "elevenlabs" and sub0 and isinstance(sub0.get("remaining"), int):
            left = sub0["remaining"] - engine.chars
            ep_need = sum(len(tts_text(x)) for x in spoken_lines(ep))
            if left < ep_need * 1.15:
                log(f"⚠️ kalan kredi ({left}) bölüm {ep['n']} için yetmeyebilir ({ep_need}); durduruluyor")
                break
        reps.append(produce_episode(engine, series, ep, out_root, qa=qa, max_attempts=max_attempts, video=video,
                                    fonts=fonts, bg=bg, workers=workers))
    sub1 = subscription() if engine_kind == "elevenlabs" else None
    credits = None
    if sub1:
        credits = {"tier": sub1["tier"], "remaining": sub1["remaining"], "limit": sub1["limit"],
                   "used_this_run": (sub1["used"] - sub0["used"]) if sub0 else engine.chars}
    write_report(series, reps, lock, out_root / "rapor.md", out_root / "rapor.json", credits)
    return reps


def main(argv=None):
    ap = argparse.ArgumentParser(prog="viral.voiceover")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("series_dir")
    r.add_argument("--episodes", default="", help="ör. 1,2,3 (boş = hepsi)")
    r.add_argument("--engine", default="elevenlabs", choices=["elevenlabs", "piper", "none"])
    r.add_argument("--out", default="output")
    r.add_argument("--qa", action=argparse.BooleanOptionalAction, default=True)
    r.add_argument("--max-attempts", type=int, default=3)
    r.add_argument("--video", action=argparse.BooleanOptionalAction, default=True)
    r.add_argument("--workers", type=int, default=int(os.environ.get("VO_WORKERS", "3")))
    r.add_argument("--recast", default="", help="yeniden seçilecek roller, ör. defne,murat")
    c = sub.add_parser("cast")
    c.add_argument("series_dir")
    c.add_argument("--recast", default="")
    sub.add_parser("status")
    a = ap.parse_args(argv)
    if a.cmd == "run":
        eps = [int(x) for x in a.episodes.split(",") if x.strip()]
        run(Path(a.series_dir), eps or None, a.engine, Path(a.out), a.qa, a.max_attempts, a.video, a.workers,
            [x for x in a.recast.split(",") if x])
    elif a.cmd == "cast":
        from .vo_cast import cast
        series, _ = load_series(Path(a.series_dir))
        cast(series, Path(a.series_dir) / "voices.lock.json", recast=[x for x in a.recast.split(",") if x])
    elif a.cmd == "status":
        print(subscription())
    return 0


if __name__ == "__main__":
    sys.exit(main())
