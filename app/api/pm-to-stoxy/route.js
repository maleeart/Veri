import { NextResponse } from 'next/server';
import { loadJsonFile } from '../../../src/lib/githubStorage';
import { requireRole } from '../../../src/lib/auth';
import {
  createDefaultAnnualPmPlan,
  buildMonthlyPmWorkOrders,
} from '../../../src/lib/pmMasterPlan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isCronAuthorized(request) {
  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return false;
  const secrets = [process.env.CRON_SECRET, process.env.STOXY_PM_SECRET]
    .map((s) => (s || '').trim())
    .filter(Boolean);
  return secrets.length > 0 && secrets.includes(token);
}

function getBangkokYearMonth() {
  const now = new Date();
  const ict = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return { year: ict.getUTCFullYear(), month: ict.getUTCMonth() + 1 };
}

async function loadPlanForYear(year) {
  const saved = await loadJsonFile(`data/pm-plans/pm-plan-${year}.json`).catch(() => null);
  return saved && saved.systems ? saved : createDefaultAnnualPmPlan(year);
}

async function sendOrdersToStoxy(orders) {
  const stoxyUrl = (process.env.STOXY_APP_URL || '').trim().replace(/\/$/, '');
  const secret = (process.env.STOXY_PM_SECRET || process.env.CRON_SECRET || '').trim();
  if (!stoxyUrl) {
    throw new Error('ยังไม่ได้ตั้งค่า STOXY_APP_URL ใน Environment Variable ของ Veri');
  }
  if (!secret) {
    throw new Error('ยังไม่ได้ตั้งค่า STOXY_PM_SECRET หรือ CRON_SECRET ใน Environment Variable ของ Veri');
  }

  const res = await fetch(`${stoxyUrl}/api/fm/create-pm-batch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify({ orders }),
    cache: 'no-store',
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json.error || `Stoxy API ตอบกลับ HTTP ${res.status}`);
  }
  return json;
}

/**
 * GET /api/pm-to-stoxy?year=2026&month=3
 * Used by GitHub Actions Cron on the 1st of every month (Authorization: Bearer $CRON_SECRET)
 */
export async function GET(request) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const bkk = getBangkokYearMonth();
    const year = parseInt(searchParams.get('year') || '', 10) || bkk.year;
    const month = parseInt(searchParams.get('month') || '', 10) || bkk.month;

    const plan = await loadPlanForYear(year);
    const veriUrl = process.env.NEXTAUTH_URL || new URL(request.url).origin;
    const orders = buildMonthlyPmWorkOrders(plan, year, month, veriUrl);

    if (orders.length === 0) {
      return NextResponse.json({ ok: true, year, month, createdCount: 0, skippedCount: 0, message: 'ไม่มีรายการ PM ในเดือนนี้' });
    }

    const result = await sendOrdersToStoxy(orders);
    return NextResponse.json({ ok: true, year, month, ...result });
  } catch (err) {
    console.error('pm-to-stoxy GET error:', err);
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}

/**
 * POST /api/pm-to-stoxy
 * Used by Veri Admin UI (Preview + Manual Confirm Send to Stoxy)
 */
export async function POST(request) {
  const cronOk = isCronAuthorized(request);
  const gate = cronOk ? { ok: true } : await requireRole('admin');
  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: gate.error || 'เฉพาะแอดมินเท่านั้น' }, { status: gate.status || 403 });
  }

  try {
    const body = await request.json();
    const bkk = getBangkokYearMonth();
    const year = parseInt(body?.year, 10) || bkk.year;
    const month = parseInt(body?.month, 10) || bkk.month;
    const previewOnly = Boolean(body?.previewOnly);
    const selectedKeys = Array.isArray(body?.selectedKeys) ? body.selectedKeys : null;

    const plan = await loadPlanForYear(year);
    const veriUrl = process.env.NEXTAUTH_URL || new URL(request.url).origin;
    let orders = buildMonthlyPmWorkOrders(plan, year, month, veriUrl);

    if (selectedKeys) {
      orders = orders.filter((o) => selectedKeys.includes(o.systemKey));
    }

    const stoxyConfigured = Boolean((process.env.STOXY_APP_URL || '').trim() && (process.env.STOXY_PM_SECRET || process.env.CRON_SECRET || '').trim());

    if (previewOnly) {
      return NextResponse.json({ ok: true, year, month, orders, stoxyConfigured });
    }

    if (orders.length === 0) {
      return NextResponse.json({ ok: false, error: 'กรุณาเลือกอย่างน้อย 1 ใบงาน' }, { status: 400 });
    }

    const result = await sendOrdersToStoxy(orders);
    return NextResponse.json({ ok: true, year, month, ...result });
  } catch (err) {
    console.error('pm-to-stoxy POST error:', err);
    return NextResponse.json({ ok: false, error: String(err?.message || err) }, { status: 500 });
  }
}
