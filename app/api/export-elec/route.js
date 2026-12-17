import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import {
  loadInspectionByPath,
  loadInspectionByFilename,
  loadInspectionByDate,
} from '../../../src/lib/githubStorage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ── Typography & Styling Constants (Official ESPSIB001 Format) ──────────────
const FONT_FAMILY = 'TH Sarabun New';
const FONT_TITLE = { name: FONT_FAMILY, size: 17, bold: true, color: { argb: 'FF000000' } };
const FONT_SUBTITLE = { name: FONT_FAMILY, size: 15, bold: true, color: { argb: 'FF000000' } };
const FONT_SECTION = { name: FONT_FAMILY, size: 15, bold: true, color: { argb: 'FF000000' } };
const FONT_TH = { name: FONT_FAMILY, size: 14, bold: true, color: { argb: 'FF000000' } };
const FONT_BOLD = { name: FONT_FAMILY, size: 14, bold: true, color: { argb: 'FF000000' } };
const FONT_BODY = { name: FONT_FAMILY, size: 14, bold: false, color: { argb: 'FF000000' } };
const FONT_NOTE = { name: FONT_FAMILY, size: 13, bold: false, color: { argb: 'FF1F2937' } };
const FONT_CHECK = { name: FONT_FAMILY, size: 15, bold: true, color: { argb: 'FF000000' } };
const FONT_PAGENUM = { name: FONT_FAMILY, size: 14, bold: false, color: { argb: 'FF000000' } };

const THIN_BLACK = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER_ALL = { top: THIN_BLACK, left: THIN_BLACK, bottom: THIN_BLACK, right: THIN_BLACK };
const BORDER_TB = { top: THIN_BLACK, bottom: THIN_BLACK };
const FILL_TH = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
const FILL_SUBCAT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } };
const FILL_SPEC = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
const FILL_BANNER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };

// 6-column A4 portrait grid matching ESPSIB001 table proportions
const TABLE_COL_WIDTHS = [16, 40, 9, 12, 11, 30];

const TH_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

function formatThaiDate(isoDate) {
  if (!isoDate) return { d: '........', m: '....................', y: '........', full: '..........................' };
  const parts = String(isoDate).split('-');
  if (parts.length < 3) return { d: '........', m: '....................', y: '........', full: String(isoDate) };
  const d = String(parseInt(parts[2], 10));
  const mIdx = parseInt(parts[1], 10) - 1;
  const m = TH_MONTHS[mIdx] || '';
  const y = String(parseInt(parts[0], 10) + 543);
  return { d, m, y, full: `${d} ${m} ${y}` };
}

function valOrDots(val, dots = '....................') {
  const s = val !== undefined && val !== null ? String(val).trim() : '';
  return s || dots;
}

function chk(cond, label) {
  return `${cond ? '☑' : '☐'} ${label}`;
}

function estimateRowHeight(text, colWidth = 40, lineHeight = 19, minHeight = 23) {
  if (!text) return minHeight;
  const lines = String(text).split('\n');
  let totalLines = 0;
  const charsPerLine = Math.max(12, Math.floor(colWidth * 1.18));
  for (const line of lines) {
    totalLines += Math.max(1, Math.ceil(line.length / charsPerLine));
  }
  return Math.max(minHeight, totalLines * lineHeight + 5);
}

function setupA4Sheet(ws) {
  ws.columns = TABLE_COL_WIDTHS.map((width) => ({ width }));
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.45,
      bottom: 0.45,
      header: 0.2,
      footer: 0.2,
    },
  };
  ws.headerFooter = {
    oddFooter: '&Cหน้า &P / &N',
  };
  ws.views = [{ showGridLines: true }];
}

function startNewPage(ws, pageLabel = '') {
  if (ws.rowCount > 0) {
    ws.getRow(ws.rowCount).addPageBreak();
  }
  if (pageLabel) {
    const row = ws.addRow([pageLabel]);
    const r = row.number;
    ws.mergeCells(r, 1, r, 6);
    const c = ws.getCell(r, 1);
    c.font = FONT_PAGENUM;
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    row.height = 22;
  }
}

function addCenteredLine(ws, text, font = FONT_BODY, height = 24) {
  const row = ws.addRow([text]);
  const r = row.number;
  ws.mergeCells(r, 1, r, 6);
  const c = ws.getCell(r, 1);
  c.font = font;
  c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  row.height = height;
  return r;
}

function addProseLine(ws, text, indent = false, bold = false, fontOverride = null) {
  const prefix = indent ? '        ' : '';
  const full = prefix + text;
  const row = ws.addRow([full]);
  const r = row.number;
  ws.mergeCells(r, 1, r, 6);
  const c = ws.getCell(r, 1);
  c.font = fontOverride || (bold ? FONT_BOLD : FONT_BODY);
  c.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  row.height = estimateRowHeight(full, 110, 19, 22);
  return r;
}

function addTableHeader(ws) {
  const row = ws.addRow(['อุปกรณ์', 'รายการตรวจสอบ', 'ใช้ได้', 'ควรปรับปรุง', 'ต้องแก้ไข', 'คำแนะนำ/ความเห็น']);
  row.height = 26;
  row.eachCell((cell) => {
    cell.font = FONT_TH;
    cell.fill = FILL_TH;
    cell.border = BORDER_ALL;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  return row.number;
}

function addSpecBlockRow(ws, text, fill = FILL_SPEC) {
  const row = ws.addRow(['', text, '', '', '', '']);
  const r = row.number;
  ws.mergeCells(r, 2, r, 6);
  const c = ws.getCell(r, 2);
  c.font = FONT_BODY;
  c.fill = fill;
  c.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
  for (let col = 1; col <= 6; col++) {
    ws.getCell(r, col).border = BORDER_ALL;
    if (col >= 2) ws.getCell(r, col).fill = fill;
  }
  row.height = estimateRowHeight(text, 88, 19, 24);
  return r;
}

function addSubCatRow(ws, title) {
  const row = ws.addRow(['', title, '', '', '', '']);
  const r = row.number;
  ws.mergeCells(r, 2, r, 6);
  const c = ws.getCell(r, 2);
  c.font = FONT_BOLD;
  c.fill = FILL_SUBCAT;
  c.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  for (let col = 1; col <= 6; col++) {
    ws.getCell(r, col).border = BORDER_ALL;
    if (col >= 2) ws.getCell(r, col).fill = FILL_SUBCAT;
  }
  row.height = 24;
  return r;
}

function addChecklistRow(ws, label, item = {}, boldLabel = false) {
  const status = item?.status || '';
  const note = item?.note || '';
  const row = ws.addRow([
    '',
    label,
    status === 'pass' ? '✓' : '',
    status === 'improve' ? '✓' : '',
    status === 'fix' ? '✓' : '',
    note,
  ]);
  const r = row.number;
  for (let col = 1; col <= 6; col++) {
    const cell = ws.getCell(r, col);
    cell.border = BORDER_ALL;
    if (col === 2) {
      cell.font = boldLabel ? FONT_BOLD : FONT_BODY;
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    } else if (col >= 3 && col <= 5) {
      cell.font = FONT_CHECK;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    } else if (col === 6) {
      cell.font = FONT_NOTE;
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    }
  }
  const hLabel = estimateRowHeight(label, 38, 19, 22);
  const hNote = estimateRowHeight(note, 28, 19, 22);
  row.height = Math.max(hLabel, hNote);
  return r;
}

function mergeEquipColumn(ws, startRow, endRow, label) {
  if (endRow > startRow) {
    ws.mergeCells(startRow, 1, endRow, 1);
  }
  const cell = ws.getCell(startRow, 1);
  cell.value = label;
  cell.font = FONT_BOLD;
  cell.alignment = { vertical: 'top', horizontal: 'center', wrapText: true };
  cell.border = BORDER_ALL;
}

function addSectionTitleBanner(ws, text) {
  const row = ws.addRow([text]);
  const r = row.number;
  ws.mergeCells(r, 1, r, 6);
  const cell = ws.getCell(r, 1);
  cell.font = FONT_SECTION;
  cell.fill = FILL_BANNER;
  cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  for (let col = 1; col <= 6; col++) {
    ws.getCell(r, col).border = BORDER_ALL;
    ws.getCell(r, col).fill = FILL_BANNER;
  }
  row.height = 26;
  return r;
}

function tryEmbedSignature(wb, ws, dataUrl, tlCol, tlRow) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
  if (!match) return;
  try {
    const ext = match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase();
    const imgId = wb.addImage({ base64: match[2], extension: ext });
    ws.addImage(imgId, {
      tl: { col: tlCol, row: tlRow },
      ext: { width: 130, height: 48 },
    });
  } catch {}
}

function normalizeMsbs(f) {
  const rawMsbs = f.mainSwitchboards && f.mainSwitchboards.length > 0 ? f.mainSwitchboards : [];
  return rawMsbs.map((msb, mIdx) => {
    const mNo = msb.no || String(mIdx + 1);
    let circuits = Array.isArray(msb.mainCircuits) ? msb.mainCircuits : null;
    if (circuits === null && Array.isArray(f.mainCircuits) && f.mainCircuits.length > 0) circuits = f.mainCircuits;
    if (circuits === null) circuits = [{}];

    let panels = Array.isArray(msb.subPanels) ? msb.subPanels : null;
    if (panels === null && Array.isArray(f.subPanels) && f.subPanels.length > 0) {
      const matched = f.subPanels.filter((p) => !p.sourceMdb || String(p.sourceMdb) === String(mNo));
      panels = matched.length > 0 ? matched : (mIdx === 0 ? f.subPanels : []);
    }
    if (panels === null) panels = [];

    let equips = Array.isArray(msb.otherEquipments) ? msb.otherEquipments : null;
    if (equips === null && Array.isArray(f.otherEquipments) && f.otherEquipments.length > 0 && mIdx === 0) equips = f.otherEquipments;
    if (equips === null) equips = [];

    return {
      ...msb,
      no: mNo,
      sourceTransformer: String(msb.sourceTransformer || '1'),
      building: msb.building || '',
      mainCircuits: circuits,
      subPanels: panels,
      otherEquipments: equips,
    };
  });
}

// ── Helper Renderers matching ElecReport.js exact page order ────────────────
function appendTransformerSpecRows(ws, tf, tfLabel) {
  const spec1 = [
    `๒.๒.๑ หม้อแปลงลูกที่ ${valOrDots(tf.no || tfLabel, '......')}`,
    `ขนาด ${valOrDots(tf.kva, '..........')} kVA   แรงดัน ${valOrDots(tf.voltage, '..........')} V   Impedance Voltage ${valOrDots(tf.impedance, '......')} %`,
    `ชนิด:  ${chk(tf.type === 'Oil', 'Oil')}    ${chk(tf.type === 'Dry', 'Dry')}    ${chk(tf.type === 'other', `อื่นๆ ${tf.typeOther || ''}`)}`,
  ].join('\n');
  const startR = addSpecBlockRow(ws, spec1);

  const spec2 = [
    '๒.๒.๒ การติดตั้ง',
    `${chk(tf.installType === 'sitting', 'นั่งร้าน')}      ${chk(tf.installType === 'hanging', 'แบบแขวน')}      ${chk(tf.installType === 'yard', 'ลานหม้อแปลง')}      ${chk(tf.installType === 'room', 'ในห้องหม้อแปลง')}`,
    `${chk(tf.installType === 'other', `อื่นๆ ${tf.installTypeOther || ''}`)}`,
  ].join('\n');
  addSpecBlockRow(ws, spec2);

  const spec3 = [
    '๒.๒.๓ เครื่องป้องกันกระแสเกินด้านไฟเข้า',
    `แบบ ${valOrDots(tf.primaryProtection?.type, '..............................')}   พิกัดกระแส ${valOrDots(tf.primaryProtection?.amp, '..........')} A`,
  ].join('\n');
  const endR = addSpecBlockRow(ws, spec3);

  mergeEquipColumn(ws, startR, endR, `๒.๒ หม้อแปลง\n(ลูกที่ ${tf.no || tfLabel})`);
}

function appendTransformerChecklistPage(ws, tf, tfLabel) {
  const it = tf.items || {};
  startNewPage(ws, `-๔-`);
  addTableHeader(ws);

  const startR = addChecklistRow(ws, '๒.๒.๔ การต่อสายแรงต่ำและแรงสูงที่หม้อแปลง', it.wiring);
  addChecklistRow(ws, '๒.๒.๕ การติดตั้งล่อฟ้าแรงสูง (Lightning Arrester)', it.lightningArrester);
  addChecklistRow(ws, '๒.๒.๖ การติดตั้งดรอปฟิวส์คัตเอาท์', it.dropFuse);
  addChecklistRow(ws, '๒.๒.๗ การป้องกันการสัมผัสส่วนที่มีไฟฟ้า', it.touchProtection);
  addChecklistRow(ws, '๒.๒.๘ สายดินกับตัวถังหม้อแปลงและล่อฟ้าแรงสูง', it.bodyGround);

  addSubCatRow(ws, '๒.๒.๙ สายดินของหม้อแปลง');
  addChecklistRow(ws, '   - สภาพหลักดินและจุดต่อ', it.groundRod);
  addChecklistRow(
    ws,
    `   - สายต่อหลักดิน ชนิด ${valOrDots(it.groundRod?.wireType, '............')} ขนาด ${valOrDots(it.groundRod?.wireSize, '........')} mm²`,
    it.groundRodWire || it.groundRod
  );
  addChecklistRow(ws, '   - สภาพสายดินและจุดต่อ', it.groundWireCondition || it.groundRod);

  addSubCatRow(ws, '๒.๒.๑๐ สภาพภายนอกหม้อแปลง');
  addChecklistRow(ws, '   - สารดูดความชื้น', it.desiccant || it.externalCondition);
  addChecklistRow(ws, '   - สภาพบุชชิ่ง', it.bushing || it.externalCondition);
  addChecklistRow(ws, '   - ปริมาณและการรั่วซึมของน้ำมันหม้อแปลง', it.oilLevel || it.externalCondition);
  addChecklistRow(ws, '   - อุณหภูมิหม้อแปลง', it.transformerTemp || it.externalCondition);

  addSubCatRow(ws, '๒.๒.๑๑ สภาพแวดล้อมหม้อแปลง');
  addChecklistRow(ws, '   - การระบายอากาศ', it.ventilation || it.environment);
  addChecklistRow(ws, '   - ความชื้น', it.humidity || it.environment);
  addChecklistRow(ws, '   - สภาพรั้วกั้น/ลานและการต่อลงดิน', it.fenceGround || it.environment);

  const endR = addChecklistRow(ws, `๒.๒.๑๒ อื่นๆ : ${it.otherText || ''}`, it.other, true);
  mergeEquipColumn(ws, startR, endR, `หม้อแปลง\n(ลูกที่ ${tf.no || tfLabel})`);
}

function appendMdbGroupPages(ws, msb, mIdx, tfNo) {
  const it = msb.items || {};

  // ── PAGE: ๒.๓ ตู้เมนสวิตช์ MDB (-๕-) ──
  startNewPage(ws, '-๕-');
  addTableHeader(ws);

  const mdbSpec = [
    `๒.๓.๑ ตู้เมนสวิตช์ที่ ${valOrDots(msb.no || String(mIdx + 1), '......')}   รับจากหม้อแปลงที่ ${valOrDots(msb.sourceTransformer || tfNo || '1', '......')}${msb.building ? `   ประจำอยู่อาคาร ${msb.building}` : ''}`,
    `${chk(msb.locationType === 'outdoor', 'ติดตั้งภายนอกอาคาร')}    ${chk(msb.locationType === 'indoor', 'ติดตั้งภายในอาคาร')}    ${chk(msb.locationType === 'other', `อื่นๆ ${msb.locationOther || ''}`)}`,
  ].join('\n');
  const startR = addSpecBlockRow(ws, mdbSpec);

  addChecklistRow(ws, '   - สภาพทั่วไป', it.generalCondition);
  addChecklistRow(ws, '   - จุดต่อสายและจุดต่อบัสบาร์', it.busbarJoints);
  addChecklistRow(ws, '   - ที่ว่างเพื่อปฏิบัติงานที่จุดติดตั้งตู้เมนสวิตช์', it.workingSpace);
  addChecklistRow(ws, '   - แสงสว่างเหนือที่ว่างเพื่อปฏิบัติงาน', it.lighting);
  addChecklistRow(ws, '   - การต่อฝาก (Bonding)', it.bonding);
  addChecklistRow(ws, '   - การป้องกันส่วนสัมผัสที่มีไฟฟ้า', it.livePartProtection);
  addChecklistRow(ws, '   - ป้ายชื่อและแผนภาพเส้นเดี่ยว (Single Line Diagram) ของเมนสวิตช์', it.singleLineDiagram);

  const ocpSpec = [
    '๒.๓.๒ เครื่องป้องกันกระแสเกิน',
    `ชนิด ${valOrDots(msb.overcurrentProtection?.type, '......................')}   IC ${valOrDots(msb.overcurrentProtection?.icKa, '........')} kA   แรงดัน ${valOrDots(msb.overcurrentProtection?.volt, '........')} V`,
    `พิกัดกระแส AT ${valOrDots(msb.overcurrentProtection?.atAmp, '........')} A   AF ${valOrDots(msb.overcurrentProtection?.afAmp, '........')} A`,
  ].join('\n');
  addSpecBlockRow(ws, ocpSpec);

  addSubCatRow(ws, '๒.๓.๓ สายดินของแผงสวิตช์');
  addChecklistRow(
    ws,
    `- สภาพหลักดิน จุดต่อ และสายดิน\n   ชนิดสายต่อหลักดิน ${valOrDots(msb.grounding?.wireType, '............')}   ขนาด ${valOrDots(msb.grounding?.wireSize, '........')} mm²`,
    msb.grounding
  );

  const tempStatus = msb.temperature === 'normal' ? 'pass' : msb.temperature === 'abnormal' ? 'fix' : '';
  addChecklistRow(
    ws,
    `๒.๓.๔ อุณหภูมิของอุปกรณ์\n   ${chk(msb.temperature === 'normal', 'ปกติ')}    ${chk(msb.temperature === 'abnormal', 'ผิดปกติ')}`,
    { status: tempStatus, note: msb.temperatureNote || '' },
    true
  );

  const endR = addChecklistRow(ws, `๒.๓.๕ อื่นๆ : ${msb.otherText || ''}`, msb.other, true);
  mergeEquipColumn(ws, startR, endR, `๒.๓ ตู้เมน\nสวิตช์\n(${msb.no || mIdx + 1})`);

  // ── PAGE: ๒.๔.๑ วงจรเมน (Main Circuit) (-๖-) ──
  (msb.mainCircuits || []).forEach((mc, cIdx) => {
    startNewPage(ws, '-๖-');
    addTableHeader(ws);
    const mcSpec = [
      `๒.๔.๑ วงจรเมน (Main Circuit) ${(msb.mainCircuits || []).length > 1 ? `(ชุดที่ ${cIdx + 1}) ` : ''}- ตู้เมนสวิตช์ที่ ${msb.no || mIdx + 1}${msb.building ? ` อาคาร ${msb.building}` : ''}`,
      '๒.๔.๑.๑ สายเข้าเมนสวิตช์',
      `   - สายเฟส ชนิด ${valOrDots(mc.phaseWire?.type, '............')} ขนาด ${valOrDots(mc.phaseWire?.size, '........')} mm²   |   สายนิวทรัล ชนิด ${valOrDots(mc.neutralWire?.type, '............')} ขนาด ${valOrDots(mc.neutralWire?.size, '........')} mm²`,
      `   เดินใน: ${chk(mc.raceway === 'conduit', 'ท่อร้อยสาย (Conduit)')}   ${chk(mc.raceway === 'wireway', 'รางเดินสาย (Wire Way)')}   ${chk(mc.raceway === 'cabletray', `รางเคเบิล (Cable Tray) ${mc.raceway === 'cabletray' && mc.racewayOther ? `แบบ ${mc.racewayOther}` : ''}`)}   ${chk(mc.raceway === 'rack', 'ลูกถ้วย (Rack)')}   ${chk(mc.raceway === 'other', `อื่นๆ ${mc.raceway === 'other' ? mc.racewayOther || '' : ''}`)}`,
    ].join('\n');
    const mcStart = addSpecBlockRow(ws, mcSpec);
    addChecklistRow(
      ws,
      '๒.๔.๑.๒ รางเดินสายและรางเคเบิล\n   - สภาพการติดตั้งและใช้งาน\n   - ความต่อเนื่องทางไฟฟ้า การต่อฝากและการต่อลงดิน',
      mc.items?.racewayCondition
    );
    addChecklistRow(ws, '๒.๔.๑.๓ สภาพฉนวนสายไฟ', mc.items?.insulation);
    addChecklistRow(ws, '๒.๔.๑.๔ สภาพจุดต่อของสาย', mc.items?.joints);
    addChecklistRow(ws, '๒.๔.๑.๕ การป้องกันความร้อนจากการเหนี่ยวนำ', mc.items?.inductionHeatProtection);
    const mcTempStatus = mc.temperature === 'normal' ? 'pass' : mc.temperature === 'abnormal' ? 'fix' : '';
    addChecklistRow(
      ws,
      `๒.๔.๑.๖ อุณหภูมิของอุปกรณ์\n   ${chk(mc.temperature === 'normal', 'ปกติ')}    ${chk(mc.temperature === 'abnormal', 'ผิดปกติ')}`,
      { status: mcTempStatus, note: mc.temperatureNote || '' },
      true
    );
    const mcEnd = addChecklistRow(ws, `๒.๔.๑.๗ อื่นๆ : ${mc.otherText || ''}`, mc.other, true);
    mergeEquipColumn(ws, mcStart, mcEnd, '๒.๔ แรงต่ำ\nภายในอาคาร');
  });

  // ── PAGE: ๒.๔.๒ แผงย่อย (Sub Panel / DB) (-๗-) ──
  (msb.subPanels || []).forEach((sp, sIdx) => {
    const spIt = sp.items || {};
    startNewPage(ws, '-๗-');
    addTableHeader(ws);

    const spSourceLine = sp.sourceSubPanel
      ? `รับจากแผงย่อย ${sp.sourceSubPanel} (ต่อจากตู้เมนสวิตช์ที่ ${msb.no || mIdx + 1})${msb.building ? `   ประจำอยู่อาคาร ${msb.building}` : ''}`
      : `รับจากตู้เมนสวิตช์ที่ ${msb.no || mIdx + 1}${msb.building ? `   ประจำอยู่อาคาร ${msb.building}` : ''}`;
    const spSpec = [
      `๒.๔.๒ แผงย่อยที่ ${valOrDots(sp.no || String(sIdx + 1), '......')}   ตำแหน่ง/พื้นที่ติดตั้ง: ${valOrDots(sp.location, '............................')}`,
      spSourceLine,
      `๒.๔.๒.๑ การติดตั้ง:  ${chk(sp.locationType === 'outdoor', 'ภายนอกอาคาร')}    ${chk(sp.locationType === 'indoor', 'ภายในอาคาร')}    ${chk(sp.locationType === 'other', `อื่นๆ ${sp.locationOther || ''}`)}`,
    ].join('\n');
    const spStart = addSpecBlockRow(ws, spSpec);

    addChecklistRow(ws, '   - สภาพทั่วไป', spIt.generalCondition);
    addChecklistRow(ws, '   - จุดต่อสาย และจุดต่อบัสบาร์', spIt.busbarJoints);
    addChecklistRow(ws, '   - ที่ว่างเพื่อปฏิบัติงานที่จุดติดตั้งแผงย่อย', spIt.workingSpace);
    addChecklistRow(ws, '   - แสงสว่างเหนือที่ว่างเพื่อปฏิบัติงาน', spIt.lighting);
    addChecklistRow(ws, '   - การต่อฝาก', spIt.bonding);
    addChecklistRow(ws, '   - การป้องกันส่วนสัมผัสที่มีไฟฟ้า', spIt.livePartProtection);

    const spOcp = [
      '๒.๔.๒.๒ เครื่องป้องกันกระแสเกินของแผงย่อย',
      `ชนิด ${valOrDots(sp.overcurrentProtection?.type, '......................')}   IC ${valOrDots(sp.overcurrentProtection?.icKa, '........')} kA   แรงดัน ${valOrDots(sp.overcurrentProtection?.volt, '........')} V`,
      `พิกัดกระแส AT ${valOrDots(sp.overcurrentProtection?.atAmp, '........')} A   AF ${valOrDots(sp.overcurrentProtection?.afAmp, '........')} A`,
    ].join('\n');
    addSpecBlockRow(ws, spOcp);

    addSubCatRow(ws, '๒.๔.๒.๓ สายดินของแผงย่อย');
    addChecklistRow(
      ws,
      `- สภาพสายดินและจุดต่อ\n   ชนิดสายดิน ${valOrDots(sp.grounding?.wireType, '............')}   ขนาด ${valOrDots(sp.grounding?.wireSize, '........')} mm²`,
      sp.grounding
    );

    const spTempStatus = sp.temperature === 'normal' ? 'pass' : sp.temperature === 'abnormal' ? 'fix' : '';
    addChecklistRow(
      ws,
      `๒.๔.๒.๔ อุณหภูมิของอุปกรณ์\n   ${chk(sp.temperature === 'normal', 'ปกติ')}    ${chk(sp.temperature === 'abnormal', 'ผิดปกติ')}`,
      { status: spTempStatus, note: sp.temperatureNote || '' },
      true
    );

    const spEnd = addChecklistRow(ws, `๒.๔.๒.๕ อื่นๆ : ${sp.otherText || ''}`, sp.other, true);
    mergeEquipColumn(ws, spStart, spEnd, `แผงย่อย\n(DB)\n${sp.no || sIdx + 1}`);

    addProseLine(
      ws,
      'หมายเหตุ : ๑. แผงย่อย คือ แผงวงจรที่ต่อจากตู้เมนสวิตช์      ๒. ใช้เอกสารการตรวจสอบแผงย่อย ๑ ฉบับ ต่อ ๑ แผงย่อย',
      false,
      false,
      FONT_NOTE
    );
  });

  // ── PAGE: ๒.๕ บริภัณฑ์ไฟฟ้าอื่นๆ (-๘-) ──
  if ((msb.otherEquipments || []).length > 0) {
    startNewPage(ws, '-๘-');
    addTableHeader(ws);

    (msb.otherEquipments || []).forEach((eq, eIdx) => {
      const eqStart = addSubCatRow(
        ws,
        `ชื่อบริภัณฑ์ไฟฟ้า: ${valOrDots(eq.name, '..............................')}   (ตู้เมนฯ ที่ ${msb.no || mIdx + 1}${msb.building ? ` อาคาร ${msb.building}` : ''})`
      );
      addChecklistRow(ws, '๒.๕.๑ การติดตั้ง', eq.installation, true);
      addChecklistRow(ws, '๒.๕.๒ สภาพภายนอก', eq.external, true);
      const eqEnd = addChecklistRow(ws, `๒.๕.๓ อื่นๆ : ${eq.otherText || ''}`, eq.other, true);
      mergeEquipColumn(ws, eqStart, eqEnd, `๒.๕ บริภัณฑ์\nไฟฟ้า${(msb.otherEquipments || []).length > 1 ? `\n(${eIdx + 1})` : ''}`);
    });

    addProseLine(
      ws,
      'หมายเหตุ : หากมีบริภัณฑ์ไฟฟ้าอื่นที่จำเป็นต้องตรวจสอบเพิ่มเติม (เช่น มอเตอร์ไฟฟ้า ตู้เย็นหรือเครื่องทำน้ำดื่ม เครื่องทำความร้อน เครื่องเชื่อมไฟฟ้า เป็นต้น) ให้จัดทำเป็นเอกสารแนบ',
      false,
      false,
      FONT_NOTE
    );
  }
}

async function buildElecWorkbook(rawRecord) {
  const f = rawRecord?.records?.formData || rawRecord?.formData || rawRecord?.records || rawRecord || {};
  const inspector = f.inspector || {};
  const workplace = f.workplace || {};
  const general = f.general || {};
  const conclusion = f.conclusion || {};
  const highVoltageSystems = f.highVoltageSystems && f.highVoltageSystems.length > 0 ? f.highVoltageSystems : [{}];
  const transformers = f.transformers && f.transformers.length > 0 ? f.transformers : [{}];
  const normalizedMsbs = normalizeMsbs(f);
  const inspDate = formatThaiDate(conclusion.inspectionDate || workplace.inspectionDate || rawRecord?.date);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Veri Electrical Inspection System';
  wb.created = new Date();

  // Single print-ready worksheet ordered identically to the PDF report (ElecReport.js)
  const ws = wb.addWorksheet('รายงาน ESPSIB001');
  setupA4Sheet(ws);

  // ══════════════════════════════════════════════════════════════════════════
  // PAGE 1 (หน้า ๑๓): ประกาศกรมสวัสดิการและคุ้มครองแรงงาน (ราชกิจจานุเบกษา)
  // ══════════════════════════════════════════════════════════════════════════
  const topRightRow = ws.addRow(['', '', '', '', '', 'หน้า ๑๓']);
  topRightRow.getCell(6).font = FONT_BODY;
  topRightRow.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' };
  topRightRow.height = 22;

  const gazRow = ws.addRow(['เล่ม ๑๓๒ ตอนพิเศษ ๓๕๑ ง                    ราชกิจจานุเบกษา                    ๓๐ ธันวาคม ๒๕๕๘']);
  ws.mergeCells(gazRow.number, 1, gazRow.number, 6);
  gazRow.getCell(1).font = FONT_BODY;
  gazRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
  for (let col = 1; col <= 6; col++) ws.getCell(gazRow.number, col).border = BORDER_TB;
  gazRow.height = 26;

  ws.addRow([]).height = 10;
  addCenteredLine(ws, 'ประกาศกรมสวัสดิการและคุ้มครองแรงงาน', FONT_TITLE, 28);
  addCenteredLine(ws, 'เรื่อง หลักเกณฑ์ วิธีการ และเงื่อนไขการจัดทำบันทึกผลการตรวจสอบและรับรอง', FONT_SUBTITLE, 24);
  addCenteredLine(ws, 'ระบบไฟฟ้าและบริภัณฑ์ไฟฟ้า', FONT_SUBTITLE, 24);
  ws.addRow([]).height = 8;

  addProseLine(ws, 'อาศัยอำนาจตามความในข้อ ๑๒ แห่งกฎกระทรวงกำหนดมาตรฐานในการบริหารจัดการ และดำเนินการด้านความปลอดภัย อาชีวอนามัย และสภาพแวดล้อมในการทำงานเกี่ยวกับไฟฟ้า พ.ศ. ๒๕๕๘ อธิบดีกรมสวัสดิการและคุ้มครองแรงงาน จึงออกประกาศไว้ ดังต่อไปนี้', true);
  addProseLine(ws, 'ข้อ ๑  ประกาศนี้ให้ใช้บังคับตั้งแต่วันถัดจากวันประกาศในราชกิจจานุเบกษาเป็นต้นไป', true);
  addProseLine(ws, 'ข้อ ๒  ให้นายจ้างจัดให้มีการตรวจสอบและจัดให้มีการบำรุงรักษาระบบไฟฟ้าและบริภัณฑ์ไฟฟ้าของสถานประกอบกิจการเพื่อให้ใช้งานได้อย่างปลอดภัยอย่างน้อยปีละหนึ่งครั้ง และจัดทำบันทึกผลการตรวจสอบและรับรองระบบไฟฟ้าและบริภัณฑ์ไฟฟ้า ตามแบบท้ายประกาศนี้', true);
  addProseLine(ws, 'กรณีนายจ้างได้ดำเนินการตรวจสอบและรับรองระบบไฟฟ้าและบริภัณฑ์ไฟฟ้าตามกฎหมายว่าด้วยโรงงานหรือกฎหมายว่าด้วยการควบคุมอาคาร โดยมีวิศวกรไฟฟ้าเป็นผู้บันทึกผลการตรวจสอบ ให้ถือว่าเป็นการตรวจสอบและรับรองระบบไฟฟ้าและบริภัณฑ์ไฟฟ้าตามประกาศฉบับนี้ ทั้งนี้ ผู้จัดทำบันทึกผลการตรวจสอบและรับรองต้องเป็นบุคคลที่ขึ้นทะเบียนตามมาตรา ๙ หรือเป็นนิติบุคคลที่ได้รับใบอนุญาตตามมาตรา ๑๑ แห่งพระราชบัญญัติความปลอดภัย อาชีวอนามัย และสภาพแวดล้อมในการทำงาน พ.ศ. ๒๕๕๔ แล้วแต่กรณี', true);
  addProseLine(ws, 'ข้อ ๓  ให้นายจ้างแจ้งผลการตรวจสอบและรับรองระบบไฟฟ้าและบริภัณฑ์ไฟฟ้าต่อพนักงานตรวจความปลอดภัยในเขตพื้นที่รับผิดชอบภายในสิบห้าวันนับแต่วันที่ตรวจสอบ', true);

  ws.addRow([]).height = 18;
  addCenteredLine(ws, 'ประกาศ ณ วันที่ ๒๔ ธันวาคม พ.ศ. ๒๕๕๘', FONT_BODY, 24);
  ws.addRow([]).height = 10;
  addCenteredLine(ws, 'พรรณี ศรียุทธศักดิ์', FONT_BOLD, 24);
  addCenteredLine(ws, 'อธิบดีกรมสวัสดิการและคุ้มครองแรงงาน', FONT_BODY, 24);

  // ══════════════════════════════════════════════════════════════════════════
  // PAGE 2: แบบบันทึกผลการตรวจสอบและรับรองระบบไฟฟ้าฯ
  // ══════════════════════════════════════════════════════════════════════════
  startNewPage(ws);
  addCenteredLine(ws, 'บันทึกผลการตรวจสอบและรับรองระบบไฟฟ้าและบริภัณฑ์ไฟฟ้า', FONT_TITLE, 28);
  addCenteredLine(ws, 'กรมสวัสดิการและคุ้มครองแรงงาน กระทรวงแรงงาน', FONT_SUBTITLE, 24);
  ws.addRow([]).height = 6;

  addProseLine(ws, `ข้าพเจ้า ${valOrDots(inspector.name, '........................................')}   อายุ ${valOrDots(inspector.age, '......')} ปี`, true);
  addProseLine(ws, `ที่อยู่เลขที่ ${valOrDots(inspector.address, '............')}   หมู่ที่ ${valOrDots(inspector.moo, '......')}   ตรอก/ซอย ${valOrDots(inspector.soi, '..................')}   ถนน ${valOrDots(inspector.road, '....................')}`);
  addProseLine(ws, `แขวง/ตำบล ${valOrDots(inspector.subdistrict, '....................')}   เขต/อำเภอ ${valOrDots(inspector.district, '....................')}   จังหวัด ${valOrDots(inspector.province, '....................')}`);
  addProseLine(ws, `โทรศัพท์ ${valOrDots(inspector.phone, '....................')}   ได้รับใบอนุญาตเป็นผู้ประกอบวิชาชีพวิศวกรรมควบคุม ระดับ ${valOrDots(inspector.licenseLevel, '........................')}`);
  addProseLine(ws, `สาขาวิศวกรรมไฟฟ้า แขนงไฟฟ้ากำลัง ตามกฎหมายว่าด้วยวิศวกร เลขทะเบียน ${valOrDots(inspector.licenseNo, '........................')}`);
  addProseLine(ws, `ตั้งแต่วันที่ ${valOrDots(inspector.licenseStart, '..................')}   ถึงวันที่ ${valOrDots(inspector.licenseEnd, '..................')}   และไม่อยู่ในระหว่างถูกสั่งพักหรือเพิกถอนใบอนุญาตดังกล่าว`);
  addProseLine(ws, 'พร้อมแนบสำเนาใบอนุญาตมาด้วยแล้ว โดย');
  addProseLine(ws, `    ${chk(inspector.certType === 'sec9', 'ได้ขึ้นทะเบียนตามมาตรา ๙ หรือ')}`);
  addProseLine(ws, `    ${chk(inspector.certType === 'sec11', 'ได้รับใบอนุญาตตามมาตรา ๑๑ (ในนามนิติบุคคล')} ${valOrDots(inspector.juristicName, '..............................')} )`);
  addProseLine(ws, 'แห่งพระราชบัญญัติความปลอดภัย อาชีวอนามัย และสภาพแวดล้อมในการทำงาน พ.ศ. ๒๕๕๔');
  addProseLine(ws, `ทะเบียนหรือใบอนุญาต เลขที่ ${valOrDots(inspector.certNo, '....................')}   ตั้งแต่วันที่ ${valOrDots(inspector.certStart, '..................')}   ถึงวันที่ ${valOrDots(inspector.certEnd, '..................')}`);

  ws.addRow([]).height = 4;
  addProseLine(ws, 'ข้าพเจ้าได้ดำเนินการตรวจสอบระบบไฟฟ้าและบริภัณฑ์ไฟฟ้าของสถานประกอบกิจการ', true);
  addProseLine(ws, `ชื่อสถานประกอบกิจการ ${valOrDots(workplace.name, '............................................................')}`);
  addProseLine(ws, `ประกอบกิจการ ${valOrDots(workplace.businessType, '....................................................................')}`);
  addProseLine(ws, `ชื่อนายจ้าง/ผู้กระทำแทน ${valOrDots(workplace.employerName, '............................................................')}`);
  addProseLine(ws, `ตั้งอยู่เลขที่ ${valOrDots(workplace.address, '............')}   หมู่ที่ ${valOrDots(workplace.moo, '......')}   ตรอก/ซอย ${valOrDots(workplace.soi, '..................')}   ถนน ${valOrDots(workplace.road, '....................')}`);
  addProseLine(ws, `แขวง/ตำบล ${valOrDots(workplace.subdistrict, '....................')}   เขต/อำเภอ ${valOrDots(workplace.district, '....................')}   จังหวัด ${valOrDots(workplace.province, '....................')}`);
  addProseLine(ws, `โทรศัพท์ ${valOrDots(workplace.phone, '....................')}   เมื่อวันที่ ${valOrDots(formatThaiDate(workplace.inspectionDate || rawRecord?.date).full)}`);

  ws.addRow([]).height = 4;
  addProseLine(ws, 'ข้าพเจ้าขอรับรองว่าระบบไฟฟ้าและบริภัณฑ์ไฟฟ้าของสถานประกอบกิจการแห่งนี้ สามารถใช้งานได้อย่างปลอดภัยตามรายละเอียดและเงื่อนไขของการตรวจสอบ และเอกสารแนบเพิ่มเติม (ถ้ามี) ทั้งนี้ต้องมีการใช้งานอย่างถูกวิธีและมีการบำรุงรักษาตามหลักวิชาการ ข้าพเจ้าจึงลงลายมือชื่อไว้เป็นหลักฐาน', true);

  const sigSpaceRow = ws.addRow([]);
  sigSpaceRow.height = 46;
  tryEmbedSignature(wb, ws, inspector.signature, 0.9, sigSpaceRow.number - 1);
  tryEmbedSignature(wb, ws, workplace.employerSignature, 4.1, sigSpaceRow.number - 1);

  const addDualSignLine = (leftTxt, rightTxt, bold = false) => {
    const row = ws.addRow([leftTxt, '', '', rightTxt, '', '']);
    const r = row.number;
    ws.mergeCells(r, 1, r, 3);
    ws.mergeCells(r, 4, r, 6);
    [1, 4].forEach((cIdx) => {
      const cell = ws.getCell(r, cIdx);
      cell.font = bold ? FONT_BOLD : FONT_BODY;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });
    row.height = 22;
  };
  addDualSignLine('ลงชื่อ ....................................................', 'ลงชื่อ ....................................................');
  addDualSignLine(`( ${valOrDots(inspector.name, '............................................')} )`, `( ${valOrDots(workplace.employerName, '............................................')} )`);
  addDualSignLine('วิศวกรผู้ตรวจสอบ', 'นายจ้าง/ผู้กระทำแทน', true);

  ws.addRow([]).height = 6;
  addProseLine(
    ws,
    'หมายเหตุ วิศวกรผู้ตรวจสอบ หมายถึง วิศวกรตามคำนิยาม “วิศวกร” ในกฎกระทรวงกำหนดมาตรฐานในการบริหาร จัดการ และดำเนินการด้านความปลอดภัย อาชีวอนามัย และสภาพแวดล้อมในการทำงานเกี่ยวกับไฟฟ้า พ.ศ. ๒๕๕๘ เป็นผู้ตรวจสอบและรับรองระบบไฟฟ้าและบริภัณฑ์ไฟฟ้าจนกว่าจะได้มีบุคคลที่ขึ้นทะเบียนตามมาตรา ๙ หรือนิติบุคคลที่ได้รับใบอนุญาตตามมาตรา ๑๑ แห่งพระราชบัญญัติความปลอดภัย อาชีวอนามัย และสภาพแวดล้อมในการทำงาน พ.ศ. ๒๕๕๔',
    false,
    false,
    FONT_NOTE
  );

  // ══════════════════════════════════════════════════════════════════════════
  // PAGE 3 (หน้า -๒-): ๑. ข้อมูลทั่วไป & ๒.๑.๑ สายอากาศ (ชุดที่ ๑)
  // ══════════════════════════════════════════════════════════════════════════
  const hv0 = highVoltageSystems[0] || {};
  startNewPage(ws, '-๒-');
  addProseLine(ws, '๑. ข้อมูลทั่วไป', false, true, FONT_SECTION);
  addProseLine(ws, `- ระบบไฟฟ้าที่ใช้ในสถานประกอบกิจการ ${valOrDots(general.voltage, '........')} โวลต์   ${valOrDots(general.phase, '....')} เฟส   ${valOrDots(general.wires, '....')} สาย`);
  addProseLine(ws, `- ขนาดเครื่องวัดหน่วยไฟฟ้า ${valOrDots(general.meterAmp, '........')} แอมแปร์   ${valOrDots(general.meterVolt, '........')} โวลต์   ${valOrDots(general.meterPhase, '....')} เฟส   ${valOrDots(general.meterWires, '....')} สาย`);
  addProseLine(ws, `    หมายเลขเครื่องวัด ${valOrDots(general.meterNo, '........................................')}`);
  addProseLine(ws, `- ปริมาณการใช้พลังไฟฟ้าสูงสุดในรอบ ๑๒ เดือน ที่ผ่านมา ${valOrDots(general.peakKw12Months, '................')} กิโลวัตต์`);
  addProseLine(ws, `- หม้อแปลงกำลัง จำนวน ${valOrDots(general.transformerCount, '......')} เครื่อง   รวม ${valOrDots(general.transformerTotalKva, '................')} เควีเอ`);
  addProseLine(ws, `- เครื่องกำเนิดไฟฟ้า/เครื่องกำเนิดไฟฟ้าสำรอง จำนวน ${valOrDots(general.generatorCount, '......')} เครื่อง   รวม ${valOrDots(general.generatorTotalKva, '................')} เควีเอ`);
  addProseLine(ws, `- ผู้รับผิดชอบระบบไฟฟ้า   ๑. ${valOrDots(general.responsiblePerson1?.name, '............................')}   ตำแหน่ง ${valOrDots(general.responsiblePerson1?.position, '........................')}`);
  addProseLine(ws, `                                   ๒. ${valOrDots(general.responsiblePerson2?.name, '............................')}   ตำแหน่ง ${valOrDots(general.responsiblePerson2?.position, '........................')}`);
  addProseLine(ws, '- แบบการติดตั้งระบบไฟฟ้าจริง (As built Drawing)');
  addProseLine(ws, `    ${chk(general.asBuiltDrawing === 'yes', 'มี')}          ${chk(general.asBuiltDrawing === 'no', 'ไม่มี เหตุผล')} ${valOrDots(general.asBuiltReason, '........................................')}`);

  ws.addRow([]).height = 6;
  addProseLine(ws, '๒. รายการตรวจสอบ', false, true, FONT_SECTION);
  addTableHeader(ws);
  const hv0StartR = addSubCatRow(ws, `๒.๑.๑ สายอากาศ : ${valOrDots(hv0.aerialName, '....................................')}`);
  [
    { key: 'pole', label: '- สภาพเสา' },
    { key: 'poleTop', label: '- การประกอบอุปกรณ์หัวเสา' },
    { key: 'guyWire', label: '- สายยึดโยง (Guy Wire)' },
    { key: 'stringing', label: '- การพาดสาย (สภาพสาย ระยะหย่อนยาน)' },
    { key: 'clearance', label: '- ระยะห่างของสายกับอาคาร สิ่งก่อสร้าง หรือต้นไม้' },
    { key: 'lightning', label: '- การติดตั้งล่อฟ้าและสภาพ' },
    { key: 'joints', label: '- สภาพของจุดต่อสาย' },
    { key: 'grounding', label: '- การต่อลงดินและสภาพ' },
  ].forEach(({ key, label }) => addChecklistRow(ws, label, hv0.aerial?.[key]));
  mergeEquipColumn(ws, hv0StartR, ws.rowCount, highVoltageSystems.length > 1 ? '๒.๑ แรงสูง\n(ชุดที่ ๑)' : '๒.๑ แรงสูง');

  // ══════════════════════════════════════════════════════════════════════════
  // PAGE 4 (หน้า -๓-): เครื่องปลดวงจร (ชุดที่ ๑) & สเปกหม้อแปลงลูกที่ ๑ (ถ้า HV = 1 ชุด)
  // ══════════════════════════════════════════════════════════════════════════
  startNewPage(ws, '-๓-');
  addTableHeader(ws);
  const hv0DiscStart = addSubCatRow(ws, '๒.๑.๒ การติดตั้งเครื่องปลดวงจรต้นทาง (ส่วนของผู้ใช้ไฟ) :');
  [
    { key: 'dropFuse', label: '- ดรอปฟิวส์คัตเอาท์' },
    { key: 'disconnectSwitch', label: '- สวิตช์ตัดตอน (Disconnecting Switch)' },
    { key: 'rmu', label: '- RMU' },
    { key: 'other', label: `- อื่นๆ ${hv0.disconnectors?.otherText || ''}` },
  ].forEach(({ key, label }) => addChecklistRow(ws, label, hv0.disconnectors?.[key]));
  const hv0DiscEnd = addChecklistRow(ws, `๒.๑.๓ อื่นๆ : ${hv0.otherText || ''}`, hv0.other, true);
  mergeEquipColumn(ws, hv0DiscStart, hv0DiscEnd, highVoltageSystems.length > 1 ? '๒.๑ แรงสูง\n(ชุดที่ ๑)' : '๒.๑ แรงสูง');

  if (highVoltageSystems.length <= 1 && transformers.length > 0) {
    appendTransformerSpecRows(ws, transformers[0], '1');
  }

  // ── ADDITIONAL HIGH VOLTAGE SYSTEMS (ชุดที่ ๒+) ──
  highVoltageSystems.slice(1).forEach((hv, idx) => {
    startNewPage(ws, `-๓- (ชุดที่ ${idx + 2})`);
    addProseLine(ws, '๒. รายการตรวจสอบ (ต่อ)', false, true, FONT_SECTION);
    addTableHeader(ws);
    const sR = addSubCatRow(ws, `๒.๑.๑ สายอากาศ : ${valOrDots(hv.aerialName, '....................................')}`);
    [
      { key: 'pole', label: '- สภาพเสา' },
      { key: 'poleTop', label: '- การประกอบอุปกรณ์หัวเสา' },
      { key: 'guyWire', label: '- สายยึดโยง (Guy Wire)' },
      { key: 'stringing', label: '- การพาดสาย (สภาพสาย ระยะหย่อนยาน)' },
      { key: 'clearance', label: '- ระยะห่างของสายกับอาคาร สิ่งก่อสร้าง หรือต้นไม้' },
      { key: 'lightning', label: '- การติดตั้งล่อฟ้าและสภาพ' },
      { key: 'joints', label: '- สภาพของจุดต่อสาย' },
      { key: 'grounding', label: '- การต่อลงดินและสภาพ' },
    ].forEach(({ key, label }) => addChecklistRow(ws, label, hv.aerial?.[key]));
    addSubCatRow(ws, '๒.๑.๒ การติดตั้งเครื่องปลดวงจรต้นทาง (ส่วนของผู้ใช้ไฟ) :');
    [
      { key: 'dropFuse', label: '- ดรอปฟิวส์คัตเอาท์' },
      { key: 'disconnectSwitch', label: '- สวิตช์ตัดตอน (Disconnecting Switch)' },
      { key: 'rmu', label: '- RMU' },
      { key: 'other', label: `- อื่นๆ ${hv.disconnectors?.otherText || ''}` },
    ].forEach(({ key, label }) => addChecklistRow(ws, label, hv.disconnectors?.[key]));
    const eR = addChecklistRow(ws, `๒.๑.๓ อื่นๆ : ${hv.otherText || ''}`, hv.other, true);
    mergeEquipColumn(ws, sR, eR, `๒.๑ แรงสูง\n(ชุดที่ ${idx + 2})`);
  });

  // ── หม้อแปลงลูกที่ ๑ สเปกแยกหน้าเมื่อมี HV มากกว่า 1 ชุด ──
  if (highVoltageSystems.length > 1 && transformers.length > 0) {
    startNewPage(ws, `-๓- (ลูกที่ ${transformers[0].no || '1'})`);
    addTableHeader(ws);
    appendTransformerSpecRows(ws, transformers[0], '1');
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TRANSFORMERS LOOP -> แต่ละหม้อแปลงตามด้วยชุด MDB / วงจรเมน / DB / บริภัณฑ์ ของหม้อแปลงนั้นๆ
  // (เรียงลำดับเหมือน PDF 100%)
  // ══════════════════════════════════════════════════════════════════════════
  const renderedMdbIndices = new Set();

  transformers.forEach((tf, tIdx) => {
    const tfNo = String(tf.no || tIdx + 1);
    if (tIdx > 0) {
      startNewPage(ws, `-๓- (ลูกที่ ${tfNo})`);
      addTableHeader(ws);
      appendTransformerSpecRows(ws, tf, tfNo);
    }

    appendTransformerChecklistPage(ws, tf, tfNo);

    // หา MDB ทุกตู้ที่รับไฟจากหม้อแปลงลูกนี้
    const linked = normalizedMsbs
      .map((m, idx) => ({ msb: m, idx }))
      .filter(({ msb, idx }) => {
        if (renderedMdbIndices.has(idx)) return false;
        return String(msb.sourceTransformer || '1') === tfNo;
      });

    linked.forEach(({ msb, idx }) => {
      renderedMdbIndices.add(idx);
      appendMdbGroupPages(ws, msb, idx, tfNo);
    });
  });

  // MDB ที่ไม่ได้ผูกกับหม้อแปลงใดๆ (ถ้ามี)
  normalizedMsbs.forEach((msb, idx) => {
    if (!renderedMdbIndices.has(idx)) {
      renderedMdbIndices.add(idx);
      appendMdbGroupPages(ws, msb, idx, msb.sourceTransformer || '');
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // FINAL PAGE (หน้า -๙-): ๓. สรุปผลการตรวจสอบระบบไฟฟ้าและบริภัณฑ์ไฟฟ้า
  // ══════════════════════════════════════════════════════════════════════════
  startNewPage(ws, '-๙-');
  addCenteredLine(ws, '๓. สรุปผลการตรวจสอบระบบไฟฟ้าและบริภัณฑ์ไฟฟ้า', FONT_TITLE, 28);
  addCenteredLine(ws, `${workplace.name || ''}   ·   วันที่ ${inspDate.full}`, FONT_NOTE, 22);
  ws.addRow([]).height = 10;

  addProseLine(
    ws,
    `    ${chk(conclusion.result === 'pass', 'ใช้งานได้ ทั้งนี้ระบบไฟฟ้าและบริภัณฑ์ไฟฟ้าต้องมีการบำรุงรักษาอย่างถูกวิธีและตามหลักวิชาการทางด้านวิศวกรรมศาสตร์')}`
  );
  addProseLine(
    ws,
    `    ${chk(conclusion.result === 'repair', 'ใช้งานได้ แต่ต้องแก้ไขตามรายงานการตรวจสอบภายใน')} ${valOrDots(conclusion.repairDays, '........')} วัน`
  );

  ws.addRow([]).height = 10;
  addSectionTitleBanner(ws, 'ความเห็นและข้อเสนอแนะ');
  const sugRow = ws.addRow([conclusion.suggestions || '']);
  ws.mergeCells(sugRow.number, 1, sugRow.number, 6);
  const sugCell = sugRow.getCell(1);
  sugCell.font = FONT_BODY;
  sugCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
  for (let col = 1; col <= 6; col++) ws.getCell(sugRow.number, col).border = BORDER_ALL;
  sugRow.height = Math.max(96, estimateRowHeight(conclusion.suggestions, 100, 22, 96));

  ws.addRow([]).height = 16;
  const finalSigRow = ws.addRow([]);
  finalSigRow.height = 50;
  tryEmbedSignature(wb, ws, conclusion.inspectorSignature || inspector.signature, 3.6, finalSigRow.number - 1);

  const addRightSign = (txt, bold = false) => {
    const row = ws.addRow(['', '', '', txt, '', '']);
    ws.mergeCells(row.number, 4, row.number, 6);
    const cell = ws.getCell(row.number, 4);
    cell.font = bold ? FONT_BOLD : FONT_BODY;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    row.height = 24;
  };
  addRightSign('ลงชื่อ ....................................................');
  addRightSign(`( ${valOrDots(inspector.name, '............................................')} )`);
  addRightSign('วิศวกรผู้ตรวจสอบ', true);
  addRightSign(`วันที่ ${inspDate.d}   เดือน ${inspDate.m}   พ.ศ. ${inspDate.y}`);

  return wb;
}

function buildOfficialExportFilename({ dateStr, stem = '', customDisplayName = '' }) {
  if (customDisplayName && String(customDisplayName).trim()) {
    const clean = String(customDisplayName).trim().replace(/[/\\:*?"<>|]/g, '');
    return clean.toLowerCase().endsWith('.xlsx') ? clean : `${clean}.xlsx`;
  }
  const iso = String(dateStr || '');
  const yearMatch = iso.match(/^(\d{4})/);
  const adYear = yearMatch ? parseInt(yearMatch[1], 10) : new Date().getFullYear();
  const beYear = adYear > 2400 ? adYear : adYear + 543;
  const revMatch = String(stem || '').match(/(?:^|[\s_-])R(\d+)$/i);
  const revTag = revMatch ? ` R${revMatch[1]}` : '';
  return `รายงานผลการตรวจสอบและรับรองระบบไฟฟ้าและบริภัณฑ์ไฟฟ้า กฟผ.สำนักงานไทรน้อย ประจำปี ${beYear}${revTag}.xlsx`;
}

function makeDownloadResponse(buffer, { dateStr, stem = '', customDisplayName = '' }) {
  const displayName = buildOfficialExportFilename({ dateStr, stem, customDisplayName });
  const revMatch = displayName.match(/\s(R\d+)\.xlsx$/i);
  const yearMatch = displayName.match(/ประจำปี\s+(\d{4})/);
  const asciiYear = yearMatch ? yearMatch[1] : String(new Date().getFullYear() + 543);
  const asciiRev = revMatch ? `_${revMatch[1]}` : '';
  const safeAscii = `ESPSIB001_EGAT_Sainoi_${asciiYear}${asciiRev}.xlsx`;
  const utf8Name = encodeURIComponent(displayName);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${safeAscii}"; filename*=UTF-8''${utf8Name}`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const ghPath = searchParams.get('path');
    const filename = searchParams.get('filename');

    let data = null;
    if (ghPath) {
      try { data = await loadInspectionByPath(ghPath); } catch {}
    } else if (filename) {
      try { data = await loadInspectionByFilename(filename); } catch {}
      if (!data) {
        const parts = filename.split('_');
        const fbType = parts[0] || 'elec';
        const fbDate = parts[1] || '';
        if (fbDate) try { data = await loadInspectionByDate(fbDate, fbType); } catch {}
      }
    }

    if (!data) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลรายงานบริภัณฑ์ไฟฟ้า' }, { status: 404 });
    }

    const wb = await buildElecWorkbook(data);
    const buffer = await wb.xlsx.writeBuffer();
    const stem = filename || (ghPath ? ghPath.split('/').pop().replace(/\.json$/, '') : `elec_${data.date || ''}`);
    const dateStr = data?.records?.formData?.workplace?.inspectionDate || data?.date || '';
    return makeDownloadResponse(buffer, { dateStr, stem });
  } catch (err) {
    console.error('export-elec GET error:', err);
    return NextResponse.json({ error: String(err?.message || err) }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const formData = body?.formData || body?.records?.formData || body;
    const date = body?.date || formData?.workplace?.inspectionDate || new Date().toISOString().slice(0, 10);
    const stem = body?.filename || '';
    const customDisplayName = body?.downloadName || '';

    const wb = await buildElecWorkbook({ date, records: { formData } });
    const buffer = await wb.xlsx.writeBuffer();
    return makeDownloadResponse(buffer, { dateStr: date, stem, customDisplayName });
  } catch (err) {
    console.error('export-elec POST error:', err);
    return NextResponse.json({ error: String(err?.message || err) }, { status: 500 });
  }
}
