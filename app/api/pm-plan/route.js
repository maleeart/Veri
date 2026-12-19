import { NextResponse } from 'next/server';
import {
  loadJsonFile,
  saveJsonFile,
  listInspectionDates,
  loadInspectionByPath,
  loadInspectionByFilename,
} from '../../../src/lib/githubStorage';
import { requireRole } from '../../../src/lib/auth';
import {
  createDefaultAnnualPmPlan,
  extractMdbBuildingsFromElecReports,
} from '../../../src/lib/pmMasterPlan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const planPathForYear = (year) => `data/pm-plans/pm-plan-${year}.json`;

async function loadMdbInspectedMapForYear(year) {
  try {
    const allDates = await listInspectionDates();
    const elecFiles = (allDates || []).filter(
      (d) => d.type === 'elec' && String(d.date || '').startsWith(String(year))
    );
    if (elecFiles.length === 0) return {};
    const loaded = await Promise.all(
      elecFiles.map((f) =>
        (f._path ? loadInspectionByPath(f._path) : loadInspectionByFilename(f.filename)).catch(() => null)
      )
    );
    return extractMdbBuildingsFromElecReports(loaded.filter(Boolean));
  } catch {
    return {};
  }
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawYear = parseInt(searchParams.get('year') || '', 10);
    const year = !isNaN(rawYear) && rawYear >= 2020 && rawYear <= 2100 ? rawYear : new Date().getFullYear();

    const [saved, mdbInspectedMap] = await Promise.all([
      loadJsonFile(planPathForYear(year)).catch(() => null),
      loadMdbInspectedMapForYear(year),
    ]);

    if (saved && saved.systems) {
      return NextResponse.json({ plan: saved, isDefault: false, mdbInspectedMap });
    }

    return NextResponse.json({ plan: createDefaultAnnualPmPlan(year), isDefault: true, mdbInspectedMap });
  } catch (err) {
    console.error('pm-plan GET error:', err);
    const year = new Date().getFullYear();
    return NextResponse.json({ plan: createDefaultAnnualPmPlan(year), isDefault: true, mdbInspectedMap: {}, error: String(err?.message || err) });
  }
}

export async function PUT(request) {
  const gate = await requireRole('admin');
  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: gate.error || 'เฉพาะแอดมินเท่านั้นที่แก้ไขแผน PM ได้' }, { status: gate.status || 403 });
  }

  try {
    const body = await request.json();
    const year = parseInt(body?.year, 10);
    if (isNaN(year) || year < 2020 || year > 2100) {
      return NextResponse.json({ ok: false, error: 'ปีไม่ถูกต้อง' }, { status: 400 });
    }
    if (!body?.systems || typeof body.systems !== 'object') {
      return NextResponse.json({ ok: false, error: 'ข้อมูลแผน PM ไม่ครบถ้วน' }, { status: 400 });
    }

    const planToSave = {
      year,
      updatedAt: new Date().toISOString(),
      updatedBy: gate.session?.user?.name || gate.session?.user?.email || 'Admin',
      systems: body.systems,
    };

    await saveJsonFile(planPathForYear(year), planToSave, `อัปเดตแผน PM ประจำปี ${year + 543}`);
    return NextResponse.json({ ok: true, plan: planToSave });
  } catch (err) {
    console.error('pm-plan PUT error:', err);
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}
