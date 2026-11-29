#!/usr/bin/env python3
"""hookscore.py - score a YouTube hook before you waste a take on it.

Five properties, 0-100 each, and a verdict that is 60% the mean and 40% the weakest one. The
weakest-link weighting is deliberate: a hook with four strong properties and one dead one is a hook
that leaks at the dead one, and averaging hides that.

    python3 hookscore.py hooks.txt            # one hook per line, ranked
    python3 hookscore.py --hook "one line"    # score a single hook
    python3 hookscore.py --json hooks.txt     # machine-readable

WHAT THIS CAN AND CANNOT TELL YOU. Measured against 74 real short-form hooks (first 15 seconds of
auto-captions, top-8 and bottom-8 by views across five channels): it separates deliberately bad
hooks from real ones well, and it separates a creator's own hits from their own misses barely at
all. Treat a low score as a reason to look again, never a high score as a promise.

TÜRKÇE: Metin Türkçe ise (ç/ğ/ı/ö/ş/ü ya da sık Türkçe kelimeler) Türkçe kök kalıpları, Türkçe kelime
bandı (7-20) ve hooks.json içindeki "match_tr" formül kalıpları kullanılır. Birinci ağızdan anlatı
("Babamı gömdük") ADDRESS'e yarım puan katar. Türkçe kalıplar elle seçilmiştir, gerçek veriyle ölçülmedi.
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
FORMULAS = json.load(open(os.path.join(HERE, "hooks.json")))["hooks"]

FILLER = {"basically","actually","literally","just","really","very","so","kind","sort","like",
          "guys","hey","welcome","today","video","subscribe","channel"}
VAGUE = {"amazing","incredible","insane","crazy","huge","massive","game","changer","secret",
         "powerful","ultimate","best","revolutionary","mind","blowing","unbelievable"}
CONCRETE = re.compile(r"\b(\d[\d,.]*\s?(%|k|m|x|s|m|h)?|\$\d|\d+\s?(second|minute|hour|day|week|month|year)s?)\b", re.I)
YOU = re.compile(r"\b(you|your|you're|youre|yourself)\b", re.I)
STAKE = re.compile(r"\b(lose|lost|wasting|waste|quit|fail|broke|cost|risk|before|stop|never|die|dying|dead)\b", re.I)
CURIOSITY = re.compile(r"\b(why|how|what|which|until|before|but|nobody|almost|except|reason|actually)\b", re.I)
CLOSED = re.compile(r"\b(because|so that|which means)\b", re.I)

# --- Türkçe ------------------------------------------------------------------------------------
# Türkçe eklemeli bir dil: kalıplar kelime KÖKÜ ile eşleşir ("kaybet" -> kaybettin, kaybedersin...).
# Not: İngilizce kalıplar gibi bunlar da kaba sezgiseldir; düşük puan "bir daha bak" demektir.
TR_CHARS = re.compile(r"[çğışöüÇĞİŞÖÜ]")
TR_WORDS = re.compile(r"\b(bir|ve|bu|ama|için|çok|ne|da|de|mı|mi|ile|gibi|daha|sonra|neden|nasıl|peki|hiç)\b", re.I)
TR_FILLER = re.compile(r"\b(selam|merhaba|arkadaşlar|arkadaşım|bugün|bugünkü|video\w*|kanal\w*|abone\w*|beğen\w*|"
                       r"yani|resmen|gerçekten|şey|açıkçası|başlayalım|hadi)\b", re.I)
TR_VAGUE = re.compile(r"\b(inanılmaz\w*|şok\w*|akıl ?almaz\w*|efsane\w*|çılgın\w*|muhteşem\w*|mükemmel\w*|harika\w*|"
                      r"müthiş\w*|devasa\w*|olağanüstü\w*|hayatınızı|hayatını değiştir\w*|süper|en iyi)\b", re.I)
TR_NUMWORDS = (r"bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan|"
               r"yüz|bin|milyon|milyar")
TR_CONCRETE = re.compile(
    r"\b(\d[\d.,]*\s?(%|bin|milyon|milyar|tl|lira|kg|km|m)?|yüzde\s?\w+|"
    rf"({TR_NUMWORDS})(\w{{0,4}})?\s(saniye|dakika|saat|gün|hafta|ay|yıl|sene|metre|kilo|lira|yaş|kişi|maç|bölüm)\w*|"
    r"(sabahın|gecenin|akşamın) \w+|saat \w+|üçü|dördü|beşi|on \w+ geçe|\w+ geçe)\b", re.I)
TR_YOU = re.compile(r"\b(sen|sana|seni|senin|sende|senden|seninle|siz|size|sizi|sizin|sizde|sizden|kendin\w*|"
                    r"\w{2,}(sın|sin|sun|sün|sınız|siniz|sunuz|sünüz))\b", re.I)
# Birinci tekil/çoğul anlatı ("Babamı gömdük", "telefonum titredi") Shorts hikâyesinde izleyiciyi içeri çeker:
# doğrudan hitap kadar değil, yarım puan.
TR_ME = re.compile(r"\b(ben|bana|beni|benim|bende|benden|biz|bize|bizi|bizim|"
                   r"\w{2,}(dım|dim|dum|düm|tım|tim|tum|tüm|dık|dik|duk|dük|tık|tik|tuk|tük))\b", re.I)
TR_STAKE = re.compile(r"\b(kaybe?\w*|kayıp\w*|kaybol\w*|öl\w*|cesed\w*|ceset\w*|mezar\w*|tabut\w*|göm\w*|tehlike\w*|"
                      r"risk\w*|zehir\w*|bedel\w*|borç\w*|iflas\w*|batı\w*|bırak\w*|vazgeç\w*|sakın|asla|"
                      r"kork\w*|kan\b|kanlı\w*|fırtına\w*|kaza\w*|hapis\w*|son kez|önce|titre\w*|açma|dur)\b", re.I)
TR_CURIOSITY = re.compile(r"\b(neden|niye|nasıl|ne\b|neyi|neler|hangi\w*|kim\w*|peki|ama|ancak|meğer|oysa|"
                          r"sadece|hiç|aslında|sır\w*|gizem\w*|gizli\w*|tuhaf\w*|garip\w*|bilinmeyen\w*|"
                          r"daha doğrusu|kadar|mı|mi|mu|mü|mısın|misin|musun|müsün)\b", re.I)
TR_CLOSED = re.compile(r"\b(çünkü|bu yüzden|bu nedenle|yani demek|demek ki|sebebi de)\b", re.I)

def is_turkish(t):
    return bool(TR_CHARS.search(t)) or len(TR_WORDS.findall(t)) >= 2

def words(t):
    t = t.replace("İ", "i").replace("I", "ı") if is_turkish(t) else t
    return re.findall(r"[\w'%$.]+", t.lower())

def specificity(t):
    w = words(t)
    if not w: return 0
    if is_turkish(t):
        nums = len(TR_CONCRETE.findall(t))
        vague = len(TR_VAGUE.findall(t))
        filler = len(TR_FILLER.findall(t))
    else:
        nums = len(CONCRETE.findall(t))
        vague = sum(1 for x in w if x in VAGUE)
        filler = sum(1 for x in w if x in FILLER)
    s = 34 + nums * 22 - vague * 16 - filler * 5
    # proper nouns that are not sentence-initial read as named things
    s += min(18, 6 * sum(1 for x in t.split()[1:] if x[:1].isupper()))
    return max(0, min(100, s))

def address(t):
    you = TR_YOU if is_turkish(t) else YOU
    head = " ".join(t.split()[:6])
    n = len(you.findall(t))
    first = 30 if you.search(head) else 0
    me = 0
    if is_turkish(t):
        me = min(30, 10 * len(TR_ME.findall(t))) + (10 if TR_ME.search(head) else 0)
    return max(0, min(100, 26 + n * 20 + first + me))

def stakes(t):
    tr = is_turkish(t)
    n = len((TR_STAKE if tr else STAKE).findall(t))
    concrete = (TR_CONCRETE if tr else CONCRETE).search(t)
    return max(0, min(100, 22 + n * 26 + (14 if concrete else 0)))

def curiosity(t):
    tr = is_turkish(t)
    n = len((TR_CURIOSITY if tr else CURIOSITY).findall(t))
    q = 18 if t.strip().endswith("?") else 0
    # a hook that resolves itself has no gap left
    closed = -18 if (TR_CLOSED if tr else CLOSED).search(t) else 0
    return max(0, min(100, 24 + n * 17 + q + closed))

def brevity(t):
    n = len(words(t))
    if n == 0: return 0
    # 9-24 words is the band a spoken hook lands in at ~150wpm inside 10 seconds.
    # Türkçe eklemeli: aynı 10 saniyeye daha az ama daha uzun kelime sığar (~110-130 kelime/dk) -> 7-20.
    lo, hi = (7, 20) if is_turkish(t) else (9, 24)
    if lo <= n <= hi: return 100
    if n < lo: return max(30, 100 - (lo - n) * 11)
    return max(10, 100 - (n - hi) * 7)

PROPS = [("SPECIFICITY", specificity), ("ADDRESS", address), ("STAKES", stakes),
         ("CURIOSITY", curiosity), ("BREVITY", brevity)]

def classify(t):
    best, hits = None, 0
    key = "match_tr" if is_turkish(t) else "match"
    for f in FORMULAS:
        n = sum(1 for p in f.get(key, []) if re.search(p, t, re.I))
        if n > hits: best, hits = f, n
    return (best["name"] if best else "Unclassified"), hits

def score(t):
    parts = {n: fn(t) for n, fn in PROPS}
    vals = list(parts.values())
    verdict = round(0.6 * (sum(vals) / len(vals)) + 0.4 * min(vals))
    name, hits = classify(t)
    return parts, verdict, name, hits

def band(v): return "STRONG" if v >= 72 else "WORKABLE" if v >= 55 else "WEAK"

def report(t, parts, verdict, name, hits):
    print(f"\n  {t.strip()}")
    print(f"  {'-' * min(72, max(20, len(t.strip())))}")
    for k, v in parts.items():
        print(f"    {k:<12} {v:3d}  {'#' * (v // 5)}")
    print(f"    {'VERDICT':<12} {verdict:3d}  {band(verdict)}")
    print(f"    formula      {name}" + (f"  ({hits} pattern{'s' if hits != 1 else ''} matched)" if hits else "  (no formula matched - that is usually a summary, not a hook)"))
    low = min(parts, key=parts.get)
    print(f"    weakest      {low} - {(FIX_TR if is_turkish(t) else FIX)[low]}")

FIX_TR = {
 "SPECIFICITY": "bir sıfatı rakamla, isimle, saatle ya da yerle değiştir",
 "ADDRESS": "ilk altı kelimede 'sen/siz' de ya da birinci ağızdan (ben/biz) anlat",
 "STAKES": "neyin kaybedileceğini ya da neyin tehlikede olduğunu söyle",
 "CURIOSITY": "cümlenin kendi sorusunu cevaplayan yarısını kes; 'çünkü' ile kapatma",
 "BREVITY": "7-20 kelime. Sesli oku, nefesin bittiği yerde dur",
}

FIX = {
 "SPECIFICITY": "swap one adjective for a number, a name or a date",
 "ADDRESS": "say 'you' in the first six words",
 "STAKES": "name what it costs them to keep doing it the current way",
 "CURIOSITY": "cut the half of the sentence that answers itself",
 "BREVITY": "9 to 24 words. Read it out loud and stop where you run out of breath",
}

def main():
    a = sys.argv[1:]
    as_json = "--json" in a
    a = [x for x in a if x != "--json"]
    if "--hook" in a:
        lines = [a[a.index("--hook") + 1]]
    elif a and os.path.exists(a[0]):
        lines = [l for l in open(a[0]).read().splitlines() if l.strip()]
    else:
        print(__doc__); sys.exit(1 if not a else 0)
    out = []
    for t in lines:
        parts, verdict, name, hits = score(t)
        out.append({"hook": t.strip(), "properties": parts, "verdict": verdict,
                    "band": band(verdict), "formula": name, "matched": hits})
    out.sort(key=lambda r: -r["verdict"])
    if as_json:
        print(json.dumps([{k: v for k, v in r.items() if k != "matched"} for r in out], indent=1)); return
    for r in out:
        report(r["hook"], r["properties"], r["verdict"], r["formula"], r["matched"])
    if len(out) > 1:
        print(f"\n  winner: {out[0]['hook'].strip()}  ({out[0]['verdict']}, {out[0]['band']})\n")

if __name__ == "__main__":
    main()
