const ExcelJS = require('exceljs');
const { parseCSV, toThaiDate, mode } = require('./buildingMeterExporter');

const FONT_NAME = 'TH Sarabun New';
const THIN = { style: 'thin', color: { argb: 'FF334155' } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

const FILL_TITLE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
const FILL_HDR = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
const FILL_GROUP = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
const FILL_SUM = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
const FILL_USAGE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };

// ── Exact 5-Sheet Mapping matching Maintenance Ready/ตารางการใช้ไฟฟ้า.xlsx ──
const SHEET_CHTT = [
  { no: 1,  meterId: 'T.0006__FL01__MDB', label: 'ท.0006 บริหารอะไหล่กังหันก๊าซ 1' },
  { no: 2,  meterId: 'T.0007__FL01__MDB', label: 'ท.0007 กองบริหาร' },
  { no: 3,  meterId: 'T.0008__FL01__MDB', label: 'ท.0008 บริหารอะไหล่กังหันก๊าซ 2' },
  { no: 4,  meterId: 'T.0009__FL01__MDB', label: 'ท.0009 ปฏิบัติการพิเศษ' },
  { no: 5,  meterId: 'T.0010__FL01__MDB', label: 'ท.0010 ทดสอบเครื่องกล' },
  { no: 6,  meterId: 'T.0011__FL01__MDB', label: 'ท.0011 เครื่องมือ อบค.' },
  { no: 7,  meterId: 'T.0012__FL01__MDB', label: 'ท.0012 บำรุงรักษาเครื่องมือกล' },
  { no: 8,  meterId: 'T.0014__FL01__MDB', label: 'ท.0014 ปฏิบัติการฝ่ายบำรุงรักษาไฟฟ้าและโยธา' },
  { no: 9,  meterId: 'T.0015__FL01__MDB', label: 'ท.0015 ศูนย์ปฏิบัติการทดสอบเคมี' },
  { no: 10, meterId: 'T.0016__FL01__MDB', label: 'ท.0016 ปฏิบัติการเคมี' },
  { no: 11, meterId: 'T.0017__FL01__MDB', label: 'ท.0017 พัฒนางานเชื่อมและทดสอบฝีมือช่างเชื่อมสากล (คงชส.)' },
  { no: 12, meterId: 'T.0018__FL01__MDB', label: 'ท.0018 ศูนย์มาตรวิทยาและสอบเทียบเครื่องมือวัด กฟผ.' },
  { no: 13, meterId: 'T.0019__FL01__Main', label: 'ท.0019 ธุรกิจบำรุงรักษา' },
  { no: 14, meterId: 'T.0020__FL01__SCB_21', label: 'ท.0020 ศูนย์รับรองสมรรถนะงานเดินเครื่องและบำรุงรักษา' },
  { no: 15, meterId: 'D.0017__FL01__MDB', label: 'ต.0017 โรงอาหาร' },
  { no: 16, meterId: 'D.0019__FL01__MDB', label: 'ต.0019 นันทนาการพร้อมอาคารจอดรถ' },
  { no: 17, meterId: 'D.0025__FL01__MDB', label: 'ต.0025 อาคารอเนกประสงค์' },
  { no: 18, meterId: 'D.0026__FL01__MDB', label: 'ต.0026 อาคารประปา' },
];

const SHEET_T0019 = [
  { meterId: 'T.0019__FL01__Main',   label: 'ท.0019 ธุรกิจบำรุงรักษา (MDB 1)', isMain: true },
  { meterId: 'T.0019__FL01__EMDB_1', label: 'EMDB' },
  { meterId: 'T.0019__FL03__SCB_3',  label: 'ชั้น 3 ชธธ.' },
  { meterId: 'T.0019__FL04__SCB_4',  label: 'ชั้น 4 อบย.' },
  { meterId: 'T.0019__FL05__SCB_5',  label: 'ชั้น 5 อคม. , อบฟ.' },
  { meterId: 'T.0019__FL06__SCB_6',  label: 'ชั้น 6 อบฟ.' },
  { meterId: 'T.0019__FL07__SCB_7',  label: 'ชั้น 7 อบฟ.' },
  { meterId: 'T.0019__FL08__SCB_8',  label: 'ชั้น 8 อบค.' },
  { meterId: 'T.0019__FL09__SCB_9',  label: 'ชั้น 9' },
  { meterId: 'T.0019__FL09__PPAC_1', label: 'รวมแอร์ PPAC 1' },
  { meterId: 'T.0019__FL09__PPAC_2', label: 'ชั้น 9 แอร์ PPAC 2' },
  { meterId: 'T.0019__FL09__PPAC_3', label: 'รวมแอร์ PPAC 3' },
  { meterId: 'T.0019__FL09__BP',     label: 'BP' },
  { meterId: 'T.0019__FL09__PPL',    label: 'PPL' },
];

const SHEET_T0020 = [
  { meterId: 'T.0020__FL01__SCB_21', label: 'ท.0020', isMain: true },
  { meterId: 'T.0020__FL02__SCB_22', label: 'ชั้น 2' },
  { meterId: 'T.0020__FL03__SCB_23', label: 'ชั้น 3' },
  { meterId: 'T.0020__FL03__PPAC_3', label: 'รวมแอร์ PPAC 3' },
];

const SHEET_TRANSPORT = [
  { no: 1,  meterId: 'T.0026__FL01__MDB', label: 'ท.0026 บริหารการขนส่ง' },
  { no: 2,  meterId: 'T.0027__FL01__MDB', label: 'ท.0027 ปฏิบัติการกองขนส่ง' },
  { no: 3,  meterId: 'T.0028__FL01__MDB', label: 'ท.0028 กองซ่อมเครื่องจักรกลและยานพาหนะ 1' },
  { no: 4,  meterId: 'T.0029__FL01__MDB', label: 'ท.0029 กองซ่อมเครื่องจักรกลและยานพาหนะ 2' },
  { no: 5,  meterId: 'D.0031__FL01__MDB', label: 'ต.0031 โรงอาหาร' },
  { no: 6,  meterId: 'D.0033__FL01__MDB', label: 'ต.0033 อาคารปฏิบัติการงานเชื่อม' },
  { no: 7,  meterId: 'T.0022__FL01__MDB', label: 'ท.0022 ห้องกัมตภาพรังสี อบค.' },
  { no: 8,  meterId: 'T.0023__FL01__MDB', label: 'ท.0023 Construction Shop อบค.' },
  { no: 9,  meterId: 'T.0024__FL01__MDB', label: 'ท.0024 Work Shop ศูนย์ฝึกอบรมและทดสอบ' },
  { no: 10, meterId: 'T.0025__FL01__MDB', label: 'ท.0025 อาคารเก็บอุปกรณ์ อสร.' },
  { no: 11, meterId: 'D.0015__FL01__MDB', label: 'ต.0015 โรงซ่อมเครื่องกล อสร.' },
  { no: 12, meterId: 'B.0001__FL01__MDB', label: 'บ.0001 แฟลต อบค.' },
];

const SHEET_SHOPS = [
  {
    group: 'ต.0017 โรงอาหารเก่า',
    items: [
      { no: 1, meterId: 'D.0017__FL01__ร้านค้า_1', label: 'ร้านจ๊ายตี๋', serial: '9452023' },
      { no: 2, meterId: 'D.0017__FL01__ร้านค้า_2', label: 'ก๋วยเตี๋ยวสะบัดเส้น', serial: '9452032' },
      { no: 3, meterId: 'D.0017__FL01__ร้านค้า_3', label: 'ร้านส้มตำเจ้านาย', serial: '9452131' },
      { no: 4, meterId: 'D.0017__FL01__ร้านค้า_4', label: 'ธ.กรุงไทย', serial: '9629895' },
      { no: 5, meterId: 'D.0017__FL01__ร้านค้า_5', label: 'Coffee Villa', serial: '1905150148' },
    ],
  },
  {
    group: 'ต.0019 นันทนาการ',
    items: [
      { no: 1, meterId: 'D.0019__FL01__ร้านค้า_1', label: 'ครัวเทคแคร์', serial: 'A061-6075911-GR' },
      { no: 2, meterId: 'D.0019__FL01__ร้านค้า_2', label: 'ตี๋ใหญ่ข้าวมันไก่', serial: 'A061-6075921-RP' },
      { no: 3, meterId: 'D.0019__FL01__ร้านค้า_3', label: 'ก๋วยเตี๋ยวแก้วขวัญ', serial: 'A061-6075981-BT' },
      { no: 4, meterId: 'D.0019__FL01__ร้านค้า_4', label: 'ต้อมผลไม้สด', serial: 'A061-6075982-WB' },
      { no: 5, meterId: 'D.0019__FL01__ร้านค้า_5', label: 'ปั่นไปเรื่อย', serial: 'A061-6075983-FD' },
      { no: 6, meterId: 'D.0019__FL01__ร้านค้า_6', label: 'อาอิซะห์อาหารอิสลาม', serial: 'A061-6075984-SE' },
      { no: 7, meterId: 'D.0019__FL01__ร้านค้า_7', label: 'ร้านค้าสหกรณ์', serial: 'A061-4066122-DZ' },
    ],
  },
  {
    group: 'ต.0031 โรงอาหาร',
    items: [
      { no: 1, meterId: 'D.0031__FL01__ร้านค้า_1', label: 'ร้านข้าวแกงคุณเพ็ญศรี', serial: 'A061-9069920-LM' },
    ],
  },
];

function toKwh(rawReading, rawUnit) {
  if (rawReading === null || rawReading === undefined) return null;
  const s = String(rawReading).replace(/,/g, '').trim();
  if (s === '') return null;
  const num = parseFloat(s);
  if (!Number.isFinite(num)) return null;
  const u = String(rawUnit || 'kWh').trim().toUpperCase();
  return u === 'MWH' ? Math.round(num * 1000 * 1000) / 1000 : num;
}

function parseWeekMap(csvTextOrRows) {
  const byId = {};
  const dates = [];
  if (!csvTextOrRows) return { byId, dateLabel: '' };

  if (Array.isArray(csvTextOrRows)) {
    for (const r of csvTextOrRows) {
      const mid = String(r.meter_id || '').trim();
      if (!mid) continue;
      if (r.reading_date) dates.push(String(r.reading_date).trim());
      byId[mid] = {
        kwh: toKwh(r.raw_reading, r.raw_unit),
        raw: r.raw_reading,
        unit: r.raw_unit || 'kWh',
        note: String(r.note || '').trim(),
      };
    }
  } else {
    const rows = parseCSV(csvTextOrRows).filter((r) => r.length > 1);
    if (!rows.length) return { byId, dateLabel: '' };
    const hdr = rows[0].map((h) => h.trim());
    const iMid = hdr.indexOf('meter_id');
    const iVal = hdr.indexOf('raw_reading');
    const iUnit = hdr.indexOf('raw_unit');
    const iDate = hdr.indexOf('reading_date');
    const iNote = hdr.indexOf('note');
    for (let i = 1; i < rows.length; i++) {
      const c = rows[i];
      const mid = iMid >= 0 ? String(c[iMid] || '').trim() : '';
      if (!mid) continue;
      if (iDate >= 0 && c[iDate]) dates.push(String(c[iDate]).trim());
      byId[mid] = {
        kwh: toKwh(iVal >= 0 ? c[iVal] : '', iUnit >= 0 ? c[iUnit] : 'kWh'),
        raw: iVal >= 0 ? c[iVal] : '',
        unit: iUnit >= 0 ? (c[iUnit] || 'kWh') : 'kWh',
        note: iNote >= 0 ? String(c[iNote] || '').trim() : '',
      };
    }
  }

  const mDate = mode(dates);
  return { byId, dateLabel: toThaiDate(mDate) || mDate };
}

function setupPortraitA4(ws) {
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
  };
  ws.headerFooter = { oddFooter: '&Cหน้า &P / &N' };
}

function styleCell(cell, { font, fill, align = 'center', numFmt = null } = {}) {
  cell.font = font || { name: FONT_NAME, size: 14 };
  if (fill) cell.fill = fill;
  cell.border = BORDER;
  cell.alignment = { vertical: 'middle', horizontal: align, wrapText: true };
  if (numFmt) cell.numFmt = numFmt;
}

function buildNumberedSheet(wb, sheetName, title, rowsConfig, currMap, prevMap, currLabel, prevLabel) {
  const ws = wb.addWorksheet(sheetName);
  setupPortraitA4(ws);
  ws.columns = [
    { width: 8 },
    { width: 44 },
    { width: 17 },
    { width: 17 },
    { width: 16 },
    { width: 20 },
  ];

  const r1 = ws.addRow([title]);
  ws.mergeCells(r1.number, 1, r1.number, 6);
  styleCell(r1.getCell(1), { font: { name: FONT_NAME, size: 17, bold: true, color: { argb: 'FFFFFFFF' } }, fill: FILL_TITLE });
  r1.height = 30;

  const r2 = ws.addRow(['ลำดับ', 'อาคาร', `สัปดาห์ก่อนหน้า\n(${prevLabel})`, `สัปดาห์ปัจจุบัน\n(${currLabel})`, 'หน่วยที่ใช้\n(kWh)', 'หมายเหตุ']);
  r2.height = 34;
  r2.eachCell((c) => styleCell(c, { font: { name: FONT_NAME, size: 13, bold: true }, fill: FILL_HDR }));

  const firstDataRow = ws.rowCount + 1;
  for (const cfg of rowsConfig) {
    const cur = currMap.byId[cfg.meterId];
    const prv = prevMap.byId[cfg.meterId];
    const curVal = cur?.kwh ?? null;
    const prvVal = prv?.kwh ?? null;
    const usageVal = (curVal !== null && prvVal !== null) ? Math.round((curVal - prvVal) * 100) / 100 : null;
    const note = cur?.note || (curVal === null ? 'ยังไม่จดค่า' : prvVal === null ? 'ไม่มีค่าสัปดาห์ก่อน' : (usageVal < 0 ? 'ตรวจสอบเลขมิเตอร์' : ''));

    const row = ws.addRow([cfg.no, cfg.label, prvVal, curVal, null, note]);
    row.height = 24;
    const r = row.number;
    if (curVal !== null && prvVal !== null) {
      ws.getCell(r, 5).value = { formula: `D${r}-C${r}`, result: usageVal };
    }
    styleCell(ws.getCell(r, 1), { align: 'center' });
    styleCell(ws.getCell(r, 2), { align: 'left' });
    styleCell(ws.getCell(r, 3), { align: 'right', numFmt: '#,##0.00' });
    styleCell(ws.getCell(r, 4), { align: 'right', numFmt: '#,##0.00' });
    styleCell(ws.getCell(r, 5), {
      font: { name: FONT_NAME, size: 14, bold: true },
      fill: usageVal !== null ? FILL_USAGE : null,
      align: 'right',
      numFmt: '#,##0.00',
    });
    styleCell(ws.getCell(r, 6), { font: { name: FONT_NAME, size: 13, color: { argb: 'FF475569' } }, align: 'left' });
  }

  const lastDataRow = ws.rowCount;
  const rSum = ws.addRow(['', 'รวม', null, null, null, '']);
  rSum.height = 26;
  const sr = rSum.number;
  ws.getCell(sr, 5).value = { formula: `SUM(E${firstDataRow}:E${lastDataRow})` };
  for (let col = 1; col <= 6; col++) {
    styleCell(ws.getCell(sr, col), {
      font: { name: FONT_NAME, size: 15, bold: true },
      fill: FILL_SUM,
      align: col === 2 ? 'center' : col >= 3 && col <= 5 ? 'right' : 'center',
      numFmt: col === 5 ? '#,##0.00' : null,
    });
  }
}

function buildFloorSheet(wb, sheetName, title, col1Header, rowsConfig, currMap, prevMap, currLabel, prevLabel) {
  const ws = wb.addWorksheet(sheetName);
  setupPortraitA4(ws);
  ws.columns = [
    { width: 34 },
    { width: 17 },
    { width: 17 },
    { width: 16 },
    { width: 20 },
  ];

  const r1 = ws.addRow([title]);
  ws.mergeCells(r1.number, 1, r1.number, 5);
  styleCell(r1.getCell(1), { font: { name: FONT_NAME, size: 17, bold: true, color: { argb: 'FFFFFFFF' } }, fill: FILL_TITLE });
  r1.height = 30;

  const r2 = ws.addRow([col1Header, `สัปดาห์ก่อนหน้า\n(${prevLabel})`, `สัปดาห์ปัจจุบัน\n(${currLabel})`, 'หน่วยที่ใช้\n(kWh)', 'หมายเหตุ']);
  r2.height = 34;
  r2.eachCell((c) => styleCell(c, { font: { name: FONT_NAME, size: 13, bold: true }, fill: FILL_HDR }));

  const subStartRow = ws.rowCount + 2; // skip row 1 (main MDB) in bottom sum just like template
  for (const cfg of rowsConfig) {
    const cur = currMap.byId[cfg.meterId];
    const prv = prevMap.byId[cfg.meterId];
    const curVal = cur?.kwh ?? null;
    const prvVal = prv?.kwh ?? null;
    const usageVal = (curVal !== null && prvVal !== null) ? Math.round((curVal - prvVal) * 100) / 100 : null;
    const note = cur?.note || '';

    const row = ws.addRow([cfg.label, prvVal, curVal, null, note]);
    row.height = 24;
    const r = row.number;
    if (curVal !== null && prvVal !== null) {
      ws.getCell(r, 4).value = { formula: `C${r}-B${r}`, result: usageVal };
    }
    styleCell(ws.getCell(r, 1), { font: { name: FONT_NAME, size: 14, bold: !!cfg.isMain }, fill: cfg.isMain ? FILL_GROUP : null, align: 'left' });
    styleCell(ws.getCell(r, 2), { align: 'right', numFmt: '#,##0.00' });
    styleCell(ws.getCell(r, 3), { align: 'right', numFmt: '#,##0.00' });
    styleCell(ws.getCell(r, 4), {
      font: { name: FONT_NAME, size: 14, bold: true },
      fill: usageVal !== null ? FILL_USAGE : null,
      align: 'right',
      numFmt: '#,##0.00',
    });
    styleCell(ws.getCell(r, 5), { font: { name: FONT_NAME, size: 13, color: { argb: 'FF475569' } }, align: 'left' });
  }

  const lastRow = ws.rowCount;
  const rSum = ws.addRow(['รวม (มิเตอร์ย่อย)', null, null, null, '']);
  rSum.height = 26;
  const sr = rSum.number;
  if (lastRow >= subStartRow) {
    ws.getCell(sr, 4).value = { formula: `SUM(D${subStartRow}:D${lastRow})` };
  }
  for (let col = 1; col <= 5; col++) {
    styleCell(ws.getCell(sr, col), {
      font: { name: FONT_NAME, size: 15, bold: true },
      fill: FILL_SUM,
      align: col === 1 ? 'center' : col === 4 ? 'right' : 'center',
      numFmt: col === 4 ? '#,##0.00' : null,
    });
  }
}

function buildShopsSheet(wb, currMap, prevMap, currLabel, prevLabel, beYear) {
  const ws = wb.addWorksheet('ร้านค้า');
  setupPortraitA4(ws);
  ws.columns = [
    { width: 8 },
    { width: 24 },
    { width: 18 },
    { width: 16 },
    { width: 16 },
    { width: 15 },
    { width: 18 },
  ];

  const r1 = ws.addRow([`สรุปการใช้กระแสไฟฟ้าร้านค้า ปี ${beYear}`]);
  ws.mergeCells(r1.number, 1, r1.number, 7);
  styleCell(r1.getCell(1), { font: { name: FONT_NAME, size: 17, bold: true, color: { argb: 'FFFFFFFF' } }, fill: FILL_TITLE });
  r1.height = 30;

  const r2 = ws.addRow(['ลำดับ', 'ร้านค้า', 'เลขมิเตอร์', `สัปดาห์ก่อนหน้า\n(${prevLabel})`, `สัปดาห์ปัจจุบัน\n(${currLabel})`, 'หน่วยที่ใช้\n(kWh)', 'หมายเหตุ']);
  r2.height = 34;
  r2.eachCell((c) => styleCell(c, { font: { name: FONT_NAME, size: 13, bold: true }, fill: FILL_HDR }));

  const groupSumRefs = [];
  for (const grp of SHEET_SHOPS) {
    const gRow = ws.addRow([grp.group]);
    ws.mergeCells(gRow.number, 1, gRow.number, 7);
    styleCell(gRow.getCell(1), { font: { name: FONT_NAME, size: 14, bold: true }, fill: FILL_GROUP, align: 'left' });
    for (let col = 2; col <= 7; col++) ws.getCell(gRow.number, col).border = BORDER;
    gRow.height = 24;

    const startR = ws.rowCount + 1;
    for (const it of grp.items) {
      const cur = currMap.byId[it.meterId];
      const prv = prevMap.byId[it.meterId];
      const curVal = cur?.kwh ?? null;
      const prvVal = prv?.kwh ?? null;
      const usageVal = (curVal !== null && prvVal !== null) ? Math.round((curVal - prvVal) * 100) / 100 : null;

      const row = ws.addRow([it.no, it.label, it.serial, prvVal, curVal, null, cur?.note || '']);
      row.height = 24;
      const r = row.number;
      if (curVal !== null && prvVal !== null) {
        ws.getCell(r, 6).value = { formula: `E${r}-D${r}`, result: usageVal };
      }
      styleCell(ws.getCell(r, 1), { align: 'center' });
      styleCell(ws.getCell(r, 2), { align: 'left' });
      styleCell(ws.getCell(r, 3), { align: 'center' });
      styleCell(ws.getCell(r, 4), { align: 'right', numFmt: '#,##0.00' });
      styleCell(ws.getCell(r, 5), { align: 'right', numFmt: '#,##0.00' });
      styleCell(ws.getCell(r, 6), {
        font: { name: FONT_NAME, size: 14, bold: true },
        fill: usageVal !== null ? FILL_USAGE : null,
        align: 'right',
        numFmt: '#,##0.00',
      });
      styleCell(ws.getCell(r, 7), { font: { name: FONT_NAME, size: 13, color: { argb: 'FF475569' } }, align: 'left' });
    }
    const endR = ws.rowCount;
    const sRow = ws.addRow(['รวม', '', '', null, null, null, '']);
    ws.mergeCells(sRow.number, 1, sRow.number, 3);
    sRow.height = 24;
    ws.getCell(sRow.number, 6).value = { formula: `SUM(F${startR}:F${endR})` };
    groupSumRefs.push(`F${sRow.number}`);
    for (let col = 1; col <= 7; col++) {
      styleCell(ws.getCell(sRow.number, col), {
        font: { name: FONT_NAME, size: 14, bold: true },
        fill: FILL_HDR,
        align: col === 6 ? 'right' : 'center',
        numFmt: col === 6 ? '#,##0.00' : null,
      });
    }
  }

  const grandRow = ws.addRow(['ยอดรวมทั้งหมด', '', '', null, null, null, '']);
  ws.mergeCells(grandRow.number, 1, grandRow.number, 3);
  grandRow.height = 28;
  ws.getCell(grandRow.number, 6).value = { formula: groupSumRefs.join('+') };
  for (let col = 1; col <= 7; col++) {
    styleCell(ws.getCell(grandRow.number, col), {
      font: { name: FONT_NAME, size: 15, bold: true },
      fill: FILL_SUM,
      align: col === 6 ? 'right' : 'center',
      numFmt: col === 6 ? '#,##0.00' : null,
    });
  }
}

async function generateBuildingMeterUsageWorkbook({ currentWeek, prevWeek, currentCsvOrRows, prevCsvOrRows }) {
  const currMap = parseWeekMap(currentCsvOrRows);
  const prevMap = parseWeekMap(prevCsvOrRows);

  const currLabel = currMap.dateLabel ? `${currentWeek} · ${currMap.dateLabel}` : (currentWeek || 'สัปดาห์ปัจจุบัน');
  const prevLabel = prevMap.dateLabel ? `${prevWeek || ''} · ${prevMap.dateLabel}` : (prevWeek || 'สัปดาห์ก่อนหน้า');
  const adYear = parseInt(String(currentWeek || '').slice(0, 4), 10) || new Date().getFullYear();
  const beYear = adYear + 543;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Veri / SNAP Energy Dashboard';
  wb.created = new Date();

  buildNumberedSheet(wb, 'ชธธ.', `ตารางการใช้ไฟฟ้า (${currentWeek})`, SHEET_CHTT, currMap, prevMap, currLabel, prevLabel);
  buildFloorSheet(wb, 'ท.0019', `ตารางการใช้ไฟฟ้าอาคาร ท.0019 ธุรกิจบำรุงรักษา (${currentWeek})`, 'ชั้น / มิเตอร์', SHEET_T0019, currMap, prevMap, currLabel, prevLabel);
  buildFloorSheet(wb, 'ท.0020', `ตารางการใช้ไฟฟ้าอาคาร ท.0020 ศูนย์รับรองสมรรถนะงานเดินเครื่องและบำรุงรักษา (${currentWeek})`, 'อาคาร / ชั้น', SHEET_T0020, currMap, prevMap, currLabel, prevLabel);
  buildNumberedSheet(wb, 'ขนส่ง', `ตารางการใช้ไฟฟ้า กลุ่มอาคารขนส่งและอื่นๆ (${currentWeek})`, SHEET_TRANSPORT, currMap, prevMap, currLabel, prevLabel);
  buildShopsSheet(wb, currMap, prevMap, currLabel, prevLabel, beYear);

  return wb.xlsx.writeBuffer();
}

// ── Monthly Multi-Week Usage Workbook (matches original ตารางการใช้ไฟฟ้า.xlsx 100%) ──
const TH_MONTHS_FULL = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

function colLetter(n) {
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildMonthlyNumberedSheet(wb, sheetName, title, rowsConfig, weekCols) {
  const ws = wb.addWorksheet(sheetName);
  setupPortraitA4(ws);
  const nWeeks = weekCols.length;
  const totalCols = 2 + nWeeks + 2; // ลำดับ, อาคาร, W1..Wn, รวม, หมายเหตุ
  ws.columns = [
    { width: 8 },
    { width: 44 },
    ...Array.from({ length: nWeeks }, () => ({ width: 13 })),
    { width: 14 },
    { width: 18 },
  ];

  const r1 = ws.addRow([title]);
  ws.mergeCells(r1.number, 1, r1.number, totalCols);
  styleCell(r1.getCell(1), { font: { name: FONT_NAME, size: 17, bold: true, color: { argb: 'FFFFFFFF' } }, fill: FILL_TITLE });
  r1.height = 30;

  const r2Vals = ['ลำดับ', 'อาคาร', 'วันที่จดเลขมิเตอร์', ...Array.from({ length: Math.max(0, nWeeks - 1) }, () => ''), 'รวม', 'หมายเหตุ'];
  const r2 = ws.addRow(r2Vals);
  r2.height = 24;
  if (nWeeks > 1) ws.mergeCells(r2.number, 3, r2.number, 2 + nWeeks);

  const r3Vals = ['', '', ...weekCols.map((wc) => wc.headerLabel), '', ''];
  const r3 = ws.addRow(r3Vals);
  r3.height = 28;
  ws.mergeCells(r2.number, 1, r3.number, 1);
  ws.mergeCells(r2.number, 2, r3.number, 2);
  ws.mergeCells(r2.number, 3 + nWeeks, r3.number, 3 + nWeeks);
  ws.mergeCells(r2.number, 4 + nWeeks, r3.number, 4 + nWeeks);

  for (let col = 1; col <= totalCols; col++) {
    styleCell(ws.getCell(r2.number, col), { font: { name: FONT_NAME, size: 13, bold: true }, fill: FILL_HDR });
    styleCell(ws.getCell(r3.number, col), { font: { name: FONT_NAME, size: 12.5, bold: true }, fill: FILL_HDR });
  }

  const firstDataRow = ws.rowCount + 1;
  const sumColIdx = 3 + nWeeks;
  const noteColIdx = 4 + nWeeks;
  const firstWCol = colLetter(3);
  const lastWCol = colLetter(2 + nWeeks);

  for (const cfg of rowsConfig) {
    const usages = weekCols.map((wc) => {
      const c = wc.currMap.byId[cfg.meterId]?.kwh ?? null;
      const p = wc.prevMap.byId[cfg.meterId]?.kwh ?? null;
      return (c !== null && p !== null) ? Math.round((c - p) * 100) / 100 : null;
    });
    const lastNote = [...weekCols].reverse().map((wc) => wc.currMap.byId[cfg.meterId]?.note).find(Boolean) || '';
    const sumNum = usages.reduce((a, b) => (typeof b === 'number' ? a + b : a), 0);
    const hasAny = usages.some((v) => typeof v === 'number');

    const row = ws.addRow([cfg.no, cfg.label, ...usages, null, lastNote]);
    row.height = 23;
    const r = row.number;
    if (hasAny && nWeeks > 0) {
      ws.getCell(r, sumColIdx).value = { formula: `SUM(${firstWCol}${r}:${lastWCol}${r})`, result: Math.round(sumNum * 100) / 100 };
    }
    styleCell(ws.getCell(r, 1), { align: 'center' });
    styleCell(ws.getCell(r, 2), { align: 'left' });
    for (let i = 0; i < nWeeks; i++) {
      styleCell(ws.getCell(r, 3 + i), { align: 'right', numFmt: '#,##0.00' });
    }
    styleCell(ws.getCell(r, sumColIdx), {
      font: { name: FONT_NAME, size: 14, bold: true },
      fill: hasAny ? FILL_USAGE : null,
      align: 'right',
      numFmt: '#,##0.00',
    });
    styleCell(ws.getCell(r, noteColIdx), { font: { name: FONT_NAME, size: 13, color: { argb: 'FF475569' } }, align: 'left' });
  }

  const lastDataRow = ws.rowCount;
  const rSum = ws.addRow(['', 'รวม', ...Array.from({ length: nWeeks + 2 }, () => null)]);
  rSum.height = 26;
  const sr = rSum.number;
  for (let i = 0; i <= nWeeks; i++) {
    const cIdx = 3 + i;
    const cl = colLetter(cIdx);
    ws.getCell(sr, cIdx).value = { formula: `SUM(${cl}${firstDataRow}:${cl}${lastDataRow})` };
  }
  for (let col = 1; col <= totalCols; col++) {
    styleCell(ws.getCell(sr, col), {
      font: { name: FONT_NAME, size: 14, bold: true },
      fill: FILL_SUM,
      align: col === 2 ? 'center' : (col >= 3 && col <= sumColIdx) ? 'right' : 'center',
      numFmt: (col >= 3 && col <= sumColIdx) ? '#,##0.00' : null,
    });
  }
}

function buildMonthlyFloorSheet(wb, sheetName, title, col1Header, rowsConfig, weekCols) {
  const ws = wb.addWorksheet(sheetName);
  setupPortraitA4(ws);
  const nWeeks = weekCols.length;
  const totalCols = 1 + nWeeks + 2; // ชั้น, W1..Wn, รวม, หมายเหตุ
  ws.columns = [
    { width: 32 },
    ...Array.from({ length: nWeeks }, () => ({ width: 13 })),
    { width: 14 },
    { width: 18 },
  ];

  const r1 = ws.addRow([title]);
  ws.mergeCells(r1.number, 1, r1.number, totalCols);
  styleCell(r1.getCell(1), { font: { name: FONT_NAME, size: 17, bold: true, color: { argb: 'FFFFFFFF' } }, fill: FILL_TITLE });
  r1.height = 30;

  const r2 = ws.addRow([col1Header, 'วันที่จดเลขมิเตอร์', ...Array.from({ length: Math.max(0, nWeeks - 1) }, () => ''), 'รวม', 'หมายเหตุ']);
  r2.height = 24;
  if (nWeeks > 1) ws.mergeCells(r2.number, 2, r2.number, 1 + nWeeks);

  const r3 = ws.addRow(['', ...weekCols.map((wc) => wc.headerLabel), '', '']);
  r3.height = 28;
  ws.mergeCells(r2.number, 1, r3.number, 1);
  ws.mergeCells(r2.number, 2 + nWeeks, r3.number, 2 + nWeeks);
  ws.mergeCells(r2.number, 3 + nWeeks, r3.number, 3 + nWeeks);

  for (let col = 1; col <= totalCols; col++) {
    styleCell(ws.getCell(r2.number, col), { font: { name: FONT_NAME, size: 13, bold: true }, fill: FILL_HDR });
    styleCell(ws.getCell(r3.number, col), { font: { name: FONT_NAME, size: 12.5, bold: true }, fill: FILL_HDR });
  }

  const subStartRow = ws.rowCount + 2;
  const sumColIdx = 2 + nWeeks;
  const noteColIdx = 3 + nWeeks;
  const firstWCol = colLetter(2);
  const lastWCol = colLetter(1 + nWeeks);

  for (const cfg of rowsConfig) {
    const usages = weekCols.map((wc) => {
      const c = wc.currMap.byId[cfg.meterId]?.kwh ?? null;
      const p = wc.prevMap.byId[cfg.meterId]?.kwh ?? null;
      return (c !== null && p !== null) ? Math.round((c - p) * 100) / 100 : null;
    });
    const lastNote = [...weekCols].reverse().map((wc) => wc.currMap.byId[cfg.meterId]?.note).find(Boolean) || '';
    const sumNum = usages.reduce((a, b) => (typeof b === 'number' ? a + b : a), 0);
    const hasAny = usages.some((v) => typeof v === 'number');

    const row = ws.addRow([cfg.label, ...usages, null, lastNote]);
    row.height = 23;
    const r = row.number;
    if (hasAny && nWeeks > 0) {
      ws.getCell(r, sumColIdx).value = { formula: `SUM(${firstWCol}${r}:${lastWCol}${r})`, result: Math.round(sumNum * 100) / 100 };
    }
    styleCell(ws.getCell(r, 1), { font: { name: FONT_NAME, size: 14, bold: !!cfg.isMain }, fill: cfg.isMain ? FILL_GROUP : null, align: 'left' });
    for (let i = 0; i < nWeeks; i++) {
      styleCell(ws.getCell(r, 2 + i), { align: 'right', numFmt: '#,##0.00' });
    }
    styleCell(ws.getCell(r, sumColIdx), {
      font: { name: FONT_NAME, size: 14, bold: true },
      fill: hasAny ? FILL_USAGE : null,
      align: 'right',
      numFmt: '#,##0.00',
    });
    styleCell(ws.getCell(r, noteColIdx), { font: { name: FONT_NAME, size: 13, color: { argb: 'FF475569' } }, align: 'left' });
  }

  const lastDataRow = ws.rowCount;
  const rSum = ws.addRow(['รวม', ...Array.from({ length: nWeeks + 2 }, () => null)]);
  rSum.height = 26;
  const sr = rSum.number;
  if (lastDataRow >= subStartRow) {
    for (let i = 0; i <= nWeeks; i++) {
      const cIdx = 2 + i;
      const cl = colLetter(cIdx);
      ws.getCell(sr, cIdx).value = { formula: `SUM(${cl}${subStartRow}:${cl}${lastDataRow})` };
    }
  }
  for (let col = 1; col <= totalCols; col++) {
    styleCell(ws.getCell(sr, col), {
      font: { name: FONT_NAME, size: 14, bold: true },
      fill: FILL_SUM,
      align: col === 1 ? 'center' : (col >= 2 && col <= sumColIdx) ? 'right' : 'center',
      numFmt: (col >= 2 && col <= sumColIdx) ? '#,##0.00' : null,
    });
  }
}

function buildMonthlyShopsSheet(wb, title, weekCols) {
  const ws = wb.addWorksheet('ร้านค้า');
  setupPortraitA4(ws);
  const nWeeks = weekCols.length;
  const totalCols = 3 + nWeeks + 2; // ลำดับ, ร้านค้า, เลขมิเตอร์, W1..Wn, รวม, หมายเหตุ
  ws.columns = [
    { width: 7 },
    { width: 22 },
    { width: 17 },
    ...Array.from({ length: nWeeks }, () => ({ width: 12 })),
    { width: 13 },
    { width: 16 },
  ];

  const r1 = ws.addRow([title]);
  ws.mergeCells(r1.number, 1, r1.number, totalCols);
  styleCell(r1.getCell(1), { font: { name: FONT_NAME, size: 17, bold: true, color: { argb: 'FFFFFFFF' } }, fill: FILL_TITLE });
  r1.height = 30;

  const r2 = ws.addRow(['ลำดับ', 'ร้านค้า', 'เลขมิเตอร์', 'วันที่จดเลขมิเตอร์', ...Array.from({ length: Math.max(0, nWeeks - 1) }, () => ''), 'รวม', 'หมายเหตุ']);
  r2.height = 24;
  if (nWeeks > 1) ws.mergeCells(r2.number, 4, r2.number, 3 + nWeeks);

  const r3 = ws.addRow(['', '', '', ...weekCols.map((wc) => wc.headerLabel), '', '']);
  r3.height = 28;
  ws.mergeCells(r2.number, 1, r3.number, 1);
  ws.mergeCells(r2.number, 2, r3.number, 2);
  ws.mergeCells(r2.number, 3, r3.number, 3);
  ws.mergeCells(r2.number, 4 + nWeeks, r3.number, 4 + nWeeks);
  ws.mergeCells(r2.number, 5 + nWeeks, r3.number, 5 + nWeeks);

  for (let col = 1; col <= totalCols; col++) {
    styleCell(ws.getCell(r2.number, col), { font: { name: FONT_NAME, size: 13, bold: true }, fill: FILL_HDR });
    styleCell(ws.getCell(r3.number, col), { font: { name: FONT_NAME, size: 12.5, bold: true }, fill: FILL_HDR });
  }

  const sumColIdx = 4 + nWeeks;
  const noteColIdx = 5 + nWeeks;
  const firstWCol = colLetter(4);
  const lastWCol = colLetter(3 + nWeeks);
  const groupSumRows = [];

  for (const grp of SHEET_SHOPS) {
    const gRow = ws.addRow([grp.group]);
    ws.mergeCells(gRow.number, 1, gRow.number, totalCols);
    styleCell(gRow.getCell(1), { font: { name: FONT_NAME, size: 14, bold: true }, fill: FILL_GROUP, align: 'left' });
    for (let col = 2; col <= totalCols; col++) ws.getCell(gRow.number, col).border = BORDER;
    gRow.height = 24;

    const startR = ws.rowCount + 1;
    for (const it of grp.items) {
      const usages = weekCols.map((wc) => {
        const c = wc.currMap.byId[it.meterId]?.kwh ?? null;
        const p = wc.prevMap.byId[it.meterId]?.kwh ?? null;
        return (c !== null && p !== null) ? Math.round((c - p) * 100) / 100 : null;
      });
      const lastNote = [...weekCols].reverse().map((wc) => wc.currMap.byId[it.meterId]?.note).find(Boolean) || '';
      const sumNum = usages.reduce((a, b) => (typeof b === 'number' ? a + b : a), 0);
      const hasAny = usages.some((v) => typeof v === 'number');

      const row = ws.addRow([it.no, it.label, it.serial, ...usages, null, lastNote]);
      row.height = 23;
      const r = row.number;
      if (hasAny && nWeeks > 0) {
        ws.getCell(r, sumColIdx).value = { formula: `SUM(${firstWCol}${r}:${lastWCol}${r})`, result: Math.round(sumNum * 100) / 100 };
      }
      styleCell(ws.getCell(r, 1), { align: 'center' });
      styleCell(ws.getCell(r, 2), { align: 'left' });
      styleCell(ws.getCell(r, 3), { align: 'center' });
      for (let i = 0; i < nWeeks; i++) {
        styleCell(ws.getCell(r, 4 + i), { align: 'right', numFmt: '#,##0.00' });
      }
      styleCell(ws.getCell(r, sumColIdx), {
        font: { name: FONT_NAME, size: 14, bold: true },
        fill: hasAny ? FILL_USAGE : null,
        align: 'right',
        numFmt: '#,##0.00',
      });
      styleCell(ws.getCell(r, noteColIdx), { font: { name: FONT_NAME, size: 13, color: { argb: 'FF475569' } }, align: 'left' });
    }
    const endR = ws.rowCount;
    const sRow = ws.addRow(['รวม', '', '', ...Array.from({ length: nWeeks + 2 }, () => null)]);
    ws.mergeCells(sRow.number, 1, sRow.number, 3);
    sRow.height = 24;
    for (let i = 0; i <= nWeeks; i++) {
      const cIdx = 4 + i;
      const cl = colLetter(cIdx);
      ws.getCell(sRow.number, cIdx).value = { formula: `SUM(${cl}${startR}:${cl}${endR})` };
    }
    groupSumRows.push(sRow.number);
    for (let col = 1; col <= totalCols; col++) {
      styleCell(ws.getCell(sRow.number, col), {
        font: { name: FONT_NAME, size: 14, bold: true },
        fill: FILL_HDR,
        align: (col >= 4 && col <= sumColIdx) ? 'right' : 'center',
        numFmt: (col >= 4 && col <= sumColIdx) ? '#,##0.00' : null,
      });
    }
  }

  const grandRow = ws.addRow(['ยอดรวม', '', '', ...Array.from({ length: nWeeks + 2 }, () => null)]);
  ws.mergeCells(grandRow.number, 1, grandRow.number, 3);
  grandRow.height = 28;
  for (let i = 0; i <= nWeeks; i++) {
    const cIdx = 4 + i;
    const cl = colLetter(cIdx);
    ws.getCell(grandRow.number, cIdx).value = { formula: groupSumRows.map((rn) => `${cl}${rn}`).join('+') };
  }
  for (let col = 1; col <= totalCols; col++) {
    styleCell(ws.getCell(grandRow.number, col), {
      font: { name: FONT_NAME, size: 15, bold: true },
      fill: FILL_SUM,
      align: (col >= 4 && col <= sumColIdx) ? 'right' : 'center',
      numFmt: (col >= 4 && col <= sumColIdx) ? '#,##0.00' : null,
    });
  }
}

/**
 * Generate Monthly 5-sheet Excel matching Maintenance Ready/ตารางการใช้ไฟฟ้า.xlsx
 * @param {object} params
 * @param {string} params.yearMonth - "YYYY-MM"
 * @param {Array<{week: string, csvOrRows: string|Array}>} params.monthWeeks - ordered oldest -> newest
 * @param {{week: string, csvOrRows: string|Array}|null} params.baselineWeek - week right before monthWeeks[0]
 */
async function generateMonthlyBuildingMeterUsageWorkbook({ yearMonth, monthWeeks = [], baselineWeek = null }) {
  const [yStr, mStr] = String(yearMonth || '').split('-');
  const adYear = parseInt(yStr, 10) || new Date().getFullYear();
  const mIdx = (parseInt(mStr, 10) || 1) - 1;
  const beYear = adYear + 543;
  const monthLabel = `${TH_MONTHS_FULL[mIdx] || mStr} ${beYear}`;

  const parsedBaseline = baselineWeek ? parseWeekMap(baselineWeek.csvOrRows) : { byId: {}, dateLabel: '' };
  const parsedMonths = monthWeeks.map((w) => ({ week: w.week, map: parseWeekMap(w.csvOrRows) }));

  const weekCols = parsedMonths.map((item, idx) => {
    const prevMap = idx === 0 ? parsedBaseline : parsedMonths[idx - 1].map;
    const shortDate = item.map.dateLabel
      ? item.map.dateLabel.replace(/(\d{4})$/, (y) => y.slice(-2))
      : item.week;
    return {
      week: item.week,
      headerLabel: `${shortDate}\n(${item.week})`,
      currMap: item.map,
      prevMap,
    };
  });

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Veri / SNAP Energy Dashboard';
  wb.created = new Date();

  buildMonthlyNumberedSheet(wb, 'ชธธ.', `ตารางการใช้ไฟฟ้า ประจำเดือน ${monthLabel}`, SHEET_CHTT, weekCols);
  buildMonthlyFloorSheet(wb, 'ท.0019', `ตารางการใช้ไฟฟ้าอาคาร ท.0019 ธุรกิจบำรุงรักษา — ${monthLabel}`, 'ชั้น', SHEET_T0019, weekCols);
  buildMonthlyFloorSheet(wb, 'ท.0020', `ตารางการใช้ไฟฟ้าอาคาร ท.0020 ศูนย์รับรองสมรรถนะฯ — ${monthLabel}`, 'อาคาร', SHEET_T0020, weekCols);
  buildMonthlyNumberedSheet(wb, 'ขนส่ง', `ตารางการใช้ไฟฟ้า กลุ่มอาคารขนส่งและอื่นๆ — ${monthLabel}`, SHEET_TRANSPORT, weekCols);
  buildMonthlyShopsSheet(wb, `สรุปการใช้กระแสไฟฟ้าร้านค้า ประจำเดือน ${monthLabel}`, weekCols);

  return wb.xlsx.writeBuffer();
}

module.exports = { generateBuildingMeterUsageWorkbook, generateMonthlyBuildingMeterUsageWorkbook };
