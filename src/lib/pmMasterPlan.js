/**
 * pmMasterPlan.js — Master Annual PM Plan (สกัดและจัดระเบียบจาก แผน PM for Veri.xlsx)
 * ครอบคลุม 5 ระบบหลักของ กฟผ. สำนักงานไทรน้อย:
 *  - smoke     : Fire Alarm / Smoke Detector (ทุก 3 เดือน · 4 ครั้ง/ปี · 21 อาคาร)
 *  - emergency : Emergency Light (ทุก 6 เดือน · 2 ครั้ง/ปี · 23 อาคาร)
 *  - exit      : Exit Sign (ทุก 6 เดือน · 2 ครั้ง/ปี · 23 อาคาร)
 *  - mdb       : MDB / บริภัณฑ์ไฟฟ้าประจำปี (ปีละ 1 ครั้ง · พ.ย.–ธ.ค. · 24 อาคาร)
 *  - fpg       : Fire Pump & Generator (ทุกสัปดาห์ วันเสาร์ · 3 อาคารหลัก)
 */

export const PM_PLAN_MONTHS_TH = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

export const PM_PLAN_MONTHS_FULL = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

export const PM_SYSTEMS_META = [
  {
    key: 'smoke',
    icon: '🚨',
    label: 'Fire Alarm (Smoke)',
    shortLabel: 'Fire Alarm',
    cycleLabel: 'ทุก 3 เดือน (4 ครั้ง/ปี)',
    formHref: (date, bld) => `/form/smoke?date=${date}${bld ? `&building=${encodeURIComponent(bld)}` : ''}`,
    accent: '#ef4444',
  },
  {
    key: 'emergency',
    icon: '💡',
    label: 'Emergency Light',
    shortLabel: 'Emergency',
    cycleLabel: 'ทุก 6 เดือน (2 ครั้ง/ปี)',
    formHref: (date, bld) => `/form/emergency?date=${date}${bld ? `&building=${encodeURIComponent(bld)}` : ''}`,
    accent: '#f59e0b',
  },
  {
    key: 'exit',
    icon: '🚪',
    label: 'Exit Sign',
    shortLabel: 'Exit Sign',
    cycleLabel: 'ทุก 6 เดือน (2 ครั้ง/ปี)',
    formHref: (date, bld) => `/form/exit?date=${date}${bld ? `&building=${encodeURIComponent(bld)}` : ''}`,
    accent: '#10b981',
  },
  {
    key: 'mdb',
    icon: '⚡',
    label: 'MDB / บริภัณฑ์ไฟฟ้า',
    shortLabel: 'MDB / ไฟฟ้า',
    cycleLabel: 'ปีละ 1 ครั้ง (พ.ย.–ธ.ค.)',
    formHref: () => '/electrical-annual',
    accent: '#6366f1',
  },
  {
    key: 'fpg',
    icon: '🚒',
    label: 'Fire Pump & Generator',
    shortLabel: 'Fire Pump & Gen',
    cycleLabel: 'ทุกสัปดาห์ (52 สัปดาห์/ปี)',
    formHref: () => '/session',
    accent: '#3b82f6',
  },
];

// ── Default Master Schedules (Cleaned from แผน PM for Veri.xlsx) ─────────────
const DEFAULT_SMOKE_ROWS = [
  { id: 'sm_01', building: 'ท.0006', floors: 'ชั้น 1–2', plan: { 1: '20-24', 4: '21-25', 7: '14-18', 10: '20-24' } },
  { id: 'sm_02', building: 'ท.0007', floors: 'ชั้น 1–2', plan: { 1: '20-24', 4: '21-25', 7: '14-18', 10: '20-24' } },
  { id: 'sm_03', building: 'ท.0008', floors: 'ชั้น 1–2', plan: { 1: '20-24', 4: '21-25', 7: '14-18', 10: '20-24' } },
  { id: 'sm_04', building: 'ท.0010', floors: 'ชั้น 1–2', plan: { 1: '20-24', 4: '21-25', 7: '14-18', 10: '20-24' } },
  { id: 'sm_05', building: 'ท.0011', floors: 'ชั้น 1–2', plan: { 1: '20-24', 4: '21-25', 7: '14-18', 10: '20-24' } },
  { id: 'sm_06', building: 'ท.0012', floors: 'ชั้น 1–2', plan: { 1: '20-24', 4: '21-25', 7: '14-18', 10: '20-24' } },
  { id: 'sm_07', building: 'ท.0014', floors: 'ชั้น 1–2', plan: { 2: '3-7', 5: '13-15', 8: '4-8', 11: '3-7' } },
  { id: 'sm_08', building: 'ท.0015', floors: 'ชั้น 1–3, บริการ, ดาดฟ้า', plan: { 2: '3-7', 5: '13-15', 8: '4-8', 11: '3-7' } },
  { id: 'sm_09', building: 'ท.0016', floors: 'ชั้น 1–2', plan: { 2: '3-7', 5: '13-15', 8: '4-8', 11: '3-7' } },
  { id: 'sm_10', building: 'ท.0017', floors: 'ชั้น 1–2', plan: { 2: '3-7', 5: '13-15', 8: '4-8', 11: '3-7' } },
  { id: 'sm_11', building: 'ท.0018', floors: 'ชั้น 1–2', plan: { 3: '3-7', 6: '9-13', 9: '1-9', 12: '1-4' } },
  { id: 'sm_12', building: 'ท.0019', floors: 'ชั้น 1, 3–9, ดาดฟ้า', plan: { 2: '17-21', 5: '19-23', 8: '18-22', 11: '17-21' } },
  { id: 'sm_13', building: 'ท.0020', floors: 'ชั้น 1–3, ดาดฟ้า', plan: { 3: '3-7', 6: '9-13', 9: '1-9', 12: '1-4' } },
  { id: 'sm_14', building: 'ต.0017', floors: 'ชั้น 1', plan: { 3: '3-7', 6: '9-13', 9: '1-9', 12: '1-4' } },
  { id: 'sm_15', building: 'ต.0019', floors: 'ชั้น 1–5', plan: { 3: '3-7', 6: '9-13', 9: '1-9', 12: '1-4' } },
  { id: 'sm_16', building: 'ต.0025', floors: 'ชั้น 1–2', plan: { 3: '3-7', 6: '9-13', 9: '1-9', 12: '1-4' } },
  { id: 'sm_17', building: 'ท.0026', floors: 'ชั้น 1–3', plan: { 3: '17-21', 6: '16-20', 9: '15-19', 12: '15-19' } },
  { id: 'sm_18', building: 'ท.0027', floors: 'ชั้น 1–2', plan: { 3: '17-21', 6: '16-20', 9: '15-19', 12: '15-19' } },
  { id: 'sm_19', building: 'ท.0028', floors: 'ชั้น 1–2', plan: { 3: '17-21', 6: '16-20', 9: '15-19', 12: '15-19' } },
  { id: 'sm_20', building: 'ท.0029', floors: 'ชั้น 1–2', plan: { 3: '17-21', 6: '16-20', 9: '15-19', 12: '15-19' } },
  { id: 'sm_21', building: 'ต.0031', floors: 'ชั้น 1', plan: { 3: '17-21', 6: '16-20', 9: '15-19', 12: '15-19' } },
];

const DEFAULT_EMERGENCY_ROWS = [
  { id: 'em_01', building: 'ท.0006', floors: 'ชั้น 1–2', plan: { 3: '10-14', 9: '8-12' } },
  { id: 'em_02', building: 'ท.0007', floors: 'ชั้น 1–2', plan: { 3: '10-14', 9: '8-12' } },
  { id: 'em_03', building: 'ท.0008', floors: 'ชั้น 1–2', plan: { 3: '10-14', 9: '8-12' } },
  { id: 'em_04', building: 'ท.0010', floors: 'ชั้น 1–2', plan: { 3: '24-28', 9: '15-19' } },
  { id: 'em_05', building: 'ท.0011', floors: 'ชั้น 1–2', plan: { 3: '24-28', 9: '15-19' } },
  { id: 'em_06', building: 'ท.0012', floors: 'ชั้น 1–2', plan: { 3: '24-28', 9: '15-19' } },
  { id: 'em_07', building: 'ท.0014', floors: 'ชั้น 1–2', plan: { 3: '24-28', 9: '15-19' } },
  { id: 'em_08', building: 'ท.0015', floors: 'ชั้น 1–3, บริการ', plan: { 4: '1-4', 9: '22-26' } },
  { id: 'em_09', building: 'ท.0016', floors: 'ชั้น 1–2', plan: { 4: '1-4', 9: '22-26' } },
  { id: 'em_10', building: 'ท.0017', floors: 'ชั้น 1–2', plan: { 4: '1-4', 9: '22-26' } },
  { id: 'em_11', building: 'ท.0018', floors: 'ชั้น 1–2', plan: { 4: '1-4', 9: '22-26' } },
  { id: 'em_12', building: 'ท.0019', floors: 'ชั้น 1, 3–9, ดาดฟ้า', plan: { 4: '8-11', 10: '1-3' } },
  { id: 'em_13', building: 'ท.0020', floors: 'ชั้น 1–3, ดาดฟ้า', plan: { 4: '8-11', 10: '1-3' } },
  { id: 'em_14', building: 'ท.0021', floors: 'ชั้น 1', plan: { 4: '1-4', 9: '22-26' } },
  { id: 'em_15', building: 'ต.0017', floors: 'ชั้น 1', plan: { 4: '1-4', 9: '22-26' } },
  { id: 'em_16', building: 'ต.0019', floors: 'ชั้น 1–5', plan: { 4: '1-4', 9: '22-26' } },
  { id: 'em_17', building: 'ต.0025', floors: 'ชั้น 1–2', plan: { 3: '24-28', 9: '15-19' } },
  { id: 'em_18', building: 'ท.0026', floors: 'ชั้น 1–3', plan: { 4: '21-25', 10: '6-10' } },
  { id: 'em_19', building: 'ท.0027', floors: 'ชั้น 1–2', plan: { 4: '21-25', 10: '6-10' } },
  { id: 'em_20', building: 'ท.0028', floors: 'ชั้น 1–2', plan: { 4: '21-25', 10: '6-10' } },
  { id: 'em_21', building: 'ท.0029', floors: 'ชั้น 1–2', plan: { 4: '21-25', 10: '6-10' } },
  { id: 'em_22', building: 'ต.0031', floors: 'ชั้น 1', plan: { 4: '21-25', 10: '6-10' } },
  { id: 'em_23', building: 'ต.0033', floors: 'ชั้น 1', plan: { 4: '21-25', 10: '6-10' } },
];

const DEFAULT_MDB_ROWS = [
  { id: 'mdb_01', building: 'ท.0006', floors: 'ชั้น 1', plan: { 11: '3-7' } },
  { id: 'mdb_02', building: 'ท.0007', floors: 'ชั้น 1', plan: { 11: '3-7' } },
  { id: 'mdb_03', building: 'ท.0008', floors: 'ชั้น 1', plan: { 11: '3-7' } },
  { id: 'mdb_04', building: 'ท.0009', floors: 'ชั้น 1', plan: { 11: '3-7' } },
  { id: 'mdb_05', building: 'ท.0010', floors: 'ชั้น 1', plan: { 11: '10-14' } },
  { id: 'mdb_06', building: 'ท.0011', floors: 'ชั้น 1', plan: { 11: '10-14' } },
  { id: 'mdb_07', building: 'ท.0012', floors: 'ชั้น 1', plan: { 11: '10-14' } },
  { id: 'mdb_08', building: 'ท.0014', floors: 'ชั้น 1', plan: { 11: '10-14' } },
  { id: 'mdb_09', building: 'ท.0015', floors: 'ชั้น 1', plan: { 11: '17-21' } },
  { id: 'mdb_10', building: 'ท.0016', floors: 'ชั้น 1', plan: { 11: '17-21' } },
  { id: 'mdb_11', building: 'ท.0017', floors: 'ชั้น 1', plan: { 11: '17-21' } },
  { id: 'mdb_12', building: 'ท.0018', floors: 'ชั้น 1', plan: { 11: '17-21' } },
  { id: 'mdb_13', building: 'ท.0019', floors: 'ชั้น 1, 3–9, ดาดฟ้า', plan: { 11: '24-28' } },
  { id: 'mdb_14', building: 'ท.0020', floors: 'ชั้น 1–3, ดาดฟ้า', plan: { 12: '1-4' } },
  { id: 'mdb_15', building: 'ต.0017', floors: 'ชั้น 1', plan: { 12: '8-12' } },
  { id: 'mdb_16', building: 'ต.0019', floors: 'ชั้น 1', plan: { 12: '8-12' } },
  { id: 'mdb_17', building: 'ต.0025', floors: 'ชั้น 1', plan: { 12: '8-12' } },
  { id: 'mdb_18', building: 'ต.0026', floors: 'ชั้น 1', plan: { 12: '8-12' } },
  { id: 'mdb_19', building: 'ท.0026', floors: 'ชั้น 1', plan: { 12: '15-19' } },
  { id: 'mdb_20', building: 'ท.0027', floors: 'ชั้น 1', plan: { 12: '15-19' } },
  { id: 'mdb_21', building: 'ท.0028', floors: 'ชั้น 1', plan: { 12: '15-19' } },
  { id: 'mdb_22', building: 'ท.0029', floors: 'ชั้น 1', plan: { 12: '22-26' } },
  { id: 'mdb_23', building: 'ต.0031', floors: 'ชั้น 1', plan: { 12: '22-26' } },
  { id: 'mdb_24', building: 'ต.0033', floors: 'ชั้น 1', plan: { 12: '22-26' } },
];

const EVERY_MONTH_WEEKLY = {
  1: 'ทุกสัปดาห์', 2: 'ทุกสัปดาห์', 3: 'ทุกสัปดาห์', 4: 'ทุกสัปดาห์',
  5: 'ทุกสัปดาห์', 6: 'ทุกสัปดาห์', 7: 'ทุกสัปดาห์', 8: 'ทุกสัปดาห์',
  9: 'ทุกสัปดาห์', 10: 'ทุกสัปดาห์', 11: 'ทุกสัปดาห์', 12: 'ทุกสัปดาห์',
};

const DEFAULT_FPG_ROWS = [
  { id: 'fpg_01', building: 'ท.0019', floors: 'Generator + Fire Pump + Jockey', plan: { ...EVERY_MONTH_WEEKLY } },
  { id: 'fpg_02', building: 'ต.0026', floors: 'Fire Pump + Jockey', plan: { ...EVERY_MONTH_WEEKLY } },
  { id: 'fpg_03', building: 'ท.0028', floors: 'Fire Pump + Jockey', plan: { ...EVERY_MONTH_WEEKLY } },
];

export function createDefaultAnnualPmPlan(year = new Date().getFullYear()) {
  const cloneRows = (rows, prefix = '') =>
    rows.map((r, i) => ({
      id: prefix ? `${prefix}_${String(i + 1).padStart(2, '0')}` : r.id,
      building: r.building,
      floors: r.floors || '',
      plan: { ...(r.plan || {}) },
      actuals: {},
      note: '',
    }));

  return {
    year: Number(year),
    updatedAt: null,
    updatedBy: '',
    systems: {
      smoke: cloneRows(DEFAULT_SMOKE_ROWS),
      emergency: cloneRows(DEFAULT_EMERGENCY_ROWS),
      exit: cloneRows(DEFAULT_EMERGENCY_ROWS, 'ex'),
      mdb: cloneRows(DEFAULT_MDB_ROWS),
      fpg: cloneRows(DEFAULT_FPG_ROWS),
    },
  };
}

/** Normalize building code so ท.0031 / ต.0031 or "ท.0006 : อาคาร..." match reliably */
export function normalizeBuildingCode(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/([ทต]\.\d{4})/);
  if (m) return m[1];
  return s.split(':')[0].trim();
}

function buildingMatches(planBld, recordBld) {
  const a = normalizeBuildingCode(planBld);
  const b = normalizeBuildingCode(recordBld);
  if (!a || !b) return false;
  if (a === b) return true;
  // Allow 4-digit numeric match when prefix differs (e.g. ต.0031 vs ท.0031)
  const da = a.match(/\d{4}/)?.[0];
  const db = b.match(/\d{4}/)?.[0];
  if (da && db && da === db && ((a.startsWith('ต.') && b.startsWith('ท.')) || (a.startsWith('ท.') && b.startsWith('ต.')))) {
    // Only cross-match 0031 and 0033 which differ between Excel and buildingList
    if (da === '0031' || da === '0033') return true;
  }
  return false;
}

/** Count Fridays (weekly test rounds) in a given (year, month 1..12) */
export function countWeeksInMonth(year, month) {
  const days = new Date(year, month, 0).getDate();
  let cnt = 0;
  for (let d = 1; d <= days; d++) {
    if (new Date(year, month - 1, d).getDay() === 5) cnt++;
  }
  return Math.max(4, cnt);
}

/** ISO week key (YYYY-Www) so any test day within the same week (Fri, Thu, Sat, etc.) counts once per week */
function isoWeekKey(isoDate) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return '';
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function hasValidPhoto(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

function hasAnyPhotoInItems(itemsObj) {
  if (!itemsObj || typeof itemsObj !== 'object') return false;
  return Object.values(itemsObj).some((v) => hasValidPhoto(v?.photo));
}

function hasAnyPhotoInMdb(msb) {
  if (!msb || typeof msb !== 'object') return false;
  if (
    hasAnyPhotoInItems(msb.items) ||
    hasValidPhoto(msb.grounding?.photo) ||
    hasValidPhoto(msb.other?.photo) ||
    hasValidPhoto(msb.temperaturePhoto)
  ) {
    return true;
  }
  const circuits = Array.isArray(msb.mainCircuits) ? msb.mainCircuits : [];
  return circuits.some(
    (mc) =>
      hasAnyPhotoInItems(mc?.items) ||
      hasValidPhoto(mc?.other?.photo) ||
      hasValidPhoto(mc?.temperaturePhoto)
  );
}

function hasAnyPhotoInSubPanel(sp) {
  if (!sp || typeof sp !== 'object') return false;
  return Boolean(
    hasAnyPhotoInItems(sp.items) ||
    hasValidPhoto(sp.grounding?.photo) ||
    hasValidPhoto(sp.other?.photo) ||
    hasValidPhoto(sp.temperaturePhoto)
  );
}

/**
 * Extract map of { [buildingCode]: latestInspectionDate } from loaded electrical-annual report objects.
 * - อาคารทั่วไป: ถือว่าทำ PM MDB แล้วเมื่อตู้เมนสวิตช์ (MDB) ของอาคารนั้นมีการแนบรูปภาพประกอบจริง
 * - ข้อยกเว้น ต.0033: เป็นตู้ย่อยรับไฟจาก ท.0029 → ตรวจจากแผงย่อย (subPanels) ที่ระบุ ต.0033 และมีการแนบรูปภาพประกอบ
 */
export function extractMdbBuildingsFromElecReports(elecReports = []) {
  const map = {};
  const recordDone = (code, repDate) => {
    if (!code) return;
    if (!map[code] || (repDate && repDate > map[code])) {
      map[code] = repDate || 'บันทึกแล้ว';
    }
  };

  const isT0033SubPanel = (sp) => {
    const combined = [sp?.no, sp?.location, sp?.locationOther, sp?.otherText]
      .filter(Boolean)
      .join(' ');
    return /(?:ต\.?\s*)?0033/i.test(combined);
  };

  for (const rep of elecReports) {
    if (!rep) continue;
    const fd = rep?.records?.formData || rep?.formData || {};
    const repDate = fd?.workplace?.inspectionDate || rep?.date || '';
    const msbs = Array.isArray(fd?.mainSwitchboards) ? fd.mainSwitchboards : [];

    for (const msb of msbs) {
      const rawBld = msb?.building === '__other__' ? (msb?.customBuilding || '') : (msb?.building || '');
      const code = normalizeBuildingCode(rawBld);
      if (code && hasAnyPhotoInMdb(msb)) {
        recordDone(code, repDate);
      }

      // ข้อยกเว้น ต.0033 (แผงย่อยรับเมนไฟจาก ท.0029): ตรวจรูปในแผงย่อยที่ระบุ ต.0033
      const panels = Array.isArray(msb?.subPanels) ? msb.subPanels : [];
      for (const sp of panels) {
        if (isT0033SubPanel(sp) && hasAnyPhotoInSubPanel(sp)) {
          recordDone('ต.0033', repDate);
        }
      }
    }

    // รองรับโครงสร้าง legacy fd.subPanels ด้วย
    const legacyPanels = Array.isArray(fd?.subPanels) ? fd.subPanels : [];
    for (const sp of legacyPanels) {
      if (isT0033SubPanel(sp) && hasAnyPhotoInSubPanel(sp)) {
        recordDone('ต.0033', repDate);
      }
    }
  }
  return map;
}

/**
 * Evaluate Plan vs Actual for a given annual plan and inspection records list.
 * mdbInspectedMap: { [buildingCode]: "YYYY-MM-DD" } extracted from inside electrical-annual reports.
 */
export function evaluateAnnualPmPlan(plan, inspections = [], referenceDateStr = null, mdbInspectedMap = {}) {
  const year = Number(plan?.year || new Date().getFullYear());
  const refDate = referenceDateStr ? new Date(referenceDateStr) : new Date();
  const refYear = refDate.getFullYear();
  const refMonth = refDate.getMonth() + 1;
  const refDay = refDate.getDate();

  const yearStr = String(year);
  const yearInspections = (inspections || []).filter((r) => String(r?.date || '').startsWith(yearStr));
  const fpgReportsInYear = yearInspections.filter((r) => r.type === 'fpg');
  const mdbEntries = Object.entries(mdbInspectedMap || {});

  const evaluatedSystems = {};
  let totalPlannedYear = 0;
  let totalDoneYear = 0;
  let totalPlannedYtd = 0;
  let totalDoneYtd = 0;
  let totalOverdue = 0;
  const dueThisMonth = [];

  for (const meta of PM_SYSTEMS_META) {
    const sysKey = meta.key;
    const rows = plan?.systems?.[sysKey] || [];
    const sysInspections = yearInspections.filter((r) => r.type === sysKey);

    let sysPlannedYtd = 0;
    let sysDoneYtd = 0;
    let sysPlannedYear = 0;
    let sysDoneYear = 0;
    let sysOverdue = 0;

    const evaluatedRows = rows.map((row) => {
      const cells = {};
      for (let m = 1; m <= 12; m++) {
        const planText = String(row.plan?.[m] || row.plan?.[String(m)] || '').trim();
        const manualActual = String(row.actuals?.[m] || row.actuals?.[String(m)] || '').trim();

        if (!planText) {
          cells[m] = { planned: false, planText: '', actualText: manualActual, status: manualActual ? 'done' : 'none' };
          continue;
        }

        sysPlannedYear++;
        totalPlannedYear++;

        // Auto-detect actual from saved inspections
        let autoActual = '';
        let done = false;

        if (manualActual) {
          autoActual = manualActual;
          done = true;
        } else if (sysKey === 'fpg') {
          const mm = String(m).padStart(2, '0');
          const monthFpgs = fpgReportsInYear.filter((r) => r.date.slice(5, 7) === mm);
          const uniqueWeeks = new Set(monthFpgs.map((r) => isoWeekKey(r.date)).filter(Boolean));
          const weekCount = countWeeksInMonth(year, m);
          if (uniqueWeeks.size > 0) {
            autoActual = `${uniqueWeeks.size}/${weekCount} สัปดาห์`;
            // Count as done if all weeks in month tested, or if current month has tested up to current week
            const elapsedWeeks = (year === refYear && m === refMonth)
              ? Math.max(1, Math.min(weekCount, Math.floor((refDay + 2) / 7)))
              : weekCount;
            done = uniqueWeeks.size >= elapsedWeeks;
          }
        } else if (sysKey === 'mdb') {
          // ตรวจสอบเฉพาะอาคารที่มีการบันทึกตู้เมนสวิตช์ (MDB) จริงภายในเล่มรายงานบริภัณฑ์ไฟฟ้าปีนั้น
          const matchedMdb = mdbEntries.find(([bldKey]) => buildingMatches(row.building, bldKey));
          if (matchedMdb) {
            const repDate = matchedMdb[1];
            if (repDate && /^\d{4}-\d{2}-\d{2}/.test(repDate)) {
              autoActual = `${parseInt(repDate.slice(8, 10), 10)} ${PM_PLAN_MONTHS_TH[parseInt(repDate.slice(5, 7), 10) - 1]}`;
            } else {
              autoActual = 'บันทึกแล้ว';
            }
            done = true;
          }
        } else {
          // smoke / emergency / exit: match building + same month (or ±1 month tolerance for cross-month spans)
          const matched = sysInspections
            .filter((r) => buildingMatches(row.building, r.building))
            .filter((r) => {
              const rm = parseInt(r.date.slice(5, 7), 10);
              return rm === m || Math.abs(rm - m) === 1;
            })
            .sort((a, b) => {
              const da = Math.abs(parseInt(a.date.slice(5, 7), 10) - m);
              const db = Math.abs(parseInt(b.date.slice(5, 7), 10) - m);
              return da - db || b.date.localeCompare(a.date);
            });
          if (matched.length > 0) {
            const best = matched[0];
            const bm = parseInt(best.date.slice(5, 7), 10);
            const bd = parseInt(best.date.slice(8, 10), 10);
            autoActual = bm === m ? `${bd}` : `${bd} ${PM_PLAN_MONTHS_TH[bm - 1]}`;
            done = true;
          }
        }

        // Determine time status relative to reference date
        const isPastMonth = year < refYear || (year === refYear && m < refMonth);
        const isCurrentMonth = year === refYear && m === refMonth;
        const isYtd = isPastMonth || isCurrentMonth;

        if (isYtd) {
          sysPlannedYtd++;
          totalPlannedYtd++;
        }

        let status = 'upcoming';
        if (done) {
          status = 'done';
          sysDoneYear++;
          totalDoneYear++;
          if (isYtd) {
            sysDoneYtd++;
            totalDoneYtd++;
          }
        } else if (isPastMonth) {
          status = 'overdue';
          sysOverdue++;
          totalOverdue++;
        } else if (isCurrentMonth) {
          // Check end day in planText like "20-24" or "15"
          const nums = planText.match(/\d+/g);
          const endDay = nums ? parseInt(nums[nums.length - 1], 10) : 31;
          if (!isNaN(endDay) && refDay > endDay && sysKey !== 'fpg') {
            status = 'overdue';
            sysOverdue++;
            totalOverdue++;
          } else {
            status = 'due';
          }
        }

        if (isCurrentMonth && !done) {
          dueThisMonth.push({
            systemKey: sysKey,
            systemLabel: meta.shortLabel,
            icon: meta.icon,
            building: row.building,
            floors: row.floors,
            planText,
            status,
            href: meta.formHref(refDate.toISOString().slice(0, 10), row.building),
          });
        }

        cells[m] = { planned: true, planText, actualText: autoActual, manualActual, status };
      }

      return { ...row, cells };
    });

    evaluatedSystems[sysKey] = {
      meta,
      rows: evaluatedRows,
      stats: {
        plannedYear: sysPlannedYear,
        doneYear: sysDoneYear,
        plannedYtd: sysPlannedYtd,
        doneYtd: sysDoneYtd,
        overdue: sysOverdue,
        complianceYtd: sysPlannedYtd > 0 ? Math.round((sysDoneYtd / sysPlannedYtd) * 100) : 100,
        complianceYear: sysPlannedYear > 0 ? Math.round((sysDoneYear / sysPlannedYear) * 100) : 0,
      },
    };
  }

  return {
    year,
    refMonth,
    systems: evaluatedSystems,
    summary: {
      totalPlannedYear,
      totalDoneYear,
      totalPlannedYtd,
      totalDoneYtd,
      totalOverdue,
      complianceYtd: totalPlannedYtd > 0 ? Math.round((totalDoneYtd / totalPlannedYtd) * 100) : 100,
      complianceYear: totalPlannedYear > 0 ? Math.round((totalDoneYear / totalPlannedYear) * 100) : 0,
      dueThisMonthCount: dueThisMonth.length,
    },
    dueThisMonth,
  };
}

const SYSTEM_CODE_FOR_WO = {
  smoke: 'SMOKE',
  emergency: 'EMER',
  exit: 'EXIT',
  mdb: 'MDB',
  fpg: 'FPG',
};

/**
 * Build monthly FM Work Order payloads for Stoxy from a year's PM plan.
 * - Each system with buildings due in `month` produces 1 FM work order listing those buildings grouped by plan date range.
 * - Fire Pump & Generator (`fpg`) always produces 1 combined monthly FM work order covering all sites for that month.
 */
export function buildMonthlyPmWorkOrders(plan, year, month, veriBaseUrl = '') {
  const y = Number(year || plan?.year || new Date().getFullYear());
  const m = Number(month);
  if (!m || m < 1 || m > 12) return [];

  const beYear = y + 543;
  const mm = String(m).padStart(2, '0');
  const monthFull = PM_PLAN_MONTHS_FULL[m - 1] || mm;
  const monthShort = PM_PLAN_MONTHS_TH[m - 1] || mm;
  const requestDateISO = `${y}-${mm}-01T08:00:00+07:00`;
  const lastDay = new Date(y, m, 0).getDate();
  const useDateISO = `${y}-${mm}-${String(lastDay).padStart(2, '0')}T17:00:00+07:00`;
  const pmLink = veriBaseUrl ? `${String(veriBaseUrl).replace(/\/$/, '')}/pm` : '';

  const orders = [];

  for (const meta of PM_SYSTEMS_META) {
    const sysKey = meta.key;
    const rows = plan?.systems?.[sysKey] || [];
    const dueRows = rows.filter((r) => {
      const txt = String(r.plan?.[m] || r.plan?.[String(m)] || '').trim();
      return Boolean(txt);
    });

    if (dueRows.length === 0) continue;

    const code = SYSTEM_CODE_FOR_WO[sysKey] || sysKey.toUpperCase();
    const workOrderNumber = `PM-${beYear}-${mm}-${code}`;
    const title = `PM งาน${meta.label} ตามแผนงาน รอบเดือน ${monthFull} ${beYear}`;

    let descriptionLines = [];
    let location = '';

    if (sysKey === 'fpg') {
      const weeksInMonth = countWeeksInMonth(y, m);
      location = `กฟผ.สำนักงานไทรน้อย (${dueRows.map((r) => r.building).join(', ')})`;
      descriptionLines = [
        `แผนงานบำรุงรักษาเชิงป้องกัน (PM) ระบบ ${meta.label} ประจำเดือน ${monthFull} ${beYear}`,
        `ความถี่: ทดสอบเดินเครื่องทุกสัปดาห์ (รวม ${weeksInMonth} สัปดาห์ในเดือน${monthFull})`,
        '',
        'รายการสถานที่ / เครื่องจักรที่ต้องดำเนินการ:',
        ...dueRows.map((r, i) => `${i + 1}. อาคาร ${r.building}${r.floors ? ` (${r.floors})` : ''}`),
      ];
    } else {
      // Group buildings by date range for clean, readable description
      const byRange = new Map();
      for (const r of dueRows) {
        const range = String(r.plan?.[m] || r.plan?.[String(m)] || '').trim();
        if (!byRange.has(range)) byRange.set(range, []);
        byRange.get(range).push(r.building);
      }

      const bldCodes = dueRows.map((r) => r.building);
      location = bldCodes.length <= 5
        ? `อาคาร ${bldCodes.join(', ')}`
        : `กฟผ.สำนักงานไทรน้อย (${bldCodes.length} อาคาร)`;

      descriptionLines = [
        `แผนงานบำรุงรักษาเชิงป้องกัน (PM) ระบบ ${meta.label} ตามแผนงานประจำปี ${beYear} รอบเดือน ${monthFull} ${beYear}`,
        `จำนวนอาคารที่ครบรอบต้องดำเนินการ: ${bldCodes.length} อาคาร`,
        '',
        'รายชื่ออาคารและกำหนดช่วงวันที่ตามแผน:',
      ];
      for (const [range, blds] of byRange.entries()) {
        descriptionLines.push(`• วันที่ ${range} ${monthShort} ${beYear}: ${blds.join(', ')}`);
      }
    }

    if (pmLink) {
      descriptionLines.push('', `บันทึกผลการตรวจสอบในแอพ Veri: ${pmLink}`);
    }

    orders.push({
      systemKey: sysKey,
      systemLabel: meta.label,
      icon: meta.icon,
      buildingCount: dueRows.length,
      workOrderNumber,
      workType: 'ระบบไฟฟ้า',
      title,
      location,
      description: descriptionLines.join('\n'),
      requesterName: 'ระบบแผน PM ประจำปี (Veri)',
      requesterDepartment: 'หบท-ธ. กบห-ธ.',
      requestDateISO,
      useDateISO,
      notes: `สร้างอัตโนมัติจากแผน PM ประจำปี ${beYear} (Veri)`,
    });
  }

  return orders;
}
