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

function makeContrastCanvas(img, sx, sy, sw, sh, targetW, targetH, contrast = 1.45) {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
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

  for (let i = 0; i < d.length; i += 4) {
    hist[d[i]]++;
  }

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

function extractCodeCandidates(lines, words, regionW, regionH) {
  const candidates = [];

  const pushMatch = (code, x0, y0, priorityBonus = 0) => {
    if (!VALID_CODES.has(code)) return;
    // Prefer top-left position (smaller x0 + y0)
    const posPenalty = (x0 / Math.max(1, regionW)) + (y0 / Math.max(1, regionH));
    candidates.push({ code, score: posPenalty - priorityBonus });
  };

  // 1) Check individual words (e.g. "010", "10", "011")
  for (const w of words) {
    const digits = String(w.text || '').replace(/[^0-9]/g, '');
    if (!digits) continue;
    if (digits.length === 3 && digits.startsWith('0') && VALID_CODES.has(digits.slice(1))) {
      pushMatch(digits.slice(1), w.bbox.x0, w.bbox.y0, 0.35); // strong boost for exact 3-digit 0XX
    } else if (digits.length === 2 && VALID_CODES.has(digits)) {
      pushMatch(digits, w.bbox.x0, w.bbox.y0, 0.15);
    }
  }

  // 2) Check concatenated line text (handles spaced digits like "0 1 0" or "01 0")
  for (const l of lines) {
    const compact = String(l.text || '').replace(/\s+/g, '');
    let m;
    CODE_REGEX.lastIndex = 0;
    while ((m = CODE_REGEX.exec(compact)) !== null) {
      const hasLeadingZero = m[0].includes('0' + m[1]);
      pushMatch(m[1], l.bbox.x0, l.bbox.y0, hasLeadingZero ? 0.3 : 0.1);
    }
    const pureDigits = compact.replace(/[^0-9]/g, '');
    if (pureDigits.length === 3 && pureDigits.startsWith('0') && VALID_CODES.has(pureDigits.slice(1))) {
      pushMatch(pureDigits.slice(1), l.bbox.x0, l.bbox.y0, 0.35);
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

function collectNumericCandidates(lines, words, imgW, imgH, detectedCode, outMap) {
  const addCandidate = (rawStr, bbox, bonus = 0) => {
    const val = normalizeNumericValue(rawStr);
    if (!val) return;
    const boxH = Math.max(1, bbox.y1 - bbox.y0);
    const cx = (bbox.x0 + bbox.x1) / 2;
    const cy = (bbox.y0 + bbox.y1) / 2;
    const inTopLeftCorner = cx < imgW * 0.48 && cy < imgH * 0.42;
    const trimmed = val.replace(/^0+/, '');
    if (inTopLeftCorner && (val === detectedCode || trimmed === detectedCode || val === `0${detectedCode}`)) {
      return;
    }
    const digitLen = val.replace('.', '').length;
    if (digitLen < 2 && !val.includes('.')) return;

    const visualScore =
      boxH * 2.5 +
      digitLen * 12 +
      (val.includes('.') ? 18 : 0) +
      (inTopLeftCorner ? -30 : 0) +
      bonus;

    const existing = outMap.get(val);
    if (!existing || visualScore > existing.visualScore) {
      outMap.set(val, { val, visualScore, boxH });
    }
  };

  for (const w of words) addCandidate(w.text, w.bbox, 0);
  for (const l of lines) addCandidate(l.text, l.bbox, 5);
}

/**
 * Given OCR candidates and optional previous day values, pick the best value
 * and return trend comparison metadata to reduce OCR misreads.
 */
export function selectBestValueForField(candidates, field, prevValues = {}) {
  const prevRaw = field ? prevValues?.[field] : null;
  const prevNum = prevRaw !== null && prevRaw !== undefined && prevRaw !== '' ? Number(prevRaw) : null;
  const hasPrev = Number.isFinite(prevNum) && prevNum > 0;
  const meta = Object.values(METER_CODE_MAP).find((m) => m.field === field);
  const mode = meta?.mode || 'cumulative';

  // Expand candidate list with decimal-aligned variants when prevNum exists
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
            visualScore: c.visualScore - 4, // tiny tie-breaker preference for raw dot if both match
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
      if (diff >= 0 && relDiff <= 0.25) {
        // Realistic daily increment: prefer non-negative small-to-moderate increase
        trendScore = 260 - relDiff * 120;
      } else if (diff >= 0 && relDiff <= 0.8) {
        trendScore = 100;
      } else if (diff < 0 && Math.abs(relDiff) < 0.05) {
        // Slightly below prev (unlikely unless misread digit)
        trendScore = -80;
      } else {
        trendScore = -300;
      }
    } else {
      // demand (m31, m32)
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

/**
 * Run multi-pass client-side OCR on a meter LCD photo.
 */
export async function recognizeMeterPhoto(file, prevValues = {}) {
  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const maxDim = 1280;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const fullW = Math.max(1, Math.round(srcW * scale));
  const fullH = Math.max(1, Math.round(srcH * scale));

  const fullContrast = makeContrastCanvas(img, 0, 0, srcW, srcH, fullW, fullH, 1.45);
  const fullBinary = makeOtsuBinaryCanvas(fullContrast);

  // Expanded top-left crop (58% x 55%) upscaled 2.5x for 3-digit codes (010, 011, 012...)
  const cropSrcW = Math.max(1, Math.round(srcW * 0.58));
  const cropSrcH = Math.max(1, Math.round(srcH * 0.55));
  const cropW = Math.min(1000, Math.max(300, Math.round(cropSrcW * 2.5)));
  const cropH = Math.min(1000, Math.max(260, Math.round(cropSrcH * 2.5)));
  const tlContrast = makeContrastCanvas(img, 0, 0, cropSrcW, cropSrcH, cropW, cropH, 1.65);
  const tlBinary = makeOtsuBinaryCanvas(tlContrast);

  const worker = await getOcrWorker();

  // Pass 1 & 2: Top-left code detection (sparse text mode PSM 11 on binary + contrast)
  await worker.setParameters({ tessedit_pageseg_mode: '11' });
  const tlBinRes = await worker.recognize(tlBinary, {}, { blocks: true });
  const tlBinParsed = extractLinesAndWords(tlBinRes?.data?.blocks);
  let detectedCode = extractCodeCandidates(tlBinParsed.lines, tlBinParsed.words, cropW, cropH);

  if (!detectedCode) {
    const tlConRes = await worker.recognize(tlContrast, {}, { blocks: true });
    const tlConParsed = extractLinesAndWords(tlConRes?.data?.blocks);
    detectedCode = extractCodeCandidates(tlConParsed.lines, tlConParsed.words, cropW, cropH);
  }

  // Pass 3 & 4: Full LCD display reading (auto mode PSM 3 on contrast + binary)
  await worker.setParameters({ tessedit_pageseg_mode: '3' });
  const fullConRes = await worker.recognize(fullContrast, {}, { blocks: true });
  const fullConParsed = extractLinesAndWords(fullConRes?.data?.blocks);

  const fullBinRes = await worker.recognize(fullBinary, {}, { blocks: true });
  const fullBinParsed = extractLinesAndWords(fullBinRes?.data?.blocks);

  if (!detectedCode) {
    const tlOnlyLines = fullConParsed.lines.filter((l) => l.bbox.y0 < fullH * 0.5 && l.bbox.x0 < fullW * 0.55);
    const tlOnlyWords = fullConParsed.words.filter((w) => w.bbox.y0 < fullH * 0.5 && w.bbox.x0 < fullW * 0.55);
    detectedCode = extractCodeCandidates(tlOnlyLines, tlOnlyWords, fullW, fullH);
  }
  if (!detectedCode) {
    const tlOnlyLines = fullBinParsed.lines.filter((l) => l.bbox.y0 < fullH * 0.5 && l.bbox.x0 < fullW * 0.55);
    const tlOnlyWords = fullBinParsed.words.filter((w) => w.bbox.y0 < fullH * 0.5 && w.bbox.x0 < fullW * 0.55);
    detectedCode = extractCodeCandidates(tlOnlyLines, tlOnlyWords, fullW, fullH);
  }

  const candidateMap = new Map();
  collectNumericCandidates(fullConParsed.lines, fullConParsed.words, fullW, fullH, detectedCode, candidateMap);
  collectNumericCandidates(fullBinParsed.lines, fullBinParsed.words, fullW, fullH, detectedCode, candidateMap);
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
    adjusted: selection.adjusted,
    candidates,
  };
}
