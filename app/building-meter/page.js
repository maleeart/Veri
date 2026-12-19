'use client';

import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useCanWrite } from '../lib/useCanWrite';

// fork ของ meter_form.html (recolor ธีมมืดให้เข้ากับแอป) เสิร์ฟจาก origin เดียวกัน — logic + Apps Script เดิมไม่แตะ
const FORM_URL = '/meter_form.html';
const TH_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

function weekToFridayYearMonth(week) {
  const m = /^(\d{4})-W(\d{2})$/.exec(String(week || ''));
  if (!m) return '';
  const y = parseInt(m[1], 10);
  const w = parseInt(m[2], 10);
  const simple = new Date(Date.UTC(y, 0, 1 + (w - 1) * 7));
  const dow = simple.getUTCDay();
  const monday = new Date(simple);
  monday.setUTCDate(dow <= 4 ? simple.getUTCDate() - dow + 1 : simple.getUTCDate() + 8 - dow);
  const friday = new Date(monday);
  friday.setUTCDate(monday.getUTCDate() + 4);
  return `${friday.getUTCFullYear()}-${String(friday.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatThaiYearMonth(ym) {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!y || !m) return ym;
  return `${TH_MONTHS_SHORT[m - 1]} ${y + 543}`;
}

export default function BuildingMeterPage() {
  const router = useRouter();
  const canWrite = useCanWrite();
  const [weeks, setWeeks] = useState([]);
  const [selectedWeek, setSelectedWeek] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');

  useEffect(() => {
    fetch('/api/building-meter-weeks', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { weeks: [] }))
      .then((res) => {
        const list = res?.weeks || [];
        setWeeks(list);
        if (list.length > 0) {
          setSelectedWeek(list[0]);
          setSelectedMonth(weekToFridayYearMonth(list[0]));
        }
      })
      .catch(() => {});
  }, []);

  const months = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const w of weeks) {
      const ym = weekToFridayYearMonth(w);
      if (ym && !seen.has(ym)) {
        seen.add(ym);
        out.push(ym);
      }
    }
    return out;
  }, [weeks]);

  return (
    <div className="root">
      <header className="hdr">
        <button className="back" onClick={() => router.push('/')}>‹</button>
        <div style={{ flex: 1 }}>
          <h1 className="title">🏢 Meter อาคาร</h1>
          <p className="sub">บันทึกค่ามิเตอร์รายอาคาร</p>
        </div>
      </header>

      {/* แถบ Export ตารางการใช้ไฟฟ้า (แยก รายสัปดาห์ กับ รายเดือน) */}
      {weeks.length > 0 && (
        <div className="export-panel">
          <div className="export-row">
            <select
              className="week-sel"
              value={selectedWeek}
              onChange={(e) => setSelectedWeek(e.target.value)}
              aria-label="เลือกสัปดาห์ที่ต้องการ Export"
            >
              {weeks.map((w) => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>
            <a
              className="btn-usage-xls"
              href={`/api/export-building-meter-usage?week=${encodeURIComponent(selectedWeek)}`}
              download
            >
              📊 Export รายสัปดาห์
            </a>
          </div>
          {months.length > 0 && (
            <div className="export-row">
              <select
                className="week-sel"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="เลือกเดือนที่ต้องการ Export"
              >
                {months.map((ym) => (
                  <option key={ym} value={ym}>{formatThaiYearMonth(ym)}</option>
                ))}
              </select>
              <a
                className="btn-usage-xls btn-usage-xls--month"
                href={`/api/export-building-meter-usage?month=${encodeURIComponent(selectedMonth)}`}
                download
              >
                📅 Export รายเดือน (.xlsx)
              </a>
            </div>
          )}
        </div>
      )}

      {/* ฟอร์มของช่าง (host บน GitHub Pages, ผูกกับ Google Apps Script) ฝังในแอปให้ดูเป็นหน้าเดียวกัน */}
      {canWrite ? (
        <iframe className="frame" src={FORM_URL} title="Meter อาคาร" />
      ) : (
        <div className="ro">
          <span className="ro-icon">👁</span>
          <p className="ro-title">บัญชีผู้เยี่ยมชม</p>
          <p className="ro-msg">ดูและดาวน์โหลดรายงานได้ที่หน้าหลัก (History) หรือกด Export ตารางใช้ไฟด้านบนได้ แต่ไม่มีสิทธิ์บันทึกค่ามิเตอร์</p>
          <button className="ro-btn" onClick={() => router.push('/')}>‹ กลับหน้าหลัก</button>
        </div>
      )}

      <style jsx>{`
        .root { min-height: 100dvh; max-width: 480px; margin: 0 auto; display: flex; flex-direction: column; }
        .hdr { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--border-hairline); }
        .back { background: none; border: none; font-size: 28px; color: var(--ink-muted); cursor: pointer; padding: 0 6px 0 0; line-height: 1; }
        .title { font-size: 18px; font-weight: 800; color: var(--ink-primary); margin: 0; }
        .sub { font-size: 12px; color: var(--ink-muted); margin: 2px 0 0; }
        .export-panel {
          display: flex; flex-direction: column; gap: 7px; padding: 10px 14px;
          background: var(--bg-surface, #111d32); border-bottom: 1px solid var(--border-hairline);
        }
        .export-row { display: flex; align-items: center; gap: 8px; }
        .week-sel {
          width: 118px; flex-shrink: 0; padding: 7px 8px; border-radius: 8px;
          border: 1px solid var(--border-strong, #2d3f5e);
          background: var(--bg-input, #080e1a); color: #eef2ff; font-size: 13px; font-weight: 700;
        }
        .btn-usage-xls {
          flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
          padding: 8px 12px; border-radius: 8px; background: #059669; color: #fff;
          font-size: 13px; font-weight: 700; text-decoration: none; white-space: nowrap;
        }
        .btn-usage-xls:hover { background: #047857; }
        .btn-usage-xls--month { background: #2563eb; }
        .btn-usage-xls--month:hover { background: #1d4ed8; }
        .frame { flex: 1; width: 100%; border: none; background: #fff; }
        .ro { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 32px; text-align: center; }
        .ro-icon { font-size: 44px; }
        .ro-title { font-size: 18px; font-weight: 800; color: var(--ink-primary); margin: 0; }
        .ro-msg { font-size: 13px; color: var(--ink-muted); margin: 0; line-height: 1.6; max-width: 280px; }
        .ro-btn { margin-top: 8px; background: var(--bg-surface-raised); border: 1px solid var(--border-strong); color: var(--ink-secondary); border-radius: 12px; padding: 10px 18px; font-size: 14px; cursor: pointer; }
      `}</style>
    </div>
  );
}
