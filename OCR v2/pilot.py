"""Pilot: compare OCR variants on one page against a hand transcription.

usage: python3 -I pilot.py <image> <ground_truth.txt> <book_data.json> <tessdata_dir> <outdir>
"""
import json, os, re, subprocess, sys, unicodedata
import cv2
import numpy as np
from rapidfuzz.distance import Levenshtein

img_path, gt_path, json_path, tessdata, outdir = sys.argv[1:6]
os.makedirs(outdir, exist_ok=True)
fname = os.path.basename(img_path)


def norm(t):
    t = t.replace("_", " ")
    t = re.sub(r"-\s*\n\s*", "", t)          # de-hyphenate line breaks
    t = re.sub(r"\s+", " ", t)
    return t.strip()


def fold(t):
    t = unicodedata.normalize("NFD", t)
    return "".join(c for c in t if unicodedata.category(c) != "Mn").replace("đ", "d").replace("Đ", "D")


def words(t):
    return re.findall(r"[^\W\d_]+", t.lower())


def score(name, text, gt):
    a, b = norm(text), norm(gt)
    cer = Levenshtein.distance(a, b) / len(b)
    gw = [w for w in words(b) if len(w) >= 4]
    ow = set(words(a))
    ow_f = {fold(w) for w in ow}
    rec = sum(w in ow for w in gw) / len(gw)
    rec_f = sum(fold(w) in ow_f for w in gw) / len(gw)
    return dict(variant=name, CER=round(cer, 3), word_recall=round(rec, 3),
                word_recall_no_diacritics=round(rec_f, 3), chars=len(a))


def tess(img, lang, psm, tag):
    p = os.path.join(outdir, f"{tag}.png")
    cv2.imwrite(p, img)
    env = dict(os.environ, TESSDATA_PREFIX=tessdata, OMP_THREAD_LIMIT="1")
    out = subprocess.run(["tesseract", p, "stdout", "-l", lang, "--psm", str(psm)],
                         capture_output=True, text=True, env=env).stdout
    open(os.path.join(outdir, f"{tag}.txt"), "w").write(out)
    return out


def preprocess(gray, scale=2.0):
    g = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    bg = cv2.medianBlur(g, 61)                       # estimate paper/lighting
    flat = cv2.divide(g, bg, scale=255)              # flatten uneven light / yellowing
    flat = cv2.fastNlMeansDenoising(flat, None, 10, 7, 21)
    return flat


def binarize(flat):
    from skimage.filters import threshold_sauvola
    t = threshold_sauvola(flat, window_size=51, k=0.2)
    return ((flat > t) * 255).astype(np.uint8)


gt = open(gt_path, encoding="utf-8").read()
rows = []

data = json.load(open(json_path, encoding="utf-8"))
existing = "\n".join(x["paragraph"] for x in data if x["filename"] == fname)
rows.append(score("A. the book_data.json you passed", existing, gt))

color = cv2.imread(img_path)
gray = cv2.cvtColor(color, cv2.COLOR_BGR2GRAY)
rows.append(score("B. tesseract eng, raw photo", tess(gray, "eng", 3, "B"), gt))
rows.append(score("C. tesseract hrv, raw photo", tess(gray, "hrv", 3, "C"), gt))
flat = preprocess(gray)
rows.append(score("D. hrv + flatten/upscale", tess(flat, "hrv", 4, "D"), gt))
rows.append(score("E. hrv + flatten/upscale + Sauvola", tess(binarize(flat), "hrv", 4, "E"), gt))
rows.append(score("F. hrv+Latin + flatten/upscale", tess(flat, "hrv+Latin", 4, "F"), gt))

for r in rows:
    print(json.dumps(r, ensure_ascii=False))
json.dump(rows, open(os.path.join(outdir, "scores.json"), "w"), ensure_ascii=False, indent=1)
