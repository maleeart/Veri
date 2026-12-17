'use client';

import { useEffect, useState, Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import ElecReport from '../../components/ElecReport';
import { FpgReport, ListReport, ExitReport } from '../../components/InspectionReportSheets';

// ─── Main loader ──────────────────────────────────────────────────────────────
function ReportInner() {
  const { filename } = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [data, setData] = useState(null);
  const [fieldMap, setFieldMap] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    // ใช้ path ตรงๆ ถ้ามี (แม่นกว่าการ reconstruct จาก filename)
    const ghPath = searchParams.get('path');
    const url = ghPath
      ? `/api/inspections?path=${encodeURIComponent(ghPath)}`
      : `/api/inspections?filename=${encodeURIComponent(filename)}`;
    Promise.all([
      fetch(url).then(r => {
        if (!r.ok) throw new Error('ไม่พบข้อมูล (filename: ' + filename + ')');
        return r.json();
      }),
      fetch('/api/field-map').then(r => r.json()),
    ])
      .then(([d, fm]) => { setData(d); setFieldMap(fm); })
      .catch(err => setError(err.message));
  }, [filename]);

  if (error) return <div style={{ padding: 40, color: '#c03232', fontFamily: 'sans-serif' }}>❌ {error}</div>;
  if (!data || !fieldMap) return <div style={{ padding: 40, color: '#666', fontFamily: 'sans-serif' }}>กำลังโหลดข้อมูล...</div>;

  const isFpg  = data.type === 'fpg';
  const isExit = data.type === 'exit';
  const isElec = data.type === 'elec';
  const typeLabel = isFpg ? 'Fire Pump & Generator' : isExit ? 'Exit Sign' : isElec ? 'บริภัณฑ์ไฟฟ้าประจำปี (ESPSIB001)' : data.type === 'emergency' ? 'Emergency Light' : 'Smoke Detector';

  const handlePrintPdf = () => {
    if (isElec) {
      const rawDate = data.records?.formData?.workplace?.inspectionDate || data.date || '';
      const adYear = parseInt(String(rawDate).slice(0, 4), 10) || new Date().getFullYear();
      const beYear = adYear > 2400 ? adYear : adYear + 543;
      const revMatch = String(filename || '').match(/(?:^|[\s_-])R(\d+)$/i);
      const revTag = revMatch ? ` R${revMatch[1]}` : '';
      const prevTitle = document.title;
      document.title = `รายงานผลการตรวจสอบและรับรองระบบไฟฟ้าและบริภัณฑ์ไฟฟ้า กฟผ.สำนักงานไทรน้อย ประจำปี ${beYear}${revTag}`;
      window.print();
      setTimeout(() => { document.title = prevTitle; }, 500);
      return;
    }
    window.print();
  };

  return (
    <div className="rp-root">
      {/* toolbar — ซ่อนตอนพิมพ์ */}
      <div className="no-print toolbar">
        <button className="btn-back" onClick={() => router.back()}>‹ กลับ</button>
        <span className="toolbar-title">ตัวอย่างก่อนพิมพ์ · {typeLabel}</span>
        {isElec && (
          <>
            <button
              className="btn-edit-report"
              onClick={() => router.push(`/electrical-annual?filename=${encodeURIComponent(filename)}&edit=1${searchParams.get('path') ? `&path=${encodeURIComponent(searchParams.get('path'))}` : ''}`)}
            >
              ✏️ แก้ไขข้อมูล
            </button>
            <a
              className="btn-excel-report"
              href={`/api/export-elec?filename=${encodeURIComponent(filename)}${searchParams.get('path') ? `&path=${encodeURIComponent(searchParams.get('path'))}` : ''}`}
              download
            >
              📊 Export Excel
            </a>
          </>
        )}
        <button className="btn-print" onClick={handlePrintPdf}>📄 ออกรายงาน PDF (A4)</button>
      </div>

      <div className="rp-pages">
        {isFpg
          ? <FpgReport data={data} fieldMap={fieldMap} />
          : isExit
            ? <ExitReport data={data} />
            : isElec
              ? <ElecReport data={data} />
              : <ListReport data={data} fieldMap={fieldMap} />
        }
      </div>

      <style jsx global>{`
        /* ═══════════════ PRINT ═══════════════ */
        @media print {
          @page { size: A4 portrait; margin: 0; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body {
            font-family: 'TH Sarabun New', 'Sarabun', 'Noto Sans Thai', sans-serif !important;
            font-size: 10pt !important;
            color: #000 !important;
            background: #fff !important;
            margin: 0 !important;
          }
          .no-print  { display: none !important; }
          .rp-root   { padding: 0 !important; margin: 0 !important; min-height: 0 !important; background: #fff !important; }
          .rp-pages  { display: block !important; max-width: none !important; width: 100% !important; padding: 0 !important; margin: 0 !important; }
          .page-break { break-before: page; page-break-before: always; }
          tr   { page-break-inside: avoid; }
          thead { display: table-header-group; }
          .avoid-break { page-break-inside: avoid; }
        }

        /* ═══════════════ BASE ═══════════════ */
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #c8c8c8; font-family: 'Sarabun', 'Noto Sans Thai', sans-serif; color: #000; }
        .rp-root { min-height: 100vh; padding-top: 64px; }

        /* toolbar */
        .toolbar {
          position: fixed; top: 0; left: 0; right: 0; height: 56px; z-index: 999;
          display: flex; align-items: center; gap: 12px; padding: 0 16px;
          background: #111827; box-shadow: 0 2px 10px rgba(0,0,0,0.5);
        }
        .toolbar-title { flex: 1; text-align: center; font-size: 13px; color: #9ca3af; }
        .btn-back {
          padding: 7px 14px; border-radius: 8px; border: 1px solid #374151;
          background: #1f2937; color: #d1d5db; font-size: 13px; cursor: pointer;
        }
        .btn-edit-report {
          padding: 8px 14px; border-radius: 8px; border: 1px solid #d97706;
          background: #d97706; color: #fff; font-size: 13px; font-weight: 700;
          cursor: pointer; white-space: nowrap; transition: background 0.15s;
        }
        .btn-edit-report:hover { background: #b45309; }
        .btn-excel-report {
          padding: 8px 14px; border-radius: 8px; border: 1px solid #059669;
          background: #059669; color: #fff; font-size: 13px; font-weight: 700;
          cursor: pointer; white-space: nowrap; text-decoration: none;
          display: inline-flex; align-items: center; transition: background 0.15s;
        }
        .btn-excel-report:hover { background: #047857; }
        .btn-print {
          padding: 9px 18px; border-radius: 8px; border: none;
          background: #dc2626; color: #fff; font-size: 13px; font-weight: 700;
          cursor: pointer; white-space: nowrap;
        }
        .btn-print:hover { background: #b91c1c; }

        /* A4 page card */
        .rp-pages {
          width: 100%;
          max-width: calc(210mm + 32px);
          margin: 0 auto;
          padding: 16px 16px 60px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0;
        }
        .a4-page {
          width: 210mm;
          max-width: 100%;
          box-sizing: border-box;
          background: #fff;
          padding: 14mm 15mm;
          box-shadow: 0 4px 28px rgba(0,0,0,0.22);
          margin-bottom: 14px;
          color: #000;
        }
        @media print { .a4-page { box-shadow: none; padding: 0; margin: 0; } }

        /* ═══════════════ FORM ELEMENTS ═══════════════ */
        .form-header {
          display: flex; justify-content: space-between; align-items: center;
          border-bottom: 2.5px solid #000; padding-bottom: 6pt; margin-bottom: 8pt;
          gap: 8pt;
        }
        .form-header-logo { height: 48pt; width: auto; object-fit: contain; flex-shrink: 0; }
        @media print { .form-header-logo { height: 44pt !important; } }
        .form-header-center { flex: 1; display: flex; flex-direction: column; gap: 2pt; text-align: center; }
        .form-org   { font-size: 8pt;  color: #000; font-weight: 600; }
        .form-title { font-size: 14pt; color: #000; font-weight: 900; line-height: 1.2; }
        .form-sub   { font-size: 9pt;  color: #000; }
        .form-header-right { text-align: right; line-height: 1.8; flex-shrink: 0; }
        .form-date-label { font-size: 8pt;  color: #000; }
        .form-date-val   { font-size: 12pt; color: #000; font-weight: 800; }

        /* info table */
        .info-table { width: 100%; border-collapse: collapse; margin-bottom: 8pt; font-size: 9pt; color: #000; }
        .info-table td { border: 1px solid #333; padding: 3pt 6pt; vertical-align: middle; }
        .info-table .lbl { background: #e8e8e8; font-weight: 700; color: #000; white-space: nowrap; }
        @media print { .info-table .lbl { background: #e0e0e0 !important; } }

        /* section header bar */
        .sec-hd {
          background: #1a1a2e; color: #fff;
          font-size: 9.5pt; font-weight: 700;
          padding: 3pt 8pt; margin: 8pt 0 0; letter-spacing: 0.03em;
        }
        @media print { .sec-hd { background: #000 !important; color: #fff !important; } }

        /* checklist / readings table */
        .r-tbl { width: 100%; border-collapse: collapse; font-size: 8.5pt; color: #000; }
        .r-tbl th, .r-tbl td { border: 1px solid #444; padding: 3pt 5pt; vertical-align: middle; line-height: 1.4; }
        .r-tbl th { background: #e0e0e0; font-weight: 700; text-align: center; color: #000; }
        @media print { .r-tbl th { background: #d8d8d8 !important; } }
        .r-tbl td.c { text-align: center; }
        .r-tbl td.r { text-align: right; font-variant-numeric: tabular-nums; }

        /* result badges — สีเข้มพอพิมพ์ได้ชัด */
        .pass { color: #14532d; font-weight: 700; }
        .fail { color: #7f1d1d; font-weight: 700; }
        .norm { color: #14532d; font-weight: 700; }
        .abno { color: #7f1d1d; font-weight: 700; }
        .na   { color: #000; }

        /* conclusion + signature */
        .concl-box {
          border: 1px solid #444; padding: 5pt 8pt; min-height: 26pt;
          font-size: 9pt; color: #000; white-space: pre-wrap; line-height: 1.6; margin-bottom: 6pt;
        }
        .sig-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10pt; margin-top: 6pt; }
        .sig-box { border: 1px solid #444; padding: 5pt 8pt; text-align: center; }
        .sig-box-lbl  { font-size: 8pt;  color: #000; font-weight: 600; margin-bottom: 2pt; }
        .sig-img      { height: 48pt; max-width: 100%; object-fit: contain; display: block; margin: 0 auto; }
        @media print { .sig-img { height: 44pt !important; } }
        .sig-blank    { height: 48pt; width: 68%; margin: 0 auto; }
        .sig-line     { border-top: 1.5px solid #000; width: 80%; margin: 4pt auto 3pt; }
        .sig-name     { font-size: 9.5pt; color: #000; font-weight: 700; }
        .sig-role     { font-size: 8pt;   color: #000; }
        .sig-date     { font-size: 8pt;   color: #000; margin-top: 2pt; }

        /* ═══════════════ PHOTO PAGE ═══════════════ */
        .photo-header {
          border-bottom: 2px solid #000; padding-bottom: 5pt; margin-bottom: 10pt;
          display: flex; justify-content: space-between; align-items: baseline;
        }
        .photo-header-title { font-size: 12pt; font-weight: 900; color: #000; }
        .photo-header-sub   { font-size: 9pt; color: #000; }
        .photo-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 8pt;
          align-items: start;
        }
        .photo-cell { display: flex; flex-direction: column; gap: 3pt; }
        .photo-cell img {
          width: 100%; aspect-ratio: 4/3; object-fit: cover;
          border: 1px solid #555; border-radius: 2pt;
          display: block;
        }
        .photo-caption {
          font-size: 7.5pt; color: #000; text-align: center;
          background: #f0f0f0; border: 1px solid #ccc; padding: 2pt 4pt; border-radius: 1pt;
        }
        @media print { .photo-caption { background: #ececec !important; } }
      `}</style>
    </div>
  );
}

export default function ReportPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, fontFamily: 'sans-serif', color: '#666' }}>กำลังโหลด...</div>}>
      <ReportInner />
    </Suspense>
  );
}
