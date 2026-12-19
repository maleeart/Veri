import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import {
  loadJsonFile,
  listInspectionDates,
  loadInspectionByPath,
  loadInspectionByFilename,
} from '../../../src/lib/githubStorage';
import {
  createDefaultAnnualPmPlan,
  evaluateAnnualPmPlan,
  extractMdbBuildingsFromElecReports,
  PM_PLAN_MONTHS_TH,
  PM_SYSTEMS_META,
} from '../../../src/lib/pmMasterPlan';
import { getBuildingName } from '../../lib/buildings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FONT_NAME = 'TH Sarabun New';
const THIN = { style: 'thin', color: { argb: 'FF334155' } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

const FILL_HEADER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
const FILL_SUBHDR = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
const FILL_PLAN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
const FILL_DONE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
const FILL_OVERDUE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
const FILL_DUE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };

function setupLandscapeA4(ws) {
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
  };
  ws.headerFooter = { oddFooter: '&Cหน้า &P / &N' };
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawYear = parseInt(searchParams.get('year') || '', 10);
    const year = !isNaN(rawYear) && rawYear >= 2020 && rawYear <= 2100 ? rawYear : new Date().getFullYear();
    const beYear = year + 543;

    const [savedPlan, inspections] = await Promise.all([
      loadJsonFile(`data/pm-plans/pm-plan-${year}.json`).catch(() => null),
      listInspectionDates().catch(() => []),
    ]);

    const elecFiles = (inspections || []).filter(
      (d) => d.type === 'elec' && String(d.date || '').startsWith(String(year))
    );
    const loadedElec = await Promise.all(
      elecFiles.map((f) =>
        (f._path ? loadInspectionByPath(f._path) : loadInspectionByFilename(f.filename)).catch(() => null)
      )
    );
    const mdbInspectedMap = extractMdbBuildingsFromElecReports(loadedElec.filter(Boolean));

    const plan = savedPlan && savedPlan.systems ? savedPlan : createDefaultAnnualPmPlan(year);
    const evalData = evaluateAnnualPmPlan(plan, inspections, null, mdbInspectedMap);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Veri PM Master Plan';
    wb.created = new Date();

    // ── Sheet 1: สรุปภาพรวม PM Compliance ประจำปี ──
    const wsSum = wb.addWorksheet(`สรุปแผน PM ${beYear}`);
    setupLandscapeA4(wsSum);
    wsSum.columns = [
      { width: 6 },
      { width: 28 },
      { width: 24 },
      { width: 14 },
      { width: 14 },
      { width: 14 },
      { width: 14 },
      { width: 16 },
    ];

    const tRow = wsSum.addRow([`สรุปแผนงานบำรุงรักษาเชิงป้องกัน (Preventive Maintenance) ประจำปี พ.ศ. ${beYear} — กฟผ.สำนักงานไทรน้อย`]);
    wsSum.mergeCells(tRow.number, 1, tRow.number, 8);
    tRow.getCell(1).font = { name: FONT_NAME, size: 18, bold: true, color: { argb: 'FF0F172A' } };
    tRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    tRow.height = 32;

    wsSum.addRow([]).height = 8;

    const hRow = wsSum.addRow(['ลำดับ', 'ระบบงาน PM', 'ความถี่ตามแผน', 'แผนทั้งปี', 'แผนถึงปัจจุบัน', 'ทำจริง (Actual)', 'ค้าง/เกินแผน', '% Compliance']);
    hRow.height = 28;
    hRow.eachCell((c) => {
      c.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = FILL_HEADER;
      c.border = BORDER;
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });

    PM_SYSTEMS_META.forEach((meta, idx) => {
      const st = evalData.systems[meta.key]?.stats || {};
      const r = wsSum.addRow([
        idx + 1,
        meta.label,
        meta.cycleLabel,
        st.plannedYear || 0,
        st.plannedYtd || 0,
        st.doneYtd || 0,
        st.overdue || 0,
        `${st.complianceYtd ?? 0}%`,
      ]);
      r.height = 24;
      r.eachCell((c, col) => {
        c.font = { name: FONT_NAME, size: 14, bold: col === 2 || col === 8 };
        c.border = BORDER;
        c.alignment = { horizontal: col === 2 || col === 3 ? 'left' : 'center', vertical: 'middle' };
        if (col === 7 && (st.overdue || 0) > 0) c.fill = FILL_OVERDUE;
        if (col === 8) c.fill = (st.complianceYtd ?? 0) >= 85 ? FILL_DONE : (st.complianceYtd ?? 0) >= 60 ? FILL_DUE : FILL_OVERDUE;
      });
    });

    const totRow = wsSum.addRow([
      '',
      'รวมทั้งหมด',
      '',
      evalData.summary.totalPlannedYear,
      evalData.summary.totalPlannedYtd,
      evalData.summary.totalDoneYtd,
      evalData.summary.totalOverdue,
      `${evalData.summary.complianceYtd}%`,
    ]);
    totRow.height = 26;
    totRow.eachCell((c, col) => {
      c.font = { name: FONT_NAME, size: 15, bold: true };
      c.fill = FILL_SUBHDR;
      c.border = BORDER;
      c.alignment = { horizontal: col === 2 ? 'left' : 'center', vertical: 'middle' };
    });

    // ── Sheets 2..6: ตาราง Plan vs Actual 12 เดือนแยกตามระบบ ──
    for (const meta of PM_SYSTEMS_META) {
      const sysEval = evalData.systems[meta.key];
      if (!sysEval) continue;
      const safeName = meta.shortLabel.replace(/[/\\?*[\]:]/g, '-').slice(0, 31);
      const ws = wb.addWorksheet(safeName);
      setupLandscapeA4(ws);

      ws.columns = [
        { width: 12 }, // อาคาร
        { width: 22 }, // ชื่ออาคาร / ชั้น
        { width: 9 },  // Plan / Actual
        ...Array.from({ length: 12 }, () => ({ width: 9 })),
        { width: 20 }, // หมายเหตุ
      ];

      const titleR = ws.addRow([`แผนงาน PM: ${meta.label} (${meta.cycleLabel}) ประจำปี พ.ศ. ${beYear}`]);
      ws.mergeCells(titleR.number, 1, titleR.number, 16);
      titleR.getCell(1).font = { name: FONT_NAME, size: 17, bold: true };
      titleR.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
      titleR.height = 30;

      const hdrR = ws.addRow(['อาคาร', 'รายละเอียด / ชั้น', 'แผน/จริง', ...PM_PLAN_MONTHS_TH, 'หมายเหตุ']);
      hdrR.height = 26;
      hdrR.eachCell((c) => {
        c.font = { name: FONT_NAME, size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
        c.fill = FILL_HEADER;
        c.border = BORDER;
        c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      });

      for (const row of sysEval.rows) {
        const bldName = getBuildingName(row.building) || '';
        const detail = [bldName, row.floors].filter(Boolean).join(' · ');

        const planVals = [];
        const actualVals = [];
        for (let m = 1; m <= 12; m++) {
          const cell = row.cells[m] || {};
          planVals.push(cell.planText || '');
          actualVals.push(cell.actualText || '');
        }

        const rPlan = ws.addRow([row.building, detail, 'Plan', ...planVals, row.note || '']);
        const rAct = ws.addRow(['', '', 'Actual', ...actualVals, '']);
        rPlan.height = 22;
        rAct.height = 22;

        ws.mergeCells(rPlan.number, 1, rAct.number, 1);
        ws.mergeCells(rPlan.number, 2, rAct.number, 2);
        ws.mergeCells(rPlan.number, 16, rAct.number, 16);

        [1, 2, 16].forEach((cIdx) => {
          const c = ws.getCell(rPlan.number, cIdx);
          c.font = { name: FONT_NAME, size: 13, bold: cIdx === 1 };
          c.alignment = { horizontal: cIdx === 1 ? 'center' : 'left', vertical: 'middle', wrapText: true };
          c.border = BORDER;
          ws.getCell(rAct.number, cIdx).border = BORDER;
        });

        // Col 3: Plan / Actual label
        rPlan.getCell(3).font = { name: FONT_NAME, size: 13, bold: true };
        rPlan.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
        rPlan.getCell(3).fill = FILL_SUBHDR;
        rPlan.getCell(3).border = BORDER;

        rAct.getCell(3).font = { name: FONT_NAME, size: 13, bold: false };
        rAct.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
        rAct.getCell(3).border = BORDER;

        for (let m = 1; m <= 12; m++) {
          const cellInfo = row.cells[m] || {};
          const cp = rPlan.getCell(m + 3);
          const ca = rAct.getCell(m + 3);
          cp.font = { name: FONT_NAME, size: 13, bold: !!cellInfo.planText };
          cp.alignment = { horizontal: 'center', vertical: 'middle' };
          cp.border = BORDER;
          if (cellInfo.planText) cp.fill = FILL_PLAN;

          ca.font = { name: FONT_NAME, size: 13, bold: !!cellInfo.actualText };
          ca.alignment = { horizontal: 'center', vertical: 'middle' };
          ca.border = BORDER;
          if (cellInfo.status === 'done') ca.fill = FILL_DONE;
          else if (cellInfo.status === 'overdue') ca.fill = FILL_OVERDUE;
          else if (cellInfo.status === 'due') ca.fill = FILL_DUE;
        }
      }
    }

    const buffer = await wb.xlsx.writeBuffer();
    const displayName = `แผนงาน PM ประจำปี พ.ศ. ${beYear} กฟผ.สำนักงานไทรน้อย.xlsx`;
    const asciiName = `PM_Plan_EGAT_Sainoi_${beYear}.xlsx`;

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(displayName)}`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('export-pm-plan error:', err);
    return NextResponse.json({ error: String(err?.message || err) }, { status: 500 });
  }
}
