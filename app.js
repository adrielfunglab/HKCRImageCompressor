/* Image Compression Tool
 * Static, client-side version of the Streamlit app.
 * Compresses to a target size using the browser's JPEG encoder.
 */
(() => {
  'use strict';

  const DEFAULT_DOC_CODE = 'BasicCO26';
  const FALLBACK_NAME = 'FUNG_HeiLongAdriel';  const MIN_QUALITY = 0.1;
  const MAX_QUALITY = 0.95;
  const MB = 1024 * 1024;
  // Mobile Safari caps canvas area at 16,777,216 pixels; stay safely below.
  const MAX_PIXELS = 16000000;

  const el = {
    dropzone: document.getElementById('dropzone'),
    fileInput: document.getElementById('fileInput'),
    fileInfo: document.getElementById('fileInfo'),
    preview: document.getElementById('preview'),
    fileName: document.getElementById('fileName'),
    fileDims: document.getElementById('fileDims'),
    changeBtn: document.getElementById('changeBtn'),
    clearBtn: document.getElementById('clearBtn'),
    errorMsg: document.getElementById('errorMsg'),

    settingsCard: document.getElementById('settingsCard'),
    target: document.getElementById('target'),
    targetOut: document.getElementById('targetOut'),

    modePreset: document.getElementById('modePreset'),
    modeCustom: document.getElementById('modeCustom'),
    presetFields: document.getElementById('presetFields'),
    customField: document.getElementById('customField'),
    preInput: document.getElementById('preInput'),
    docInput: document.getElementById('docInput'),
    sufInput: document.getElementById('sufInput'),
    customInput: document.getElementById('customInput'),
    filenamePreview: document.getElementById('filenamePreview'),

    resultCard: document.getElementById('resultCard'),
    statOriginal: document.getElementById('statOriginal'),
    statCompressed: document.getElementById('statCompressed'),
    resultNote: document.getElementById('resultNote'),
    downloadBtn: document.getElementById('downloadBtn'),
    status: document.getElementById('status'),
  };

  const state = {
    file: null,
    source: null,       // decoded HTMLImageElement
    origWidth: 0,
    origHeight: 0,
    width: 0,           // canvas size (possibly clamped)
    height: 0,
    scaled: false,
    canvas: null,
    blob: null,
    previewUrl: null,
    downloadUrl: null,
    job: 0,
    busy: false,
  };

  let compressTimer = null;
  let selectToken = 0;

  init();

  function init() {
    const params = new URLSearchParams(window.location.search);
    const nameFromUrl = (params.get('name') || '').trim();
    const docFromUrl = (params.get('doc') || params.get('basic') || '').trim();

    el.preInput.value = nameFromUrl || FALLBACK_NAME;
    el.docInput.value = docFromUrl || DEFAULT_DOC_CODE;

    el.fileInput.addEventListener('change', () => {
      const file = el.fileInput.files && el.fileInput.files[0];
      el.fileInput.value = '';
      if (file) handleFile(file);
    });

    el.changeBtn.addEventListener('click', () => el.fileInput.click());
    el.clearBtn.addEventListener('click', reset);

    bindDragAndDrop();

    el.target.addEventListener('input', () => {
      el.targetOut.textContent = `${Number(el.target.value).toFixed(1)} MB`;
      scheduleCompress();
    });

    [el.modePreset, el.modeCustom].forEach((radio) => {
      radio.addEventListener('change', syncNamingMode);
    });
    [el.preInput, el.docInput, el.sufInput, el.customInput].forEach((input) => {
      input.addEventListener('input', updateFilename);
    });

    el.downloadBtn.addEventListener('click', (event) => {
      if (el.downloadBtn.getAttribute('aria-disabled') === 'true') {
        event.preventDefault();
      }
    });

    syncNamingMode();
    updateFilename();
  }

  /* ---------- File selection ---------- */

  async function handleFile(file) {
    clearError();

    if (!isSupported(file)) {
      showError('Please choose a JPG or PNG image.');
      return;
    }

    const token = ++selectToken;

    try {
      const source = await decodeImage(file);
      if (token !== selectToken) return;

      const origWidth = source.width || source.naturalWidth;
      const origHeight = source.height || source.naturalHeight;
      if (!origWidth || !origHeight) {
        throw new Error('Could not read the image dimensions.');
      }

      // A newer file or a reset happened while decoding.
      state.job++;
      clearTimeout(compressTimer);

      releasePreview();
      clearResult();

      state.file = file;
      state.source = source;
      state.origWidth = origWidth;
      state.origHeight = origHeight;

      const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (origWidth * origHeight)));
      state.width = Math.max(1, Math.round(origWidth * scale));
      state.height = Math.max(1, Math.round(origHeight * scale));
      state.scaled = scale < 1;
      state.canvas = null;

      state.previewUrl = URL.createObjectURL(file);
      el.preview.src = state.previewUrl;
      el.fileName.textContent = file.name;
      el.fileDims.textContent = state.scaled
        ? `${origWidth} × ${origHeight} → ${state.width} × ${state.height} · ${formatSize(file.size)}`
        : `${origWidth} × ${origHeight} · ${formatSize(file.size)}`;

      el.dropzone.hidden = true;
      el.fileInfo.hidden = false;
      el.settingsCard.hidden = false;
      el.resultCard.hidden = false;

      const base = file.name.replace(/\.[^.]+$/, '');
      el.customInput.value = `${base || 'image'}_compressed`;

      updateFilename();
      await compress();
    } catch (err) {
      if (token === selectToken) {
        showError(err && err.message ? err.message : 'That image could not be read.');
      }
    }
  }

  async function decodeImage(file) {
    // <img> applies EXIF orientation ("image-orientation: from-image") in every
    // modern browser, which createImageBitmap's options do not guarantee on Safari.
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';

    try {
      await new Promise((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('The browser could not decode this image.'));
        img.src = url;
      });
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function isSupported(file) {
    return /^image\/(jpeg|png)$/i.test(file.type) || /\.(jpe?g|png)$/i.test(file.name);
  }

  function isJpeg(file) {
    return /^image\/jpe?g$/i.test(file.type) || /\.jpe?g$/i.test(file.name);
  }

  function reset() {
    selectToken++;
    state.job++;
    clearTimeout(compressTimer);

    releasePreview();
    clearResult();

    state.file = null;
    state.source = null;
    state.origWidth = 0;
    state.origHeight = 0;
    state.width = 0;
    state.height = 0;
    state.scaled = false;
    state.canvas = null;
    state.blob = null;

    el.fileInput.value = '';
    el.preview.removeAttribute('src');
    el.fileName.textContent = '';
    el.fileDims.textContent = '';
    el.dropzone.hidden = false;
    el.fileInfo.hidden = true;
    el.settingsCard.hidden = true;
    el.resultCard.hidden = true;
    el.status.textContent = '';
    el.status.classList.remove('working');
    clearError();
    updateFilename();
  }

  /* ---------- Compression ---------- */

  function scheduleCompress() {
    if (!state.file) return;
    clearTimeout(compressTimer);
    compressTimer = setTimeout(compress, 220);
  }

  async function compress() {
    if (!state.file) return;

    const job = ++state.job;
    const targetBytes = Math.round(Number(el.target.value) * MB);

    setBusy(true);
    // Give the browser a moment to paint the busy state.
    await delay(20);
    if (job !== state.job) return;

    try {
      let blob;
      let original = false;
      let over = false;

      if (isJpeg(state.file) && state.file.size <= targetBytes) {
        // No generation loss when the upload already fits.
        blob = state.file;
        original = true;
      } else {
        const result = await searchQuality(getCanvas(), targetBytes, () => job !== state.job);
        if (!result || job !== state.job) return;
        blob = result.blob;
        over = result.over;
      }

      if (job !== state.job) return;
      renderResult(blob, { original, over, targetBytes });
    } catch (err) {
      if (job === state.job) {
        el.status.textContent = 'Compression failed.';
        showError(err && err.message ? err.message : 'Compression failed.');
      }
    } finally {
      if (job === state.job) setBusy(false);
    }
  }

  /**
   * Binary search for the highest JPEG quality whose output fits the target.
   * Returns { blob, over } where `over` means even the lowest quality was too large.
   */
  async function searchQuality(canvas, targetBytes, isStale) {
    let lowBound = MIN_QUALITY;
    const lowBlob = await encodeCanvas(canvas, lowBound);
    if (isStale()) return null;

    if (lowBlob.size > targetBytes) {
      return { blob: lowBlob, over: true };
    }

    let highBound = MAX_QUALITY;
    const highBlob = await encodeCanvas(canvas, highBound);
    if (isStale()) return null;

    if (highBlob.size <= targetBytes) {
      return { blob: highBlob, over: false };
    }

    let bestBlob = lowBlob;

    while (highBound - lowBound > 0.015) {
      const mid = (lowBound + highBound) / 2;
      const blob = await encodeCanvas(canvas, mid);
      if (isStale()) return null;

      if (blob.size <= targetBytes) {
        lowBound = mid;
        bestBlob = blob;
      } else {
        highBound = mid;
      }
    }

    return { blob: bestBlob, over: false };
  }

  function encodeCanvas(canvas, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('The browser could not encode this image.'));
        },
        'image/jpeg',
        quality
      );
    });
  }

  function getCanvas() {
    if (state.canvas) return state.canvas;

    const canvas = document.createElement('canvas');
    canvas.width = state.width;
    canvas.height = state.height;

    const ctx = canvas.getContext('2d', { alpha: false });
    // Flatten transparency onto white (JPEG has no alpha channel).
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.source, 0, 0, canvas.width, canvas.height);

    state.canvas = canvas;
    return canvas;
  }

  function renderResult(blob, { original, over, targetBytes }) {
    if (state.downloadUrl) URL.revokeObjectURL(state.downloadUrl);
    state.blob = blob;
    state.downloadUrl = URL.createObjectURL(blob);

    el.downloadBtn.href = state.downloadUrl;
    el.downloadBtn.setAttribute('download', currentFilename());
    el.downloadBtn.setAttribute('aria-disabled', 'false');

    el.statOriginal.textContent = formatSize(state.file.size);
    el.statCompressed.textContent = formatSize(blob.size);

    const notes = [];
    if (original) {
      notes.push('Already under the target size, so the original file is used unchanged (no re-encoding).');
    }
    if (over) {
      notes.push(
        `This is the smallest file the compressor could make (${formatSize(blob.size)}), ` +
        `above your ${formatSize(targetBytes)} target. Try a smaller source image or a larger target.`
      );
    }
    if (state.scaled) {
      notes.push(
        `Resized from ${state.origWidth} × ${state.origHeight} to ${state.width} × ${state.height} ` +
        'to stay within browser canvas limits.'
      );
    }

    el.resultNote.textContent = notes.join(' ');
    el.resultNote.hidden = notes.length === 0;

    el.status.textContent = over
      ? 'Target not reached — the download is still available.'
      : 'Ready. Check the filename and download.';
  }

  function setBusy(busy) {
    state.busy = busy;
    el.status.classList.toggle('working', busy);
    if (busy) {
      el.status.textContent = 'Compressing…';
      el.downloadBtn.setAttribute('aria-disabled', 'true');
    }
  }

  function clearResult() {
    if (state.downloadUrl) {
      URL.revokeObjectURL(state.downloadUrl);
      state.downloadUrl = null;
    }
    state.blob = null;

    el.downloadBtn.removeAttribute('href');
    el.downloadBtn.setAttribute('aria-disabled', 'true');

    el.statOriginal.textContent = '—';
    el.statCompressed.textContent = '—';
    el.resultNote.textContent = '';
    el.resultNote.hidden = true;
  }

  /* ---------- Naming ---------- */

  function syncNamingMode() {
    const preset = el.modePreset.checked;
    el.presetFields.hidden = !preset;
    el.customField.hidden = preset;
    updateFilename();
  }

  function updateFilename() {
    const filename = currentFilename();
    el.filenamePreview.textContent = filename;
    if (state.blob) el.downloadBtn.setAttribute('download', filename);
  }

  function currentFilename() {
    let name;

    if (el.modeCustom.checked) {
      name = el.customInput.value.trim() || 'image';
      name = name.replace(/\.jpe?g$/i, '');
    } else {
      const prefix = el.preInput.value.trim() || FALLBACK_NAME;
      const doc = el.docInput.value.trim() || DEFAULT_DOC_CODE;
      const suffix = el.sufInput.value.trim();
      name = `${prefix}_${doc}_${suffix}`;
    }

    name = sanitizeFilename(name);
    return `${name || 'image'}.jpg`;
  }

  function sanitizeFilename(value) {
    return value
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[. ]+$/, '');
  }

  /* ---------- Helpers ---------- */

  function bindDragAndDrop() {
    const card = el.dropzone.parentElement;

    ['dragenter', 'dragover'].forEach((type) => {
      card.addEventListener(type, (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!el.dropzone.hidden) el.dropzone.classList.add('dragging');
      });
    });

    ['dragleave', 'drop'].forEach((type) => {
      card.addEventListener(type, (event) => {
        event.preventDefault();
        event.stopPropagation();
        el.dropzone.classList.remove('dragging');
      });
    });

    card.addEventListener('drop', (event) => {
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handleFile(file);
    });

    // Stop the browser from opening files dropped outside the drop card.
    window.addEventListener('dragover', (event) => event.preventDefault());
    window.addEventListener('drop', (event) => event.preventDefault());
  }

  function releasePreview() {
    if (state.previewUrl) {
      URL.revokeObjectURL(state.previewUrl);
      state.previewUrl = null;
    }
  }

  function formatSize(bytes) {
    if (bytes < MB) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / MB).toFixed(2)} MB`;
  }

  function showError(message) {
    el.errorMsg.textContent = message;
    el.errorMsg.hidden = false;
  }

  function clearError() {
    el.errorMsg.textContent = '';
    el.errorMsg.hidden = true;
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
})();
