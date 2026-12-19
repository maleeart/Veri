import { NextResponse } from 'next/server';
import { generateBuildingMeterUsageWorkbook } from '../../../src/lib/buildingMeterUsageExporter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OWNER = process.env.GITHUB_REPO_OWNER || 'maleeart';

async function listAvailableWeeks() {
  const token = process.env.GITHUB_TOKEN;
  const res = await fetch(`https://api.github.com/repos/${OWNER}/Energy-Dashboard/contents/forms?ref=main`, {
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) return [];
  const list = await res.json();
  return (Array.isArray(list) ? list : [])
    .filter((f) => /^\d{4}-W\d{2}\.csv$/.test(f.name))
    .map((f) => f.name.replace(/\.csv$/, ''))
    .sort()
    .reverse();
}

async function fetchWeekCsv(week) {
  if (!week) return '';
  const url = `https://raw.githubusercontent.com/${OWNER}/Energy-Dashboard/main/forms/${encodeURIComponent(week)}.csv`;
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) return '';
  return r.text();
}

function guessPrevWeek(week) {
  const m = /^(\d{4})-W(\d{2})$/.exec(String(week || ''));
  if (!m) return '';
  const y = parseInt(m[1], 10);
  const w = parseInt(m[2], 10);
  if (w > 1) return `${y}-W${String(w - 1).padStart(2, '0')}`;
  return `${y - 1}-W52`;
}

function makeExcelResponse(buffer, week) {
  const fname = `ตารางการใช้ไฟฟ้า_${week}.xlsx`;
  const ascii = `Electricity_Usage_${week}.xlsx`;
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fname)}`,
      'Cache-Control': 'no-store',
    },
  });
}

// GET /api/export-building-meter-usage?week=2026-W51
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const week = searchParams.get('week');
    if (!/^\d{4}-W\d{2}$/.test(week || '')) {
      return NextResponse.json({ error: 'ต้องระบุ week เช่น 2026-W51' }, { status: 400 });
    }

    const weeks = await listAvailableWeeks();
    const idx = weeks.indexOf(week);
    const prevWeek = searchParams.get('prevWeek') || (idx >= 0 && idx + 1 < weeks.length ? weeks[idx + 1] : guessPrevWeek(week));

    const [currCsv, prevCsv] = await Promise.all([fetchWeekCsv(week), fetchWeekCsv(prevWeek)]);
    if (!currCsv) {
      return NextResponse.json({ error: `ไม่พบข้อมูลสัปดาห์ ${week}` }, { status: 404 });
    }

    const buffer = await generateBuildingMeterUsageWorkbook({
      currentWeek: week,
      prevWeek,
      currentCsvOrRows: currCsv,
      prevCsvOrRows: prevCsv,
    });
    return makeExcelResponse(buffer, week);
  } catch (err) {
    console.error('export-building-meter-usage GET error:', err);
    return NextResponse.json({ error: String(err?.message || err) }, { status: 500 });
  }
}

// POST /api/export-building-meter-usage — รับข้อมูลสดจากหน้า meter_form.html (เทียบกับสัปดาห์ก่อนหน้าอัตโนมัติ)
export async function POST(request) {
  try {
    const body = await request.json();
    const week = body?.week || 'current';
    const currentRows = body?.currentRows;
    if (!Array.isArray(currentRows) || currentRows.length === 0) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลมิเตอร์สัปดาห์ปัจจุบัน' }, { status: 400 });
    }

    let prevWeek = body?.prevWeek || '';
    if (!prevWeek && /^\d{4}-W\d{2}$/.test(week)) {
      const weeks = await listAvailableWeeks();
      const older = weeks.find((w) => w < week);
      prevWeek = older || guessPrevWeek(week);
    }

    const prevCsv = body?.prevRows ? null : await fetchWeekCsv(prevWeek);
    const buffer = await generateBuildingMeterUsageWorkbook({
      currentWeek: week,
      prevWeek,
      currentCsvOrRows: currentRows,
      prevCsvOrRows: body?.prevRows || prevCsv,
    });
    return makeExcelResponse(buffer, week);
  } catch (err) {
    console.error('export-building-meter-usage POST error:', err);
    return NextResponse.json({ error: String(err?.message || err) }, { status: 500 });
  }
}
