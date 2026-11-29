"""Çizimli mini dizi videosu: ElevenLabs görsel API'siyle sahne çizimleri + seslendirmeye oturan kurgu.

Akış (bölüm başına):
  1. Karakter referans çizimleri (bir kez): gorsel/karakterler/<id>.jpg
  2. Sahne çizimleri: gorsel/bNN.yaml'daki her çekim için, ekrandaki karakterlerin referans çizimleri ve o mekânın
     daha önce çizilmiş hâli referans verilerek üretilir → yüzler ve mekânlar bölümden bölüme aynı kalır.
  3. Kurgu: çizimler seslendirmenin zaman çizelgesine (cikti/bNN-timeline.json) oturtulur; yavaş yakınlaşma/
     kaydırma, darbe efektlerinde sarsıntı, silah/çarpışmada flaş, kalp atışında nabız; ilk karede kanca.
  4. Altyazı (kelime senkronlu) + hazır ses miksi → 1080×1920 MP4.

  python -m viral.visuals run content/series/47-saniye --episodes 1 --audio-dir audio
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import math
import os
import re
import subprocess
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import yaml

from . import vo_media as M
from .tts import _el_request

W, H, FPS = 1080, 1920, 30
XFADE = 0.22
COMPOSE = ("Vertical 9:16 smartphone frame, cinematic composition. Keep the main subject in the middle of the frame; "
           "the upper quarter and the lower quarter of the frame should be simple and darker (subtitles are placed there). "
           "Absolutely no text, no letters, no numbers, no readable signs, no logos, no captions, no watermark anywhere.")
SHEET_STYLE = ("Painterly cinematic graphic-novel illustration style of a premium animated crime drama, realistic adult "
               "proportions, detailed expressive face, visible brush texture")
SOFTEN = "Tasteful, non-graphic, PG-13 dramatic illustration; no blood, no injuries shown. "


def log(msg: str):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def _sha(*parts) -> str:
    return hashlib.sha1(json.dumps(parts, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]


def _file_sha(p: Path) -> str:
    return hashlib.sha1(p.read_bytes()).hexdigest()[:12]


# ----------------------------------------------------------------- ElevenLabs görsel API
def _subscription() -> dict | None:
    try:
        s = _el_request("GET", "/v1/user/subscription", retries=2)
        return {"used": s.get("character_count", 0), "limit": s.get("character_limit", 0),
                "remaining": s.get("character_limit", 0) - s.get("character_count", 0), "tier": s.get("tier")}
    except Exception as e:
        log(f"abonelik okunamadı: {str(e)[:160]}")
        return None


def generate_image(model: str, prompt: str, refs: list[Path], aspect: str, resolution: str | None, timeout: float = 420) -> bytes:
    body: dict = {"model_id": model, "prompt": prompt, "aspect_ratio": aspect}
    if resolution:
        body["resolution"] = resolution
    if refs:
        body["images"] = [{"type": "inline_base64", "content_base64": base64.b64encode(p.read_bytes()).decode(),
                           "mime_type": "image/jpeg"} for p in refs]
    gid = _el_request("POST", "/v1/flows/image", body, retries=4)["id"]
    t0 = time.time()
    delay = 3.0
    while True:
        time.sleep(delay)
        r = _el_request("GET", f"/v1/flows/image/{gid}", retries=4)
        st = r.get("status")
        if st == "completed":
            with urllib.request.urlopen(r["content_url"], timeout=120) as f:
                return f.read()
        if st == "failed":
            raise RuntimeError(f"görsel üretilemedi ({r.get('failure_reason')}): {r.get('error_message')}")
        if time.time() - t0 > timeout:
            raise RuntimeError(f"görsel zaman aşımı ({gid})")
        delay = min(8.0, delay * 1.3)


def to_jpeg(data: bytes, path: Path, max_side: int = 2048):
    import cv2
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise RuntimeError("indirilen görsel çözülemedi")
    h, w = img.shape[:2]
    if max(h, w) > max_side:
        s = max_side / max(h, w)
        img = cv2.resize(img, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
    path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(path), img, [cv2.IMWRITE_JPEG_QUALITY, 90])


# ----------------------------------------------------------------- çizim planı
class Gallery:
    """Üretilen tüm görsellerin dizini (repoda kalıcı): aynı istem + referans → yeniden kredi harcanmaz."""

    def __init__(self, gdir: Path, cfg: dict, dry: bool = False):
        self.dir = gdir
        self.cfg = cfg
        self.dry = dry
        self.index_p = gdir / "index.json"
        self.index = json.loads(self.index_p.read_text(encoding="utf-8")) if self.index_p.exists() else {}
        self.generated = 0
        self.failed: list[str] = []

    def save(self):
        self.index_p.write_text(json.dumps(self.index, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")

    def sheet_path(self, cid: str) -> Path:
        return self.dir / "karakterler" / f"{cid}.jpg"

    def loc_path(self, loc: str) -> Path:
        return self.dir / "mekanlar" / f"{loc}.jpg"

    def _job(self, name: str, path: Path, prompt: str, refs: list[Path], aspect: str) -> tuple[str, bool]:
        key = _sha(self.cfg["model"], self.cfg.get("resolution"), aspect, prompt, [_file_sha(r) for r in refs])
        if path.exists() and self.index.get(name, {}).get("key") == key:
            return name, True
        if self.dry:
            self._placeholder(path, name)
            self.index[name] = {"key": key, "prompt": prompt, "placeholder": True}
            return name, True
        for attempt, pr in enumerate((prompt, SOFTEN + prompt)):
            try:
                data = generate_image(self.cfg["model"], pr, refs, aspect, self.cfg.get("resolution"))
                to_jpeg(data, path)
                self.index[name] = {"key": key, "prompt": prompt, "model": self.cfg["model"], "refs": [r.name for r in refs],
                                    "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
                self.generated += 1
                log(f"  çizildi: {name}")
                return name, True
            except Exception as e:
                log(f"  {name}: {str(e)[:220]}" + (" — yumuşatılmış istemle tekrar" if attempt == 0 else ""))
        self.failed.append(name)
        return name, False

    def _placeholder(self, path: Path, name: str):
        import cv2
        rng = np.random.default_rng(int(hashlib.sha1(name.encode()).hexdigest()[:6], 16))
        c = rng.integers(30, 160, 3)
        img = np.zeros((1376, 768, 3), np.uint8); img[:] = c
        cv2.putText(img, name, (40, 680), cv2.FONT_HERSHEY_SIMPLEX, 1.4, (255, 255, 255), 3)
        path.parent.mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(path), img)

    def run_jobs(self, jobs: list[tuple], workers: int = 4) -> dict[str, bool]:
        out = {}
        with ThreadPoolExecutor(max_workers=workers) as ex:
            for name, ok in ex.map(lambda j: self._job(*j), jobs):
                out[name] = ok
        self.save()
        return out

    # karakter referans çizimleri
    def ensure_sheets(self, cids: list[str]):
        chars = self.cfg["characters"]
        jobs = []
        for cid in cids:
            c = chars[cid]
            prompt = (f"Character model sheet for an illustrated crime drama series. {c['desc']}. "
                      "Three views side by side on a plain light-grey studio background: full-body front view, full-body "
                      "three-quarter view, and a large head-and-shoulders close-up portrait with a neutral expression. Even, "
                      f"soft studio lighting so the face is clearly visible. {SHEET_STYLE}. No text, no labels, no captions.")
            jobs.append((f"karakter/{cid}", self.sheet_path(cid), prompt, [], self.cfg.get("sheet_aspect", "16:9")))
        if jobs:
            self.run_jobs(jobs)


def shot_prompt(cfg: dict, shot: dict, chars: list[str], loc_ref: bool) -> str:
    parts = [cfg["style"].strip()]
    k = 1
    refs_txt = []
    for cid in chars:
        c = cfg["characters"][cid]
        refs_txt.append(f"{c['name']}: {c['desc'].strip()}. Reference image {k} is {c['name']}'s character sheet: keep exactly the "
                        f"same face, hair, beard, body type and clothes" + (f" ({shot['wear'][cid]})" if cid in (shot.get('wear') or {}) else "") + ".")
        k += 1
    loc = shot.get("loc")
    if loc:
        parts.append(f"Setting: {cfg['locations'][loc]}.")
        if loc_ref:
            refs_txt.append(f"Reference image {k} shows this same place in an earlier shot: keep the same architecture, colors and lighting.")
    if refs_txt:
        parts.append("Characters and references: " + " ".join(refs_txt))
    parts.append("Shot: " + shot["p"].strip())
    parts.append(COMPOSE)
    return "\n".join(parts)


# ----------------------------------------------------------------- zamanlama
AT_RE = re.compile(r"^([NL])(\d+)(?::([^+\-]+))?([+-]\d+(?:\.\d+)?)?$")


def resolve_at(at, tl: dict) -> float:
    if isinstance(at, (int, float)):
        return float(at)
    m = AT_RE.match(str(at).strip())
    if not m:
        raise ValueError(f"geçersiz zaman: {at}")
    kind, idx, word, off = m.group(1), int(m.group(2)), m.group(3), float(m.group(4) or 0)
    if kind == "N":
        t = tl["notes"][idx - 1]["t"]
    else:
        ln = tl["lines"][idx - 1]
        t = ln["start"] - 0.12
        if word:
            key = word.lower()
            words = [w.strip("“”\"'.,!?…:;").lower() for w in ln["display_words"]]
            j = next((i for i, w in enumerate(words) if w == key), None)
            if j is None:
                j = next((i for i, w in enumerate(words) if w.startswith(key)), None)
            if j is None:
                raise ValueError(f"{at}: kelime bulunamadı")
            t = ln["word_spans"][j][0] - 0.05
    return max(0.0, t + off)


# ----------------------------------------------------------------- kurgu (kare çizimi)
MOVES = {
    "push_in": ((1.02, 0, 0), (1.14, 0, 0)),
    "pull_out": ((1.15, 0, 0), (1.03, 0, 0)),
    "pan_up": ((1.14, 0, 0.75), (1.14, 0, -0.75)),
    "pan_down": ((1.14, 0, -0.75), (1.14, 0, 0.75)),
    "pan_left": ((1.16, 0.7, 0), (1.16, -0.7, 0)),
    "pan_right": ((1.16, -0.7, 0), (1.16, 0.7, 0)),
    "drift": ((1.07, -0.25, 0.1), (1.11, 0.25, -0.1)),
    "static": ((1.05, 0, 0), (1.06, 0, 0)),
    "hook": ((1.20, 0, 0), (1.04, 0, 0)),
    "crash_in": ((1.0, 0, 0), (1.25, 0, 0)),
    "tight": ((1.30, 0, 0), (1.38, 0, 0)),
}
SHAKE = {"slam": 0.9, "punch": 1.0, "carcrash": 1.6, "gunshot": 1.4, "doorbang": 1.0, "pound": 0.7, "slap": 0.6,
         "impact": 1.0, "floodlight": 0.6, "screech": 0.5, "scatter": 0.3, "cuffs": 0.3}
FLASH = {"gunshot": 0.85, "carcrash": 0.6, "floodlight": 0.7, "newsting": 0.25, "lighter": 0.18, "unlock": 0.15}


def _ease(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


class Cutter:
    def __init__(self, shots: list[dict], tl: dict, images: list[Path]):
        import cv2
        self.cv2 = cv2
        self.shots = shots
        self.dur = tl["duration"]
        self.imgs = [cv2.imread(str(p), cv2.IMREAD_COLOR) for p in images]
        for i, im in enumerate(self.imgs):
            if im is None:
                raise RuntimeError(f"görsel okunamadı: {images[i]}")
        self.starts = [s["t"] for s in shots]
        self.ends = self.starts[1:] + [self.dur]
        # efekt olayları
        self.shakes, self.flashes, self.beats = [], [], []
        for s in tl.get("sfx", []):
            ty = s["type"]
            if ty in SHAKE:
                self.shakes.append((s["t"], SHAKE[ty] * float(s.get("gain", 1.0)) ** 0.5))
            if ty in FLASH:
                self.flashes.append((s["t"] + (0.02 if ty != "gunshot" else 0.0), FLASH[ty]))
            if ty == "heartbeat":
                for k in range(int(s.get("count", 3))):
                    self.beats.append(s["t"] + k * float(s.get("every", 0.82)))
        for i, sh in enumerate(shots):
            for f in sh.get("fx") or []:
                if f == "shake":
                    self.shakes.append((sh["t"], 1.0))
                elif f == "flash":
                    self.flashes.append((sh["t"], 0.7))
        # vinyet + altyazı bölgeleri için hafif karartma (önceden hesaplı)
        yy = np.linspace(0, 1, H)[:, None]
        xx = np.linspace(-1, 1, W)[None, :]
        r = np.sqrt(xx ** 2 * 0.8 + ((yy - 0.48) * 1.7) ** 2)
        vig = 1 - 0.42 * np.clip(r - 0.55, 0, 1) ** 1.3
        top = 1 - 0.28 * np.clip((0.16 - yy) / 0.16, 0, 1)
        bot = 1 - 0.38 * np.clip((yy - 0.56) / 0.3, 0, 1) * np.clip((0.97 - yy) / 0.1, 0.4, 1)
        self.mask = (vig * top * bot).astype(np.float32)[..., None]
        rng = np.random.default_rng(3)
        # sabit, ince doku (kâğıt/tuval hissi); karede değişen gren sıkıştırmayı bozar
        self.grain = cv2.resize(rng.normal(0, 2.2, (H // 2, W // 2)).astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)[..., None]

    def _shake_offset(self, t):
        dx = dy = 0.0
        for t0, a in self.shakes:
            d = t - t0
            if 0 <= d < 0.55:
                e = a * math.exp(-d * 7.0) * 22
                dx += e * math.sin(d * 71 + t0 * 3)
                dy += e * math.cos(d * 59 + t0 * 5)
        return dx, dy

    def _pulse(self, t):
        z = 0.0
        for tb in self.beats:
            for off, a in ((0.0, 1.0), (0.22, 0.6)):
                d = t - (tb + off)
                if -0.05 < d < 0.3:
                    z += 0.022 * a * math.exp(-((d - 0.03) / 0.07) ** 2)
        return z

    def _draw(self, i, t, extra_zoom, sx, sy):
        cv2 = self.cv2
        sh = self.shots[i]
        img = self.imgs[i]
        h, w = img.shape[:2]
        s0, s1 = self.starts[i], self.ends[i]
        mv = sh.get("move") or "drift"
        (z0, x0, y0), (z1, x1, y1) = MOVES.get(mv, MOVES["drift"])
        if mv == "hook":
            u = _ease(min(1.0, (t - s0) / 2.2)) * 0.85 + 0.15 * min(1.0, max(0.0, (t - s0) / max(0.1, s1 - s0)))
        else:
            u = _ease((t - s0) / max(0.1, s1 - s0 + XFADE))
        z = (z0 + (z1 - z0) * u) * (1 + extra_zoom)
        px = x0 + (x1 - x0) * u
        py = y0 + (y1 - y0) * u
        base = max(W / w, H / h)
        sc = base * z
        slack_x = max(0.0, w * sc - W) / 2
        slack_y = max(0.0, h * sc - H) / 2
        fx, fy = sh.get("focus", (0.5, 0.5))
        # odak noktası (0..1) görüntünün merkezinden kaydırma
        cx = W / 2 - sc * (w * fx) + px * slack_x + sx
        cy = H / 2 - sc * (h * fy) + py * slack_y + sy
        # kenar boşluğu kalmasın
        cx = min(0.0, max(W - w * sc, cx))
        cy = min(0.0, max(H - h * sc, cy))
        Mx = np.array([[sc, 0, cx], [0, sc, cy]], np.float32)
        return cv2.warpAffine(img, Mx, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

    def frame(self, n):
        t = n / FPS
        i = max(0, sum(1 for s in self.starts if s <= t + 1e-6) - 1)
        sx, sy = self._shake_offset(t)
        ez = self._pulse(t)
        f = self._draw(i, t, ez, sx, sy).astype(np.float32)
        d = t - self.starts[i]
        if i > 0 and d < XFADE and not self.shots[i].get("cut"):
            a = d / XFADE
            f = f * a + self._draw(i - 1, t, ez, sx, sy).astype(np.float32) * (1 - a)
        fl = 0.0
        for t0, a in self.flashes:
            dd = t - t0
            if 0 <= dd < 0.35:
                fl = max(fl, a * math.exp(-dd * 11))
        f = f * self.mask
        f += self.grain
        if fl > 0:
            f = f * (1 - fl) + 255 * fl
        return np.clip(f, 0, 255).astype(np.uint8)


def render(shots, tl, images, audio: Path, ass: Path, fonts: Path, out: Path):
    cut = Cutter(shots, tl, images)
    n_frames = int(math.ceil(tl["duration"] * FPS))
    vf = f"ass={ass.as_posix()}:fontsdir={fonts.as_posix()}"
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}",
           "-r", str(FPS), "-i", "pipe:0", "-i", str(audio), "-map", "0:v", "-map", "1:a", "-vf", vf,
           "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", "9M", "-bufsize", "18M", "-pix_fmt", "yuv420p", "-r", str(FPS),
           "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", str(out)]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    try:
        for n in range(n_frames):
            p.stdin.write(cut.frame(n).tobytes())
    finally:
        p.stdin.close()
        p.wait()
    if p.returncode != 0:
        raise RuntimeError("ffmpeg kodlama hatası")


# ----------------------------------------------------------------- bölüm
def episode_files(sdir: Path):
    series = yaml.safe_load((sdir / "series.yaml").read_text(encoding="utf-8"))
    eps = {}
    for f in series["episodes"]:
        ep = yaml.safe_load((sdir / f).read_text(encoding="utf-8"))
        eps[ep["n"]] = ep
    return series, eps


def plan_episode(gal: Gallery, sdir: Path, n: int, tl: dict) -> tuple[list[dict], list[tuple], list[tuple]]:
    spec = yaml.safe_load((sdir / "gorsel" / f"b{n:02d}.yaml").read_text(encoding="utf-8"))
    shots = []
    for k, s in enumerate(spec["shots"], 1):
        s = dict(s)
        s["t"] = resolve_at(s.get("at", 0), tl)
        s["name"] = f"b{n:02d}-s{k:02d}"
        s["path"] = gal.dir / "kareler" / f"{s['name']}.jpg"
        shots.append(s)
    shots.sort(key=lambda s: s["t"])
    shots[0]["t"] = 0.0
    dur = tl["duration"]
    # çok kısa çekim kalmasın (≥1,1 sn)
    for i in range(1, len(shots)):
        if shots[i]["t"] - shots[i - 1]["t"] < 1.1:
            nxt = shots[i + 1]["t"] if i + 1 < len(shots) else dur
            shots[i]["t"] = max(shots[i]["t"], min(shots[i - 1]["t"] + 1.1, nxt - 0.9))
    # uzun çekimleri aynı çizimden farklı kadrajlara böl (kelime başında kesme; kredi harcamaz)
    words = sorted(w[0] for ln in tl["lines"] for w in ln["word_spans"])
    alt = [("tight", (0.5, 0.40)), ("drift", (0.42, 0.5)), ("tight", (0.55, 0.45))]
    out = []
    for i, sh in enumerate(shots):
        out.append(sh)
        end = shots[i + 1]["t"] if i + 1 < len(shots) else dur
        d = end - sh["t"]
        if d <= 7.0 or sh.get("no_split"):
            continue
        parts = max(2, round(d / 4.8))
        prev_t = sh["t"]
        for j in range(1, parts):
            target = sh["t"] + d * j / parts
            cands = [w for w in words if prev_t + 2.0 < w < end - 2.0]
            if not cands:
                break
            tc = min(cands, key=lambda w: abs(w - target)) - 0.04
            mv, fc = alt[(j - 1) % len(alt)]
            out.append({"t": tc, "name": f"{sh['name']}-k{j}", "reuse": sh.get("reuse") or sh["name"], "move": mv, "focus": list(fc),
                        "cut": True, "sub": True, "path": sh["path"]})
            prev_t = tc
    return out


def shot_jobs(gal: Gallery, shots: list[dict]):
    """İki dalga: (1) mekân referansı hazır olanlar + her yeni mekânın ilk çekimi, (2) kalanlar."""
    w1, w2, first_of = [], [], {}
    for s in shots:
        if s.get("reuse"):
            continue
        loc = s.get("loc")
        has_ref = loc and gal.loc_path(loc).exists()
        if loc and not has_ref and loc not in first_of:
            first_of[loc] = s
            w1.append(s)
        elif loc and not has_ref:
            w2.append(s)
        else:
            w1.append(s)

    def job(s):
        chars = [c for c in (s.get("chars") or [])]
        refs = [gal.sheet_path(c) for c in chars]
        loc = s.get("loc")
        use_loc = bool(loc and gal.loc_path(loc).exists() and not s.get("no_loc_ref"))
        if use_loc:
            refs.append(gal.loc_path(loc))
        return (s["name"], s["path"], shot_prompt(gal.cfg, s, chars, use_loc), refs, gal.cfg.get("shot_aspect", "9:16"))
    return w1, w2, first_of, job


def produce(sdir: Path, n: int, gal: Gallery, audio_dir: Path, out_root: Path, fonts: Path, budget: dict | None) -> dict:
    series, eps = episode_files(sdir)
    ep = eps[n]
    tl = json.loads((sdir / "cikti" / f"b{n:02d}-timeline.json").read_text(encoding="utf-8"))
    shots = plan_episode(gal, sdir, n, tl)
    need_chars = sorted({c for s in shots for c in (s.get("chars") or [])})
    gal.ensure_sheets(need_chars)
    missing = [c for c in need_chars if not gal.sheet_path(c).exists()]
    if missing:
        raise RuntimeError(f"karakter çizimleri üretilemedi: {missing}")
    w1, w2, first_of, job = shot_jobs(gal, shots)
    todo = [s for s in w1 + w2 if not (s["path"].exists() and gal.index.get(s["name"]))]
    if budget is not None and budget.get("per_image") and budget.get("remaining") is not None:
        need = len(todo) * budget["per_image"] * 1.15
        if need > budget["remaining"] - budget.get("reserve", 300):
            raise SystemExit(f"⚠️ Kredi yetmiyor: bölüm {n} için ~{int(need)} kredi gerekli, kalan {budget['remaining']}")
    log(f"Bölüm {n}: {len(shots)} çekim, çizilecek {len(todo)}")
    gal.run_jobs([job(s) for s in w1])
    for loc, s in first_of.items():
        if s["path"].exists() and not gal.loc_path(loc).exists():
            gal.loc_path(loc).parent.mkdir(parents=True, exist_ok=True)
            gal.loc_path(loc).write_bytes(s["path"].read_bytes())
    gal.run_jobs([job(s) for s in w2])
    # tekrar kullanılan ya da üretilemeyen çekimler: önceki görseli kullan
    images = []
    for k, s in enumerate(shots):
        p = s["path"]
        if s.get("reuse"):
            p = gal.dir / "kareler" / f"{s['reuse']}.jpg"
        if not p.exists():
            p = images[-1] if images else (gal.loc_path(s["loc"]) if s.get("loc") else None)
            log(f"  ⚠️ {s['name']} yok; önceki görsel kullanılıyor")
        images.append(p)
    # altyazı + kurgu
    od = out_root / f"b{n:02d}"
    od.mkdir(parents=True, exist_ok=True)
    label = ep.get("label") or (f"BÖLÜM {n} · {ep.get('day', '')}" if n <= 15 else ep.get("title", ""))
    nxt = ep.get("next")
    end_text = f"DEVAMI → BÖLÜM {n + 1}\n{M.turkish_upper(nxt)}" if nxt else ("SON" if n == 15 else None)
    ass = od / f"47s-b{n:02d}-video.ass"
    M.write_ass(ep, tl["lines"], tl["duration"], ass, label, end_text, hook_y=0.20, cap_y=0.70, end_y=0.62)
    audio = audio_dir / f"47s-b{n:02d}-miks.mp3"
    out = od / f"47s-b{n:02d}-video.mp4"
    log(f"  kurgu + kodlama ({tl['duration']:.1f} sn)")
    render(shots, tl, images, audio, ass, fonts, out)
    M.still(out, 0.0, od / f"47s-b{n:02d}-kapak.jpg")
    return {"n": n, "title": ep["title"], "video": str(out), "shots": len(shots), "drawn": len(todo), "duration": tl["duration"]}


def publish(tag: str, files: list[Path], title: str):
    if not os.environ.get("GH_TOKEN"):
        return
    # paralel işler aynı Release'i aynı anda açmaya çalışabilir → birkaç deneme
    for k in range(5):
        if subprocess.run(["gh", "release", "view", tag], capture_output=True).returncode != 0:
            subprocess.run(["gh", "release", "create", tag, "--title", title, "--notes", "Çizimli mini dizi videoları (9:16)."], check=False)
        if subprocess.run(["gh", "release", "upload", tag, *map(str, files), "--clobber"]).returncode == 0:
            print(f"[yayın] {tag}: " + ", ".join(Path(f).name for f in files), flush=True)
            return
        time.sleep(5 + 7 * k)
    raise SystemExit(f"Release yüklemesi başarısız: {tag}")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="viral.visuals")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("series_dir")
    r.add_argument("--episodes", default="")
    r.add_argument("--audio-dir", default="audio")
    r.add_argument("--out", default="output/video")
    r.add_argument("--dry", action="store_true", help="görsel üretmeden yer tutucu görsellerle kurgu denemesi")
    r.add_argument("--publish", default="", help="Release etiketi (her bölüm bitince yüklenir)")
    a = ap.parse_args(argv)
    sdir = Path(a.series_dir)
    cfg = yaml.safe_load((sdir / "gorsel" / "gorsel.yaml").read_text(encoding="utf-8"))
    gal = Gallery(sdir / "gorsel", cfg, dry=a.dry)
    _, eps = episode_files(sdir)
    sel = [int(x) for x in a.episodes.split(",") if x.strip()] or sorted(eps)
    sel = [n for n in sel if (sdir / "gorsel" / f"b{n:02d}.yaml").exists()]
    fonts = M.prepare_fonts(Path(a.out) / "_fonts")
    out_root = Path(a.out)
    sub0 = None if a.dry else _subscription()
    budget = {"remaining": sub0["remaining"] if sub0 else None, "per_image": None, "reserve": 300}
    if sub0:
        log(f"ElevenLabs kredisi: kalan {sub0['remaining']} / {sub0['limit']}")
    reps = []
    for n in sel:
        before = _subscription() if not a.dry else None
        g0 = gal.generated
        try:
            rep = produce(sdir, n, gal, Path(a.audio_dir), out_root, fonts, budget if not a.dry else None)
        except SystemExit as e:
            log(str(e)); break
        after = _subscription() if not a.dry else None
        made = gal.generated - g0
        if before and after:
            spent = after["used"] - before["used"]
            rep["credits"] = spent
            budget["remaining"] = after["remaining"]
            if made:
                per = spent / made
                budget["per_image"] = max(budget.get("per_image") or 0, per) if budget.get("per_image") else per
                log(f"  {made} görsel · {spent} kredi (görsel başı ~{per:.0f}) · kalan {after['remaining']}")
        reps.append(rep)
        if a.publish:
            od = out_root / f"b{n:02d}"
            publish(a.publish, [od / f"47s-b{n:02d}-video.mp4", od / f"47s-b{n:02d}-kapak.jpg"], "47 Saniye — çizimli bölümler")
        log(f"Bölüm {n} hazır: {rep['video']}")
    (out_root / "rapor.json").write_text(json.dumps({"episodes": reps, "failed": gal.failed, "budget": budget}, ensure_ascii=False, indent=1),
                                         encoding="utf-8")
    gal.save()
    return 0


if __name__ == "__main__":
    sys.exit(main())
