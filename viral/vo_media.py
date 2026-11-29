"""Seslendirme çıktıları için altyazı (SRT / ASS), kurgu tablosu, önizleme videosu ve paylaşım metni.

Ekran düzeni (hikâye belgesi): dikey 9:16 · ortada büyük altyazı, satır başına 2–4 kelime · sol üstte küçük
"BÖLÜM X · GÜN Y" etiketi (seslendirilmez) · kanca cümlesi ilk karede ekranda yazılı (sesi kapalı izleyen de anlasın).
"""
from __future__ import annotations

import csv
import subprocess
from pathlib import Path

import numpy as np

from .script import turkish_upper

ROOT = Path(__file__).resolve().parent.parent
W, H = 1080, 1920
_PUNCT_END = (".", ",", "!", "?", "…", ":", ";", "—")


# ----------------------------------------------------------------- zaman biçimleri
def ts_srt(t: float) -> str:
    t = max(0.0, t)
    ms = int(round(t * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def ts_ass(t: float) -> str:
    t = max(0.0, t)
    cs = int(round(t * 100))
    return f"{cs // 360000:d}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def ts_mmss(t: float) -> str:
    t = max(0.0, t)
    return f"{int(t // 60):02d}:{t % 60:05.2f}"


# ----------------------------------------------------------------- altyazı öbekleri
def chunk_words(words: list[str], spans: list[tuple[float, float]], max_words: int = 4, max_chars: int = 22):
    """Satır başına 2–4 kelime; cümle/virgül sonunda ve uzunlukta böl, tek kelimelik yetim satır bırakma.

    [(kelimeler, [(s,e)...]), ...]"""
    ends_sent = lambda w: w.rstrip("\"'”»)").endswith((".", "!", "?", "…"))
    ends_any = lambda w: w.rstrip("\"'”»)").endswith(_PUNCT_END)
    width = lambda ws: sum(len(x) for x in ws) + len(ws) - 1
    out, cur, cs = [], [], []
    for w, sp in zip(words, spans):
        if cur and (len(cur) >= max_words or width(cur + [w]) > max_chars):
            out.append((cur, cs)); cur, cs = [], []
        cur.append(w); cs.append(sp)
        if ends_sent(w) or (ends_any(w) and len(cur) >= 2):
            out.append((cur, cs)); cur, cs = [], []
    if cur:
        out.append((cur, cs))
    # tek kelimelik öbekleri komşusuyla birleştir (cümle sınırını aşmadan, en fazla 5 kelime / 28 karakter)
    merged = []
    for ws, sp in out:
        prev = merged[-1] if merged else None
        if prev and len(ws) == 1 and not ends_any(prev[0][-1]):
            if width(prev[0] + ws) <= 26 and len(prev[0]) < 5:
                merged[-1] = (prev[0] + ws, prev[1] + sp)
                continue
            if len(prev[0]) >= 2:   # dengele: önceki öbeğin son kelimesini yetim kelimenin yanına al
                merged[-1] = (prev[0][:-1], prev[1][:-1])
                ws, sp = [prev[0][-1]] + ws, [prev[1][-1]] + sp
        merged.append((ws, sp))
    return merged


def captions(lines: list[dict]):
    """Satırlardan zamanlı öbekler: [{t0, t1, words, spans, who, kind, hook}]"""
    caps = []
    for k, ln in enumerate(lines):
        nxt = lines[k + 1]["start"] if k + 1 < len(lines) else ln["end"] + 1.5
        chunks = chunk_words(ln["display_words"], ln["word_spans"])
        for i, (ws, sps) in enumerate(chunks):
            t0 = sps[0][0]
            t1 = chunks[i + 1][1][0][0] if i + 1 < len(chunks) else min(nxt - 0.02, sps[-1][1] + 0.35)
            caps.append({"t0": t0, "t1": max(t1, t0 + 0.2), "words": ws, "spans": sps, "who": ln["who"], "fx": ln.get("fx"),
                         "hook": ln.get("hook", False)})
    return caps


def write_srt(lines: list[dict], path: Path):
    out = []
    for i, c in enumerate(captions(lines), 1):
        out.append(f"{i}\n{ts_srt(c['t0'])} --> {ts_srt(c['t1'])}\n{' '.join(c['words'])}\n")
    path.write_text("\n".join(out), encoding="utf-8")


# ----------------------------------------------------------------- ASS (videoya gömülü stil)
def _ass_color(hexrgb: str, alpha: int = 0) -> str:
    h = hexrgb.lstrip("#")
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"&H{alpha:02X}{b}{g}{r}".upper()


def _esc(s: str) -> str:
    return s.replace("\\", "\\\\").replace("{", "(").replace("}", ")")


def write_ass(ep: dict, lines: list[dict], duration: float, path: Path, label: str, end_text: str | None,
              hook_y: float = 0.40, cap_y: float = 0.58, end_y: float = 0.72):
    white, yellow, red, cyan = "#FFFFFF", "#FFD23F", "#FF3B4E", "#9FD8FF"
    hdr = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,VO Caption,92,{_ass_color(white)},{_ass_color(yellow)},{_ass_color('#000000')},{_ass_color('#000000', 0x60)},0,0,0,0,100,100,1,0,1,7,3,5,70,70,0,1
Style: Dlg,VO Caption,88,{_ass_color(yellow)},{_ass_color(white)},{_ass_color('#000000')},{_ass_color('#000000', 0x60)},0,0,0,0,100,100,1,0,1,7,3,5,70,70,0,1
Style: Msg,VO Caption,80,{_ass_color(cyan)},{_ass_color(white)},{_ass_color('#000000')},{_ass_color('#000000', 0x60)},0,1,0,0,100,100,1,0,1,6,3,5,90,90,0,1
Style: Hook,VO Title,150,{_ass_color(white)},{_ass_color(yellow)},{_ass_color('#000000')},{_ass_color('#000000', 0x40)},0,0,0,0,100,100,2,0,1,9,5,5,60,60,0,1
Style: Label,VO Caption,40,{_ass_color(white, 0x30)},{_ass_color(white)},{_ass_color('#000000')},{_ass_color('#000000', 0x80)},0,0,0,0,100,100,3,0,1,3,0,7,56,56,70,1
Style: Who,VO Caption,40,{_ass_color(yellow, 0x20)},{_ass_color(white)},{_ass_color('#000000')},{_ass_color('#000000', 0x80)},0,0,0,0,100,100,4,0,1,3,0,5,70,70,0,1
Style: End,VO Title,96,{_ass_color(white)},{_ass_color(yellow)},{_ass_color('#000000')},{_ass_color('#000000', 0x40)},0,0,0,0,100,100,2,0,1,7,3,5,80,80,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    ev.append(f"Dialogue: 5,{ts_ass(0)},{ts_ass(duration)},Label,,0,0,0,,{_esc(label)}")
    caps = captions(lines)
    hook_line = lines[0] if lines else None
    hook_end = hook_line["end"] + 0.25 if hook_line else 0
    if hook_line:
        # İLK KARE: kanca cümlesi büyük harflerle, 0. saniyeden itibaren ekranda (kelimeler sesle birlikte parlar)
        words = hook_line["display_words"]; sps = hook_line["word_spans"]
        t_prev = 0.0
        for i in range(len(words) + 1):
            t_a = 0.0 if i == 0 else sps[i - 1][0]
            t_b = sps[i][0] if i < len(words) else hook_end
            if t_b <= t_a:
                continue
            parts = []
            for j, w in enumerate(words):
                wu = _esc(turkish_upper(w))
                parts.append(("{\\c" + _ass_color(yellow) + "}" + wu + "{\\c" + _ass_color(white) + "}") if j == i - 1 else wu)
            pop = "{\\fscx104\\fscy104}" if i == 0 else ""
            ev.append(f"Dialogue: 3,{ts_ass(t_a)},{ts_ass(t_b)},Hook,,0,0,0,,{{\\pos({W // 2},{int(H * hook_y)})}}{pop}{' '.join(parts)}")
            t_prev = t_b
    for c in caps:
        if c["hook"]:
            continue
        style = "Msg" if c["fx"] in ("message",) else ("Cap" if c["who"] == "ANLATICI" else "Dlg")
        base = white if style == "Cap" else (cyan if style == "Msg" else yellow)
        hi = yellow if style == "Cap" else white
        y = int(H * cap_y)
        for i, (w, sp) in enumerate(zip(c["words"], c["spans"])):
            t_a = c["t0"] if i == 0 else sp[0]
            t_b = c["spans"][i + 1][0] if i + 1 < len(c["words"]) else c["t1"]
            if t_b <= t_a:
                continue
            parts = []
            for j, ww in enumerate(c["words"]):
                wu = _esc(turkish_upper(ww))
                parts.append(("{\\c" + _ass_color(hi) + "\\fscx108\\fscy108}" + wu + "{\\c" + _ass_color(base) + "\\fscx100\\fscy100}") if j == i else wu)
            intro = "{\\fad(60,0)}" if i == 0 else ""
            ev.append(f"Dialogue: 2,{ts_ass(t_a)},{ts_ass(t_b)},{style},,0,0,0,,{{\\pos({W // 2},{y})}}{intro}{' '.join(parts)}")
        if c["who"] != "ANLATICI" and c["words"]:
            who = c["who"]
            ev.append(f"Dialogue: 1,{ts_ass(c['t0'])},{ts_ass(c['t1'])},Who,,0,0,0,,{{\\pos({W // 2},{int(H * cap_y) - 110})}}{_esc(who)}")
    if end_text and lines:
        t0 = lines[-1]["end"] + 0.35
        if duration - t0 > 0.4:
            txt = "\\N".join(_esc(x) for x in end_text.split("\n"))
            ev.append(f"Dialogue: 4,{ts_ass(t0)},{ts_ass(duration)},End,,0,0,0,,{{\\pos({W // 2},{int(H * end_y)})\\fad(150,0)}}{txt}")
    path.write_text(hdr + "\n".join(ev) + "\n", encoding="utf-8")


# ----------------------------------------------------------------- fontlar + arka plan
def prepare_fonts(dst: Path) -> Path:
    """@fontsource woff2 dosyalarından (latin + latin-ext) Türkçe karakterli TTF'ler üretir."""
    dst.mkdir(parents=True, exist_ok=True)
    targets = {"VO Caption": ("montserrat", "800"), "VO Title": ("anton", "400")}
    try:
        from fontTools.merge import Merger
        from fontTools.ttLib import TTFont
    except ImportError:
        print("[media] fonttools yok; sistem fontu (DejaVu Sans Bold) kullanılacak")
        return dst
    for fam_name, (fam, w) in targets.items():
        out = dst / (fam_name.replace(" ", "") + ".ttf")
        if out.exists():
            continue
        parts = []
        for sub in ("latin", "latin-ext"):
            src = ROOT / "node_modules" / "@fontsource" / fam / "files" / f"{fam}-{sub}-{w}-normal.woff2"
            if not src.exists():
                break
            f = TTFont(str(src)); f.flavor = None
            p = dst / f"_{fam}-{sub}.ttf"; f.save(str(p)); parts.append(str(p))
        if len(parts) != 2:
            print(f"[media] {fam} bulunamadı (npm ci?); sistem fontu kullanılacak")
            continue
        m = Merger().merge(parts)
        for rec in m["name"].names:
            if rec.nameID in (1, 4, 6, 16):
                rec.string = fam_name if rec.nameID != 6 else fam_name.replace(" ", "")
            elif rec.nameID in (2, 17):
                rec.string = "Regular"
        m.save(str(out))
        for p in parts:
            Path(p).unlink(missing_ok=True)
    return dst


def background_png(path: Path, accent=(40, 14, 18)):
    """Koyu sinematik arka plan: dikey degrade + vinyet + hafif gren (önizleme videosu için)."""
    y = np.linspace(0, 1, H)[:, None]
    x = np.linspace(-1, 1, W)[None, :]
    base = np.array([8, 9, 13], float)
    top = np.array(accent, float)
    img = np.broadcast_to(base[None, None, :] + top[None, None, :] * (0.55 * np.exp(-((y - 0.35) / 0.35) ** 2))[..., None], (H, W, 3)).copy()
    r = np.sqrt(x ** 2 + ((y - 0.45) * 1.6) ** 2)
    img *= (1 - 0.55 * np.clip(r - 0.35, 0, 1))[..., None]
    rng = np.random.default_rng(1)
    img += rng.normal(0, 2.2, img.shape)
    img = np.clip(img, 0, 255).astype(np.uint8)
    # ffmpeg ile ham RGB → PNG (Pillow bağımlılığı olmadan)
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                    "-i", "pipe:0", "-frames:v", "1", str(path)], input=img.tobytes(), check=True)


def render_preview(audio: Path, ass: Path, fonts: Path, bg: Path, out: Path):
    vf = f"ass={ass.as_posix()}:fontsdir={fonts.as_posix()}"
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-loop", "1", "-framerate", "30", "-i", str(bg), "-i", str(audio),
           "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-crf", "24", "-pix_fmt", "yuv420p", "-r", "30",
           "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", str(out)]
    subprocess.run(cmd, check=True)


def still(video: Path, t: float, out: Path):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{t:.2f}", "-i", str(video), "-frames:v", "1", str(out)], check=True)


# ----------------------------------------------------------------- kurgu tablosu + paylaşım metni
def write_cue_sheet(rows: list[dict], csv_path: Path, txt_path: Path, header: str):
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["sira", "baslangic_sn", "bitis_sn", "tur", "konusan", "ses", "metin"])
        for i, r in enumerate(rows, 1):
            w.writerow([i, f"{r['t0']:.2f}", f"{r['t1']:.2f}" if r.get("t1") is not None else "", r["kind"], r.get("who", ""),
                        r.get("voice", ""), r["text"]])
    out = [header, "=" * len(header), "",
           "Zaman kodları videodaki saniyedir (dk:sn). GÖRÜNTÜ satırları, o görüntünün başlaması gereken anı gösterir.", ""]
    for r in rows:
        if r["kind"] == "satir":
            out.append(f"{ts_mmss(r['t0'])} – {ts_mmss(r['t1'])}   {r.get('voice_note') or r['who']}: {r['text']}")
        elif r["kind"] == "goruntu":
            out.append(f"{ts_mmss(r['t0'])}              ▸ GÖRÜNTÜ: {r['text']}")
        elif r["kind"] == "efekt":
            out.append(f"{ts_mmss(r['t0'])}                 ♪ {r['text']}")
    txt_path.write_text("\n".join(out) + "\n", encoding="utf-8")


def write_post(ep: dict, series: dict, hook: str, path: Path, total: int):
    n = ep["n"]
    title = f"{hook.rstrip('.')} | {series['title']} #{n}" if n <= total else f"{hook.rstrip('.')} | {series['title']}"
    nxt = ep.get("next")
    lines = [title[:100], "",
             f"{series['title']} — Bölüm {n}: {ep['title']} ({ep.get('day', '')})" if n <= total else f"{series['title']} — {ep['title']}",
             "Bir komiser, kendisine çarpan sarhoş taksicinin bedeninde uyanır. Ve ondan kendini öldürmesi istenir.",
             ""]
    if nxt:
        lines += [f"▶ Sonraki bölüm: {nxt} (#{n + 1})", ""]
    lines += ["Sabit yorum:", ep.get("pinned", ""), "",
              f"#{series['title'].replace(' ', '')} #gerilim #dizi #hikaye #shorts #türkçe #mini dizi".replace("#mini dizi", "#minidizi"), "",
              "YouTube Studio → İçerik → bu Short → İlgili video: bir sonraki bölümü seçin (bölümler zincirlensin)."]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return title
