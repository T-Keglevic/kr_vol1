"""Photo -> handwritten book page number, read from corner contact sheets.
Ranges are (first_photo_index, last_photo_index, offset): book_page = photo_index - offset.
Single entries override (None = no number: cover, blank, close-up, spread).
usage: python3 -I book_pages.py <image_dir> <out.json>"""
import json, os, sys

RANGES = [(5, 10, 4), (12, 23, 5), (25, 47, 6), (50, 83, 8), (86, 217, 10), (219, 229, 11),
          (230, 235, 10), (237, 268, 11), (270, 280, 12), (281, 290, 11), (292, 366, 12),
          (367, 439, 11), (441, 441, 12), (443, 447, 13), (449, 458, 13), (460, 466, 14), (468, 491, 15)]
SINGLE = {1: None, 2: None, 3: None, 4: None, 11: "6", 24: None, 48: None, 49: "41/a", 84: "75/a",
          85: None, 218: "207", 236: None, 269: None, 291: None, 440: None, 442: None, 448: None,
          459: "445", 467: "452", 492: None}
NOTES = {1: "prednja korica", 2: "predlist s rukom pisanim naslovom", 3: "naslovna stranica",
         11: "druga snimka str. 6", 218: "druga snimka str. 207", 236: "krupni plan dijela str. 225",
         448: "krupni plan, vjerojatno str. 435", 459: "druga snimka str. 445",
         467: "druga snimka str. 452", 492: "stražnja korica"}

image_dir, out = sys.argv[1:3]
files = sorted(f for f in os.listdir(image_dir) if f.lower().endswith(".jpg"))
res = {}
for i, f in enumerate(files, 1):
    p = SINGLE.get(i, "MISSING")
    if p == "MISSING":
        for a, b, off in RANGES:
            if a <= i <= b:
                p = str(i - off)
                break
    assert p != "MISSING", i
    res[f] = {"photo": i, "book_page": p, **({"note": NOTES[i]} if i in NOTES else {})}
nums = sorted({int(v["book_page"]) for v in res.values() if v["book_page"] and v["book_page"].isdigit()})
gaps = [n for n in range(nums[0], nums[-1] + 1) if n not in nums]
json.dump(res, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("pages", nums[0], "-", nums[-1], "| not photographed:", gaps)
