# HKCR Image Compression Tool (GitHub Pages)

A static, client-side port of the Streamlit image compressor. It resizes/compresses a
JPG or PNG to a target file size and downloads it with the HKCR file naming format.
No server, no build step, no dependencies. Images never leave the browser.

## Use it

1. Open the page (`https://<user>.github.io/<repo>/`).
2. Drop a JPG or PNG (or click to choose one).
3. Pick a target maximum size with the slider (default `0.9 MB`).
4. Choose the filename:
   - **Preset:** `<name>_<document code>_<class code>` (same format as the Streamlit app).
     The document code defaults to `BasicCO26` and is editable.
   - **Custom:** any filename you like (`.jpg` is appended automatically)
5. Click **Download compressed image**.

The `name` and `doc` query parameters pre-fill the preset fields:

```
https://<user>.github.io/<repo>/?name=JohnDoe&doc=BasicCO27
```

Without them, the name defaults to `FUNG_HeiLongAdriel` and the document code to
`BasicCO26`. `basic` also works as an alias for `doc`.

## Deploy to GitHub Pages

1. Create a repository and put `index.html`, `styles.css`, `app.js` and `.nojekyll`
   in the root.
2. Push to the `main` branch.
3. In the repository, open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**,
   branch `main`, folder `/ (root)`, then **Save**.
5. Wait for the deployment to finish and open the URL shown on that page.

No workflow file is needed because everything is static.

## Local testing

Open `index.html` directly in a browser, or serve the folder:

```powershell
python -m http.server 8000
# then open http://localhost:8000/?name=JohnDoe
```

## How it works

- The image is decoded with an `<img>` element, which applies EXIF orientation
  (so phone photos are not rotated).
- It is drawn onto a canvas, then encoded as JPEG with `canvas.toBlob`.
- A binary search picks the highest JPEG quality (between 10% and 95%) whose output
  fits under the target size. This generally gives better quality than the Streamlit
  version's step-down loop for the same target.
- The download is a regular `<a download>` link pointing at a `Blob` URL, so the
  filename is the one shown in the UI.

## Differences from the Streamlit version

- Runs fully in the browser: no upload, no server, works on GitHub Pages.
- If the source is already a JPEG under the target size, the original bytes are kept
  instead of re-encoding (no extra generation loss); a note explains this.
- Transparency is flattened onto white, since JPEG has no alpha channel
  (Pillow's `convert("RGB")` composites onto black).
- Very large images are downscaled to 16 MP so they stay within mobile Safari's
  canvas limit; a note appears when this happens.
- If the target cannot be reached, the smallest possible file is offered with a warning.
- Filenames are sanitized for Windows/macOS (`\ / : * ? " < > |` become `_`).
