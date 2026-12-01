"""Re-OCR every page photo: flatten lighting, upscale, Tesseract hrv+Latin, keep word boxes.

usage: python batch_ocr.py <image_dir> <tessdata_dir> <out_dir> [workers] [scale]
  scale: 2.0 for the 2000px web copies (default); use 1.0 for full-resolution camera originals.
Writes per image: <name>.txt, <name>.tsv (boxes in the input image's pixel coords), <name>.size.json
"""
import json, os, subprocess, sys, tempfile
from concurrent.futures import ProcessPoolExecutor
import cv2

SCALE = float(sys.argv[5]) if len(sys.argv) > 5 else 2.0


def preprocess(path):
    gray = cv2.imread(path, cv2.IMREAD_GRAYSCALE)
    g = cv2.resize(gray, None, fx=SCALE, fy=SCALE, interpolation=cv2.INTER_CUBIC) if SCALE != 1 else gray
    bg = cv2.medianBlur(g, 61)                 # paper colour + uneven lighting
    flat = cv2.divide(g, bg, scale=255)        # flatten it away
    return cv2.fastNlMeansDenoising(flat, None, 10, 7, 21), gray.shape


def run(args):
    path, tessdata, out_dir = args
    stem = os.path.splitext(os.path.basename(path))[0]
    if os.path.exists(os.path.join(out_dir, stem + ".tsv")):
        return stem, "skip"
    with tempfile.TemporaryDirectory() as td:
        tmp = os.path.join(td, "p.png")
        img, (h, w) = preprocess(path)
        cv2.imwrite(tmp, img)
        json.dump({"w": w, "h": h}, open(os.path.join(out_dir, stem + ".size.json"), "w"))
        env = dict(os.environ, TESSDATA_PREFIX=tessdata, OMP_THREAD_LIMIT="1")
        base = os.path.join(td, "o")
        subprocess.run(["tesseract", tmp, base, "-l", "hrv+Latin", "--psm", "4",
                        "-c", "preserve_interword_spaces=0", "txt", "tsv"],
                       capture_output=True, env=env, check=True)
        txt = open(base + ".txt", encoding="utf-8").read()
        rows = open(base + ".tsv", encoding="utf-8").read().splitlines()
    # rescale boxes back to original image pixels
    out = [rows[0]]
    for r in rows[1:]:
        c = r.split("\t")
        if len(c) >= 12:
            for i in (6, 7, 8, 9):
                c[i] = str(int(round(int(c[i]) / SCALE)))
        out.append("\t".join(c))
    open(os.path.join(out_dir, stem + ".txt"), "w", encoding="utf-8").write(txt)
    open(os.path.join(out_dir, stem + ".tsv"), "w", encoding="utf-8").write("\n".join(out) + "\n")
    return stem, "ok"


if __name__ == "__main__":
    image_dir, tessdata, out_dir = sys.argv[1:4]
    workers = int(sys.argv[4]) if len(sys.argv) > 4 else os.cpu_count()
    os.makedirs(out_dir, exist_ok=True)
    files = sorted(f for f in os.listdir(image_dir) if f.lower().endswith((".jpg", ".jpeg", ".png")))
    jobs = [(os.path.join(image_dir, f), tessdata, out_dir) for f in files]
    with ProcessPoolExecutor(workers) as ex:
        for n, (stem, st) in enumerate(ex.map(run, jobs), 1):
            print(f"{n}/{len(jobs)} {stem} {st}", flush=True)
