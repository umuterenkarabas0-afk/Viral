"""Seslendirme (diyalog) dizileri için kodla sentezlenen efekt kütüphanesi.

Her efekt deterministiktir (aynı parametre → aynı ses): hikâyenin "her bölümde aynı ses dosyalarını kullanın"
kuralı böylece kendiliğinden sağlanır. Tüm fonksiyonlar stereo (n, 2) float dizisi döndürür.

Motifler (47 Saniye): kalp monitörü bip sesi · tespih tıkırtısı · iki kez kapı vuruşu.
"""
from __future__ import annotations

import math

import numpy as np

from . import sound as S
from . import story_sound as SS
from .sound import SR, bp, hp, lp, pan, reverb, stereo, white, pink, brown, soft_clip, midi_hz


def _n(d):
    return max(1, int(d * SR))


def _t(n):
    return np.arange(n) / SR


def _st(x):
    return x if x.ndim == 2 else stereo(x)


def _rng(seed):
    return np.random.default_rng(seed)


def _place(out, x, t):
    x = _st(x)
    i = int(t * SR)
    if i >= len(out):
        return out
    j = min(len(out), i + len(x))
    out[max(0, i):j] += x[max(0, -i): j - i]
    return out


# ----------------------------------------------------------------- hastane / kalp
def monitor(count=3, every=0.92, f=1046.5):
    """Kalp monitörü: kısa, temiz bip (C6) + hafif oda yansıması."""
    out = np.zeros((_n(count * every + 0.6), 2))
    for k in range(count):
        n = _n(0.13); t = _t(n)
        x = (np.sin(2 * np.pi * f * t) + 0.18 * np.sin(2 * np.pi * 2 * f * t)) * np.minimum(1, t / 0.004) * np.minimum(1, (0.13 - t) / 0.02)
        _place(out, x * 0.32, k * every)
    return reverb(out, 0.22, 1.1, 6000)


def flatline(dur=3.0, f=1046.5):
    n = _n(dur); t = _t(n)
    x = (np.sin(2 * np.pi * f * t) + 0.15 * np.sin(2 * np.pi * 2 * f * t)) * 0.26
    x *= np.minimum(1, t / 0.01) * np.minimum(1, (dur - t) / 0.3)
    return reverb(stereo(x), 0.2, 1.2, 6000)


def heartbeat(count=3, every=0.82):
    out = np.zeros((_n(count * every + 0.9), 2))
    for k in range(count):
        _place(out, SS.heartbeat(), k * every)
    return out * 0.9


def hospital(dur=6.0, seed=11):
    """Hastane koridoru: floresan uğultusu + uzak bip + belirsiz anons mırıltısı."""
    n = _n(dur)
    x = stereo(SS.fluorescent_hum(dur) * 1.5) + np.stack([bp(pink(n), 150, 900), bp(pink(n), 150, 900)], axis=1) * 0.02
    rng = _rng(seed)
    for st in np.arange(0.4, dur - 0.3, 1.7):
        m = monitor(1, f=880) * 0.25
        _place(x, lp(m, 2500), st + rng.uniform(0, 0.4))
    x += SS.babble(dur, 4, seed) * 0.25 if hasattr(SS, "babble") else 0
    return SS.fade(x, 0.4, 0.6)


# ----------------------------------------------------------------- Rüstem / saat
def beads(dur=1.6, seed=3):
    """Kehribar tespih: ikişerli kuru tıkırtılar (çekilen tane ötekine çarpar), düzenli ama insanca."""
    rng = _rng(seed)
    out = np.zeros((_n(dur + 0.3), 2))
    t = 0.02
    while t < dur:
        for k in range(2):
            m = _n(0.035); tt = _t(m)
            f = rng.uniform(2600, 3600)
            x = (np.sin(2 * np.pi * f * tt) * 0.5 + bp(white(m), 1500, 7000) * 0.8) * np.exp(-tt * 260)
            x += np.sin(2 * np.pi * rng.uniform(900, 1300) * tt) * np.exp(-tt * 120) * 0.25
            _place(out, pan(x * 0.5, rng.uniform(-0.15, 0.15)), t + k * rng.uniform(0.05, 0.075))
        t += rng.uniform(0.36, 0.5)
    return reverb(out, 0.12, 0.6, 7000)


def scatter(dur=1.6, seed=7):
    """Tespih kopar: taneler asfalta dağılır (yoğun başlayıp seyrelen tıkırtılar)."""
    rng = _rng(seed)
    out = np.zeros((_n(dur + 0.3), 2))
    for k in range(70):
        t = (rng.random() ** 2.2) * dur
        m = _n(0.025); tt = _t(m)
        x = (bp(white(m), 2000, 9000) + np.sin(2 * np.pi * rng.uniform(2500, 4500) * tt) * 0.4) * np.exp(-tt * 300)
        _place(out, pan(x * rng.uniform(0.2, 0.6), rng.uniform(-0.8, 0.8)), t)
    snap = bp(white(_n(0.08)), 800, 6000) * np.exp(-_t(_n(0.08)) * 60)
    _place(out, snap * 0.7, 0)
    return reverb(out, 0.2, 0.9, 6000)


def ticks(count=4, every=0.5, f=2000):
    out = np.zeros((_n(count * every + 0.3), 2))
    for k in range(count):
        _place(out, SS.tick(f if k % 2 else f * 1.25, 0.05, 0.45), k * every)
    return reverb(out, 0.15, 0.7)


# ----------------------------------------------------------------- kapı / ev
def knock2(gain=1.0):
    """İki kez, yavaşça: tık tık (dizinin imza sesi)."""
    out = np.zeros((_n(1.4), 2))
    for k, a in ((0, 1.0), (1, 0.9)):
        _place(out, SS.knock() * 0.55 * a, k * 0.34)
    return out * gain


def pound(count=3, every=0.42):
    """Kapı yumruklanır: güm, güm, güm."""
    out = np.zeros((_n(count * every + 1.2), 2))
    for k in range(count):
        n = _n(0.5); t = _t(n)
        x = np.sin(2 * np.pi * np.cumsum(70 + 60 * np.exp(-t * 25)) / SR) * np.exp(-t * 11)
        x += bp(white(n), 150, 1200) * np.exp(-t * 40) * 0.8
        x += np.sin(2 * np.pi * 180 * t) * np.exp(-t * 25) * 0.3
        _place(out, soft_clip(x * 1.6, 1.6) * 0.8, k * every)
    return reverb(out, 0.32, 1.4, 2500)


def door(dur=1.4):
    return _st(SS.door_creak(dur)) * 0.7


def doorbang():
    n = _n(1.6); t = _t(n)
    x = np.sin(2 * np.pi * np.cumsum(55 + 90 * np.exp(-t * 18)) / SR) * np.exp(-t * 6)
    x += bp(white(n), 200, 3000) * np.exp(-t * 30) * 0.9
    out = stereo(soft_clip(x * 1.5, 1.5) * 0.8)
    _place(out, SS.door_creak(0.5, 3) * 0.4, 0.0)
    return reverb(out, 0.4, 1.8, 2500)


def keys(seed=5):
    rng = _rng(seed)
    out = np.zeros((_n(1.0), 2))
    for k in range(9):
        m = _n(0.18); tt = _t(m)
        x = np.zeros(m)
        for f in rng.uniform(3000, 7500, 3):
            x += np.sin(2 * np.pi * f * tt) * np.exp(-tt * rng.uniform(25, 45))
        _place(out, pan(x * 0.12, rng.uniform(-0.4, 0.4)), rng.uniform(0, 0.55))
    return reverb(out, 0.2, 0.7, 8000)


def wipe(dur=0.9):
    """Buğulu aynaya sürtünen el: sürtünme gıcırtısı + hışırtı."""
    n = _n(dur); t = _t(n)
    f = 900 + 500 * np.sin(np.pi * t / dur)
    sq = np.sin(2 * np.pi * np.cumsum(f) / SR) * (0.5 + 0.5 * np.sin(2 * np.pi * 31 * t)) * 0.08
    hs = bp(white(n), 1500, 6000) * 0.12
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 0.7
    return reverb(stereo((sq + hs) * env), 0.25, 1.0, 6000)


def glassknock():
    """Cezaevi görüş camına iki nazik vuruş: tık tık (cam tınısı)."""
    out = np.zeros((_n(1.5), 2))
    for k in range(2):
        n = _n(0.4); t = _t(n)
        x = np.sin(2 * np.pi * 1450 * t) * np.exp(-t * 28) * 0.25 + np.sin(2 * np.pi * 2380 * t) * np.exp(-t * 40) * 0.12
        x += bp(white(n), 800, 4000) * np.exp(-t * 120) * 0.4 + np.sin(2 * np.pi * 220 * t) * np.exp(-t * 35) * 0.3
        _place(out, x * 0.9, k * 0.34)
    return reverb(out, 0.25, 1.2, 6000)


def chair():
    n = _n(0.7); t = _t(n)
    rate = 60 + 40 * np.sin(np.pi * t / 0.7)
    ph = np.cumsum(rate) / SR
    imp = (np.diff(np.floor(ph), prepend=0) > 0).astype(float)
    x = bp(imp, 300, 2500, 2) * 6 * np.sin(np.pi * t / 0.7)
    return reverb(stereo(x * 0.5), 0.3, 1.0)


def scrape(dur=1.2):
    """Çamaşır makinesi duvardan çekilir: alçak sürtünme + titreşim."""
    n = _n(dur); t = _t(n)
    x = bp(brown(n), 60, 600) * 3 * np.sin(np.pi * t / dur) + bp(white(n), 800, 3000) * 0.06 * np.sin(np.pi * t / dur)
    return reverb(stereo(x * 0.6), 0.3, 1.0, 3000)


def slam():
    """Araba kapısı çarpar: ağır metal gövde + kilit mandalı."""
    n = _n(1.4); t = _t(n)
    body = np.sin(2 * np.pi * np.cumsum(65 + 70 * np.exp(-t * 22)) / SR) * np.exp(-t * 9)
    shell = bp(white(n), 250, 2500) * np.exp(-t * 35) * 0.9
    latch = np.zeros(n)
    i = _n(0.02); m = _n(0.04); tt = _t(m)
    latch[i:i + m] = (bp(white(m), 2500, 9000) + np.sin(2 * np.pi * 3100 * tt) * 0.4) * np.exp(-tt * 160) * 0.5
    return reverb(stereo(soft_clip((body + shell) * 1.5, 1.5) * 0.8 + latch), 0.18, 0.9, 3000)


def slap():
    """Dosya masaya fırlatılır: kâğıt yığınının tok şaplağı + kayan fotoğraf hışırtısı."""
    n = _n(1.0); t = _t(n)
    thud = np.sin(2 * np.pi * np.cumsum(90 + 120 * np.exp(-t * 40)) / SR) * np.exp(-t * 20)
    smack = bp(white(n), 500, 6000) * np.exp(-t * 70) * 1.1
    out = stereo(soft_clip((thud + smack) * 1.3, 1.4) * 0.8)
    _place(out, SS.paper_rustle(0.45, 5) * 0.35, 0.06)
    return reverb(out, 0.25, 1.0, 4000)


# ----------------------------------------------------------------- şişe / içki
def glass(seed=0):
    return _st(SS.glass_clink(seed)) * 0.9


def cap():
    n = _n(0.4); t = _t(n)
    x = stereo(bp(white(n), 2000, 8000) * np.exp(-t * 18) * (0.6 + 0.4 * np.sin(2 * np.pi * 45 * t)) * 0.3)
    return _place(x, _st(SS.cork_pop()) * 0.4, 0.0)


def pour(dur=2.0, seed=4):
    """Rakı lavaboya boşalır: gurultulu akış + şişe ağzı."""
    rng = _rng(seed)
    n = _n(dur); t = _t(n)
    flow = bp(white(n), 400, 2500) * (0.5 + 0.5 * np.sin(2 * np.pi * 7 * t + rng.uniform(0, 6)) ** 2) * 0.25
    glug = np.zeros(n)
    for st in np.arange(0.1, dur - 0.2, 0.23):
        i = _n(st + rng.uniform(0, 0.05)); m = min(_n(0.12), n - i); tt = _t(m)
        glug[i:i + m] += np.sin(2 * np.pi * np.cumsum(300 + 500 * tt / 0.12) / SR) * np.exp(-tt * 25) * 0.35
    env = np.minimum(1, t / 0.15) * np.minimum(1, (dur - t) / 0.4)
    return reverb(stereo((flow + glug) * env), 0.3, 0.9, 5000)


# ----------------------------------------------------------------- telefon
def unlock():
    """Yüz tanıma: kısa mekanik tık + yumuşak onay tonu."""
    out = np.zeros((_n(0.7), 2))
    n = _n(0.05); t = _t(n)
    _place(out, (bp(white(n), 2000, 9000) * np.exp(-t * 250)) * 0.7, 0.0)
    n = _n(0.45); t = _t(n)
    x = (np.sin(2 * np.pi * midi_hz(91) * t) * np.exp(-t * 9)) * 0.18
    _place(out, x, 0.06)
    return reverb(out, 0.15, 0.6)


def vibrate():
    return _st(SS.phone_buzz())


def msg():
    return _st(SS.msg_recv()) * 0.9


def ring(dur=1.6):
    """Telefon zili (çift tonlu, yumuşak marimba)."""
    out = np.zeros((_n(dur + 0.5), 2))
    seq = [76, 83, 79, 83]
    k = 0
    t = 0.0
    while t < dur:
        m = _n(0.35); tt = _t(m)
        f = midi_hz(seq[k % 4])
        x = (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(2 * np.pi * 4 * f * tt) * np.exp(-tt * 30)) * np.exp(-tt * 8) * 0.18
        _place(out, x, t)
        t += 0.18; k += 1
        if k % 4 == 0:
            t += 0.5
    return reverb(out, 0.15, 0.6)


def shutter(count=4, every=0.45):
    out = np.zeros((_n(count * every + 0.3), 2))
    for k in range(count):
        for d, a in ((0.0, 1.0), (0.06, 0.7)):
            n = _n(0.03); t = _t(n)
            _place(out, bp(white(n), 1500, 8000) * np.exp(-t * 200) * 0.4 * a, k * every + d)
    return out


def newsting():
    """Son dakika / haber jeneriği vuruşu: iki keskin nota + vuruş."""
    out = np.zeros((_n(1.6), 2))
    for k, m in enumerate((79, 74)):
        n = _n(0.5); t = _t(n)
        x = SS.saw_stack([midi_hz(m)], 0.5, 0.05, 10) * np.exp(-t * 6) * 0.45
        _place(out, lp(x, 5000), k * 0.16)
    _place(out, S.sfx_impact(0.6, 1.2) * 0.5, 0.0)
    return reverb(out, 0.2, 1.0)


# ----------------------------------------------------------------- dışarısı / trafik
def footsteps(dur=2.4, rate=0.5, hard=True, seed=0):
    return SS.footsteps(dur, rate, seed, hard)


def run(dur=3.0, seed=2):
    """Nefes nefese koşu: hızlı adımlar + ritmik soluk."""
    out = SS.footsteps(dur, 0.27, seed, True) * 0.9
    n = _n(dur); t = _t(n)
    breath = bp(white(n), 600, 3500) * (np.maximum(0, np.sin(2 * np.pi * 1.85 * t)) ** 3) * 0.07
    return out + stereo(breath)


def horn(dur=0.6):
    n = _n(dur); t = _t(n)
    x = np.sign(np.sin(2 * np.pi * 415 * t)) * 0.5 + np.sign(np.sin(2 * np.pi * 523 * t)) * 0.5
    x = bp(x, 300, 3000) * np.minimum(1, t / 0.02) * np.minimum(1, (dur - t) / 0.05) * 0.12
    return reverb(pan(x, 0.5), 0.3, 1.2)


def traffic(dur=4.0, seed=6):
    n = _n(dur); t = _t(n)
    rumble = np.stack([bp(brown(n), 40, 400), bp(brown(n), 40, 400)], axis=1) * 1.5
    hiss = np.stack([bp(pink(n), 800, 5000), bp(pink(n), 800, 5000)], axis=1) * 0.02
    out = rumble + hiss
    rng = _rng(seed)
    for st in np.arange(0.3, dur - 0.8, 1.3):
        _place(out, horn(rng.uniform(0.2, 0.5)) * rng.uniform(0.3, 0.7), st + rng.uniform(0, 0.6))
    return SS.fade(out * 0.5, 0.3, 0.5)


def engine(dur=2.0):
    n = _n(dur); t = _t(n)
    f = 45 + 55 * np.minimum(1, t / (dur * 0.6)) ** 1.5
    x = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.35 + np.sin(2 * np.pi * np.cumsum(f * 2) / SR) * 0.25
    x = lp(x, 900) + bp(white(n), 300, 2000) * 0.06
    x *= np.minimum(1, t / 0.15) * np.minimum(1, (dur - t) / 0.35)
    return reverb(stereo(x * 0.6), 0.25, 1.2, 3000)


def screech(dur=1.4):
    n = _n(dur); t = _t(n)
    f = 2300 + 400 * np.sin(2 * np.pi * 3 * t) - 500 * t / dur
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.15 + bp(white(n), 1800, 4500) * 0.25
    x *= np.minimum(1, t / 0.05) * np.minimum(1, (dur - t) / 0.2)
    return reverb(stereo(x * 0.6), 0.3, 1.4)


def carcrash():
    """Araba darbesi: metal gövde çarpması + cam kırılması."""
    n = _n(2.2); t = _t(n)
    thud = np.sin(2 * np.pi * np.cumsum(48 + 70 * np.exp(-t * 15)) / SR) * np.exp(-t * 5)
    metal = bp(white(n), 400, 4000) * np.exp(-t * 7) * 0.9
    rng = _rng(9)
    shards = np.zeros(n)
    for k in range(60):
        i = _n(0.05 + (rng.random() ** 1.6) * 1.2); m = min(_n(0.05), n - i); tt = _t(m)
        shards[i:i + m] += np.sin(2 * np.pi * rng.uniform(3000, 9000) * tt) * np.exp(-tt * rng.uniform(60, 140)) * rng.uniform(0.05, 0.2)
    x = soft_clip(thud * 1.3 + metal, 1.5) + shards
    return reverb(pan(x * 0.8, np.sin(t * 4) * 0.3), 0.35, 2.0, 4000)


def playground(dur=3.5, seed=8):
    """Okul bahçesi: uzak çocuk uğultusu + kuş."""
    n = _n(dur)
    x = SS.babble(dur, 12, seed) * 0.8 if hasattr(SS, "babble") else np.zeros((n, 2))
    x = np.stack([hp(x[:, 0], 600), hp(x[:, 1], 600)], axis=1) * 0.6
    return SS.fade(x, 0.4, 0.6)


def park(dur=6.0, seed=10):
    n = _n(dur); t = _t(n)
    rng = _rng(seed)
    out = stereo(bp(pink(n), 200, 3000) * 0.01)
    for st in np.arange(0.2, dur - 0.5, 0.9):
        m = _n(0.25); tt = _t(m)
        f0 = rng.uniform(3000, 5000)
        x = np.sin(2 * np.pi * np.cumsum(f0 + 900 * np.sin(2 * np.pi * rng.uniform(12, 22) * tt)) / SR) * np.exp(-tt * 12) * 0.05
        _place(out, pan(x, rng.uniform(-0.7, 0.7)), st + rng.uniform(0, 0.5))
    return SS.fade(out, 0.5, 0.8)


def harbor(dur=8.0, seed=12):
    """Eski tersane, sis: suyun iskeleye vuruşu + rüzgâr + uzak sis düdüğü."""
    x = SS.lapping(dur, seed) * 0.7 + SS.wind(dur, 0.6, seed) * 0.5
    n = _n(min(3.0, dur)); t = _t(n)
    fog = (np.sin(2 * np.pi * 98 * t) + 0.5 * np.sin(2 * np.pi * 196 * t)) * np.minimum(1, t / 0.4) * np.minimum(1, (len(t) / SR - t) / 0.8) * 0.06
    _place(x, reverb(stereo(lp(fog, 600)), 0.6, 3.0, 1500), min(1.0, dur * 0.2))
    return SS.fade(x, 0.6, 0.8)


def prison(dur=8.0):
    n = _n(dur)
    x = stereo(bp(brown(n), 60, 400) * 0.6 + bp(pink(n), 300, 2000) * 0.004)
    _place(x, reverb(stereo(bp(white(_n(0.4)), 100, 2000) * np.exp(-_t(_n(0.4)) * 12) * 0.25), 0.6, 2.5, 2000), 0.8)
    return SS.fade(x, 0.5, 0.8)


def white_room(dur=10.0):
    """Beyazlık: havada asılı, parlak, yavaş açılan pad."""
    n = _n(dur); t = _t(n)
    out = np.zeros((n, 2))
    for k, m in enumerate((74, 81, 86, 90)):
        f = midi_hz(m)
        v = np.sin(2 * np.pi * f * t + k) * (0.5 + 0.5 * np.sin(2 * np.pi * (0.05 + 0.02 * k) * t + k))
        out += pan(v * 0.03, (-0.6, 0.6, -0.3, 0.3)[k])
    out += np.stack([hp(pink(n), 6000), hp(pink(n), 6000)], axis=1) * 0.004
    return reverb(SS.fade(out, 1.2, 1.5), 0.5, 3.5, 7000)


# ----------------------------------------------------------------- dövüş / silah
def punch(seed=0):
    rng = _rng(seed)
    n = _n(0.5); t = _t(n)
    x = np.sin(2 * np.pi * np.cumsum(80 + 100 * np.exp(-t * 40)) / SR) * np.exp(-t * 16)
    x += bp(white(n), 300, 3500) * np.exp(-t * 60) * 0.9
    return reverb(pan(soft_clip(x * 1.4, 1.5) * 0.7, rng.uniform(-0.3, 0.3)), 0.2, 0.8)


def gun_cock():
    out = np.zeros((_n(0.8), 2))
    for d, f in ((0.0, 2400), (0.13, 1700)):
        n = _n(0.07); t = _t(n)
        x = (bp(white(n), 1500, 9000) * 0.8 + np.sin(2 * np.pi * f * t) * 0.3) * np.exp(-t * 120)
        _place(out, x * 0.6, d)
    return reverb(out, 0.18, 0.8, 7000)


def gunshot():
    n = _n(2.4); t = _t(n)
    crack = bp(white(n), 800, 10000) * np.exp(-t * 90) * 1.4
    boom = np.sin(2 * np.pi * np.cumsum(60 + 140 * np.exp(-t * 30)) / SR) * np.exp(-t * 9) * 1.1
    tail = lp(white(n), 1500) * np.exp(-t * 2.2) * 0.18 * (t > 0.03)
    x = soft_clip(crack + boom, 1.8) + tail
    return reverb(stereo(x * 0.85), 0.45, 2.6, 3500)


def cuffs():
    """Kelepçe: hızlı metalik cırcır."""
    out = np.zeros((_n(0.9), 2))
    for k in range(9):
        n = _n(0.03); t = _t(n)
        x = (np.sin(2 * np.pi * (3200 + 80 * k) * t) * 0.4 + bp(white(n), 3000, 9000) * 0.5) * np.exp(-t * 220)
        _place(out, x * 0.5, 0.05 + k * 0.035)
    n = _n(0.12); t = _t(n)
    _place(out, (np.sin(2 * np.pi * 1800 * t) + bp(white(n), 1000, 6000)) * np.exp(-t * 60) * 0.35, 0.0)
    return reverb(out, 0.15, 0.6, 7000)


def floodlight():
    """Projektörler yanar: ağır şalter vuruşu + elektrik uğultusu."""
    out = np.zeros((_n(2.5), 2))
    for k in range(3):
        n = _n(0.4); t = _t(n)
        x = np.sin(2 * np.pi * np.cumsum(60 + 90 * np.exp(-t * 30)) / SR) * np.exp(-t * 14) + bp(white(n), 200, 3000) * np.exp(-t * 50) * 0.7
        _place(out, pan(soft_clip(x * 1.3, 1.4) * 0.6, (-0.5, 0.5, 0.0)[k]), k * 0.22)
    n = _n(2.0); t = _t(n)
    hum = (np.sin(2 * np.pi * 100 * t) * 0.05 + np.sin(2 * np.pi * 300 * t) * 0.02) * np.minimum(1, t / 0.1)
    _place(out, hum, 0.2)
    return reverb(out, 0.4, 2.0, 3000)


def alarm(dur=5.0):
    """Hastane alarmı: iki tonlu, uzak koridordan."""
    n = _n(dur); t = _t(n)
    f = np.where((t * 2.2) % 1 < 0.5, 880, 660)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.12 * np.minimum(1, t / 0.2)
    return reverb(stereo(lp(x, 3000)), 0.45, 1.8, 3000)


def rattle(seed=4):
    """Plastik şırınga merdivenden yuvarlanır: seyrek, yavaşlayan tıkırtılar."""
    rng = _rng(seed)
    out = np.zeros((_n(1.8), 2))
    t = 0.0; gap = 0.09
    for k in range(12):
        n = _n(0.03); tt = _t(n)
        x = (bp(white(n), 2500, 8000) + np.sin(2 * np.pi * rng.uniform(3000, 5000) * tt) * 0.3) * np.exp(-tt * 250) * 0.35
        _place(out, pan(x, 0.2 - k * 0.04), t)
        t += gap; gap *= 1.12
    return reverb(out, 0.25, 1.0, 7000)


def shing():
    """İğnenin ışıkta parlaması: ince, yüksek parıltı."""
    return S.sfx_sparkle(1.0, 4) * 0.6


def tape():
    """Bant sökülür."""
    n = _n(0.6); t = _t(n)
    x = bp(white(n), 1000, 7000) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 70 * t))) * np.exp(-((t - 0.25) / 0.18) ** 2) * 0.4
    return reverb(stereo(x), 0.15, 0.6)


def paper(dur=0.9):
    return _st(SS.paper_rustle(dur, 3))


def crayons(seed=6):
    rng = _rng(seed)
    out = np.zeros((_n(1.2), 2))
    for k in range(10):
        n = _n(0.05); tt = _t(n)
        x = (np.sin(2 * np.pi * rng.uniform(900, 1800) * tt) * 0.5 + bp(white(n), 800, 5000) * 0.4) * np.exp(-tt * 120) * 0.35
        _place(out, pan(x, rng.uniform(-0.6, 0.6)), (rng.random() ** 1.5) * 0.8)
    return reverb(out, 0.25, 0.9)


def bell():
    """Bisiklet zili."""
    n = _n(1.2); t = _t(n)
    x = np.zeros(n)
    for f, a, d in ((2850, 0.5, 4), (4190, 0.3, 6), (6250, 0.15, 9)):
        x += np.sin(2 * np.pi * f * t) * np.exp(-t * d) * a
    x *= (1 + 0.5 * np.sin(2 * np.pi * 18 * t) * np.exp(-t * 5))
    return reverb(stereo(x * 0.15), 0.3, 1.2)


def chain():
    out = np.zeros((_n(1.0), 2))
    for k in range(14):
        n = _n(0.02); tt = _t(n)
        x = bp(white(n), 2000, 7000) * np.exp(-tt * 300) * 0.35
        _place(out, x, k * 0.05)
    return reverb(out, 0.15, 0.6)


def wheel(dur=4.0):
    """Yerdeki bisikletin dönen tekerleği: yavaşlayan cırcır."""
    out = np.zeros((_n(dur + 0.3), 2))
    t = 0.0; gap = 0.06
    while t < dur:
        n = _n(0.02); tt = _t(n)
        x = (bp(white(n), 2500, 8000) * 0.6 + np.sin(2 * np.pi * 3500 * tt) * 0.2) * np.exp(-tt * 300) * 0.3
        _place(out, x, t)
        t += gap; gap *= 1.035
    return reverb(out, 0.2, 0.8, 7000)


def musicbox(notes=(74, 81, 77, 76, 74), every=0.42):
    out = np.zeros((_n(len(notes) * every + 2.2), 2))
    for k, m in enumerate(notes):
        _place(out, SS.music_box(midi_hz(m + 12)), k * every)
    return reverb(out, 0.5, 2.5)


def lighter():
    """Çakmak: metal kapak + çakmak taşı + alev nefesi."""
    out = np.zeros((_n(1.2), 2))
    n = _n(0.06); t = _t(n)
    _place(out, (np.sin(2 * np.pi * 2600 * t) * 0.4 + bp(white(n), 2000, 8000)) * np.exp(-t * 150) * 0.5, 0.0)
    n = _n(0.05); t = _t(n)
    _place(out, bp(white(n), 3000, 10000) * np.exp(-t * 180) * 0.6, 0.22)
    n = _n(0.8); t = _t(n)
    flame = bp(white(n), 300, 2500) * np.minimum(1, t / 0.05) * np.exp(-t * 3.5) * 0.18
    _place(out, flame, 0.25)
    return reverb(out, 0.12, 0.6)


# ----------------------------------------------------------------- sinematik
def braam(power=1.0):
    return SS.braam(2.8, SS.ROOT - 12, power) * 0.75


def whoosh(up=True):
    return S.sfx_whoosh(0.6, up=up, pan_from=-0.7, pan_to=0.7)


def impact(power=1.0):
    return S.sfx_impact(power, 1.4)


def riser(dur=1.6):
    return S.sfx_riser(dur, 3200)


def subdrop():
    n = _n(1.6); t = _t(n)
    x = np.sin(2 * np.pi * np.cumsum(70 * np.exp(-t * 1.6) + 28) / SR) * np.exp(-t * 2.2) * 0.9
    return stereo(soft_clip(x, 1.2))


REGISTRY = {
    "monitor": lambda p: monitor(int(p.get("count", 3)), float(p.get("every", 0.92))),
    "flatline": lambda p: flatline(float(p.get("dur", 3.0))),
    "heartbeat": lambda p: heartbeat(int(p.get("count", 3)), float(p.get("every", 0.82))),
    "hospital": lambda p: hospital(float(p.get("dur", 6.0))),
    "beads": lambda p: beads(float(p.get("dur", 1.6)), int(p.get("seed", 3))),
    "scatter": lambda p: scatter(),
    "ticks": lambda p: ticks(int(p.get("count", 4)), float(p.get("every", 0.5))),
    "knock2": lambda p: knock2(),
    "pound": lambda p: pound(int(p.get("count", 3))),
    "door": lambda p: door(),
    "doorbang": lambda p: doorbang(),
    "keys": lambda p: keys(),
    "wipe": lambda p: wipe(),
    "glassknock": lambda p: glassknock(),
    "slam": lambda p: slam(),
    "slap": lambda p: slap(),
    "chair": lambda p: chair(),
    "scrape": lambda p: scrape(),
    "glass": lambda p: glass(int(p.get("seed", 0))),
    "cap": lambda p: cap(),
    "pour": lambda p: pour(float(p.get("dur", 2.0))),
    "unlock": lambda p: unlock(),
    "vibrate": lambda p: vibrate(),
    "msg": lambda p: msg(),
    "ring": lambda p: ring(float(p.get("dur", 1.6))),
    "shutter": lambda p: shutter(int(p.get("count", 4))),
    "newsting": lambda p: newsting(),
    "footsteps": lambda p: footsteps(float(p.get("dur", 2.4)), float(p.get("rate", 0.5)), bool(p.get("hard", True)), int(p.get("seed", 0))),
    "run": lambda p: run(float(p.get("dur", 3.0))),
    "horn": lambda p: horn(),
    "traffic": lambda p: traffic(float(p.get("dur", 4.0))),
    "engine": lambda p: engine(float(p.get("dur", 2.0))),
    "screech": lambda p: screech(float(p.get("dur", 1.4))),
    "carcrash": lambda p: carcrash(),
    "playground": lambda p: playground(float(p.get("dur", 3.5))),
    "park": lambda p: park(float(p.get("dur", 6.0))),
    "harbor": lambda p: harbor(float(p.get("dur", 8.0))),
    "prison": lambda p: prison(float(p.get("dur", 8.0))),
    "white": lambda p: white_room(float(p.get("dur", 10.0))),
    "punch": lambda p: punch(int(p.get("seed", 0))),
    "gun_cock": lambda p: gun_cock(),
    "gunshot": lambda p: gunshot(),
    "cuffs": lambda p: cuffs(),
    "floodlight": lambda p: floodlight(),
    "alarm": lambda p: alarm(float(p.get("dur", 5.0))),
    "rattle": lambda p: rattle(),
    "shing": lambda p: shing(),
    "tape": lambda p: tape(),
    "paper": lambda p: paper(),
    "crayons": lambda p: crayons(),
    "bell": lambda p: bell(),
    "chain": lambda p: chain(),
    "wheel": lambda p: wheel(float(p.get("dur", 4.0))),
    "musicbox": lambda p: musicbox(),
    "lighter": lambda p: lighter(),
    "braam": lambda p: braam(float(p.get("power", 1.0))),
    "whoosh": lambda p: whoosh(bool(p.get("up", True))),
    "impact": lambda p: impact(float(p.get("power", 1.0))),
    "riser": lambda p: riser(float(p.get("dur", 1.6))),
    "subdrop": lambda p: subdrop(),
}

# Sürekli atmosferler (müzik veriyolunda değil, efekt veriyolunda; ses altında hafif kısılır)
AMBIENT = {"hospital", "traffic", "playground", "park", "harbor", "prison", "white", "alarm"}


def render(kind: str, params: dict | None = None) -> np.ndarray:
    """Efekti üretir ve seviyesini standartlaştırır: tek seferlik efektlerde tepe 0.8, atmosferlerde RMS −28 dBFS.

    Böylece senaryodaki `gain` değerleri efekt türünden bağımsız, öngörülebilir çalışır."""
    if kind not in REGISTRY:
        raise KeyError(f"bilinmeyen efekt: {kind} (seçenekler: {', '.join(sorted(REGISTRY))})")
    x = REGISTRY[kind](params or {})
    x = _st(np.nan_to_num(np.asarray(x, dtype=np.float64)))
    if kind in AMBIENT:
        rms = math.sqrt(float(np.mean(x ** 2)) + 1e-12)
        x = x * (10 ** (-28 / 20) / rms)
    else:
        pk = float(np.max(np.abs(x))) + 1e-9
        x = x * (0.8 / pk)
    return x
