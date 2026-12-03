'use client';

export const METER_CODE_MAP = {
  '10': { field: 'm10', label: 'มิเตอร์ 10 (kWh Total)' },
  '11': { field: 'm11', label: 'มิเตอร์ 11 (On Peak kWh)' },
  '12': { field: 'm12', label: 'มิเตอร์ 12 (Off Peak kWh)' },
  '20': { field: 'm20', label: 'มิเตอร์ 20 (Previous kWh)' },
  '21': { field: 'm21', label: 'มิเตอร์ 21 (Previous On Peak)' },
  '22': { field: 'm22', label: 'มิเตอร์ 22 (Previous Off Peak)' },
  '31': { field: 'm31', label: 'มิเตอร์ 31 (On Peak kW)' },
  '32': { field: 'm32', label: 'มิเตอร์ 32 (Off Peak kW)' },
  '60': { field: 'm60', label: 'มิเตอร์ 60 (kVarh)' },
  '61': { field: 'm61', label: 'มิเตอร์ 61 (kVar)' },
};

const VALID_CODES = new Set(Object.keys(METER_CODE_MAP));

let workerPromise = null;

async function getOcrWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');
      await worker.setParameters({
        tessedit_char_whitelist: '0123456789., ',
        preserve_interword_spaces: '1',
      });
      return worker;
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('ไม่สามารถเปิดไฟล์รูปภาพได้'));
    };
    img.src = url;
  });
}

function makeEnhancedCanvas(img, sx, sy, sw, sh, targetW, targetH) {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

  const imgData = ctx.getImageData(0, 0, targetW, targetH);
  const d = imgData.data;

  // Contrast-stretch luminance so 7-segment LCD digits stand out clearly
  let minL = 255;
  let maxL = 0;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum < minL) minL = lum;
    if (lum > maxL) maxL = lum;
  }
  const span = Math.max(30, maxL - minL);
  const contrast = 1.35;

  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    let norm = ((lum - minL) / span) * 255;
    norm = ((norm - 128) * contrast) + 128;
    const clamped = Math.max(0, Math.min(255, norm));
    d[i] = clamped;
    d[i + 1] = clamped;
    d[i + 2] = clamped;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function extractWordsFromBlocks(blocks) {
  const words = [];
  for (const b of blocks || []) {
    for (const p of b.paragraphs || []) {
      for (const l of p.lines || []) {
        for (const w of l.words || []) {
          if (w?.text && w?.bbox) {
            words.push(w);
          }
        }
      }
    }
  }
  return words;
}

function normalizeCodeToken(raw) {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return null;
  if (VALID_CODES.has(digits)) return digits;
  const trimmed = digits.replace(/^0+/, '');
  if (VALID_CODES.has(trimmed)) return trimmed;
  if (digits.length >= 2 && VALID_CODES.has(digits.slice(0, 2))) {
    return digits.slice(0, 2);
  }
  return null;
}

function normalizeNumericValue(raw) {
  let s = String(raw || '').trim().replace(/,/g, '.').replace(/\s+/g, '');
  s = s.replace(/[^0-9.]/g, '');
  const parts = s.split('.');
  if (parts.length > 2) {
    s = parts[0] + '.' + parts.slice(1).join('');
  }
  s = s.replace(/^\.+|\.+$/g, '');
  if (!s || !/\d/.test(s)) return null;
  return s;
}

/**
 * Run client-side OCR on a meter display photo.
 * Reads the register code from the top-left corner (10,11,12,20,21,22,31,32,60,61)
 * and extracts the main numeric reading value.
 */
export async function recognizeMeterPhoto(file) {
  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const maxDim = 1280;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const fullW = Math.max(1, Math.round(srcW * scale));
  const fullH = Math.max(1, Math.round(srcH * scale));

  const fullCanvas = makeEnhancedCanvas(img, 0, 0, srcW, srcH, fullW, fullH);

  // Dedicated 2x upscaled crop of the top-left region for small LCD register codes
  const cropSrcW = Math.max(1, Math.round(srcW * 0.45));
  const cropSrcH = Math.max(1, Math.round(srcH * 0.42));
  const cropW = Math.min(900, Math.max(240, cropSrcW * 2));
  const cropH = Math.min(900, Math.max(200, cropSrcH * 2));
  const topLeftCanvas = makeEnhancedCanvas(img, 0, 0, cropSrcW, cropSrcH, cropW, cropH);

  const worker = await getOcrWorker();

  // Pass 1: Top-left corner for register code
  const tlRes = await worker.recognize(topLeftCanvas, {}, { blocks: true });
  const tlWords = extractWordsFromBlocks(tlRes?.data?.blocks);

  // Pass 2: Full display for main numeric reading (and fallback code detection)
  const fullRes = await worker.recognize(fullCanvas, {}, { blocks: true });
  const fullWords = extractWordsFromBlocks(fullRes?.data?.blocks);

  // 1) Detect register code from top-left crop first
  let detectedCode = null;
  const tlCandidates = tlWords
    .map((w) => ({
      code: normalizeCodeToken(w.text),
      raw: w.text,
      score: (w.bbox.x0 / cropW) + (w.bbox.y0 / cropH),
    }))
    .filter((c) => c.code);

  if (tlCandidates.length > 0) {
    tlCandidates.sort((a, b) => a.score - b.score);
    detectedCode = tlCandidates[0].code;
  }

  // Fallback: check top-left quadrant of full image
  if (!detectedCode) {
    const fullTlCandidates = fullWords
      .filter((w) => {
        const cx = (w.bbox.x0 + w.bbox.x1) / 2;
        const cy = (w.bbox.y0 + w.bbox.y1) / 2;
        return cx < fullW * 0.5 && cy < fullH * 0.48;
      })
      .map((w) => ({
        code: normalizeCodeToken(w.text),
        score: (w.bbox.x0 / fullW) + (w.bbox.y0 / fullH),
      }))
      .filter((c) => c.code);

    if (fullTlCandidates.length > 0) {
      fullTlCandidates.sort((a, b) => a.score - b.score);
      detectedCode = fullTlCandidates[0].code;
    }
  }

  // 2) Detect main reading value from full image
  const valueCandidates = fullWords
    .map((w) => {
      const val = normalizeNumericValue(w.text);
      if (!val) return null;
      const boxH = Math.max(1, w.bbox.y1 - w.bbox.y0);
      const boxW = Math.max(1, w.bbox.x1 - w.bbox.x0);
      const cx = (w.bbox.x0 + w.bbox.x1) / 2;
      const cy = (w.bbox.y0 + w.bbox.y1) / 2;
      const inTopLeftCorner = cx < fullW * 0.42 && cy < fullH * 0.38;
      const isCodeToken = detectedCode && val === detectedCode && inTopLeftCorner;
      if (isCodeToken) return null;

      const digitLen = val.replace('.', '').length;
      const score = boxH * 2.5 + digitLen * 12 + (val.includes('.') ? 18 : 0) + (inTopLeftCorner ? -25 : 0) + (boxW > 20 ? 5 : 0);
      return { val, score, boxH };
    })
    .filter(Boolean);

  for (const b of fullRes?.data?.blocks || []) {
    for (const p of b.paragraphs || []) {
      for (const l of p.lines || []) {
        const joined = normalizeNumericValue(l.text);
        if (!joined || !l.bbox) continue;
        const boxH = Math.max(1, l.bbox.y1 - l.bbox.y0);
        const cx = (l.bbox.x0 + l.bbox.x1) / 2;
        const cy = (l.bbox.y0 + l.bbox.y1) / 2;
        const inTopLeftCorner = cx < fullW * 0.42 && cy < fullH * 0.38;
        if (detectedCode && joined === detectedCode && inTopLeftCorner) continue;
        const digitLen = joined.replace('.', '').length;
        if (digitLen >= 3) {
          valueCandidates.push({
            val: joined,
            score: boxH * 2.5 + digitLen * 12 + (joined.includes('.') ? 18 : 0) + (inTopLeftCorner ? -25 : 0),
            boxH,
          });
        }
      }
    }
  }

  valueCandidates.sort((a, b) => b.score - a.score);
  const detectedValue = valueCandidates[0]?.val || '';

  return {
    code: detectedCode,
    field: detectedCode ? METER_CODE_MAP[detectedCode].field : null,
    label: detectedCode ? METER_CODE_MAP[detectedCode].label : null,
    value: detectedValue,
    topLeftText: String(tlRes?.data?.text || '').trim(),
    rawText: String(fullRes?.data?.text || '').trim(),
  };
}
