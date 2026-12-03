'use client';

export const METER_CODE_MAP = {
  '10': { field: 'm10', code3: '010', label: 'มิเตอร์ 10 (kWh Total)', mode: 'cumulative' },
  '11': { field: 'm11', code3: '011', label: 'มิเตอร์ 11 (On Peak kWh)', mode: 'cumulative' },
  '12': { field: 'm12', code3: '012', label: 'มิเตอร์ 12 (Off Peak kWh)', mode: 'cumulative' },
  '20': { field: 'm20', code3: '020', label: 'มิเตอร์ 20 (Previous kWh)', mode: 'constant' },
  '21': { field: 'm21', code3: '021', label: 'มิเตอร์ 21 (Previous On Peak)', mode: 'constant' },
  '22': { field: 'm22', code3: '022', label: 'มิเตอร์ 22 (Previous Off Peak)', mode: 'constant' },
  '31': { field: 'm31', code3: '031', label: 'มิเตอร์ 31 (On Peak kW)', mode: 'demand' },
  '32': { field: 'm32', code3: '032', label: 'มิเตอร์ 32 (Off Peak kW)', mode: 'demand' },
  '60': { field: 'm60', code3: '060', label: 'มิเตอร์ 60 (kVarh)', mode: 'cumulative' },
  '61': { field: 'm61', code3: '061', label: 'มิเตอร์ 61 (kVar)', mode: 'constant' },
};

const VALID_CODES = new Set(Object.keys(METER_CODE_MAP));
const CODE_REGEX = /(?:^|[^0-9])0?(10|11|12|20|21|22|31|32|60|61)(?:[^0-9]|$)/g;

let workerPromise = null;
let geminiSupported = null;

async function getOcrWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');
      await worker.setParameters({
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

function makeContrastCanvas(img, sx, sy, sw, sh, targetW, targetH, contrast = 1.15) {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

  const imgData = ctx.getImageData(0, 0, targetW, targetH);
  const d = imgData.data;

  let minL = 255;
  let maxL = 0;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum < minL) minL = lum;
    if (lum > maxL) maxL = lum;
  }
  const span = Math.max(25, maxL - minL);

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

function makeOtsuBinaryCanvas(srcCanvas) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(srcCanvas, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const hist = new Uint32Array(256);
  const total = w * h;

  for (let i = 0; i < d.length; i += 4) hist[d[i]]++;

  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const varBetween = wB * wF * (mB - mF) * (mB - mF);
    if (varBetween > maxVar) {
      maxVar = varBetween;
      threshold = t;
    }
  }

  for (let i = 0; i < d.length; i += 4) {
    const v = d[i] > threshold ? 255 : 0;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  ctx.putImageData(imgData, 0, 0);
  return out;
}

function dilateDarkPixels(srcCanvas, radius = 1) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const sCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  const oCtx = out.getContext('2d', { willReadFrequently: true });
  const srcData = sCtx.getImageData(0, 0, w, h);
  const dstData = oCtx.createImageData(w, h);
  const s = srcData.data;
  const d = dstData.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let minVal = 255;
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = Math.max(0, Math.min(h - 1, y + dy));
        for (let dx = -radius; dx <= radius; dx++) {
          const xx = Math.max(0, Math.min(w - 1, x + dx));
          const val = s[(yy * w + xx) * 4];
          if (val < minVal) minVal = val;
        }
      }
      const idx = (y * w + x) * 4;
      d[idx] = minVal;
      d[idx + 1] = minVal;
      d[idx + 2] = minVal;
      d[idx + 3] = 255;
    }
  }
  oCtx.putImageData(dstData, 0, 0);
  return out;
}

function extractLinesAndWords(blocks) {
  const words = [];
  const lines = [];
  for (const b of blocks || []) {
    for (const p of b.paragraphs || []) {
      for (const l of p.lines || []) {
        if (l?.text && l?.bbox) lines.push(l);
        for (const w of l.words || []) {
          if (w?.text && w?.bbox) words.push(w);
        }
      }
    }
  }
  return { words, lines };
}

function mapFuzzyDigits(raw) {
  return String(raw || '')
    .replace(/[oOdDqQ]/g, '0')
    .replace(/[iIlL|!]/g, '1')
    .replace(/[zZ]/g, '2')
    .replace(/[sS]/g, '5')
    .replace(/[gGb]/g, '6')
    .replace(/[B]/g, '8');
}

function extractCodeCandidates(lines, words, regionW, regionH) {
  const candidates = [];

  const pushMatch = (code, x0, y0, priorityBonus = 0) => {
    if (!VALID_CODES.has(code)) return;
    const posPenalty = (x0 / Math.max(1, regionW)) + (y0 / Math.max(1, regionH));
    candidates.push({ code, score: posPenalty - priorityBonus });
  };

  for (const w of words) {
    const digits = mapFuzzyDigits(w.text).replace(/[^0-9]/g, '');
    if (!digits) continue;
    if (digits.length === 3 && digits.startsWith('0') && VALID_CODES.has(digits.slice(1))) {
      pushMatch(digits.slice(1), w.bbox.x0, w.bbox.y0, 0.45);
    } else if (digits.length === 2 && VALID_CODES.has(digits)) {
      pushMatch(digits, w.bbox.x0, w.bbox.y0, 0.15);
    }
  }

  for (const l of lines) {
    const compact = mapFuzzyDigits(l.text).replace(/\s+/g, '');
    let m;
    CODE_REGEX.lastIndex = 0;
    while ((m = CODE_REGEX.exec(compact)) !== null) {
      const hasLeadingZero = m[0].includes('0' + m[1]);
      pushMatch(m[1], l.bbox.x0, l.bbox.y0, hasLeadingZero ? 0.35 : 0.1);
    }
    const pureDigits = compact.replace(/[^0-9]/g, '');
    if (pureDigits.length === 3 && pureDigits.startsWith('0') && VALID_CODES.has(pureDigits.slice(1))) {
      pushMatch(pureDigits.slice(1), l.bbox.x0, l.bbox.y0, 0.45);
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  return candidates[0]?.code || null;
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

function collectCenterCandidates(lines, words, imgW, imgH, detectedCode, outMap) {
  const addCandidate = (rawStr, bbox, bonus = 0) => {
    const val = normalizeNumericValue(rawStr);
    if (!val) return;
    const boxH = Math.max(1, bbox.y1 - bbox.y0);
    const cy = (bbox.y0 + bbox.y1) / 2;
    const cx = (bbox.x0 + bbox.x1) / 2;
    const inTopLeftCorner = cx < imgW * 0.45 && cy < imgH * 0.4;
    const trimmed = val.replace(/^0+/, '');
    if (inTopLeftCorner && detectedCode && (val === detectedCode || trimmed === detectedCode || val === `0${detectedCode}`)) {
      return;
    }
    const digitLen = val.replace('.', '').length;
    if (digitLen < 2 && !val.includes('.')) return;

    const centerDist = Math.abs(cy / Math.max(1, imgH) - 0.52) + Math.abs(cx / Math.max(1, imgW) - 0.5);
    const visualScore =
      boxH * 3 +
      digitLen * 14 +
      (val.includes('.') ? 20 : 0) -
      centerDist * 30 +
      (inTopLeftCorner ? -40 : 0) +
      bonus;

    const existing = outMap.get(val);
    if (!existing || visualScore > existing.visualScore) {
      outMap.set(val, { val, visualScore, boxH });
    }
  };

  for (const w of words) addCandidate(w.text, w.bbox, 0);
  for (const l of lines) addCandidate(l.text, l.bbox, 6);
}

/**
 * Given OCR candidates and previous day values, pick the best value
 * and compute trend comparison metadata.
 */
export function selectBestValueForField(candidates, field, prevValues = {}) {
  const prevRaw = field ? prevValues?.[field] : null;
  const prevNum = prevRaw !== null && prevRaw !== undefined && prevRaw !== '' ? Number(prevRaw) : null;
  const hasPrev = Number.isFinite(prevNum) && prevNum > 0;
  const meta = Object.values(METER_CODE_MAP).find((m) => m.field === field);
  const mode = meta?.mode || 'cumulative';

  const expanded = new Map();
  for (const c of candidates) {
    expanded.set(c.val, { ...c, adjusted: false });
    if (hasPrev) {
      const prevStr = String(prevRaw);
      const prevDecIdx = prevStr.indexOf('.');
      const prevIntLen = prevDecIdx >= 0 ? prevDecIdx : prevStr.length;
      const pureDigits = c.val.replace('.', '');
      if (pureDigits.length >= prevIntLen && pureDigits.length <= prevIntLen + 3) {
        const shifted =
          pureDigits.length > prevIntLen
            ? `${pureDigits.slice(0, prevIntLen)}.${pureDigits.slice(prevIntLen)}`
            : pureDigits;
        if (!expanded.has(shifted)) {
          expanded.set(shifted, {
            val: shifted,
            visualScore: c.visualScore - 4,
            boxH: c.boxH,
            adjusted: true,
          });
        }
      }
    }
  }

  const list = Array.from(expanded.values());
  if (list.length === 0) {
    return { value: '', prevValue: hasPrev ? prevNum : null, delta: null, trendWarning: null };
  }

  if (!hasPrev) {
    list.sort((a, b) => b.visualScore - a.visualScore);
    return { value: list[0].val, prevValue: null, delta: null, trendWarning: null };
  }

  const scored = list.map((c) => {
    const num = Number(c.val);
    let trendScore = 0;

    if (!Number.isFinite(num)) {
      trendScore = -1000;
    } else if (mode === 'constant') {
      const relDiff = Math.abs(num - prevNum) / Math.max(1, prevNum);
      if (relDiff === 0) trendScore = 300;
      else if (relDiff < 0.02) trendScore = 200;
      else if (relDiff < 0.15) trendScore = 80;
      else trendScore = -200 - Math.min(300, relDiff * 100);
    } else if (mode === 'cumulative') {
      const diff = num - prevNum;
      const relDiff = diff / Math.max(1, prevNum);
      if (diff >= 0 && relDiff <= 0.25) trendScore = 260 - relDiff * 120;
      else if (diff >= 0 && relDiff <= 0.8) trendScore = 100;
      else if (diff < 0 && Math.abs(relDiff) < 0.05) trendScore = -80;
      else trendScore = -300;
    } else {
      const relDiff = Math.abs(num - prevNum) / Math.max(1, prevNum);
      if (relDiff <= 0.25) trendScore = 220;
      else if (relDiff <= 0.6) trendScore = 100;
      else trendScore = -180;
    }

    return { ...c, num, totalScore: c.visualScore + trendScore };
  });

  scored.sort((a, b) => b.totalScore - a.totalScore);
  const best = scored[0];
  const delta = Number.isFinite(best.num) ? Math.round((best.num - prevNum) * 100) / 100 : null;

  let trendWarning = null;
  if (delta !== null) {
    if (mode === 'cumulative' && delta < 0) {
      trendWarning = `ค่าที่อ่านได้ (${best.val}) น้อยกว่าวันก่อนหน้า (${prevNum}) กรุณาตรวจสอบ`;
    } else if (mode === 'cumulative' && delta > Math.max(500, prevNum * 0.35)) {
      trendWarning = `ค่าเพิ่มขึ้นมากผิดปกติ (+${delta} จาก ${prevNum}) กรุณาตรวจสอบ`;
    } else if (mode === 'constant' && Math.abs(delta) > Math.max(5, prevNum * 0.05)) {
      trendWarning = `ค่าต่างจากค่าก่อนหน้า (${prevNum}) กรุณาตรวจสอบ`;
    } else if (mode === 'demand' && best.num > prevNum * 1.8 + 50) {
      trendWarning = `ค่า Demand ต่างจากเดิมมาก (เดิม ${prevNum}) กรุณาตรวจสอบ`;
    }
  }

  return {
    value: best.val,
    prevValue: prevNum,
    delta,
    trendWarning,
    adjusted: best.adjusted,
  };
}

function normalizeServerCode(raw) {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return null;
  const trimmed = digits.replace(/^0+/, '');
  if (VALID_CODES.has(trimmed)) return trimmed;
  if (VALID_CODES.has(digits)) return digits;
  return null;
}

async function tryGeminiServerOcr(img, prevValues) {
  if (geminiSupported === false) return null;
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  const dataUrl = c.toDataURL('image/jpeg', 0.88);
  const imageBase64 = dataUrl.split(',')[1];

  const res = await fetch('/api/meter-ocr', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType: 'image/jpeg', prevValues }),
  });
  const json = await res.json().catch(() => null);
  if (!json) return null;
  if (json.reason === 'no_api_key') {
    geminiSupported = false;
    return null;
  }
  if (!json.ok) return null;

  geminiSupported = true;
  const code = normalizeServerCode(json.code);
  const val = json.value ? normalizeNumericValue(json.value) : '';
  const meta = code ? METER_CODE_MAP[code] : null;
  const field = meta?.field || null;
  const candidates = val ? [{ val, visualScore: 1000, boxH: 100 }] : [];
  const selection = selectBestValueForField(candidates, field, prevValues);

  return {
    code,
    code3: meta?.code3 || null,
    field,
    label: meta?.label || null,
    value: selection.value || val || '',
    prevValue: selection.prevValue,
    delta: selection.delta,
    trendWarning: selection.trendWarning,
    candidates,
    engine: 'gemini',
  };
}

/**
 * Run OCR on a meter display photo:
 * 1) Uses Gemini Vision API (/api/meter-ocr) if GEMINI_API_KEY is configured on server.
 * 2) Falls back to clean non-dilated Tesseract OCR first (accurate on crisp/printed digits like 2 & 8),
 *    then dilated 7-segment fallback only if primary passes find nothing.
 */
export async function recognizeMeterPhoto(file, prevValues = {}) {
  const img = await loadImageFromFile(file);

  const serverRes = await tryGeminiServerOcr(img, prevValues).catch(() => null);
  if (serverRes && (serverRes.code || serverRes.value)) {
    return serverRes;
  }

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  // 1) Top-left crop from (0,0) covering 55% x 50%, upscaled 2.5x without distortion
  const tlSw = Math.max(1, Math.round(srcW * 0.55));
  const tlSh = Math.max(1, Math.round(srcH * 0.50));
  const tlW = Math.min(900, Math.max(280, Math.round(tlSw * 2.5)));
  const tlH = Math.min(900, Math.max(220, Math.round(tlSh * 2.5)));
  const tlClean = makeContrastCanvas(img, 0, 0, tlSw, tlSh, tlW, tlH, 1.15);
  const tlBinary = makeOtsuBinaryCanvas(tlClean);

  // 2) Full/center image at clean resolution (no dilation so 2/8/0 loops never smear into 9)
  const scale = Math.min(1.5, 1200 / Math.max(srcW, srcH));
  const fullW = Math.max(240, Math.round(srcW * scale));
  const fullH = Math.max(180, Math.round(srcH * scale));
  const fullClean = makeContrastCanvas(img, 0, 0, srcW, srcH, fullW, fullH, 1.15);
  const fullBinary = makeOtsuBinaryCanvas(fullClean);

  const worker = await getOcrWorker();

  // Pass A: Clean top-left contrast + binary
  await worker.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '0123456789 ' });
  const tlRes1 = await worker.recognize(tlClean, {}, { blocks: true });
  const tlParsed1 = extractLinesAndWords(tlRes1?.data?.blocks);
  let detectedCode = extractCodeCandidates(tlParsed1.lines, tlParsed1.words, tlW, tlH);

  if (!detectedCode) {
    const tlRes2 = await worker.recognize(tlBinary, {}, { blocks: true });
    const tlParsed2 = extractLinesAndWords(tlRes2?.data?.blocks);
    detectedCode = extractCodeCandidates(tlParsed2.lines, tlParsed2.words, tlW, tlH);
  }

  // Fallback for segmented 7-segment top-left only if clean passes missed it
  if (!detectedCode) {
    const tlDilated = makeOtsuBinaryCanvas(dilateDarkPixels(tlClean, 1));
    await worker.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '' });
    const tlRes3 = await worker.recognize(tlDilated, {}, { blocks: true });
    const tlParsed3 = extractLinesAndWords(tlRes3?.data?.blocks);
    detectedCode = extractCodeCandidates(tlParsed3.lines, tlParsed3.words, tlW, tlH);
  }

  // Pass B: Clean full/center numeric recognition (preserves exact 2, 8, 9 shapes)
  await worker.setParameters({ tessedit_pageseg_mode: '6', tessedit_char_whitelist: '0123456789., ' });
  const cRes1 = await worker.recognize(fullClean, {}, { blocks: true });
  const cParsed1 = extractLinesAndWords(cRes1?.data?.blocks);

  const cRes2 = await worker.recognize(fullBinary, {}, { blocks: true });
  const cParsed2 = extractLinesAndWords(cRes2?.data?.blocks);

  const candidateMap = new Map();
  collectCenterCandidates(cParsed1.lines, cParsed1.words, fullW, fullH, detectedCode, candidateMap);
  collectCenterCandidates(cParsed2.lines, cParsed2.words, fullW, fullH, detectedCode, candidateMap);

  // Only run dilated fallback if clean passes found zero candidates
  if (candidateMap.size === 0) {
    const fullDilated = makeOtsuBinaryCanvas(dilateDarkPixels(fullClean, 1));
    const cRes3 = await worker.recognize(fullDilated, {}, { blocks: true });
    const cParsed3 = extractLinesAndWords(cRes3?.data?.blocks);
    collectCenterCandidates(cParsed3.lines, cParsed3.words, fullW, fullH, detectedCode, candidateMap);
  }

  const candidates = Array.from(candidateMap.values());
  const meta = detectedCode ? METER_CODE_MAP[detectedCode] : null;
  const field = meta?.field || null;
  const selection = selectBestValueForField(candidates, field, prevValues);

  return {
    code: detectedCode,
    code3: meta?.code3 || null,
    field,
    label: meta?.label || null,
    value: selection.value,
    prevValue: selection.prevValue,
    delta: selection.delta,
    trendWarning: selection.trendWarning,
    candidates,
    engine: 'tesseract',
  };
}
