"""3D animasyonlu mini dizi bölümü: çekim listesi (gorsel/bNN.yaml) → 3D yönetmen planı → kareler → MP4.

Her çekimde `d3:` alanı varsa (oyuncu, mekân noktası, poz, ifade, kamera) doğrudan kullanılır; yoksa çekim
açıklamasındaki ipuçlarından (Close-up / Wide, şok / korku / gözyaşı …) makul bir plan türetilir.
Ses ve kelime senkronlu altyazı seslendirme çıktısından gelir; konuşan karakterin ağzı kelime zamanlarına göre oynar.

  python -m viral.drama3d run content/series/47-saniye --episodes 1 --audio-dir audio
  python -m viral.drama3d stills content/series/47-saniye --episode 1 --times 0.5,10,30
"""
from __future__ import annotations

import argparse
import copy
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import yaml

from . import vo_media as M
from .visuals import FLASH, SHAKE, Gallery, episode_files, plan_episode, publish

ROOT = Path(__file__).resolve().parent.parent

# ekranda konuşan beden: (konuşan etiketi) → karakter id
def speaker_body(who: str, n: int) -> str | None:
    w = who.upper()
    if w in ("ANLATICI", "MESAJ", "SPİKER"):
        return None
    if w == "KEREM":
        return "kerem" if n >= 15 else ("murat" if n <= 5 else "murat_tiras")
    if w == "MURAT":
        return "kerem" if 7 <= n <= 14 else ("murat_tiras" if n >= 15 else "murat")
    return {"ZEYNEP": "zeynep", "DEFNE": "defne", "RÜSTEM": "rustem", "AYLA": "ayla", "HEMŞİRE": "nurse",
            "DOKTOR": "doctor", "POLİS MEMURU": "officer"}.get(w)


EXPR_KEYS = [("terror", "terror"), ("horror", "terror"), ("horrified", "terror"), ("shock", "shock"), ("frozen", "shock"),
             ("tear", "cry"), ("crying", "cry"), ("cries", "cry"), ("plead", "plead"), ("begging", "plead"), ("guilt", "guilty"),
             ("shame", "guilty"), ("fear", "fear"), ("frighten", "fear"), ("wary", "fear"), ("terrified", "terror"),
             ("angry", "angry"), ("fury", "angry"), ("furious", "angry"), ("cold", "cold"), ("calm", "calm"), ("smile", "smile"),
             ("determined", "determined"), ("stern", "determined"), ("confus", "confused"), ("sad", "sad"), ("bitter", "sad"),
             ("disappoint", "cold"), ("crav", "craving"), ("sweat", "craving"), ("breathless", "exhausted"), ("whisper", "whisper")]
POSE_KEYS = [("arms crossed", "arms_crossed"), ("crossed arms", "arms_crossed"), ("kneel", "kneel"), ("lies", "lie"), ("lying", "lie"),
             ("sits", "sit"), ("sitting", "sit"), ("runs", "run"), ("running", "run"), ("walk", "walk"), ("knock", "knock"),
             ("points", "point"), ("pointing", "point"), ("hand on his throat", "hand_throat"), ("hand to her mouth", "hand_mouth"),
             ("hand flies to her mouth", "hand_mouth"), ("touches", "touch_face"), ("phone", "phone"), ("holds out", "hold_out"),
             ("pistol", "two_hand_gun"), ("grabs", "grab"), ("cower", "cower"), ("smok", "smoke"), ("leans", "lean_table"),
             ("whisper", "whisper"), ("shield", "shield")]


def guess_d3(shot: dict) -> dict:
    """Açıklamadan kaba bir 3D plan (yalnızca d3 verilmemiş çekimler için)."""
    p = (shot.get("p") or "").lower()
    chars = shot.get("chars") or []
    wear = shot.get("wear") or {}
    cast = []
    expr = next((v for k, v in EXPR_KEYS if k in p), "neutral")
    pose = next((v for k, v in POSE_KEYS if k in p), "stand")
    spots = ["center", "mid", "mid2", "door_in", "foot"]
    for i, c in enumerate(chars):
        w = wear.get(c, "") if isinstance(wear, dict) else ""
        wtag = "gown" if "gown" in w else ("prison" if "prison" in w else ("white" if "white clothes" in w else ("pajamas" if "pajama" in w else ("coat_gown" if "coat over hospital" in w else None))))
        hidden = "only as" in w
        cast.append({"id": c, "wear": wtag, "spot": spots[i % len(spots)], "pose": pose if i == 0 else "stand", "expr": expr if i == 0 else "neutral",
                     "hidden": hidden, "lookAt": chars[1 - i] if len(chars) == 2 and i < 2 else None})
    vis = [c for c in cast if not c["hidden"]]
    if not vis:
        cam = {"type": "free", "pos": [0.8, 1.5, 2.6], "at": [0, 1.1, 0], "fov": 40}
    elif "extreme close" in p:
        cam = {"type": "xclose", "target": vis[0]["id"]}
    elif "close" in p:
        cam = {"type": "close", "target": vis[0]["id"]}
    elif "wide" in p or len(vis) >= 3:
        cam = {"type": "two", "ids": [c["id"] for c in vis], "distK": 1.25}
    elif len(vis) == 2:
        cam = {"type": "two", "ids": [c["id"] for c in vis]}
    else:
        cam = {"type": "medium", "target": vis[0]["id"]}
    return {"cast": cast, "cam": cam}


WEAR_TAGS = {"gown", "coat_gown", "prison", "white", "pajamas", "shirt_open"}


def parse_d(d: str) -> dict:
    """Kısa sahne dili → d3.
    "murat/gown@mirror:touch_face:shock:phone + zeynep@door:arms_crossed:cold | close murat yaw=0.3 h=0.1"
    kamera: close|xclose|medium|wide|full|low|high <hedef> · two a,b · ots a>b · insert <çapa> · free x,y,z>x,y,z · mirror <hedef>
    oyuncu ekleri: [!] gizli, [~hedef] bakış, dx=/dz=/dy=/rot=/turn=/tilt= sayılar (oyuncu girişinin sonunda boşlukla)"""
    cast_part, _, cam_part = d.partition("|")
    cast = []
    for ent in [e.strip() for e in cast_part.split("+") if e.strip()]:
        toks = ent.split()
        head = toks[0]
        hidden = head.endswith("!")
        head = head.rstrip("!")
        look = None
        if "~" in head:
            head, look = head.split("~", 1)
        who, _, rest = head.partition("@")
        cid, _, wear = who.partition("/")
        parts = rest.split(":") if rest else []
        c = {"id": cid, "wear": wear or None, "spot": parts[0] if parts else "center", "pose": parts[1] if len(parts) > 1 and parts[1] else "stand",
             "expr": parts[2] if len(parts) > 2 and parts[2] else "neutral"}
        if len(parts) > 3 and parts[3]:
            c["prop"] = parts[3]
        if hidden:
            c["hidden"] = True
        if look:
            c["lookAt"] = look
        for kv in toks[1:]:
            k, _, v = kv.partition("=")
            c[k] = float(v)
        cast.append(c)
    vis = [c for c in cast if not c.get("hidden")]
    if len(vis) == 2:
        for a_, b_ in ((vis[0], vis[1]), (vis[1], vis[0])):
            a_.setdefault("lookAt", b_["id"])
    cam = {}
    toks = cam_part.split()
    if toks:
        ty = toks[0]
        args = [t for t in toks[1:] if "=" not in t]
        kws = dict(t.split("=", 1) for t in toks[1:] if "=" in t)
        if ty in ("close", "xclose", "medium", "wide", "full", "low", "high", "mirror"):
            cam = {"type": ty, "target": args[0] if args else (vis[0]["id"] if vis else None)}
        elif ty == "two":
            cam = {"type": "two", "ids": args[0].split(",") if args else [c["id"] for c in vis]}
        elif ty == "ots":
            a_, _, b_ = args[0].partition(">")
            cam = {"type": "ots", "over": a_, "target": b_}
        elif ty == "insert":
            cam = {"type": "insert", "anchor": args[0]}
        elif ty == "free":
            p_, _, q_ = args[0].partition(">")
            cam = {"type": "free", "pos": [float(x) for x in p_.split(",")], "at": [float(x) for x in q_.split(",")]}
        for k, v in kws.items():
            try:
                cam[k] = float(v)
            except ValueError:
                cam[k] = v
    else:
        cam = {"type": "medium", "target": vis[0]["id"]} if vis else {"type": "free", "pos": [0.8, 1.5, 2.6], "at": [0, 1.1, 0]}
    return {"cast": cast, "cam": cam}


def build_spec(sdir: Path, n: int, gal: Gallery) -> tuple[dict, dict, dict]:
    series, eps = episode_files(sdir)
    ep = eps[n]
    tl = json.loads((sdir / "cikti" / f"b{n:02d}-timeline.json").read_text(encoding="utf-8"))
    shots = plan_episode(gal, sdir, n, tl)
    raw = yaml.safe_load((sdir / "gorsel" / f"b{n:02d}.yaml").read_text(encoding="utf-8"))["shots"]
    by_name = {f"b{n:02d}-s{k:02d}": s for k, s in enumerate(raw, 1)}
    out = []
    last_loc = None
    for i, sh in enumerate(shots):
        t1 = shots[i + 1]["t"] if i + 1 < len(shots) else tl["duration"]
        if sh.get("sub"):
            base = copy.deepcopy(out[-1]) if out else {}
            base.update({"t0": sh["t"], "t1": t1, "move": "tight" if sh.get("move") == "tight" else "drift"})
            cam = base.get("cam", {})
            if cam.get("type") in ("close", "medium", "two", "low", "high"):
                cam = dict(cam); cam["yaw"] = -(cam.get("yaw", 0.32)) * 0.9
                if cam.get("type") == "medium" and sh.get("move") == "tight":
                    cam["type"] = "close"
                base["cam"] = cam
            out.append(base)
            continue
        src = by_name.get(sh["name"], sh)
        if src.get("reuse") and by_name.get(src["reuse"]):
            ref = by_name[src["reuse"]]
            d3 = copy.deepcopy(ref.get("d3") or (parse_d(ref["d"]) if ref.get("d") else guess_d3(ref))); loc = ref.get("loc")
        else:
            d3 = copy.deepcopy(src.get("d3") or (parse_d(src["d"]) if src.get("d") else guess_d3(src))); loc = src.get("loc")
        loc = d3.get("loc", loc) or last_loc or "studio"
        last_loc = loc
        cam_ = d3.get("cam", {}) or {}
        for fk in ("filter", "newdrawing", "flatline", "flatline2"):
            if fk in cam_:
                d3[fk] = cam_.pop(fk)
        out.append({"t0": sh["t"], "t1": t1, "loc": loc, "cast": d3.get("cast", []), "cam": d3.get("cam", {}),
                    "move": src.get("move") or d3.get("move") or "drift", "filter": d3.get("filter"), "flatline": bool(d3.get("flatline", False)),
                    "flatline2": bool(d3.get("flatline2", False)), "newdrawing": bool(d3.get("newdrawing", False)),
                    "exposure": d3.get("exposure"), "whip": d3.get("whip", False)})
    speak: dict[str, list] = {}
    for ln in tl["lines"]:
        body = speaker_body(ln["who"], n)
        if body:
            speak.setdefault(body, []).extend([[a - 0.02, b + 0.02] for a, b in ln["word_spans"]])
    fx = {"shake": [], "flash": [], "beats": []}
    for s in tl.get("sfx", []):
        ty = s["type"]
        if ty in SHAKE:
            fx["shake"].append([s["t"], SHAKE[ty] * float(s.get("gain", 1.0)) ** 0.5])
        if ty in FLASH:
            fx["flash"].append([s["t"], FLASH[ty] * 0.8])
        if ty == "heartbeat":
            for k in range(int(s.get("count", 3))):
                fx["beats"].append(s["t"] + k * float(s.get("every", 0.82)))
    spec = {"mode": "episode", "duration": tl["duration"], "shots": out, "speak": speak, "fx": fx}
    return spec, tl, ep


def node_render(spec_path: Path, frames: Path, workers: int, scale: float, stills: str | None = None, out_dir: Path | None = None):
    cmd = ["node", str(ROOT / "renderer" / "drama.mjs"), "--spec", str(spec_path), "--scale", str(scale)]
    if stills:
        cmd += ["--stills", stills, "--out-dir", str(out_dir)]
    else:
        cmd += ["--frames", str(frames), "--workers", str(workers)]
    subprocess.run(cmd, check=True)


def encode(frames: Path, audio: Path, ass: Path, fonts: Path, out: Path, fps: int = 30):
    vf = f"scale=1080:1920:flags=lanczos,ass={ass.as_posix()}:fontsdir={fonts.as_posix()}"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-framerate", str(fps), "-i", str(frames / "%05d.jpg"), "-i", str(audio),
                    "-map", "0:v", "-map", "1:a", "-vf", vf, "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-maxrate", "4500k", "-bufsize", "9000k",
                    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", str(out)], check=True)


def produce(sdir: Path, n: int, audio_dir: Path, out_root: Path, fonts: Path, workers: int, scale: float, keep: bool = False) -> Path:
    cfg = yaml.safe_load((sdir / "gorsel" / "gorsel.yaml").read_text(encoding="utf-8"))
    gal = Gallery(sdir / "gorsel", cfg, dry=True)
    spec, tl, ep = build_spec(sdir, n, gal)
    od = out_root / f"b{n:02d}"; od.mkdir(parents=True, exist_ok=True)
    sp = od / "spec.json"; sp.write_text(json.dumps(spec, ensure_ascii=False), encoding="utf-8")
    frames = od / "frames"
    t0 = time.time()
    print(f"[3d] bölüm {n}: {len(spec['shots'])} çekim, {tl['duration']:.1f} sn", flush=True)
    node_render(sp, frames, workers, scale)
    label = ep.get("label") or (f"BÖLÜM {n} · {ep.get('day', '')}" if n <= 15 else ep.get("title", ""))
    nxt = ep.get("next")
    end_text = f"DEVAMI → BÖLÜM {n + 1}\n{M.turkish_upper(nxt)}" if nxt else ("SON" if n == 15 else None)
    ass = od / f"47s-b{n:02d}-3d.ass"
    M.write_ass(ep, tl["lines"], tl["duration"], ass, label, end_text, hook_y=0.20, cap_y=0.70, end_y=0.62)
    out = od / f"47s-b{n:02d}-3d.mp4"
    encode(frames, audio_dir / f"47s-b{n:02d}-miks.mp3", ass, fonts, out)
    M.still(out, 0.0, od / f"47s-b{n:02d}-3d-kapak.jpg")
    if not keep:
        shutil.rmtree(frames, ignore_errors=True)
    print(f"[3d] bölüm {n} hazır: {out} ({(time.time() - t0) / 60:.1f} dk)", flush=True)
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(prog="viral.drama3d")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run"); r.add_argument("series_dir"); r.add_argument("--episodes", default="")
    r.add_argument("--audio-dir", default="audio"); r.add_argument("--out", default="output/3d"); r.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2)))
    r.add_argument("--scale", type=float, default=0.75); r.add_argument("--publish", default=""); r.add_argument("--keep-frames", action="store_true")
    st = sub.add_parser("stills"); st.add_argument("series_dir"); st.add_argument("--episode", type=int, default=1); st.add_argument("--times", default="0.5")
    st.add_argument("--out", default="output/3d-stills"); st.add_argument("--scale", type=float, default=0.75)
    a = ap.parse_args(argv)
    sdir = Path(a.series_dir)
    if a.cmd == "stills":
        cfg = yaml.safe_load((sdir / "gorsel" / "gorsel.yaml").read_text(encoding="utf-8"))
        spec, _, _ = build_spec(sdir, a.episode, Gallery(sdir / "gorsel", cfg, dry=True))
        od = Path(a.out); od.mkdir(parents=True, exist_ok=True)
        sp = od / "spec.json"; sp.write_text(json.dumps(spec, ensure_ascii=False), encoding="utf-8")
        node_render(sp, od, 1, a.scale, stills=a.times, out_dir=od)
        return 0
    _, eps = episode_files(sdir)
    sel = [int(x) for x in a.episodes.split(",") if x.strip()] or sorted(eps)
    fonts = M.prepare_fonts(Path(a.out) / "_fonts")
    for n in sel:
        out = produce(sdir, n, Path(a.audio_dir), Path(a.out), fonts, a.workers, a.scale, a.keep_frames)
        if a.publish:
            publish(a.publish, [out, out.parent / f"47s-b{n:02d}-3d-kapak.jpg"], "47 Saniye — 3D bölümler")
    return 0


if __name__ == "__main__":
    sys.exit(main())
