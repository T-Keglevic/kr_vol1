# Kronika kotara Krapina, sv. 1: OCR v2

## What's in this folder

| File | What it is |
|---|---|
| `book_data.json` | Drop-in replacement for the app's data file. It has the same fields (`page`, `filename`, `paragraph`) plus a new `book_page`, which is the handwritten page number in the bound volume. |
| `page_lines.json` | Every OCR'd line per photo, as `[x, y, w, h, text]`. The box is given as fractions of the photo's width and height. Use it to draw a box over the hit on the photo. |
| `book_pages.json` | Maps each photo to its book page number, with notes on covers, close-ups and repeated shots. |
| `scripts/` | The pipeline that produced these files, plus `pilot.py` for scoring any OCR run. |
| `ground_truth/` | Two hand-checked pages (book pages 90 and 390), used to measure accuracy. |

This run used the 2000px photos in `images/`, which are the only photos of the book.

## Re-running the OCR (Windows)

1. Install Tesseract 5 (the UB Mannheim installer).
2. Make a folder, e.g. `C:\kronika\tessdata`, and put these files in it:
   - `hrv.traineddata` from <https://github.com/tesseract-ocr/tessdata_best>
   - `script/Latin.traineddata` from the same repository (save it as `Latin.traineddata`)
   - the `configs` folder, copied from Tesseract's own `tessdata` folder
3. Install the Python packages: `pip install opencv-python numpy scikit-image rapidfuzz pillow`
4. Run the OCR. It upscales the photos 2× by default:
   `python batch_ocr.py C:\kronika\images C:\kronika\tessdata C:\kronika\ocr_v2 4`
5. Build the app data:
   `python build_json.py C:\kronika\images C:\kronika\ocr_v2 book_data.json page_lines.json book_pages.json`
   then `python build_app_data.py C:\kronika\images page_lines.json book_pages.json kronika_data.js`
6. Check accuracy against the hand-checked pages:
   `python pilot.py <photo> ground_truth\gt_150721.txt book_data.json C:\kronika\tessdata out`
   (or compare your `.txt` output to the ground truth directly)

## Prompt for vision-model transcription (the high-accuracy option)

Send one photo per request:

```
Transcribe the typewritten text on this photographed page exactly as typed (diplomatic transcription).
The text is Croatian newspaper material from about 1870–1913, retyped in 1960, in the old orthography.
- Do NOT modernise or correct anything. Keep: ie/ije forms (viestnik, dvie, svietu), ž/š as typed
  (družtvo), s/z as typed (sgodno), dj for đ (prodju, nadje), ć/č as typed, typing errors as typed.
- Keep Kajkavian words exactly (vu, kaj, bil...). Keep the line breaks and end-of-line hyphens.
- Ignore the typist's short underline marks under letters. Ignore pencil ticks.
- First line: the handwritten page number from the top corner, as [str. N]. If there is none, write [str. ?].
- Put handwritten notes in the margins on their own line as [rukom: ...].
- Do not transcribe text from the facing page or from pages showing underneath.
- Write [?] for a character you cannot read. Never guess whole words.
Output plain text only.
```

Afterwards, compare the vision model's text with the Tesseract text for each line. Lines where they differ a lot are where a hallucinated or "corrected" word is most likely, so check those against the photo.
