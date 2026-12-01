# Kronika kotara Krapina, sv. 1: search app v2

## Updating the repo

Copy these three files to the repo root, next to the existing `images/` folder:

| File | What it is |
|---|---|
| `index.html` | The app: search, results and page viewer. It needs no external libraries (Fuse.js is gone). |
| `kronika_search.js` | The search engine. |
| `kronika_data.js` | The OCR text of all 492 photos, with line positions, book page numbers and detected newspaper headers. |

`book_data.json` is no longer used. You can delete it.

The app also works offline: double-click `index.html`. You don't need a web server.

## What changed

- **Word-level search with three levels:**
  - *Točno*: the exact word.
  - *Oblici i pravopis* (default): word forms, with or without č/ć/š/ž, and old or new spelling: ie/ije/je, družtvo/društvo, viestnik/vjesnik, obćina/općina, sgodno/zgodno, dj/gj/đ, Golubovec/Golubovca.
  - *Tolerantno*: likely OCR misreadings.
  Each hit is marked with which kind of match it is.
- **Search syntax:** `krap*` and `kr?pina` are real wildcards. `"Gajev dom"` matches the exact phrase. `Gaj Krapina` finds pages where both words appear near each other.
- **Results are grouped by book page.** Each page shows the lines around the hit, with all hits highlighted, and the nearest newspaper header (masthead, issue, date) where one was detected.
- **Page viewer.** It shows the photo with the hit lines boxed, next to the full OCR text of the page. Clicking a line in one shows it in the other. It also has next/previous hit, zoom, previous/next page (← →), jump to a book page, a link to the raw photo, and a copy-citation button.
- **Shareable links.** The address bar keeps the search and the open page, e.g. `#q=Gaj%20Krapina&str=390`.
- **Real page numbers.** The app shows the handwritten page numbers. Pages 219, 269, 355 and 435 were not photographed; the app says so if you try to go to them.

## Rebuilding the data (only if you re-OCR)

The scripts are in `OCR v2/`:

```
python "OCR v2/batch_ocr.py"  images  <tessdata>  ocr_out  4         # Tesseract hrv+Latin
python "OCR v2/build_json.py" images  ocr_out  book_data.json  "OCR v2/page_lines.json"  "OCR v2/book_pages.json"
python "OCR v2/build_app_data.py" images  "OCR v2/page_lines.json"  "OCR v2/book_pages.json"  kronika_data.js
```

`OCR v2/ground_truth/` holds two hand-checked pages. Use `pilot.py` with them to measure any new OCR run. Tesseract setup steps are in `OCR v2/OCR_README.md`.
