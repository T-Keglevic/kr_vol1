"""Turn per-page Tesseract TSV into book_data.json (same schema the app already reads) plus a word-box file.

usage: python3 -I build_json.py <image_dir> <ocr_dir> <out_book_data.json> <out_boxes.json> [book_pages.json]

- paragraphs = Tesseract (block, paragraph) groups, hyphenated line breaks re-joined
- 'page' keeps the old numbering (position of the photo in filename order, starting at 1)
- light, safe clean-ups for systematic typewriter errors (see fix_tokens)
- boxes file: {filename: [[x, y, w, h, line_text], ...]} as fractions of photo width/height, for highlighting later
"""
import json, os, re, sys
from collections import OrderedDict

image_dir, ocr_dir, out_json, out_boxes = sys.argv[1:5]
pages_map = json.load(open(sys.argv[5], encoding="utf-8")) if len(sys.argv) > 5 else {}
MAX_CHARS = 280


def fix_tokens(s):
    s = s.replace("ð", "d").replace("đ", "d").replace("Đ", "D")   # source uses 'dj'; Tesseract reads bold d as đ
    s = re.sub(r"(?<=[a-zčćšž,]) 1 (?=[a-zčćšž])", " i ", s)         # lone '1' between words -> 'i'
    s = re.sub(r"(?<=[a-zčćšž,]) 111 (?=[a-zčćšž])", " ili ", s)     # '111' -> 'ili'
    s = s.replace("_", " ")                                        # typist's underline marks
    s = re.sub(r"\s+", " ", s)
    return s.strip()


def load_tsv(path):
    rows = []
    with open(path, encoding="utf-8") as f:
        next(f)
        for line in f:
            c = line.rstrip("\n").split("\t")
            if len(c) < 12 or c[0] != "5":
                continue
            text = c[11].strip()
            if not text or float(c[10]) < 0:
                continue
            rows.append(dict(block=int(c[2]), par=int(c[3]), line=int(c[4]),
                             x=int(c[6]), y=int(c[7]), w=int(c[8]), h=int(c[9]),
                             conf=float(c[10]), text=text))
    return rows


images = sorted(f for f in os.listdir(image_dir) if f.lower().endswith((".jpg", ".png")))
book, boxes = [], {}
for idx, fn in enumerate(images, start=1):
    stem = os.path.splitext(fn)[0]
    tsv = os.path.join(ocr_dir, stem + ".tsv")
    if not os.path.exists(tsv):
        continue
    words = load_tsv(tsv)
    paras = OrderedDict()
    lines = OrderedDict()
    for w in words:
        paras.setdefault((w["block"], w["par"]), OrderedDict()).setdefault(w["line"], []).append(w)
        lines.setdefault((w["block"], w["par"], w["line"]), []).append(w)
    for _, plines in paras.items():
        # chunks of whole lines, <= MAX_CHARS, so the current app's 300-char snippet shows the hit
        chunks, text = [], ""
        for _, ws in plines.items():
            lt = " ".join(w["text"] for w in ws)
            if text and len(text) + len(lt) > MAX_CHARS and not text.endswith("-"):
                chunks.append(text); text = ""
            if text.endswith("-") and lt[:1].islower():
                text = text[:-1] + lt          # re-join hyphenated word
            else:
                text = (text + " " + lt) if text else lt
        chunks.append(text)
        for text in chunks:
            text = fix_tokens(text)
            if sum(ch.isalpha() for ch in text) < 3:
                continue
            rec = {"page": idx, "filename": fn, "paragraph": text}
            if fn in pages_map:
                rec["book_page"] = pages_map[fn]["book_page"]
            book.append(rec)
    size_f = os.path.join(ocr_dir, stem + ".size.json")
    if os.path.exists(size_f):
        sz = json.load(open(size_f)); W, H = sz["w"], sz["h"]
    else:
        from PIL import Image
        W, H = Image.open(os.path.join(image_dir, fn)).size
    boxes[fn] = []
    for _, ws in lines.items():
        x0 = min(w["x"] for w in ws); y0 = min(w["y"] for w in ws)
        x1 = max(w["x"] + w["w"] for w in ws); y1 = max(w["y"] + w["h"] for w in ws)
        # fractions of image width/height, so they fit the photo at any resolution
        boxes[fn].append([round(x0 / W, 4), round(y0 / H, 4), round((x1 - x0) / W, 4), round((y1 - y0) / H, 4),
                          fix_tokens(" ".join(w["text"] for w in ws))])

json.dump(book, open(out_json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
json.dump(boxes, open(out_boxes, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"{len(book)} paragraphs from {len(boxes)} pages -> {out_json}")
