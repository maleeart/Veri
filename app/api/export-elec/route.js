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

const THIN_BLACK = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER_ALL = { top: THIN_BLACK, left: THIN_BLACK, bottom: THIN_BLACK, right: THIN_BLACK };
const FILL_TH = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
const FILL_SUBCAT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } };
const FILL_SPEC = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
const FILL_BANNER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };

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

function estimateRowHeight(text, colWidth = 40, lineHeight = 20, minHeight = 24) {
  if (!text) return minHeight;
  const lines = String(text).split('\n');
  let totalLines = 0;
  const charsPerLine = Math.max(12, Math.floor(colWidth * 1.15));
  for (const line of lines) {
    totalLines += Math.max(1, Math.ceil(line.length / charsPerLine));
  }
  return Math.max(minHeight, totalLines * lineHeight + 6);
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
      left: 0.45,
      right: 0.45,
      top: 0.5,
      bottom: 0.5,
      header: 0.25,
      footer: 0.25,
    },
  };
  ws.headerFooter = {
    oddFooter: '&Cหน้า &P / &N',
  };
  ws.views = [{ showGridLines: true }];
}

function addTableHeader(ws) {
  const row = ws.addRow(['อุปกรณ์', 'รายการตรวจสอบ', 'ใช้ได้', 'ควรปรับปรุง', 'ต้องแก้ไข', 'คำแนะนำ/ความเห็น']);
  row.height = 28;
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
  row.height = estimateRowHeight(text, 85, 20, 26);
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
  row.height = 25;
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
  const hLabel = estimateRowHeight(label, 38, 20, 24);
  const hNote = estimateRowHeight(note, 28, 20, 24);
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
  row.height = 28;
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

  // ══════════════════════════════════════════════════════════════════════════
  // SHEET 1: บันทึกผลการตรวจสอบและรับรองฯ + ๑. ข้อมูลทั่วไป
  // ══════════════════════════════════════════════════════════════════════════
  const ws1 = wb.addWorksheet('1. บันทึกและข้อมูลทั่วไป');
  setupA4Sheet(ws1);

  const addCenteredTitle = (text, font, height = 26) => {
    const row = ws1.addRow([text]);
    const r = row.number;
    ws1.mergeCells(r, 1, r, 6);
    const c = ws1.getCell(r, 1);
    c.font = font;
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    row.height = height;
    return r;
  };

  const addProseLine = (text, indent = false, bold = false) => {
    const prefix = indent ? '        ' : '';
    const row = ws1.addRow([prefix + text]);
    const r = row.number;
    ws1.mergeCells(r, 1, r, 6);
    const c = ws1.getCell(r, 1);
    c.font = bold ? FONT_BOLD : FONT_BODY;
    c.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    row.height = estimateRowHeight(prefix + text, 108, 20, 23);
    return r;
  };

  addCenteredTitle('บันทึกผลการตรวจสอบและรับรองระบบไฟฟ้าและบริภัณฑ์ไฟฟ้า', FONT_TITLE, 30);
  addCenteredTitle('กรมสวัสดิการและคุ้มครองแรงงาน กระทรวงแรงงาน (แบบฟอร์ม ESPSIB001)', FONT_SUBTITLE, 24);
  ws1.addRow([]).height = 8;

  addProseLine(`ข้าพเจ้า ${valOrDots(inspector.name, '........................................')}   อายุ ${valOrDots(inspector.age, '......')} ปี`, true);
  addProseLine(
    `ที่อยู่เลขที่ ${valOrDots(inspector.address, '............')}   หมู่ที่ ${valOrDots(inspector.moo, '......')}   ตรอก/ซอย ${valOrDots(inspector.soi, '..................')}   ถนน ${valOrDots(inspector.road, '....................')}`
  );
  addProseLine(
    `แขวง/ตำบล ${valOrDots(inspector.subdistrict, '....................')}   เขต/อำเภอ ${valOrDots(inspector.district, '....................')}   จังหวัด ${valOrDots(inspector.province, '....................')}`
  );
  addProseLine(
    `โทรศัพท์ ${valOrDots(inspector.phone, '....................')}   ได้รับใบอนุญาตเป็นผู้ประกอบวิชาชีพวิศวกรรมควบคุม ระดับ ${valOrDots(inspector.licenseLevel, '........................')}`
  );
  addProseLine(
    `สาขาวิศวกรรมไฟฟ้า แขนงไฟฟ้ากำลัง ตามกฎหมายว่าด้วยวิศวกร เลขทะเบียน ${valOrDots(inspector.licenseNo, '........................')}`
  );
  addProseLine(
    `ตั้งแต่วันที่ ${valOrDots(inspector.licenseStart, '..................')}   ถึงวันที่ ${valOrDots(inspector.licenseEnd, '..................')}   และไม่อยู่ในระหว่างถูกสั่งพักหรือเพิกถอนใบอนุญาตดังกล่าว`
  );
  addProseLine('พร้อมแนบสำเนาใบอนุญาตมาด้วยแล้ว โดย');
  addProseLine(`    ${chk(inspector.certType === 'sec9', 'ได้ขึ้นทะเบียนตามมาตรา ๙ หรือ')}`);
  addProseLine(
    `    ${chk(inspector.certType === 'sec11', 'ได้รับใบอนุญาตตามมาตรา ๑๑ (ในนามนิติบุคคล')} ${valOrDots(inspector.juristicName, '..............................')} )`
  );
  addProseLine('แห่งพระราชบัญญัติความปลอดภัย อาชีวอนามัย และสภาพแวดล้อมในการทำงาน พ.ศ. ๒๕๕๔');
  addProseLine(
    `ทะเบียนหรือใบอนุญาต เลขที่ ${valOrDots(inspector.certNo, '....................')}   ตั้งแต่วันที่ ${valOrDots(inspector.certStart, '..................')}   ถึงวันที่ ${valOrDots(inspector.certEnd, '..................')}`
  );

  ws1.addRow([]).height = 6;
  addProseLine('ข้าพเจ้าได้ดำเนินการตรวจสอบระบบไฟฟ้าและบริภัณฑ์ไฟฟ้าของสถานประกอบกิจการ', true);
  addProseLine(`ชื่อสถานประกอบกิจการ ${valOrDots(workplace.name, '............................................................')}`);
  addProseLine(`ประกอบกิจการ ${valOrDots(workplace.businessType, '....................................................................')}`);
  addProseLine(`ชื่อนายจ้าง/ผู้กระทำแทน ${valOrDots(workplace.employerName, '............................................................')}`);
  addProseLine(
    `ตั้งอยู่เลขที่ ${valOrDots(workplace.address, '............')}   หมู่ที่ ${valOrDots(workplace.moo, '......')}   ตรอก/ซอย ${valOrDots(workplace.soi, '..................')}   ถนน ${valOrDots(workplace.road, '....................')}`
  );
  addProseLine(
    `แขวง/ตำบล ${valOrDots(workplace.subdistrict, '....................')}   เขต/อำเภอ ${valOrDots(workplace.district, '....................')}   จังหวัด ${valOrDots(workplace.province, '....................')}`
  );
  addProseLine(
    `โทรศัพท์ ${valOrDots(workplace.phone, '....................')}   เมื่อวันที่ ${valOrDots(formatThaiDate(workplace.inspectionDate || rawRecord?.date).full)}`
  );

  ws1.addRow([]).height = 6;
  addProseLine(
    'ข้าพเจ้าขอรับรองว่าระบบไฟฟ้าและบริภัณฑ์ไฟฟ้าของสถานประกอบกิจการแห่งนี้ สามารถใช้งานได้อย่างปลอดภัยตามรายละเอียดและเงื่อนไขของการตรวจสอบ และเอกสารแนบเพิ่มเติม (ถ้ามี) ทั้งนี้ต้องมีการใช้งานอย่างถูกวิธีและมีการบำรุงรักษาตามหลักวิชาการ ข้าพเจ้าจึงลงลายมือชื่อไว้เป็นหลักฐาน',
    true
  );

  // Dual signature block
  const sigSpaceRow = ws1.addRow([]);
  sigSpaceRow.height = 46;
  tryEmbedSignature(wb, ws1, inspector.signature, 0.9, sigSpaceRow.number - 1);
  tryEmbedSignature(wb, ws1, workplace.employerSignature, 4.1, sigSpaceRow.number - 1);

  const addDualSignLine = (leftTxt, rightTxt, bold = false) => {
    const row = ws1.addRow([leftTxt, '', '', rightTxt, '', '']);
    const r = row.number;
    ws1.mergeCells(r, 1, r, 3);
    ws1.mergeCells(r, 4, r, 6);
    [1, 4].forEach((cIdx) => {
      const cell = ws1.getCell(r, cIdx);
      cell.font = bold ? FONT_BOLD : FONT_BODY;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });
    row.height = 22;
  };
  addDualSignLine('ลงชื่อ ....................................................', 'ลงชื่อ ....................................................');
  addDualSignLine(`( ${valOrDots(inspector.name, '............................................')} )`, `( ${valOrDots(workplace.employerName, '............................................')} )`);
  addDualSignLine('วิศวกรผู้ตรวจสอบ', 'นายจ้าง/ผู้กระทำแทน', true);

  ws1.addRow([]).height = 10;
  // Section 1: ข้อมูลทั่วไป
  const sec1Row = addSectionTitleBanner(ws1, '๑. ข้อมูลทั่วไปของระบบไฟฟ้า');
  ws1.getRow(sec1Row - 1).addPageBreak();

  addProseLine(`- ระบบไฟฟ้าที่ใช้ในสถานประกอบกิจการ ${valOrDots(general.voltage, '........')} โวลต์   ${valOrDots(general.phase, '....')} เฟส   ${valOrDots(general.wires, '....')} สาย`);
  addProseLine(`- ขนาดเครื่องวัดหน่วยไฟฟ้า ${valOrDots(general.meterAmp, '........')} แอมแปร์   ${valOrDots(general.meterVolt, '........')} โวลต์   ${valOrDots(general.meterPhase, '....')} เฟส   ${valOrDots(general.meterWires, '....')} สาย`);
  addProseLine(`    หมายเลขเครื่องวัด ${valOrDots(general.meterNo, '........................................')}`);
  addProseLine(`- ปริมาณการใช้พลังไฟฟ้าสูงสุดในรอบ ๑๒ เดือน ที่ผ่านมา ${valOrDots(general.peakKw12Months, '................')} กิโลวัตต์`);
  addProseLine(`- หม้อแปลงกำลัง จำนวน ${valOrDots(general.transformerCount, '......')} เครื่อง   รวม ${valOrDots(general.transformerTotalKva, '................')} เควีเอ`);
  addProseLine(`- เครื่องกำเนิดไฟฟ้า/เครื่องกำเนิดไฟฟ้าสำรอง จำนวน ${valOrDots(general.generatorCount, '......')} เครื่อง   รวม ${valOrDots(general.generatorTotalKva, '................')} เควีเอ`);
  addProseLine(`- ผู้รับผิดชอบระบบไฟฟ้า   ๑. ${valOrDots(general.responsiblePerson1?.name, '............................')}   ตำแหน่ง ${valOrDots(general.responsiblePerson1?.position, '........................')}`);
  addProseLine(`                                   ๒. ${valOrDots(general.responsiblePerson2?.name, '............................')}   ตำแหน่ง ${valOrDots(general.responsiblePerson2?.position, '........................')}`);
  addProseLine(`- แบบการติดตั้งระบบไฟฟ้าจริง (As built Drawing)`);
  addProseLine(`    ${chk(general.asBuiltDrawing === 'yes', 'มี')}          ${chk(general.asBuiltDrawing === 'no', 'ไม่มี เหตุผล')} ${valOrDots(general.asBuiltReason, '........................................')}`);

  // ══════════════════════════════════════════════════════════════════════════
  // SHEET 2: ๒.๑ ระบบแรงสูง (High Voltage)
  // ══════════════════════════════════════════════════════════════════════════
  const wsHv = wb.addWorksheet('2.1 แรงสูง');
  setupA4Sheet(wsHv);
  addSectionTitleBanner(wsHv, '๒. รายการตรวจสอบ — ๒.๑ ระบบแรงสูง (High Voltage System)');

  highVoltageSystems.forEach((hv, idx) => {
    if (idx > 0) {
      wsHv.addRow([]).height = 10;
      wsHv.lastRow.addPageBreak();
    }
    addTableHeader(wsHv);
    const startR = addSubCatRow(wsHv, `๒.๑.๑ สายอากาศ : ${valOrDots(hv.aerialName, '....................................')}`);
    [
      { key: 'pole', label: '- สภาพเสา' },
      { key: 'poleTop', label: '- การประกอบอุปกรณ์หัวเสา' },
      { key: 'guyWire', label: '- สายยึดโยง (Guy Wire)' },
      { key: 'stringing', label: '- การพาดสาย (สภาพสาย ระยะหย่อนยาน)' },
      { key: 'clearance', label: '- ระยะห่างของสายกับอาคาร สิ่งก่อสร้าง หรือต้นไม้' },
      { key: 'lightning', label: '- การติดตั้งล่อฟ้าและสภาพ' },
      { key: 'joints', label: '- สภาพของจุดต่อสาย' },
      { key: 'grounding', label: '- การต่อลงดินและสภาพ' },
    ].forEach(({ key, label }) => addChecklistRow(wsHv, label, hv.aerial?.[key]));

    addSubCatRow(wsHv, '๒.๑.๒ การติดตั้งเครื่องปลดวงจรต้นทาง (ส่วนของผู้ใช้ไฟ) :');
    [
      { key: 'dropFuse', label: '- ดรอปฟิวส์คัตเอาท์' },
      { key: 'disconnectSwitch', label: '- สวิตช์ตัดตอน (Disconnecting Switch)' },
      { key: 'rmu', label: '- RMU' },
      { key: 'other', label: `- อื่นๆ ${hv.disconnectors?.otherText || ''}` },
    ].forEach(({ key, label }) => addChecklistRow(wsHv, label, hv.disconnectors?.[key]));

    const endR = addChecklistRow(wsHv, `๒.๑.๓ อื่นๆ : ${hv.otherText || ''}`, hv.other, true);
    const equipTitle = highVoltageSystems.length > 1 ? `๒.๑ แรงสูง\n(ชุดที่ ${idx + 1})` : '๒.๑ แรงสูง';
    mergeEquipColumn(wsHv, startR, endR, equipTitle);
  });

  // ══════════════════════════════════════════════════════════════════════════
  // SHEET 3: ๒.๒ หม้อแปลงไฟฟ้า (Transformers)
  // ══════════════════════════════════════════════════════════════════════════
  const wsTf = wb.addWorksheet('2.2 หม้อแปลง');
  setupA4Sheet(wsTf);
  addSectionTitleBanner(wsTf, '๒.๒ หม้อแปลงไฟฟ้า (Transformers)');

  transformers.forEach((tf, idx) => {
    if (idx > 0) {
      wsTf.addRow([]).height = 10;
      wsTf.lastRow.addPageBreak();
    }
    const it = tf.items || {};
    addTableHeader(wsTf);

    const spec1 = [
      `๒.๒.๑ หม้อแปลงลูกที่ ${valOrDots(tf.no || String(idx + 1), '......')}`,
      `ขนาด ${valOrDots(tf.kva, '..........')} kVA   แรงดัน ${valOrDots(tf.voltage, '..........')} V   Impedance Voltage ${valOrDots(tf.impedance, '......')} %`,
      `ชนิด:  ${chk(tf.type === 'Oil', 'Oil')}    ${chk(tf.type === 'Dry', 'Dry')}    ${chk(tf.type === 'other', `อื่นๆ ${tf.typeOther || ''}`)}`,
    ].join('\n');
    const startR = addSpecBlockRow(wsTf, spec1);

    const spec2 = [
      '๒.๒.๒ การติดตั้ง',
      `${chk(tf.installType === 'sitting', 'นั่งร้าน')}      ${chk(tf.installType === 'hanging', 'แบบแขวน')}      ${chk(tf.installType === 'yard', 'ลานหม้อแปลง')}      ${chk(tf.installType === 'room', 'ในห้องหม้อแปลง')}`,
      `${chk(tf.installType === 'other', `อื่นๆ ${tf.installTypeOther || ''}`)}`,
    ].join('\n');
    addSpecBlockRow(wsTf, spec2);

    const spec3 = [
      '๒.๒.๓ เครื่องป้องกันกระแสเกินด้านไฟเข้า',
      `แบบ ${valOrDots(tf.primaryProtection?.type, '..............................')}   พิกัดกระแส ${valOrDots(tf.primaryProtection?.amp, '..........')} A`,
    ].join('\n');
    addSpecBlockRow(wsTf, spec3);

    addChecklistRow(wsTf, '๒.๒.๔ การต่อสายแรงต่ำและแรงสูงที่หม้อแปลง', it.wiring);
    addChecklistRow(wsTf, '๒.๒.๕ การติดตั้งล่อฟ้าแรงสูง (Lightning Arrester)', it.lightningArrester);
    addChecklistRow(wsTf, '๒.๒.๖ การติดตั้งดรอปฟิวส์คัตเอาท์', it.dropFuse);
    addChecklistRow(wsTf, '๒.๒.๗ การป้องกันการสัมผัสส่วนที่มีไฟฟ้า', it.touchProtection);
    addChecklistRow(wsTf, '๒.๒.๘ สายดินกับตัวถังหม้อแปลงและล่อฟ้าแรงสูง', it.bodyGround);

    addSubCatRow(wsTf, '๒.๒.๙ สายดินของหม้อแปลง');
    addChecklistRow(wsTf, '   - สภาพหลักดินและจุดต่อ', it.groundRod);
    addChecklistRow(
      wsTf,
      `   - สายต่อหลักดิน ชนิด ${valOrDots(it.groundRod?.wireType, '............')} ขนาด ${valOrDots(it.groundRod?.wireSize, '........')} mm²`,
      it.groundRodWire || it.groundRod
    );
    addChecklistRow(wsTf, '   - สภาพสายดินและจุดต่อ', it.groundWireCondition || it.groundRod);

    addSubCatRow(wsTf, '๒.๒.๑๐ สภาพภายนอกหม้อแปลง');
    addChecklistRow(wsTf, '   - สารดูดความชื้น', it.desiccant || it.externalCondition);
    addChecklistRow(wsTf, '   - สภาพบุชชิ่ง', it.bushing || it.externalCondition);
    addChecklistRow(wsTf, '   - ปริมาณและการรั่วซึมของน้ำมันหม้อแปลง', it.oilLevel || it.externalCondition);
    addChecklistRow(wsTf, '   - อุณหภูมิหม้อแปลง', it.transformerTemp || it.externalCondition);

    addSubCatRow(wsTf, '๒.๒.๑๑ สภาพแวดล้อมหม้อแปลง');
    addChecklistRow(wsTf, '   - การระบายอากาศ', it.ventilation || it.environment);
    addChecklistRow(wsTf, '   - ความชื้น', it.humidity || it.environment);
    addChecklistRow(wsTf, '   - สภาพรั้วกั้น/ลานและการต่อลงดิน', it.fenceGround || it.environment);

    const endR = addChecklistRow(wsTf, `๒.๒.๑๒ อื่นๆ : ${it.otherText || ''}`, it.other, true);
    mergeEquipColumn(wsTf, startR, endR, `๒.๒ หม้อแปลง\n(ลูกที่ ${tf.no || idx + 1})`);
  });

  // ══════════════════════════════════════════════════════════════════════════
  // SHEET 4: ๒.๓ ตู้เมนสวิตช์ (MDB) & ๒.๔.๑ วงจรเมน (Main Circuit)
  // ══════════════════════════════════════════════════════════════════════════
  const wsMdb = wb.addWorksheet('2.3 ตู้เมนสวิตช์-วงจรเมน');
  setupA4Sheet(wsMdb);
  addSectionTitleBanner(wsMdb, '๒.๓ ตู้เมนสวิตช์ (MDB) และ ๒.๔.๑ วงจรเมน (Main Circuit)');

  if (normalizedMsbs.length === 0) {
    wsMdb.addRow(['ไม่มีข้อมูลตู้เมนสวิตช์']).font = FONT_BODY;
  }

  normalizedMsbs.forEach((msb, mIdx) => {
    if (mIdx > 0) {
      wsMdb.addRow([]).height = 10;
      wsMdb.lastRow.addPageBreak();
    }
    const it = msb.items || {};
    addTableHeader(wsMdb);

    const mdbSpec = [
      `๒.๓.๑ ตู้เมนสวิตช์ที่ ${valOrDots(msb.no || String(mIdx + 1), '......')}   รับจากหม้อแปลงที่ ${valOrDots(msb.sourceTransformer, '......')}${msb.building ? `   ประจำอยู่อาคาร ${msb.building}` : ''}`,
      `${chk(msb.locationType === 'outdoor', 'ติดตั้งภายนอกอาคาร')}    ${chk(msb.locationType === 'indoor', 'ติดตั้งภายในอาคาร')}    ${chk(msb.locationType === 'other', `อื่นๆ ${msb.locationOther || ''}`)}`,
    ].join('\n');
    const startR = addSpecBlockRow(wsMdb, mdbSpec);

    addChecklistRow(wsMdb, '   - สภาพทั่วไป', it.generalCondition);
    addChecklistRow(wsMdb, '   - จุดต่อสายและจุดต่อบัสบาร์', it.busbarJoints);
    addChecklistRow(wsMdb, '   - ที่ว่างเพื่อปฏิบัติงานที่จุดติดตั้งตู้เมนสวิตช์', it.workingSpace);
    addChecklistRow(wsMdb, '   - แสงสว่างเหนือที่ว่างเพื่อปฏิบัติงาน', it.lighting);
    addChecklistRow(wsMdb, '   - การต่อฝาก (Bonding)', it.bonding);
    addChecklistRow(wsMdb, '   - การป้องกันส่วนสัมผัสที่มีไฟฟ้า', it.livePartProtection);
    addChecklistRow(wsMdb, '   - ป้ายชื่อและแผนภาพเส้นเดี่ยว (Single Line Diagram) ของเมนสวิตช์', it.singleLineDiagram);

    const ocpSpec = [
      '๒.๓.๒ เครื่องป้องกันกระแสเกิน',
      `ชนิด ${valOrDots(msb.overcurrentProtection?.type, '......................')}   IC ${valOrDots(msb.overcurrentProtection?.icKa, '........')} kA   แรงดัน ${valOrDots(msb.overcurrentProtection?.volt, '........')} V`,
      `พิกัดกระแส AT ${valOrDots(msb.overcurrentProtection?.atAmp, '........')} A   AF ${valOrDots(msb.overcurrentProtection?.afAmp, '........')} A`,
    ].join('\n');
    addSpecBlockRow(wsMdb, ocpSpec);

    addSubCatRow(wsMdb, '๒.๓.๓ สายดินของแผงสวิตช์');
    addChecklistRow(
      wsMdb,
      `- สภาพหลักดิน จุดต่อ และสายดิน\n   ชนิดสายต่อหลักดิน ${valOrDots(msb.grounding?.wireType, '............')}   ขนาด ${valOrDots(msb.grounding?.wireSize, '........')} mm²`,
      msb.grounding
    );

    const tempStatus = msb.temperature === 'normal' ? 'pass' : msb.temperature === 'abnormal' ? 'fix' : '';
    addChecklistRow(
      wsMdb,
      `๒.๓.๔ อุณหภูมิของอุปกรณ์\n   ${chk(msb.temperature === 'normal', 'ปกติ')}    ${chk(msb.temperature === 'abnormal', 'ผิดปกติ')}`,
      { status: tempStatus, note: msb.temperatureNote || '' },
      true
    );

    const endR = addChecklistRow(wsMdb, `๒.๓.๕ อื่นๆ : ${msb.otherText || ''}`, msb.other, true);
    mergeEquipColumn(wsMdb, startR, endR, `๒.๓ ตู้เมนสวิตช์\n(${msb.no || mIdx + 1})`);

    // ๒.๔.๑ วงจรเมน (Main Circuits) ของตู้นี้
    (msb.mainCircuits || []).forEach((mc, cIdx) => {
      wsMdb.addRow([]).height = 8;
      addTableHeader(wsMdb);
      const mcSpec = [
        `๒.๔.๑ วงจรเมน (Main Circuit) ${(msb.mainCircuits || []).length > 1 ? `(ชุดที่ ${cIdx + 1}) ` : ''}- ตู้เมนสวิตช์ที่ ${msb.no || mIdx + 1}${msb.building ? ` อาคาร ${msb.building}` : ''}`,
        `๒.๔.๑.๑ สายเข้าเมนสวิตช์`,
        `   - สายเฟส ชนิด ${valOrDots(mc.phaseWire?.type, '............')} ขนาด ${valOrDots(mc.phaseWire?.size, '........')} mm²   |   สายนิวทรัล ชนิด ${valOrDots(mc.neutralWire?.type, '............')} ขนาด ${valOrDots(mc.neutralWire?.size, '........')} mm²`,
        `   เดินใน: ${chk(mc.raceway === 'conduit', 'ท่อร้อยสาย (Conduit)')}   ${chk(mc.raceway === 'wireway', 'รางเดินสาย (Wire Way)')}   ${chk(mc.raceway === 'cabletray', `รางเคเบิล (Cable Tray) ${mc.raceway === 'cabletray' && mc.racewayOther ? `แบบ ${mc.racewayOther}` : ''}`)}   ${chk(mc.raceway === 'rack', 'ลูกถ้วย (Rack)')}   ${chk(mc.raceway === 'other', `อื่นๆ ${mc.raceway === 'other' ? mc.racewayOther || '' : ''}`)}`,
      ].join('\n');
      const mcStart = addSpecBlockRow(wsMdb, mcSpec);
      addChecklistRow(
        wsMdb,
        '๒.๔.๑.๒ รางเดินสายและรางเคเบิล\n   - สภาพการติดตั้งและใช้งาน\n   - ความต่อเนื่องทางไฟฟ้า การต่อฝากและการต่อลงดิน',
        mc.items?.racewayCondition
      );
      addChecklistRow(wsMdb, '๒.๔.๑.๓ สภาพฉนวนสายไฟ', mc.items?.insulation);
      addChecklistRow(wsMdb, '๒.๔.๑.๔ สภาพจุดต่อของสาย', mc.items?.joints);
      addChecklistRow(wsMdb, '๒.๔.๑.๕ การป้องกันความร้อนจากการเหนี่ยวนำ', mc.items?.inductionHeatProtection);
      const mcTempStatus = mc.temperature === 'normal' ? 'pass' : mc.temperature === 'abnormal' ? 'fix' : '';
      addChecklistRow(
        wsMdb,
        `๒.๔.๑.๖ อุณหภูมิของอุปกรณ์\n   ${chk(mc.temperature === 'normal', 'ปกติ')}    ${chk(mc.temperature === 'abnormal', 'ผิดปกติ')}`,
        { status: mcTempStatus, note: mc.temperatureNote || '' },
        true
      );
      const mcEnd = addChecklistRow(wsMdb, `๒.๔.๑.๗ อื่นๆ : ${mc.otherText || ''}`, mc.other, true);
      mergeEquipColumn(wsMdb, mcStart, mcEnd, '๒.๔ แรงต่ำ\nภายในอาคาร\n(วงจรเมน)');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // SHEET 5: ๒.๔.๒ แผงย่อย (DB)
  // ══════════════════════════════════════════════════════════════════════════
  const allSubPanels = normalizedMsbs.flatMap((msb, mIdx) =>
    (msb.subPanels || []).map((sp, sIdx) => ({ msb, mIdx, sp, sIdx }))
  );
  if (allSubPanels.length > 0) {
    const wsDb = wb.addWorksheet('2.4 แผงย่อย (DB)');
    setupA4Sheet(wsDb);
    addSectionTitleBanner(wsDb, '๒.๔.๒ แผงย่อย (Distribution Board - DB)');

    allSubPanels.forEach(({ msb, mIdx, sp, sIdx }, idx) => {
      if (idx > 0) {
        wsDb.addRow([]).height = 10;
        wsDb.lastRow.addPageBreak();
      }
      const spIt = sp.items || {};
      addTableHeader(wsDb);
      const spSourceLine = sp.sourceSubPanel
        ? `รับจากแผงย่อย ${sp.sourceSubPanel} (ต่อจากตู้เมนสวิตช์ที่ ${msb.no || mIdx + 1})${msb.building ? `   ประจำอยู่อาคาร ${msb.building}` : ''}`
        : `รับจากตู้เมนสวิตช์ที่ ${msb.no || mIdx + 1}${msb.building ? `   ประจำอยู่อาคาร ${msb.building}` : ''}`;
      const spSpec = [
        `๒.๔.๒ แผงย่อยที่ ${valOrDots(sp.no || String(sIdx + 1), '......')}   ตำแหน่ง/พื้นที่ติดตั้ง: ${valOrDots(sp.location, '............................')}`,
        spSourceLine,
        `๒.๔.๒.๑ การติดตั้ง:  ${chk(sp.locationType === 'outdoor', 'ภายนอกอาคาร')}    ${chk(sp.locationType === 'indoor', 'ภายในอาคาร')}    ${chk(sp.locationType === 'other', `อื่นๆ ${sp.locationOther || ''}`)}`,
      ].join('\n');
      const startR = addSpecBlockRow(wsDb, spSpec);

      addChecklistRow(wsDb, '   - สภาพทั่วไป', spIt.generalCondition);
      addChecklistRow(wsDb, '   - จุดต่อสาย และจุดต่อบัสบาร์', spIt.busbarJoints);
      addChecklistRow(wsDb, '   - ที่ว่างเพื่อปฏิบัติงานที่จุดติดตั้งแผงย่อย', spIt.workingSpace);
      addChecklistRow(wsDb, '   - แสงสว่างเหนือที่ว่างเพื่อปฏิบัติงาน', spIt.lighting);
      addChecklistRow(wsDb, '   - การต่อฝาก', spIt.bonding);
      addChecklistRow(wsDb, '   - การป้องกันส่วนสัมผัสที่มีไฟฟ้า', spIt.livePartProtection);

      const spOcp = [
        '๒.๔.๒.๒ เครื่องป้องกันกระแสเกินของแผงย่อย',
        `ชนิด ${valOrDots(sp.overcurrentProtection?.type, '......................')}   IC ${valOrDots(sp.overcurrentProtection?.icKa, '........')} kA   แรงดัน ${valOrDots(sp.overcurrentProtection?.volt, '........')} V`,
        `พิกัดกระแส AT ${valOrDots(sp.overcurrentProtection?.atAmp, '........')} A   AF ${valOrDots(sp.overcurrentProtection?.afAmp, '........')} A`,
      ].join('\n');
      addSpecBlockRow(wsDb, spOcp);

      addSubCatRow(wsDb, '๒.๔.๒.๓ สายดินของแผงย่อย');
      addChecklistRow(
        wsDb,
        `- สภาพสายดินและจุดต่อ\n   ชนิดสายดิน ${valOrDots(sp.grounding?.wireType, '............')}   ขนาด ${valOrDots(sp.grounding?.wireSize, '........')} mm²`,
        sp.grounding
      );

      const spTempStatus = sp.temperature === 'normal' ? 'pass' : sp.temperature === 'abnormal' ? 'fix' : '';
      addChecklistRow(
        wsDb,
        `๒.๔.๒.๔ อุณหภูมิของอุปกรณ์\n   ${chk(sp.temperature === 'normal', 'ปกติ')}    ${chk(sp.temperature === 'abnormal', 'ผิดปกติ')}`,
        { status: spTempStatus, note: sp.temperatureNote || '' },
        true
      );

      const endR = addChecklistRow(wsDb, `๒.๔.๒.๕ อื่นๆ : ${sp.otherText || ''}`, sp.other, true);
      mergeEquipColumn(wsDb, startR, endR, `แผงย่อย (DB)\n${sp.no || sIdx + 1}`);
    });

    const noteRow = wsDb.addRow(['หมายเหตุ : ๑. แผงย่อย คือ แผงวงจรที่ต่อจากตู้เมนสวิตช์    ๒. ใช้เอกสารการตรวจสอบแผงย่อย ๑ ฉบับ ต่อ ๑ แผงย่อย']);
    wsDb.mergeCells(noteRow.number, 1, noteRow.number, 6);
    noteRow.getCell(1).font = FONT_NOTE;
    noteRow.height = 24;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SHEET 6: ๒.๕ บริภัณฑ์ไฟฟ้าอื่นๆ
  // ══════════════════════════════════════════════════════════════════════════
  const allEquips = normalizedMsbs.flatMap((msb, mIdx) =>
    (msb.otherEquipments || []).map((eq, eIdx) => ({ msb, mIdx, eq, eIdx }))
  );
  if (allEquips.length > 0) {
    const wsEq = wb.addWorksheet('2.5 บริภัณฑ์อื่นๆ');
    setupA4Sheet(wsEq);
    addSectionTitleBanner(wsEq, '๒.๕ บริภัณฑ์ไฟฟ้าอื่นๆ');
    addTableHeader(wsEq);

    allEquips.forEach(({ msb, mIdx, eq, eIdx }, idx) => {
      const startR = addSubCatRow(
        wsEq,
        `ชื่อบริภัณฑ์ไฟฟ้า: ${valOrDots(eq.name, '..............................')}   (รับจากตู้เมนฯ ที่ ${msb.no || mIdx + 1}${msb.building ? ` อาคาร ${msb.building}` : ''})`
      );
      addChecklistRow(wsEq, '๒.๕.๑ การติดตั้ง', eq.installation, true);
      addChecklistRow(wsEq, '๒.๕.๒ สภาพภายนอก', eq.external, true);
      const endR = addChecklistRow(wsEq, `๒.๕.๓ อื่นๆ : ${eq.otherText || ''}`, eq.other, true);
      mergeEquipColumn(wsEq, startR, endR, `๒.๕ บริภัณฑ์ไฟฟ้า\n(${idx + 1})`);
    });

    const noteRow = wsEq.addRow(['หมายเหตุ : หากมีบริภัณฑ์ไฟฟ้าอื่นที่จำเป็นต้องตรวจสอบเพิ่มเติม (เช่น มอเตอร์ไฟฟ้า ตู้เย็น/เครื่องทำน้ำดื่ม เครื่องทำความร้อน เครื่องเชื่อมไฟฟ้า เป็นต้น) ให้จัดทำเป็นเอกสารแนบ']);
    wsEq.mergeCells(noteRow.number, 1, noteRow.number, 6);
    noteRow.getCell(1).font = FONT_NOTE;
    noteRow.getCell(1).alignment = { wrapText: true, vertical: 'middle' };
    noteRow.height = 34;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SHEET 7: ๓. สรุปผลการตรวจสอบระบบไฟฟ้าและบริภัณฑ์ไฟฟ้า
  // ══════════════════════════════════════════════════════════════════════════
  const wsConc = wb.addWorksheet('3. สรุปผลและรับรอง');
  setupA4Sheet(wsConc);

  const cTitle = wsConc.addRow(['๓. สรุปผลการตรวจสอบระบบไฟฟ้าและบริภัณฑ์ไฟฟ้า']);
  wsConc.mergeCells(cTitle.number, 1, cTitle.number, 6);
  cTitle.getCell(1).font = FONT_TITLE;
  cTitle.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  cTitle.height = 30;

  const cSub = wsConc.addRow([`${workplace.name || ''}   ·   วันที่ตรวจสอบ ${inspDate.full}`]);
  wsConc.mergeCells(cSub.number, 1, cSub.number, 6);
  cSub.getCell(1).font = FONT_NOTE;
  cSub.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  cSub.height = 22;

  wsConc.addRow([]).height = 10;

  const rPass = wsConc.addRow([
    `    ${chk(conclusion.result === 'pass', 'ใช้งานได้ ทั้งนี้ระบบไฟฟ้าและบริภัณฑ์ไฟฟ้าต้องมีการบำรุงรักษาอย่างถูกวิธีและตามหลักวิชาการทางด้านวิศวกรรมศาสตร์')}`,
  ]);
  wsConc.mergeCells(rPass.number, 1, rPass.number, 6);
  rPass.getCell(1).font = FONT_BODY;
  rPass.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  rPass.height = 30;

  const rRepair = wsConc.addRow([
    `    ${chk(conclusion.result === 'repair', 'ใช้งานได้ แต่ต้องแก้ไขตามรายงานการตรวจสอบภายใน')} ${valOrDots(conclusion.repairDays, '........')} วัน`,
  ]);
  wsConc.mergeCells(rRepair.number, 1, rRepair.number, 6);
  rRepair.getCell(1).font = FONT_BODY;
  rRepair.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  rRepair.height = 28;

  wsConc.addRow([]).height = 10;

  addSectionTitleBanner(wsConc, 'ความเห็นและข้อเสนอแนะ');
  const sugRow = wsConc.addRow([conclusion.suggestions || '']);
  wsConc.mergeCells(sugRow.number, 1, sugRow.number, 6);
  const sugCell = sugRow.getCell(1);
  sugCell.font = FONT_BODY;
  sugCell.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
  for (let col = 1; col <= 6; col++) wsConc.getCell(sugRow.number, col).border = BORDER_ALL;
  sugRow.height = Math.max(96, estimateRowHeight(conclusion.suggestions, 100, 22, 96));

  wsConc.addRow([]).height = 16;

  // Final Inspector Signature Block (Right-aligned like ESPSIB001)
  const finalSigRow = wsConc.addRow([]);
  finalSigRow.height = 50;
  tryEmbedSignature(wb, wsConc, conclusion.inspectorSignature || inspector.signature, 3.6, finalSigRow.number - 1);

  const addRightSign = (txt, bold = false) => {
    const row = wsConc.addRow(['', '', '', txt, '', '']);
    wsConc.mergeCells(row.number, 4, row.number, 6);
    const cell = wsConc.getCell(row.number, 4);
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
