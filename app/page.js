'use client';

import { useEffect, useState, useMemo, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import Image from 'next/image';
import Sidenav from './components/Sidenav';
import { fmtDate, getBuildingLabel } from './lib/systemStatus';

const THAI_MONTHS = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];

// วันศุกร์ของ ISO week (ช่างจด RAW ทุกเช้าวันศุกร์)
function isoWeekToFriday(year, week) {
  const simple = new Date(Date.UTC(year, 0, 1 + (week - 1) * 7));
  const dow = simple.getUTCDay();
  const monday = new Date(simple);
  monday.setUTCDate(dow <= 4 ? simple.getUTCDate() - dow + 1 : simple.getUTCDate() + 8 - dow);
  const fri = new Date(monday);
  fri.setUTCDate(monday.getUTCDate() + 4);
  return fri;
}
// "2026-W26" → { week, y:'2026', m:'06', label:'26 มิ.ย. 2569' }
function weekInfo(week) {
  const [wy, wn] = week.split('-W').map(Number);
  const d = isoWeekToFriday(wy, wn);
  return {
    week,
    y: String(d.getUTCFullYear()),
    m: String(d.getUTCMonth() + 1).padStart(2, '0'),
    label: `${d.getUTCDate()} ${THAI_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear() + 543}`,
  };
}

// สถานะ PM รายอาคาร (Emergency/Smoke/Exit) ย้ายไปหน้า /pm แล้ว — ดู app/lib/systemStatus.js

function HomePageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [dates, setDates] = useState(null);
  const [weeks, setWeeks] = useState([]); // Meter อาคาร: สัปดาห์จาก Energy-Dashboard/forms
  const [meterMonths, setMeterMonths] = useState({}); // year → [yearMonth]
  const [githubOk, setGithubOk] = useState(null);
  const [githubError, setGithubError] = useState('');
  const [downloading, setDownloading] = useState(null);
  const [justSaved, setJustSaved] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false); // รายการล่าสุด — default ซ่อน
  const [openGroups, setOpenGroups] = useState(new Set());
  const [selectedYear, setSelectedYear] = useState(null);     // "2026" | null = ยังไม่ตั้งค่า
  const [selectedMonth, setSelectedMonth] = useState('');     // "01".."12" | '' = ทั้งปี
  const [selectedBuilding, setSelectedBuilding] = useState(''); // '' = ทั้งหมด
  const { data: session } = useSession();
  const role = session?.user?.role || 'visitor';
  const isAdmin = role === 'admin';
  const [deleting, setDeleting] = useState(null); // filename key ที่กำลังลบ
  const [confirmDelete, setConfirmDelete] = useState(null); // { date, type, filename, building, floor }
  const [deleteRequest, setDeleteRequest] = useState(null); // { date, type, filename, building, floor } — user request
  const [deleteReason, setDeleteReason] = useState('');
  const [requestingDelete, setRequestingDelete] = useState(false);
  const [showNotif, setShowNotif] = useState(false);
  const [notifRequests, setNotifRequests] = useState(null);
  const [notifEditLogs, setNotifEditLogs] = useState(null);
  const [notifBusy, setNotifBusy] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [notifTab, setNotifTab] = useState('delete');
  const [showProfile, setShowProfile] = useState(false);

  const toggleGroup = type => setOpenGroups(prev => {
    const next = new Set(prev);
    next.has(type) ? next.delete(type) : next.add(type);
    return next;
  });
  const today = new Date().toISOString().slice(0, 10);
  const SESSION_KEY = `session:${today}`;

  // building-meter weeks → ข้อมูลวันที่ (คำนวณจาก ISO week ไม่ต้องโหลด CSV)
  const weekRows = useMemo(() => weeks.map(weekInfo), [weeks]);

  const viewParam = searchParams.get('view');
  const isReport = viewParam === 'report';

  // ปีที่มีข้อมูล (รวมทั้ง inspections และ building-meter)
  const availableYears = useMemo(() => {
    const s = new Set();
    (dates || []).forEach(d => s.add(d.date.slice(0, 4)));
    weekRows.forEach(w => s.add(w.y));
    return [...s].filter(Boolean).sort().reverse();
  }, [dates, weekRows]);

  const availableBuildings = useMemo(() => {
    const s = new Set((dates || []).map(d => d.building).filter(Boolean));
    return [...s].sort();
  }, [dates]);

  // filtered inspections (ปี + เดือน + อาคาร)
  const filteredDates = useMemo(() => {
    return (dates || []).filter(d => {
      const yOk = !selectedYear   || d.date.slice(0, 4) === selectedYear;
      const mOk = !selectedMonth  || d.date.slice(5, 7) === selectedMonth;
      const bOk = !selectedBuilding || d.building === selectedBuilding;
      return yOk && mOk && bOk;
    });
  }, [dates, selectedYear, selectedMonth, selectedBuilding]);

  // filtered building-meter weeks (ปี + เดือน)
  const filteredWeeks = useMemo(() => {
    return weekRows.filter(w =>
      (!selectedYear || w.y === selectedYear) && (!selectedMonth || w.m === selectedMonth)
    );
  }, [weekRows, selectedYear, selectedMonth]);

  // default selectedYear = ปีล่าสุดที่มีข้อมูล (ตั้งค่าครั้งเดียวหลังโหลด; '' = ผู้ใช้เลือก "ทั้งหมด")
  useEffect(() => {
    if (availableYears.length > 0 && selectedYear === null) {
      setSelectedYear(availableYears[0]);
    }
  }, [availableYears, selectedYear]);

  useEffect(() => {
    try { if (localStorage.getItem(SESSION_KEY)) setHasDraft(true); } catch {}
    if (searchParams.get('saved')) setJustSaved(true);
    // prefetch all main routes so navigation feels instant
    router.prefetch(`/session`);
    router.prefetch('/form/emergency');
    router.prefetch('/form/smoke');
    router.prefetch('/meter');
    router.prefetch('/building-meter');
  }, []);

  useEffect(() => {
    fetch('/api/inspections')
      .then(r => r.json())
      .then(d => {
        setDates(d.dates || []);
        setGithubOk(d.githubConfigured !== false);
        if (d.error && !d.githubConfigured) setGithubError(d.error);
      })
      .catch(() => { setDates([]); setGithubOk(false); setGithubError('ไม่สามารถเชื่อมต่อ API ได้'); });
  }, []);

  useEffect(() => {
    fetch('/api/building-meter-weeks').then(r => r.json()).then(d => setWeeks(d.weeks || [])).catch(() => {});
  }, []);

  // โหลด meter-gfn เดือนของปีนี้ล่วงหน้า (ใช้ใน dashboard)
  useEffect(() => {
    const yr = String(new Date().getFullYear());
    if (meterMonths[yr] !== undefined) return;
    fetch(`/api/meter-months?year=${yr}`)
      .then(r => r.json())
      .then(d => setMeterMonths(prev => ({ ...prev, [yr]: d.months || [] })))
      .catch(() => {});
  }, []);

  // โหลด meter months ของปีที่เลือก (หรือทุกปีเมื่อเลือก "ทั้งหมด") เมื่อเปิดรายงาน
  useEffect(() => {
    if (!isReport) return;
    const targetYears = selectedYear
      ? [selectedYear]
      : [...new Set([...availableYears, String(new Date().getFullYear())])];
    targetYears.forEach((yr) => {
      if (!yr || meterMonths[yr] !== undefined) return;
      fetch(`/api/meter-months?year=${yr}`)
        .then(r => r.json())
        .then(d => setMeterMonths(prev => ({ ...prev, [yr]: d.months || [] })))
        .catch(() => setMeterMonths(prev => ({ ...prev, [yr]: [] })));
    });
  }, [isReport, selectedYear, availableYears, meterMonths]);

  // ── notification panel ───────────────────────────────────────────────────
  const loadNotif = () => {
    const delUrl  = isAdmin ? '/api/delete-request?all=1' : '/api/delete-request?mine=1';
    const editUrl = isAdmin ? '/api/edit-log'         : '/api/edit-log?mine=1';
    fetch(delUrl).then(r => r.json()).then(d => { const list = d.requests || []; setNotifRequests(list); }).catch(() => setNotifRequests([]));
    fetch(editUrl).then(r => r.json()).then(d => { const list = d.logs || []; setNotifEditLogs(list); }).catch(() => setNotifEditLogs([]));
  };
  const openNotif = () => { setShowNotif(true); setNotifTab('delete'); loadNotif(); };
  const closeNotif = () => { setShowNotif(false); setRejectingId(null); setRejectReason(''); };

  // auto load notifications on mount
  useEffect(() => {
    if (role && role !== 'visitor') loadNotif();
  }, [role, isAdmin]);

  const [readNotifIds, setReadNotifIds] = useState(new Set());

  useEffect(() => {
    try {
      const email = session?.user?.email || 'default';
      const saved = localStorage.getItem(`veri_read_notifs_${email}`);
      if (saved) setReadNotifIds(new Set(JSON.parse(saved)));
    } catch {}
  }, [session?.user?.email]);

  const markAsRead = (id) => {
    if (!id) return;
    setReadNotifIds(prev => {
      const next = new Set(prev);
      next.add(id);
      try {
        const email = session?.user?.email || 'default';
        localStorage.setItem(`veri_read_notifs_${email}`, JSON.stringify([...next]));
      } catch {}
      return next;
    });
  };

  const markAllAsRead = () => {
    const allIds = [
      ...(notifRequests || []).map(r => r.id),
      ...(notifEditLogs || []).map(l => l.id)
    ].filter(Boolean);
    setReadNotifIds(prev => {
      const next = new Set([...prev, ...allIds]);
      try {
        const email = session?.user?.email || 'default';
        localStorage.setItem(`veri_read_notifs_${email}`, JSON.stringify([...next]));
      } catch {}
      return next;
    });
  };

  const handleApprove = async (id) => {
    setNotifBusy(id);
    try {
      const res = await fetch('/api/delete-request', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'approve' }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); alert(e.error || 'ดำเนินการไม่สำเร็จ'); return; }
      markAsRead(id);
      setNotifRequests(prev => (prev || []).map(r => r.id === id ? { ...r, status: 'approved' } : r));
      setDates(prev => {
        const req = notifRequests?.find(r => r.id === id);
        if (!req) return prev;
        return prev.filter(d => (d.filename || '') !== req.filename);
      });
    } catch (e) { alert(String(e.message || e)); }
    finally { setNotifBusy(null); }
  };

  const handleReject = async (id) => {
    setNotifBusy(id);
    try {
      const res = await fetch('/api/delete-request', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'reject', rejectReason }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); alert(e.error || 'ดำเนินการไม่สำเร็จ'); return; }
      markAsRead(id);
      setNotifRequests(prev => (prev || []).map(r => r.id === id ? { ...r, status: 'rejected', rejectReason } : r));
      setRejectingId(null); setRejectReason('');
    } catch (e) { alert(String(e.message || e)); }
    finally { setNotifBusy(null); }
  };

  const unreadDeleteCount = useMemo(() => {
    if (!notifRequests) return 0;
    if (isAdmin) return notifRequests.filter(r => r.status === 'pending' && !readNotifIds.has(r.id)).length;
    return notifRequests.filter(r => (r.status === 'pending' || r.status === 'rejected') && !readNotifIds.has(r.id)).length;
  }, [isAdmin, notifRequests, readNotifIds]);

  const unreadEditCount = useMemo(() => {
    if (!notifEditLogs) return 0;
    return notifEditLogs.filter(l => !readNotifIds.has(l.id)).length;
  }, [notifEditLogs, readNotifIds]);

  const notifCount = unreadDeleteCount + unreadEditCount;
  const notifUnread = notifCount > 0;

  // ── user: ขอลบ ───────────────────────────────────────────────────────────
  const handleDeleteRequest = async () => {
    if (!deleteRequest || !deleteReason.trim()) return;
    setRequestingDelete(true);
    try {
      const res = await fetch('/api/delete-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...deleteRequest, reason: deleteReason }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); alert(e.error || 'ส่งคำขอไม่สำเร็จ'); return; }
      alert('ส่งคำขอลบให้ admin แล้ว จะได้รับแจ้งเมื่อดำเนินการ');
      setDeleteRequest(null);
      setDeleteReason('');
    } catch (err) { alert('เกิดข้อผิดพลาด: ' + err.message); }
    finally { setRequestingDelete(false); }
  };

  // ── admin ────────────────────────────────────────────────────────────────
  const handleDelete = async () => {
    if (!confirmDelete) return;
    const { date, type, filename, building, floor, _sha, _path } = confirmDelete;
    const key = filename || date;
    setDeleting(key);
    setConfirmDelete(null);
    try {
      const res = await fetch('/api/delete-inspection', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, type, filename, building, floor, _sha, _path }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); alert(e.error || 'ลบไม่สำเร็จ'); return; }
      setDates(prev => prev.filter(d => (d.filename || d.date) !== key));
    } catch (err) { alert('เกิดข้อผิดพลาด: ' + err.message); }
    finally { setDeleting(null); }
  };

  // ── download all Excel in a group ────────────────────────────────────────
  const handleDownloadAll = (group, type) => {
    const isList = type === 'emergency' || type === 'smoke';
    const isExit = type === 'exit';
    group.forEach(({ date, filename, building, floor }, i) => {
      setTimeout(() => {
        let href;
        if (isExit) {
          const params = new URLSearchParams({ date });
          if (filename) params.set('filename', filename);
          if (building) params.set('building', building);
          if (floor)    params.set('floor', floor);
          href = `/api/export-exit?${params}`;
        } else if (isList) {
          const params = new URLSearchParams({ type, date });
          if (filename) params.set('filename', filename);
          if (building) params.set('building', building);
          if (floor)    params.set('floor', floor);
          href = `/api/export-list?${params}`;
        } else {
          href = `/api/export-combined?date=${date}`;
        }
        const a = document.createElement('a');
        a.href = href;
        a.download = '';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, i * 1200);
    });
  };

  // ── download Excel ───────────────────────────────────────────────────────
  const handleDownload = (date, type = 'fpg', filename = null, building = '', floor = '') => {
    if (type === 'exit') {
      const params = new URLSearchParams({ date });
      if (filename) params.set('filename', filename);
      if (building) params.set('building', building);
      if (floor)    params.set('floor', floor);
      window.location.href = `/api/export-exit?${params}`;
      return;
    }
    const isList = type === 'emergency' || type === 'smoke';
    if (isList) {
      const params = new URLSearchParams({ type, date });
      if (filename) params.set('filename', filename);
      if (building) params.set('building', building);
      if (floor)    params.set('floor', floor);
      window.location.href = `/api/export-list?${params}`;
      return;
    }
    window.location.href = `/api/export-combined?date=${date}`;
  };

  // ── download PDF (xlsx → LibreOffice service → pdf) ──────────────────────
  const handleDownloadPdf = async (date, type = 'fpg', filename = null) => {
    const dlKey = `pdf_${filename || date}`;
    setDownloading(dlKey);
    try {
      const res = await fetch('/api/export-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, type, filename }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        alert(e.error || 'ดาวน์โหลด PDF ไม่สำเร็จ');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `FPG_report_${date}.pdf`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch (err) { alert('เกิดข้อผิดพลาด: ' + err.message); }
    finally { setDownloading(null); }
  };

  // ── download ZIP (เฉพาะรายการตาม filter ที่แสดง + แยกโฟลเดอร์ pdf / excel) ──
  const [zipLoading, setZipLoading] = useState(false);
  const [zipProgress, setZipProgress] = useState('');

  const handleDownloadZip = useCallback(async (rows, currentType) => {
    if (!rows || !rows.length) return;
    setZipLoading(true);
    setZipProgress(`กำลังเตรียมข้อมูล ${rows.length} รายการ...`);
    try {
      const [{ default: JSZip }, { generateReportPdfBuffer }] = await Promise.all([
        import('jszip'),
        import('./lib/reportPdfGenerator'),
      ]);

      const zip = new JSZip();
      const subfolderByType = currentType === ''; // เมื่อเลือก "ทั้งหมด" แยกโฟลเดอร์ย่อยตามประเภทภายใน pdf/ และ excel/

      const san = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '').trim();

      const getExcelUrl = (row) => {
        if (row.kind === 'bm')        return `/api/export-building-meter?week=${encodeURIComponent(row.week)}`;
        if (row.kind === 'mgfn')      return `/api/export-meter?month=${encodeURIComponent(row.ym)}`;
        if (row.kind === 'mgfn-year') return `/api/export-meter?year=${encodeURIComponent(row.year)}`;
        if (row.type === 'elec')      return null; // บริภัณฑ์ไฟฟ้าประจำปี ไม่มี Excel (มีเฉพาะ PDF)
        if (row.type === 'fpg')       return `/api/export-combined?date=${encodeURIComponent(row.date)}`;
        if (row.type === 'exit') {
          const p = new URLSearchParams({ date: row.date });
          if (row.filename) p.set('filename', row.filename);
          if (row.building) p.set('building', row.building);
          if (row.floor)    p.set('floor', row.floor);
          return `/api/export-exit?${p}`;
        }
        const p = new URLSearchParams({ type: row.type, date: row.date });
        if (row.filename) p.set('filename', row.filename);
        if (row.building) p.set('building', row.building);
        if (row.floor)    p.set('floor', row.floor);
        return `/api/export-list?${p}`;
      };

      const getStem = (row) => {
        if (row.kind === 'bm')        return `BuildingMeter_${row.week}`;
        if (row.kind === 'mgfn')      return `MeterGFN_${row.ym}`;
        if (row.kind === 'mgfn-year') return `MeterGFN_${row.year}_ALL`;
        if (row.type === 'fpg')       return `FPG_${row.date}`;
        if (row.type === 'elec') {
          const parts = ['ELEC', row.date, san(row.building)].filter(Boolean);
          return parts.join('_');
        }
        const parts = [String(row.type || 'report').toUpperCase(), row.date, san(row.building), san(row.floor)].filter(Boolean);
        return parts.join('_');
      };

      const folderOf = (row) => {
        if (row.kind === 'bm') return 'Meter-อาคาร';
        if (row.kind === 'mgfn' || row.kind === 'mgfn-year') return 'Meter-กฟน';
        if (row.type === 'elec') return 'elec';
        return row.type || 'other';
      };

      const usedPaths = new Set();
      const uniqueZipPath = (dir, stem, ext) => {
        let candidate = `${dir}/${stem}.${ext}`;
        let idx = 2;
        while (usedPaths.has(candidate)) {
          candidate = `${dir}/${stem}_${idx}.${ext}`;
          idx++;
        }
        usedPaths.add(candidate);
        return candidate;
      };

      let savedCount = 0;

      // 1) ดาวน์โหลด Excel ทั้งหมดที่ตรง filter ลงโฟลเดอร์ excel/
      const excelRows = rows.filter((r) => getExcelUrl(r));
      if (excelRows.length > 0) {
        setZipProgress(`กำลังโหลด Excel (0/${excelRows.length})...`);
        let doneExcel = 0;
        await Promise.all(
          excelRows.map(async (row) => {
            try {
              const res = await fetch(getExcelUrl(row));
              if (!res.ok) return;
              const buf = await res.arrayBuffer();
              const dir = subfolderByType ? `excel/${folderOf(row)}` : 'excel';
              zip.file(uniqueZipPath(dir, getStem(row), 'xlsx'), buf);
              savedCount++;
            } catch {} finally {
              doneExcel++;
              setZipProgress(`กำลังโหลด Excel (${doneExcel}/${excelRows.length})...`);
            }
          })
        );
      }

      // 2) สร้าง PDF ทีละรายการที่ตรง filter ลงโฟลเดอร์ pdf/
      const pdfCtx = {};
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        setZipProgress(`กำลังสร้าง PDF (${i + 1}/${rows.length})...`);
        try {
          const pdfBuf = await generateReportPdfBuffer(row, pdfCtx);
          if (pdfBuf && pdfBuf.byteLength > 0) {
            const dir = subfolderByType ? `pdf/${folderOf(row)}` : 'pdf';
            zip.file(uniqueZipPath(dir, getStem(row), 'pdf'), pdfBuf);
            savedCount++;
          }
        } catch (err) {
          console.warn('ZIP PDF generation skipped:', row, err);
        }
      }

      if (savedCount === 0) {
        alert('ไม่สามารถสร้างไฟล์ในเงื่อนไขที่เลือกได้');
        return;
      }

      setZipProgress('กำลังบีบอัดไฟล์ .zip...');
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const typeLabelMap = {
        fpg: 'FirePump-Generator',
        emergency: 'Emergency-Light',
        smoke: 'Smoke-Detector',
        exit: 'Exit-Sign',
        elec: 'บริภัณฑ์ไฟฟ้าประจำปี',
        'meter-gfn': 'Meter-กฟน',
        'building-meter': 'Meter-อาคาร',
      };
      const typePart = currentType ? (typeLabelMap[currentType] || currentType) : 'ทั้งหมด';
      const yearPart = selectedYear ? String(parseInt(selectedYear, 10) + 543) : 'ทุกปี';
      const monthPart = selectedMonth ? `-${selectedMonth}` : '';
      const bldPart = selectedBuilding ? `_${san(selectedBuilding)}` : '';
      a.download = `รายงาน_${typePart}_${yearPart}${monthPart}${bldPart}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert('ดาวน์โหลด ZIP ไม่สำเร็จ: ' + e.message);
    } finally {
      setZipLoading(false);
      setZipProgress('');
    }
  }, [selectedYear, selectedMonth, selectedBuilding]);

  // ── UI ใหม่ ───────────────────────────────────────────────────────────────
  // Report view: derive from URL ?view=report
  // ── Report state ──────────────────────────────────────────────────────────
  const [reportType, setReportType] = useState(''); // '' = ทั้งหมด

  const reportRows = useMemo(() => {
    if (!isReport) return [];
    const rows = [];
    const allInspectionTypes = ['fpg', 'emergency', 'smoke', 'exit', 'elec'];
    const types = reportType ? [reportType] : allInspectionTypes;
    if (!reportType || types.includes(reportType)) {
      for (const t of types) {
        if (!allInspectionTypes.includes(t)) continue;
        for (const d of (filteredDates || [])) {
          if (d.type !== t) continue;
          rows.push({ kind: 'inspection', type: t, ...d });
        }
      }
    }
    const skipSiteWideMeters = reportType === '' && !!selectedBuilding;
    if (!skipSiteWideMeters && (!reportType || reportType === 'building-meter')) {
      for (const w of filteredWeeks) rows.push({ kind: 'bm', ...w });
    }
    if (!skipSiteWideMeters && (!reportType || reportType === 'meter-gfn')) {
      const targetYears = selectedYear
        ? [selectedYear]
        : [...new Set([...availableYears, String(new Date().getFullYear())])].sort().reverse();
      for (const yr of targetYears) {
        const months = meterMonths[yr] || [];
        for (const ym of months) {
          const [, m] = ym.split('-');
          if (selectedMonth && m !== selectedMonth) continue;
          rows.push({ kind: 'mgfn', ym, label: `${THAI_MONTHS[parseInt(m, 10) - 1]} ${parseInt(yr, 10) + 543}` });
        }
        if (!selectedMonth && months.length > 0) {
          rows.push({
            kind: 'mgfn-year',
            year: yr,
            ym: `${yr}-99`,
            label: `รวมทั้งปี พ.ศ. ${parseInt(yr, 10) + 543}`
          });
        }
      }
    }
    return rows.sort((a, b) => {
      const da = a.date || a.week || a.ym || '';
      const db = b.date || b.week || b.ym || '';
      return db.localeCompare(da);
    });
  }, [isReport, reportType, filteredDates, filteredWeeks, meterMonths, selectedYear, selectedMonth, selectedBuilding, availableYears]);

  const TYPE_META = {
    fpg:       { icon: '🚒', label: 'Fire Pump & Generator' },
    emergency: { icon: '💡', label: 'Emergency Light' },
    smoke:     { icon: '🚨', label: 'Smoke Detector' },
    exit:      { icon: '🚪', label: 'Exit Sign' },
    'building-meter': { icon: '🏢', label: 'Meter อาคาร' },
    'meter-gfn':      { icon: '⚡', label: 'Meter กฟน.' },
    elec:             { icon: '📑', label: 'บริภัณฑ์ไฟฟ้าประจำปี' },
  };

  // ── รายการล่าสุด (5 รายการล่าสุด พร้อมดู/ดาวน์โหลด) — ภาพรวมต่อระบบย้ายไปหน้า /pm แล้ว ──
  const timeline = useMemo(() => {
    const items = [];
    for (const d of (dates || [])) {
      const meta = TYPE_META[d.type] || {};
      const stem = d.filename || `${d.type}_${d.date}`;
      const previewUrl = d.type === 'fpg'
        ? `/session?date=${d.date}`
        : `/report/${encodeURIComponent(stem)}${d._path ? `?path=${encodeURIComponent(d._path)}` : ''}`;
      const loc = [d.building, d.floor].filter(Boolean).join(' · ');
      items.push({
        kind: 'inspection',
        sort: d.date,
        when: fmtDate(d.date),
        icon: meta.icon || '📄',
        label: meta.label || d.type,
        detail: loc,
        previewUrl,
        raw: d,
      });
    }
    for (const w of weekRows) {
      items.push({
        kind: 'bm',
        sort: `${w.y}-${w.m}-15`,
        when: w.label,
        icon: '🏢',
        label: 'Meter อาคาร',
        detail: w.week,
        previewUrl: `/report/building-meter?week=${encodeURIComponent(w.week)}`,
        excelUrl: `/api/export-building-meter?week=${w.week}`,
        raw: w,
      });
    }
    return items.sort((a, b) => b.sort.localeCompare(a.sort)).slice(0, 5);
  }, [dates, weekRows]);

  return (
    <div className="root">
      <Sidenav notifProps={role !== 'visitor' ? { count: notifCount, unread: notifUnread, onOpen: openNotif } : null} />

      {/* ══ DESKTOP MAIN ══ */}
      <div className="page-main">

      {/* ── Header (mobile only) ── */}
      <header className="header">
        <Image src="/logo.png" alt="Veri" width={40} height={40} className="logo" priority />
        <div style={{flex:1}}>
          <h1 className="title">Facility Inspection</h1>
          <p className="subtitle">ระบบบันทึกการตรวจสอบ</p>
        </div>
        <div className="user-box">
          <button 
            className="icon-btn icon-btn--inspect" 
            title="แบบฟอร์มตรวจเช็ค (Inspection Sheets)" 
            onClick={() => router.push('/inspection-sheets')}>
            📋
          </button>
          {role !== 'visitor' && (
            <button className="notif-btn" title="สถานะคำขอ" onClick={openNotif}>
              {!notifUnread ? '📭' : '✉️'}
              {notifUnread && <span className="notif-badge">{notifCount}</span>}
            </button>
          )}
          {isAdmin && (
            <button className="icon-btn" title="ตั้งค่าระบบ / ลบรายงาน" onClick={() => router.push('/admin?tab=delete-reports')}>⚙️</button>
          )}
          <div className="profile-wrap">
            <button className="avatar-btn" onClick={() => setShowProfile(p => !p)}>
              {session?.user?.image
                ? <img src={session.user.image} alt="" className="avatar" referrerPolicy="no-referrer" />
                : <span className="avatar-fallback">{session?.user?.name?.[0] || '?'}</span>}
            </button>
            {showProfile && (
              <div className="profile-dropdown" onClick={() => setShowProfile(false)}>
                <p className="pd-name">{session?.user?.name || '-'}</p>
                <p className="pd-email">{session?.user?.email || '-'}</p>
                <div className={`pd-role role-chip--${role}`}>
                  {isAdmin ? '🔓 admin' : role === 'user' ? '✎ ผู้ใช้งาน' : '👁 ผู้เยี่ยมชม'}
                </div>
                <button className="pd-logout" onClick={() => signOut({ callbackUrl: '/login' })}>ออกจากระบบ</button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ── Confirm Delete Modal ── */}
      {confirmDelete && (
        <div className="overlay" onClick={() => setConfirmDelete(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <span className="modal__icon">🗑️</span>
            <h2 className="modal__title">ยืนยันการลบ</h2>
            <p className="modal__msg">ลบรายงาน <strong>{confirmDelete.type.toUpperCase()}</strong></p>
            <p className="modal__msg" style={{fontFamily:'var(--font-mono)',fontSize:13}}>{confirmDelete.date}{confirmDelete.building ? ` · ${confirmDelete.building}` : ''}</p>
            <p style={{color:'var(--status-fail)',fontSize:13,margin:'8px 0 16px'}}>⚠ ลบแล้วไม่สามารถกู้คืนได้</p>
            <div style={{display:'flex',gap:8}}>
              <button className="modal__close" style={{flex:1}} onClick={() => setConfirmDelete(null)}>ยกเลิก</button>
              <button className="modal__close" style={{flex:1,background:'var(--status-fail)',color:'#fff',border:'none'}} onClick={handleDelete}>ลบ</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Notification Panel ── */}
      {showNotif && (
        <div className="overlay" onClick={closeNotif}>
          <div className="notif-panel" onClick={e => e.stopPropagation()}>
            <div className="notif-hd">
              <span className="notif-hd-title">📬 {isAdmin ? 'การแจ้งเตือน & คำขอ' : 'สถานะคำขอ & ประวัติ'}</span>
              <div className="notif-hd-actions">
                {notifCount > 0 && (
                  <button className="notif-mark-all" onClick={markAllAsRead} title="ทำเครื่องหมายว่าอ่านแล้วทั้งหมด">
                    ✓ อ่านทั้งหมด
                  </button>
                )}
                <button className="notif-close" onClick={closeNotif} title="ปิด">✕</button>
              </div>
            </div>

            {/* Tabs */}
            <div className="notif-tabs">
              <button className={`notif-tab ${notifTab === 'delete' ? 'notif-tab--active' : ''}`}
                onClick={() => setNotifTab('delete')}>
                <span>🗑 คำขอลบ</span>
                {unreadDeleteCount > 0 && (
                  <span className="notif-tab-badge">{unreadDeleteCount}</span>
                )}
              </button>
              <button className={`notif-tab ${notifTab === 'edit' ? 'notif-tab--active' : ''}`}
                onClick={() => setNotifTab('edit')}>
                <span>✏️ ประวัติแก้ไข</span>
                {unreadEditCount > 0 && (
                  <span className="notif-tab-badge notif-tab-badge--blue">{unreadEditCount}</span>
                )}
              </button>
            </div>

            {/* Tab: Delete requests */}
            {notifTab === 'delete' && (
              <div className="notif-body">
                {notifRequests === null && <p className="notif-empty">⏳ กำลังโหลด...</p>}
                {notifRequests !== null && notifRequests.length === 0 && (
                  <div className="notif-empty-wrap">
                    <span style={{ fontSize: 32 }}>📭</span>
                    <p className="notif-empty">ไม่มีรายการคำขอลบ</p>
                  </div>
                )}
                {notifRequests?.map(r => {
                  const meta = TYPE_META[r.type] || {};
                  const isPending  = r.status === 'pending';
                  const isApproved = r.status === 'approved';
                  const isRejected = r.status === 'rejected';
                  const isUnread = !readNotifIds.has(r.id);
                  const loc = [r.building, r.floor].filter(Boolean).join(' · ');
                  return (
                    <div key={r.id} className={`notif-item notif-item--${r.status} ${isUnread ? 'notif-item--unread' : ''}`}>
                      <div className="notif-item-top">
                        <span className="notif-item-type">
                          {isUnread && <span className="notif-unread-dot" title="ยังไม่อ่าน">●</span>}
                          {meta.icon || '📄'} {meta.label || r.type?.toUpperCase()} · {r.date}
                        </span>
                        <div className="notif-item-badges">
                          {isUnread && (
                            <button className="notif-btn-read" title="ทำเครื่องหมายว่าอ่านแล้ว" onClick={() => markAsRead(r.id)}>
                              ✓ อ่านแล้ว
                            </button>
                          )}
                          <span className={`notif-status notif-status--${r.status}`}>
                            {isPending ? '⏳ รอดำเนินการ' : isApproved ? '✅ อนุมัติแล้ว' : '❌ ปฏิเสธ'}
                          </span>
                        </div>
                      </div>
                      {loc && <p className="notif-loc-txt">📍 อาคาร {loc}</p>}
                      <div className="notif-reason-box">
                        <span className="notif-reason-lbl">เหตุผลขอลบ:</span> {r.reason}
                      </div>
                      {isRejected && r.rejectReason && (
                        <div className="notif-reject-box-note">
                          <span>💬 <strong>Admin:</strong> {r.rejectReason}</span>
                        </div>
                      )}
                      <p className="notif-meta">
                        {r.requestedBy ? `โดย ${r.requestedBy} · ` : ''}{r.requestedAt?.slice(0, 16).replace('T', ' ')}
                      </p>

                      {/* admin actions */}
                      {isAdmin && isPending && rejectingId !== r.id && (
                        <div className="notif-actions">
                          <button className="notif-btn-approve" disabled={!!notifBusy} onClick={() => handleApprove(r.id)}>
                            {notifBusy === r.id ? '⏳ กำลังลบ...' : '✓ อนุมัติการลบ'}
                          </button>
                          <button className="notif-btn-reject" disabled={!!notifBusy} onClick={() => { setRejectingId(r.id); setRejectReason(''); }}>
                            ✕ ปฏิเสธ
                          </button>
                        </div>
                      )}
                      {isAdmin && isPending && rejectingId === r.id && (
                        <div className="notif-reject-box">
                          <input className="notif-reject-input" placeholder="ระบุเหตุผลที่ปฏิเสธ (ถ้ามี)"
                            value={rejectReason} onChange={e => setRejectReason(e.target.value)} autoFocus />
                          <div className="notif-actions">
                            <button className="notif-btn-reject-confirm" disabled={!!notifBusy} onClick={() => handleReject(r.id)}>
                              {notifBusy === r.id ? '⏳' : 'ยืนยันปฏิเสธ'}
                            </button>
                            <button className="notif-btn-cancel" onClick={() => { setRejectingId(null); setRejectReason(''); }}>
                              ยกเลิก
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Tab: Edit Logs */}
            {notifTab === 'edit' && (
              <div className="notif-body">
                {notifEditLogs === null && <p className="notif-empty">⏳ กำลังโหลด...</p>}
                {notifEditLogs !== null && notifEditLogs.length === 0 && (
                  <div className="notif-empty-wrap">
                    <span style={{ fontSize: 32 }}>📝</span>
                    <p className="notif-empty">ยังไม่มีประวัติการแก้ไขข้อมูล</p>
                  </div>
                )}
                {notifEditLogs?.map(item => {
                  const meta = TYPE_META[item.type] || {};
                  const isUnread = !readNotifIds.has(item.id);
                  const loc = [item.building, item.floor].filter(Boolean).join(' · ');
                  return (
                    <div key={item.id} className={`notif-item notif-item--edit ${isUnread ? 'notif-item--unread' : ''}`}>
                      <div className="notif-item-top">
                        <span className="notif-item-type">
                          {isUnread && <span className="notif-unread-dot" title="ยังไม่อ่าน">●</span>}
                          {meta.icon || '📄'} {meta.label || item.type?.toUpperCase()} · {item.date}
                        </span>
                        <div className="notif-item-badges">
                          {isUnread && (
                            <button className="notif-btn-read" title="ทำเครื่องหมายว่าอ่านแล้ว" onClick={() => markAsRead(item.id)}>
                              ✓ อ่านแล้ว
                            </button>
                          )}
                          <span className="notif-status notif-status--edit">✏️ แก้ไขแล้ว</span>
                        </div>
                      </div>
                      {loc && <p className="notif-loc-txt">📍 อาคาร {loc}</p>}
                      <div className="notif-reason-box">
                        <span className="notif-reason-lbl">เหตุผล:</span> {item.editReason}
                      </div>
                      {item.originalFilename !== item.newFilename && (
                        <p className="notif-edit-file">
                          <span className="notif-edit-orig">{item.originalFilename}</span>
                          <span className="notif-edit-arrow"> → </span>
                          <span className="notif-edit-new">{item.newFilename}</span>
                        </p>
                      )}
                      <p className="notif-meta">
                        {item.editedBy ? `โดย ${item.editedBy} · ` : ''}{item.editedAt?.slice(0, 16).replace('T', ' ')}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── User Delete Request Modal ── */}
      {deleteRequest && (
        <div className="overlay" onClick={() => { setDeleteRequest(null); setDeleteReason(''); }}>
          <div className="dr-modal" onClick={e => e.stopPropagation()}>

            {/* Header gradient */}
            <div className="dr-header">
              <div className="dr-header-icon">🗑️</div>
              <h2 className="dr-header-title">ขอลบรายงาน</h2>
              <p className="dr-header-sub">คำขอจะส่งให้ admin ตรวจสอบก่อนดำเนินการ</p>
            </div>

            {/* Report info chips */}
            <div className="dr-body">
              <div className="dr-chips">
                <span className="dr-chip dr-chip--type">{deleteRequest.type?.toUpperCase()}</span>
                <span className="dr-chip dr-chip--date">📅 {deleteRequest.date}</span>
                {deleteRequest.building && (
                  <span className="dr-chip dr-chip--loc">🏢 {deleteRequest.building}{deleteRequest.floor ? ` · ${deleteRequest.floor}` : ''}</span>
                )}
              </div>

              {/* Reason input */}
              <div className="dr-field">
                <label className="dr-label">
                  เหตุผลในการลบ
                  <span className="dr-required">*</span>
                </label>
                <textarea
                  className="dr-textarea"
                  rows={3}
                  placeholder="เช่น บันทึกข้อมูลผิด / ซ้ำกับรายการอื่น"
                  value={deleteReason}
                  onChange={e => setDeleteReason(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="dr-notice">
                <span className="dr-notice-dot">⏳</span>
                admin จะรับแจ้งและดำเนินการให้ — รายงานยังไม่ถูกลบจนกว่าจะได้รับอนุมัติ
              </div>

              {/* Actions */}
              <div className="dr-actions">
                <button className="dr-btn dr-btn--cancel"
                  onClick={() => { setDeleteRequest(null); setDeleteReason(''); }}>
                  ยกเลิก
                </button>
                <button className="dr-btn dr-btn--submit"
                  disabled={!deleteReason.trim() || requestingDelete}
                  onClick={handleDeleteRequest}>
                  {requestingDelete ? '⏳ กำลังส่ง...' : '📨 ส่งคำขอ'}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ── Banners ── */}
      {justSaved && (
        <div className="banner banner--green">
          ✓ บันทึกข้อมูลเรียบร้อย — ดาวน์โหลดได้ที่เมนูรายงาน
        </div>
      )}
      {githubOk === false && (
        <div className="banner banner--amber">
          ⚠ {githubError || 'GitHub token ยังไม่ได้ตั้งค่า'}
        </div>
      )}

      {/* ══ REPORT VIEW (desktop only, when ?view=report) ══ */}
      {isReport && (
        <div className="report-view">
          <div className="report-header">
            <button className="report-back" onClick={() => router.push('/')}>‹ กลับหน้าหลัก</button>
            <h2 className="report-title">📊 รายงานการตรวจสอบ</h2>
          </div>
          <div className="report-cats">
            {[
              { key: '', icon: '📋', label: 'ทั้งหมด' },
              { key: 'fpg',           icon: '🚒⚡', label: 'Fire Pump & Generator' },
              { key: 'emergency',     icon: '💡',   label: 'Emergency Light' },
              { key: 'smoke',         icon: '🚨',   label: 'Smoke Detector' },
              { key: 'exit',          icon: '🚪',   label: 'Exit Sign' },
              { key: 'elec',          icon: '⚡📋', label: 'บริภัณฑ์ไฟฟ้าประจำปี' },
              { key: 'meter-gfn',     icon: '⚡',   label: 'Meter กฟน.' },
              { key: 'building-meter',icon: '🏢',   label: 'Meter อาคาร' },
            ].map(({ key, icon, label }) => (
              <button key={key}
                className={`report-cat${reportType === key ? ' report-cat--active' : ''}`}
                onClick={() => setReportType(key)}>
                <span className="report-cat-icon">{icon}</span>
                <span className="report-cat-label">{label}</span>
              </button>
            ))}
          </div>
          <div className="report-filters">
            <div className="filter-col">
              <label className="filter-label">ปี</label>
              <select className="filter-select" value={selectedYear ?? ''} onChange={e => setSelectedYear(e.target.value)}>
                <option value="">ทั้งหมด</option>
                {availableYears.map(y => <option key={y} value={y}>{parseInt(y)+543}</option>)}
              </select>
            </div>
            <div className="filter-col">
              <label className="filter-label">เดือน</label>
              <select className="filter-select" value={selectedMonth} onChange={e => setSelectedMonth(e.target.value)}>
                <option value="">ทั้งหมด</option>
                {THAI_MONTHS.map((m,i) => <option key={i} value={String(i+1).padStart(2,'0')}>{m}</option>)}
              </select>
            </div>
            {(reportType === '' || ['fpg','emergency','smoke','exit','elec'].includes(reportType)) && (
              <div className="filter-col">
                <label className="filter-label">อาคาร</label>
                <select className="filter-select" value={selectedBuilding} onChange={e => setSelectedBuilding(e.target.value)}>
                  <option value="">ทั้งหมด</option>
                  {availableBuildings.map(b => <option key={b} value={b}>{getBuildingLabel(b)}</option>)}
                </select>
              </div>
            )}
          </div>
          <div className="report-count-row">
            <p className="report-count">{reportRows.length} รายการ</p>
            {reportRows.length > 0 && (
              <button
                className="btn-dl-zip"
                disabled={zipLoading}
                onClick={() => handleDownloadZip(reportRows, reportType)}
              >
                {zipLoading
                  ? `⏳ ${zipProgress || 'กำลังสร้าง ZIP...'}`
                  : `📦 ดาวน์โหลดตามตัวกรอง (${reportRows.length} รายการ · PDF+Excel .zip)`}
              </button>
            )}
          </div>
          <div className="report-list">
            {reportRows.length === 0 && <p className="history-empty">ไม่มีข้อมูลในเงื่อนไขนี้</p>}
            {reportRows.map((row, i) => {
              if (row.kind === 'inspection') {
                const meta = TYPE_META[row.type] || {};
                const loc = [row.building, row.floor].filter(Boolean).join(' · ');
                const stem = row.filename || `${row.type}_${row.date}`;
                const previewUrl = `/report/${encodeURIComponent(stem)}${row._path ? `?path=${encodeURIComponent(row._path)}` : ''}`;
                return (
                  <div key={i} className="report-row">
                    <span className="report-row-icon">{meta.icon}</span>
                    <div className="report-row-info">
                      <span className="report-row-type">{meta.label}</span>
                      <span className="report-row-loc">{loc || '–'}</span>
                      <span className="report-row-date">{row.date}</span>
                    </div>
                    <div className="hist-actions">
                      {row.type !== 'fpg' && (
                        <button className="btn-dl btn-dl--preview" onClick={() => router.push(previewUrl)}>
                          {row.type === 'elec' ? '📄 รายงาน PDF' : 'Preview'}
                        </button>
                      )}
                      {row.type !== 'elec' && (
                        <button className="btn-dl" onClick={() => handleDownload(row.date, row.type, row.filename, row.building, row.floor)}>⬇︎ Excel</button>
                      )}
                      {isAdmin ? (
                        <>
                          <button className="btn-edit" title="แก้ไข"
                            onClick={() => row.type === 'fpg'
                              ? router.push(`/session?date=${row.date}`)
                              : row.type === 'elec'
                              ? router.push(`/electrical-annual?filename=${encodeURIComponent(row.filename || '')}&edit=1`)
                              : router.push(`/form/${row.type}?date=${row.date}&filename=${encodeURIComponent(row.filename || '')}&edit=1`)}>
                            ✏️
                          </button>
                          <button className="btn-del" title="ลบ"
                            disabled={deleting === (row.filename || row.date)}
                            onClick={() => setConfirmDelete({ date: row.date, type: row.type, filename: row.filename, building: row.building, floor: row.floor, _sha: row._sha, _path: row._path })}>
                            {deleting === (row.filename || row.date) ? '⏳' : '🗑'}
                          </button>
                        </>
                      ) : role === 'user' && (
                        <>
                          <button className="btn-edit" title="แก้ไข"
                            onClick={() => row.type === 'fpg'
                              ? router.push(`/session?date=${row.date}`)
                              : row.type === 'elec'
                              ? router.push(`/electrical-annual?filename=${encodeURIComponent(row.filename || '')}&edit=1`)
                              : router.push(`/form/${row.type}?date=${row.date}&filename=${encodeURIComponent(row.filename || '')}&edit=1`)}>
                            ✏️
                          </button>
                          <button className="btn-del" title="ขอลบ"
                            onClick={() => { setDeleteRequest({ filename: row.filename, type: row.type, date: row.date, building: row.building, floor: row.floor }); setDeleteReason(''); }}>
                            🗑
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              }
              if (row.kind === 'bm') {
                return (
                  <div key={i} className="report-row">
                    <span className="report-row-icon">🏢</span>
                    <div className="report-row-info">
                      <span className="report-row-type">Meter อาคาร</span>
                      <span className="report-row-loc">{row.label}</span>
                      <span className="report-row-date">{row.week}</span>
                    </div>
                    <div className="hist-actions">
                      <button className="btn-dl btn-dl--preview" onClick={() => router.push(`/report/building-meter?week=${encodeURIComponent(row.week)}`)}>Preview</button>
                      <button className="btn-dl" onClick={() => { window.location.href = `/api/export-building-meter?week=${row.week}`; }}>⬇︎ Excel</button>
                    </div>
                  </div>
                );
              }
              if (row.kind === 'mgfn') {
                return (
                  <div key={i} className="report-row">
                    <span className="report-row-icon">⚡</span>
                    <div className="report-row-info">
                      <span className="report-row-type">Meter กฟน.</span>
                      <span className="report-row-loc">{row.label}</span>
                      <span className="report-row-date">{row.ym}</span>
                    </div>
                    <div className="hist-actions">
                      <button className="btn-dl" onClick={() => { window.location.href = `/api/export-meter?month=${row.ym}`; }}>⬇︎ Excel</button>
                    </div>
                  </div>
                );
              }
              if (row.kind === 'mgfn-year') {
                return (
                  <div key={i} className="report-row" style={{ borderLeft: '3px solid var(--accent)' }}>
                    <span className="report-row-icon">⚡</span>
                    <div className="report-row-info">
                      <span className="report-row-type">Meter กฟน. (รวมทั้งปี)</span>
                      <span className="report-row-loc">{row.label}</span>
                      <span className="report-row-date">{row.year}</span>
                    </div>
                    <div className="hist-actions">
                      <button className="btn-dl" onClick={() => { window.location.href = `/api/export-meter?year=${row.year}`; }}>⬇︎ Excel</button>
                    </div>
                  </div>
                );
              }
              return null;
            })}
          </div>
        </div>
      )}

      {!isReport && (<>
        {/* ── Header (desktop) ── */}
        <header className="desktop-hdr">
          <div className="dh-left">
            <h1 className="dh-title">🏠 หน้าแรก (เมนูลัด)</h1>
            <p className="dh-sub">Facility Inspection · ระบบบันทึกและตรวจสอบอุปกรณ์ประจำอาคาร</p>
          </div>
          <div className="dh-actions">
            {isAdmin && (
              <button className="dh-btn-dash" onClick={() => router.push('/admin?tab=delete-reports')} title="ไปหน้าตั้งค่าระบบและจัดการรายงาน">
                <span>⚙️</span> ตั้งค่าระบบ
              </button>
            )}
            {isAdmin && (
              <button className="dh-btn-dash" onClick={() => router.push('/admin')} title="ไปหน้าภาพรวมระบบ">
                <span>📈</span> ภาพรวมระบบ
              </button>
            )}
            <button className="dh-btn-report" onClick={() => router.push('/?view=report')} title="ดูรายงานทั้งหมด">
              <span>📊</span> รายงาน
            </button>
          </div>
        </header>

        <div className="home-dashboard">
          <div className="home-dash-col home-dash-col--left">
            <div className="dash-sec-hd">
              <span>⚡ เมนูลัดตรวจสอบ</span>
            </div>
            {/* ── Card launcher ── */}
            <main className="grid">

        {/* Card 1 — Fire Pump & Generator (ใหญ่ full-width) */}
        <button
          className="card card--fpg"
          onClick={() => router.push(`/session`)}>
          <span className="card__icon">🚒</span>
          <div className="card__body">
            <span className="card__title">Fire Pump &amp; Generator</span>
            <span className="card__sub">
              {hasDraft ? '💾 draft ค้างไว้' : 'ประจำสัปดาห์'}
            </span>
          </div>
          <span className="card__arrow">›</span>
        </button>

        {/* Card 2 — Emergency Light */}
        <button
          className="card card--emergency"
          onClick={() => router.push(`/form/emergency?date=${today}`)}>
          <span className="card__icon">💡</span>
          <div className="card__body">
            <span className="card__title">Emergency Light</span>
            <span className="card__sub">ไฟฉุกเฉิน</span>
          </div>
          <span className="card__arrow">›</span>
        </button>

        {/* Card 3 — Smoke Detector */}
        <button
          className="card card--smoke"
          onClick={() => router.push(`/form/smoke?date=${today}`)}>
          <span className="card__icon">🚨</span>
          <div className="card__body">
            <span className="card__title">Smoke Detector</span>
            <span className="card__sub">ตรวจจับควัน</span>
          </div>
          <span className="card__arrow">›</span>
        </button>

        {/* Card 3b — Exit Sign */}
        <button
          className="card card--exit"
          onClick={() => router.push(`/form/exit?date=${today}`)}>
          <span className="card__icon">🚪</span>
          <div className="card__body">
            <span className="card__title">Exit Sign</span>
            <span className="card__sub">ไฟทางออกฉุกเฉิน</span>
          </div>
          <span className="card__arrow">›</span>
        </button>

        {/* Card 3c — บริภัณฑ์ไฟฟ้าประจำปี */}
        <button
          className="card card--elec"
          onClick={() => router.push('/electrical-annual')}>
          <span className="card__icon">📑</span>
          <div className="card__body">
            <span className="card__title">บริภัณฑ์ไฟฟ้าประจำปี</span>
            <span className="card__sub">ส่งกรมสวัสดิ์</span>
          </div>
          <span className="card__arrow">›</span>
        </button>

        {/* Card 4 — Meter กฟน. */}
        <button
          className="card card--meter"
          onClick={() => router.push('/meter')}>
          <span className="card__icon">⚡</span>
          <div className="card__body">
            <span className="card__title">Meter กฟน.</span>
            <span className="card__sub">ค่ามิเตอร์รวม</span>
          </div>
          <span className="card__arrow">›</span>
        </button>

        {/* Card 4b — Meter อาคาร (เปิดฟอร์มบันทึกของช่างบน GitHub Pages) */}
        <button
          className="card card--bmeter"
          onClick={() => router.push('/building-meter')}>
          <span className="card__icon">🏢</span>
          <div className="card__body">
            <span className="card__title">Meter อาคาร</span>
            <span className="card__sub">รายอาคาร</span>
          </div>
          <span className="card__arrow">›</span>
        </button>

        {/* Card 5 — ใบเสนอแจ้งซ่อม */}
        <button
          className="card card--repair"
          onClick={() => router.push('/repair-proposal')}>
          <span className="card__icon">📝</span>
          <div className="card__body">
            <span className="card__title">ใบเสนอแจ้งซ่อม</span>
            <span className="card__sub">ขอซื้อ/เปลี่ยนทดแทน</span>
          </div>
          <span className="card__arrow">›</span>
        </button>

        {/* Card 6 — แบบฟอร์มตรวจเช็ค (Inspection Sheets) */}
        <button
          className="card card--inspect"
          onClick={() => router.push('/inspection-sheets')}>
          <span className="card__icon">📋</span>
          <div className="card__body">
            <span className="card__title">แบบฟอร์มตรวจเช็ค</span>
            <span className="card__sub">สร้างฟอร์ม &amp; บันทึกผล</span>
          </div>
          <span className="card__arrow">›</span>
        </button>

      </main>
          </div>

          <div className="home-dash-col home-dash-col--right">
            <div className="dash-sec-hd">
              <span>📋 สรุปสถานะ &amp; รายการล่าสุด</span>
            </div>
            {/* ── แถบสรุป: สถานะ PM · รายการล่าสุด (แสดง 5 รายการล่าสุดทันที) · รายงาน ── */}
            <section className="home-foot">
        <button className="foot-bar foot-bar--pm" onClick={() => router.push('/pm')}>
          <span className="foot-ico">🔧</span>
          <div className="foot-body">
            <span className="foot-title">สถานะ PM</span>
            <span className="foot-sub">
              <span className="foot-sub--desk">สรุปทุกระบบ · รอบเปลี่ยน/ตรวจใหญ่ · กดดูรายอาคาร</span>
              <span className="foot-sub--mob">สรุปทุกระบบ · รอบเปลี่ยน &amp; ตรวจใหญ่</span>
            </span>
          </div>
          <span className="foot-arrow">›</span>
        </button>

        <div className="recent-section">
          <div className="recent-header">
            <span className="foot-ico">🕑</span>
            <div className="foot-body">
              <span className="foot-title">รายการล่าสุด</span>
              <span className="foot-sub">{dates === null ? 'กำลังโหลด...' : `${timeline.length} รายการล่าสุด`}</span>
            </div>
          </div>
          <div className="dash-tl">
            {dates === null ? (
              <p className="dash-empty">กำลังโหลด...</p>
            ) : timeline.length === 0 ? (
              <p className="dash-empty">ยังไม่มีรายการ</p>
            ) : (
              timeline.map((t, i) => (
                <div key={i} className="tl-row">
                  <span className="tl-icon">{t.icon}</span>
                  <div className="tl-info">
                    <div className="tl-hdr">
                      <span className="tl-label">{t.label}</span>
                      <span className="tl-when">{t.when}</span>
                    </div>
                    {t.detail && <span className="tl-detail">{t.detail}</span>}
                  </div>
                  <div className="tl-actions">
                    {t.previewUrl && (
                      <button
                        type="button"
                        className="btn-tl btn-tl--preview"
                        onClick={() => router.push(t.previewUrl)}
                        title="ดูตัวอย่างรายงาน"
                      >
                        {t.raw?.type === 'elec' ? 'PDF' : 'Preview'}
                      </button>
                    )}
                    {((t.kind === 'bm') || (t.kind === 'inspection' && t.raw?.type !== 'elec')) && (
                      <button
                        type="button"
                        className="btn-tl btn-tl--dl"
                        onClick={() => {
                          if (t.kind === 'bm') {
                            window.location.href = t.excelUrl;
                          } else {
                            handleDownload(t.raw.date, t.raw.type, t.raw.filename, t.raw.building, t.raw.floor);
                          }
                        }}
                        title="ดาวน์โหลด Excel"
                      >
                        ⬇︎ Excel
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <button className="foot-bar foot-bar--report" onClick={() => router.push('/?view=report')}>
          <span className="foot-ico">📊</span>
          <div className="foot-body">
            <span className="foot-title">รายงาน</span>
            <span className="foot-sub">{dates === null ? 'กำลังโหลด...' : `${dates.length} รายการ · ดู/ดาวน์โหลด`}</span>
          </div>
          <span className="foot-arrow">›</span>
        </button>
      </section>
          </div>
        </div>

      {/* History panel เดิม — ปิดไว้ (รวมเข้าเมนูรายงาน /?view=report แล้ว) */}
      {false && (
        <section className="history-panel">
          {githubOk === false && <p className="history-empty">⚠ ต้องตั้งค่า GitHub token ก่อน</p>}
          {dates?.length === 0 && weekRows.length === 0 && <p className="history-empty">ยังไม่มีประวัติ</p>}

          {(dates?.length > 0 || weekRows.length > 0) && (
            <>
              <div className="filter-row">
                <div className="filter-col">
                  <label className="filter-label">ปี</label>
                  <select className="filter-select"
                    value={selectedYear ?? ''}
                    onChange={e => setSelectedYear(e.target.value)}>
                    <option value="">ทั้งหมด</option>
                    {availableYears.map(y => (
                      <option key={y} value={y}>{parseInt(y) + 543}</option>
                    ))}
                  </select>
                </div>
                <div className="filter-col">
                  <label className="filter-label">เดือน</label>
                  <select className="filter-select"
                    value={selectedMonth}
                    onChange={e => setSelectedMonth(e.target.value)}>
                    <option value="">ทั้งปี</option>
                    {THAI_MONTHS.map((mo, i) => (
                      <option key={i} value={String(i + 1).padStart(2, '0')}>{mo}</option>
                    ))}
                  </select>
                </div>
                {availableBuildings.length > 0 && (
                  <div className="filter-col">
                    <label className="filter-label">อาคาร</label>
                    <select className="filter-select"
                      value={selectedBuilding}
                      onChange={e => setSelectedBuilding(e.target.value)}>
                      <option value="">ทั้งหมด</option>
                      {availableBuildings.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <p className="filter-result">
                พบ {filteredDates.length + filteredWeeks.length} รายการ
                {selectedYear ? ` · ปี ${parseInt(selectedYear) + 543}` : ''}
                {selectedMonth ? ` · ${THAI_MONTHS[parseInt(selectedMonth) - 1]}` : ''}
                {selectedBuilding ? ` · ${selectedBuilding}` : ''}
              </p>
            </>
          )}

          {/* ── Grouped list ── */}
          {[
            { type: 'fpg',       icon: '🚒⚡', label: 'Fire Pump & Generator', accent: '#2563eb' },
            { type: 'emergency', icon: '💡',   label: 'Emergency Light',        accent: '#16a34a' },
            { type: 'smoke',     icon: '🚨',   label: 'Smoke Detector',         accent: '#0e7490' },
            { type: 'exit',      icon: '🚪',   label: 'Exit Sign',              accent: '#7c3aed' },
          ].map(({ type, icon, label, accent }) => {
            const group = filteredDates.filter(d => d.type === type);
            if (!group.length) return null;
            const isOpen = openGroups.has(type);
            return (
              <div key={type} className="hist-group">
                <button className="hist-group-hd" onClick={() => toggleGroup(type)}
                  style={{ borderLeft: `4px solid ${accent}` }}>
                  <span className="hist-group-icon">{icon}</span>
                  <span className="hist-group-label">{label}</span>
                  <span className="hist-group-count">{group.length}</span>
                  <span className="hist-group-arrow">{isOpen ? '⌄' : '›'}</span>
                </button>
                {isOpen && (
                  <button className="btn-dl-all"
                    style={{ borderLeft: `4px solid ${accent}` }}
                    onClick={() => handleDownloadAll(group, type)}>
                    ⬇︎ ดาวน์โหลดทั้งหมด ({group.length} ไฟล์)
                  </button>
                )}
                {isOpen && group.map(({ date, building, floor, filename, _sha, _path }) => {
                  const dlKey = filename || date;
                  const location = [building, floor].filter(Boolean).join(' · ');
                  const stem = filename || `${type}_${date}`;
                  const previewUrl = `/report/${encodeURIComponent(stem)}${_path ? `?path=${encodeURIComponent(_path)}` : ''}`;
                  return (
                    <div key={filename || `${type}_${date}`}
                      className={`hist-row ${date === today ? 'hist-row--today' : ''}`}>
                      <div className="hist-info">
                        {location && <span className="hist-location">{location}</span>}
                        <span className="hist-date">{date}{date === today ? ' · วันนี้' : ''}</span>
                      </div>
                      <div className="hist-actions">
                        <button className="btn-dl btn-dl--preview"
                          onClick={() => router.push(previewUrl)}>
                          Preview
                        </button>
                        <button className="btn-dl" disabled={!!downloading}
                          onClick={() => handleDownload(date, type, filename, building, floor)}>
                          {downloading === dlKey ? '⏳' : '⬇︎ Excel'}
                        </button>
                        {isAdmin ? (
                          <>
                            <button className="btn-edit"
                              onClick={() => type === 'fpg'
                                ? router.push(`/session?date=${date}`)
                                : router.push(`/form/${type}?date=${date}&filename=${encodeURIComponent(filename || '')}&edit=1`)}>
                              ✏️
                            </button>
                            <button className="btn-del"
                              disabled={deleting === dlKey}
                              onClick={() => setConfirmDelete({ date, type, filename, building, floor, _sha, _path })}>
                              {deleting === dlKey ? '⏳' : '🗑'}
                            </button>
                          </>
                        ) : role === 'user' && (
                          <>
                            <button className="btn-edit"
                              onClick={() => type === 'fpg'
                                ? router.push(`/session?date=${date}`)
                                : router.push(`/form/${type}?date=${date}&filename=${encodeURIComponent(filename || '')}&edit=1`)}>
                              ✏️
                            </button>
                            <button className="btn-del"
                              onClick={() => { setDeleteRequest({ filename, type, date, building, floor }); setDeleteReason(''); }}>
                              🗑
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}

          {/* Meter อาคาร — รายสัปดาห์จาก Energy-Dashboard */}
          {filteredWeeks.length > 0 && (
            <div className="hist-group">
              <button className="hist-group-hd" onClick={() => toggleGroup('building-meter')}
                style={{ borderLeft: '4px solid #6366f1' }}>
                <span className="hist-group-icon">🏢</span>
                <span className="hist-group-label">Meter อาคาร</span>
                <span className="hist-group-count">{filteredWeeks.length}</span>
                <span className="hist-group-arrow">{openGroups.has('building-meter') ? '⌄' : '›'}</span>
              </button>
              {openGroups.has('building-meter') && filteredWeeks.map(({ week, label }) => (
                <div key={week} className="hist-row">
                  <div className="hist-info">
                    <span className="hist-location">{label}</span>
                    <span className="hist-date">{week}</span>
                  </div>
                  <div className="hist-actions">
                    <button className="btn-dl btn-dl--preview"
                      onClick={() => router.push(`/report/building-meter?week=${encodeURIComponent(week)}`)}>
                      Preview
                    </button>
                    <button className="btn-dl" onClick={() => { window.location.href = `/api/export-building-meter?week=${week}`; }}>
                      ⬇︎ Excel
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Meter กฟน. — รายเดือน/รายปี */}
          {(() => {
            const yr = selectedYear || String(new Date().getFullYear());
            const months = meterMonths[yr];
            const isOpen = openGroups.has('meter-gfn');
            return (
              <div className="hist-group">
                <button className="hist-group-hd" onClick={() => toggleGroup('meter-gfn')}
                  style={{ borderLeft: '4px solid #d97706' }}>
                  <span className="hist-group-icon">⚡</span>
                  <span className="hist-group-label">Meter กฟน.</span>
                  <span className="hist-group-count">{months?.length ?? '…'}</span>
                  <span className="hist-group-arrow">{isOpen ? '⌄' : '›'}</span>
                </button>
                {isOpen && (
                  <button className="btn-dl-all"
                    style={{ borderLeft: '4px solid #d97706' }}
                    onClick={() => { window.location.href = `/api/export-meter?year=${yr}`; }}>
                    ⬇︎ Export รายปี {parseInt(yr) + 543}
                  </button>
                )}
                {isOpen && !months && (
                  <div className="hist-row"><span style={{ color: 'var(--ink-muted)', fontSize: 13 }}>กำลังโหลด...</span></div>
                )}
                {isOpen && months?.length === 0 && (
                  <div className="hist-row"><span style={{ color: 'var(--ink-muted)', fontSize: 13 }}>ไม่มีข้อมูลปีนี้</span></div>
                )}
                {isOpen && months?.map(ym => {
                  const [, m] = ym.split('-');
                  const label = `${THAI_MONTHS[parseInt(m) - 1]} ${parseInt(ym.slice(0, 4)) + 543}`;
                  return (
                    <div key={ym} className="hist-row">
                      <div className="hist-info">
                        <span className="hist-location">{label}</span>
                        <span className="hist-date">{ym}</span>
                      </div>
                      <div className="hist-actions">
                        <button className="btn-dl" onClick={() => { window.location.href = `/api/export-meter?month=${ym}`; }}>
                          ⬇︎ Excel
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </section>
      )}
      </>)}

      </div>{/* /page-main */}

      <style jsx>{`
        /* ─── Root ─── */
        .root {
          min-height: 100dvh;
          max-width: 480px;
          margin: 0 auto;
          padding-bottom: 40px;
          display: flex;
          flex-direction: column;
        }

        /* ─── page-main (mobile: normal flow; desktop: flex child of sidenav shell) ─── */
        .page-main { display: contents; }

        /* ════ DESKTOP ≥900px ════ */
        @media (min-width: 900px) {
          .root {
            max-width: none;
            flex-direction: row;
            align-items: stretch;
            padding-bottom: 0;
            min-height: 100dvh;
          }
          .page-main {
            display: flex;
            flex-direction: column;
            flex: 1;
            min-width: 0;
            overflow-y: auto;
            height: 100dvh;
            background: var(--bg-base);
          }
          .header { display: none; }
          .report-view { padding: 28px 32px; width: 100%; box-sizing: border-box; }
        }

        /* ─── Desktop Header ─── */
        .desktop-hdr {
          display: none;
        }
        @media (min-width: 900px) {
          .desktop-hdr {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 20px 32px 18px;
            border-bottom: 1px solid var(--border-hairline);
            background: var(--bg-surface);
            position: sticky;
            top: 0;
            z-index: 10;
            width: 100%;
            box-sizing: border-box;
            box-shadow: 0 1px 3px rgba(0,0,0,.06);
          }
          .dh-left { display: flex; flex-direction: column; gap: 2px; }
          .dh-title { font-size: 20px; font-weight: 800; color: var(--ink-primary); margin: 0; }
          .dh-sub   { font-size: 12px; color: var(--ink-muted); margin: 0; }
          .dh-actions { display: flex; align-items: center; gap: 10px; }
          .dh-btn-dash, .dh-btn-report {
            display: flex; align-items: center; gap: 6px;
            background: rgba(37,99,235,0.14); border: 1px solid rgba(59,130,246,0.35);
            color: #60a5fa; border-radius: 10px; padding: 7px 14px;
            font-size: 13px; font-weight: 700; cursor: pointer;
            transition: all .15s; font-family: inherit;
          }
          .dh-btn-dash:hover {
            background: rgba(37,99,235,0.25); color: #93c5fd; border-color: #60a5fa;
          }
          .dh-btn-report {
            background: rgba(34, 197, 94, 0.14);
            border-color: rgba(34, 197, 94, 0.35);
            color: #4ade80;
          }
          .dh-btn-report:hover {
            background: rgba(34, 197, 94, 0.25);
            color: #86efac;
            border-color: #4ade80;
          }
        }

        /* ─── Dashboard Section Header ─── */
        .dash-sec-hd {
          display: none;
        }
        @media (min-width: 900px) {
          .dash-sec-hd {
            display: flex;
            align-items: center;
            font-size: 13px;
            font-weight: 800;
            color: var(--ink-muted);
            text-transform: uppercase;
            letter-spacing: 0.04em;
            margin-bottom: 12px;
          }
        }

        /* ─── Home Dashboard Container ─── */
        .home-dashboard {
          display: flex;
          flex-direction: column;
          width: 100%;
          box-sizing: border-box;
        }
        .home-dash-col {
          display: contents;
        }

        /* Medium desktop (900px - 1079px): 3 columns of cards on top, full width status below */
        @media (min-width: 900px) and (max-width: 1079px) {
          .home-dashboard {
            padding: 22px 28px 40px;
            gap: 24px;
          }
          .home-dash-col {
            display: flex;
            flex-direction: column;
            width: 100%;
          }
          .grid {
            padding: 0;
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 12px;
            width: 100%;
            max-width: none;
          }
          .home-foot {
            padding: 0;
            width: 100%;
            max-width: none;
          }
        }

        /* Large desktop (≥1080px): 2 columns side-by-side filling the full screen */
        @media (min-width: 1080px) {
          .home-dashboard {
            display: grid;
            grid-template-columns: 1.15fr 1fr;
            gap: 28px;
            padding: 24px 32px 48px;
            width: 100%;
            box-sizing: border-box;
            align-items: start;
          }
          .home-dash-col {
            display: flex;
            flex-direction: column;
            min-width: 0;
            width: 100%;
          }
          .grid {
            padding: 0;
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 14px;
            width: 100%;
            max-width: none;
          }
          .home-foot {
            padding: 0;
            width: 100%;
            max-width: none;
            gap: 12px;
          }
        }

        /* ─── Header ─── */
        .header {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 22px 20px 18px;
          border-bottom: 1px solid var(--border-hairline);
        }
        .logo { border-radius: 10px; flex-shrink: 0; }
        .avatar { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 2px solid var(--border-strong); flex-shrink: 0; }
        .title {
          font-size: 20px;
          font-weight: 800;
          color: var(--ink-primary);
          margin: 0;
          line-height: 1.2;
          letter-spacing: -0.02em;
        }
        .subtitle {
          font-size: 13px;
          color: var(--ink-muted);
          margin: 2px 0 0;
        }

        /* ─── Banners ─── */
        .banner {
          padding: 10px 20px;
          font-size: 13px;
          font-weight: 500;
          border-bottom: 1px solid transparent;
        }
        .banner--green {
          background: var(--status-pass-bg);
          color: var(--status-pass);
          border-color: var(--status-pass);
        }
        .banner--amber {
          background: rgba(232,163,61,0.1);
          color: var(--status-warn);
          border-color: var(--status-warn);
        }

        /* ─── Grid ─── */
        .grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
          padding: 18px 16px 0;
        }

        /* ─── Cards ─── */
        .card {
          display: flex;
          align-items: center;
          gap: 10px;
          border: none;
          border-radius: 18px;
          padding: 14px 14px;
          cursor: pointer;
          text-align: left;
          transition: transform 0.12s, box-shadow 0.12s;
          -webkit-tap-highlight-color: transparent;
          position: relative;
          overflow: hidden;
          box-sizing: border-box;
          min-height: 78px;
          height: 100%;
        }
        .card:active { transform: scale(0.97); }

        /* FP&G — full width, Royal Blue gradient */
        .card--fpg {
          grid-column: 1 / -1;
          background: linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%);
          box-shadow: 0 8px 24px rgba(37,99,235,0.40);
          min-height: 84px;
          padding: 16px 18px;
          gap: 14px;
        }
        .card--fpg .card__title { color: #fff; font-size: 16px; font-weight: 800; }
        .card--fpg .card__sub   { color: rgba(255,255,255,0.8); font-size: 12px; }
        .card--fpg .card__icon  { font-size: 28px; width: 32px; text-align: center; }
        .card--fpg .card__arrow { color: rgba(255,255,255,0.7); }

        /* All other cards: uniform sizing */
        .card:not(.card--fpg) {
          min-height: 78px;
          padding: 13px 12px;
          gap: 10px;
        }
        .card:not(.card--fpg) .card__icon {
          font-size: 24px;
          width: 30px;
          text-align: center;
          flex-shrink: 0;
        }
        .card:not(.card--fpg) .card__title {
          font-size: 13.5px;
          font-weight: 700;
          line-height: 1.25;
          color: #fff;
        }
        .card:not(.card--fpg) .card__sub {
          font-size: 11px;
          line-height: 1.2;
          color: rgba(255,255,255,0.78);
        }
        .card:not(.card--fpg) .card__arrow {
          font-size: 20px;
          color: rgba(255,255,255,0.7);
          margin-left: auto;
          flex-shrink: 0;
        }

        /* Emergency Light — green */
        .card--emergency {
          background: linear-gradient(135deg, #14532d 0%, #16a34a 100%);
          box-shadow: 0 6px 18px rgba(22,163,74,0.35);
        }

        /* Smoke Detector — teal */
        .card--smoke {
          background: linear-gradient(135deg, #164e63 0%, #0e7490 100%);
          box-shadow: 0 6px 18px rgba(14,116,144,0.35);
        }

        /* Exit Sign — violet */
        .card--exit {
          background: linear-gradient(135deg, #4c1d95 0%, #7c3aed 100%);
          box-shadow: 0 6px 18px rgba(124,58,237,0.35);
        }

        /* บริภัณฑ์ไฟฟ้าประจำปี (ส่งกรมสวัสดิ์) — ruby / crimson */
        .card--elec {
          background: linear-gradient(135deg, #991b1b 0%, #e11d48 100%);
          box-shadow: 0 6px 18px rgba(225,29,72,0.35);
        }

        /* Meter กฟน. — amber */
        .card--meter {
          background: linear-gradient(135deg, #78350f 0%, #d97706 100%);
          box-shadow: 0 6px 18px rgba(217,119,6,0.35);
        }

        /* Meter อาคาร — indigo */
        .card--bmeter {
          background: linear-gradient(135deg, #3730a3 0%, #6366f1 100%);
          box-shadow: 0 6px 18px rgba(99,102,241,0.35);
        }

        .card--pm {
          grid-column: 1 / -1;
          background: linear-gradient(135deg, #0f766e 0%, #14b8a6 100%);
          box-shadow: 0 6px 18px rgba(20,184,166,0.35);
          min-height: 72px;
          gap: 12px;
        }
        .card--pm .card__icon  { font-size: 26px; }
        .card--pm .card__title { color: #fff; font-size: 15px; }
        .card--pm .card__sub   { color: rgba(255,255,255,0.75); }
        .card--pm .card__arrow { color: rgba(255,255,255,0.7); margin-left: auto; }

        /* ใบเสนอแจ้งซ่อม — ocean sky */
        .card--repair {
          grid-column: 1 / -1;
          background: linear-gradient(135deg, #0369a1 0%, #0284c7 100%);
          box-shadow: 0 6px 18px rgba(2,132,199,0.35);
          min-height: 72px;
          gap: 12px;
        }
        .card--repair .card__icon  { font-size: 26px; }
        .card--repair .card__title { color: #fff; font-size: 15px; }
        .card--repair .card__sub   { color: rgba(255,255,255,0.85); }
        .card--repair .card__arrow { color: rgba(255,255,255,0.7); margin-left: auto; }

        /* แบบฟอร์มตรวจเช็ค (Inspection Sheets) — Emerald Teal gradient */
        .card--inspect {
          grid-column: 1 / -1;
          background: linear-gradient(135deg, #059669 0%, #0d9488 100%);
          box-shadow: 0 6px 18px rgba(13,148,136,0.35);
          min-height: 72px;
          gap: 12px;
        }
        .card--inspect .card__icon  { font-size: 26px; }
        .card--inspect .card__title { color: #fff; font-size: 15px; }
        .card--inspect .card__sub   { color: rgba(255,255,255,0.88); }
        .card--inspect .card__arrow { color: rgba(255,255,255,0.7); margin-left: auto; }

        /* History — dark */
        .card--history {
          grid-column: 1 / -1;
          background: var(--bg-surface-raised);
          border: 1px solid var(--border-hairline);
          box-shadow: 0 2px 8px rgba(0,0,0,0.12);
        }
        .card--history .card__icon  { font-size: 26px; }
        .card--history .card__title { color: var(--ink-primary); font-size: 16px; }
        .card--history .card__sub   { color: var(--ink-muted); }
        .card--history .card__arrow { color: var(--ink-muted); margin-left: auto; }

        /* Card internals */
        .card__icon { flex-shrink: 0; }
        .card__body {
          display: flex;
          flex-direction: column;
          gap: 3px;
          flex: 1;
          min-width: 0;
        }
        .card__title {
          font-weight: 700;
          line-height: 1.2;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .card__sub { font-size: 12px; }
        .card__arrow {
          font-size: 22px;
          font-weight: 300;
          flex-shrink: 0;
          line-height: 1;
        }
        .card__badge {
          position: absolute;
          top: 12px;
          right: 12px;
          font-size: 11px;
          font-weight: 700;
          background: rgba(255,255,255,0.22);
          color: #fff;
          border-radius: 8px;
          padding: 2px 8px;
          letter-spacing: 0.04em;
        }

        /* ─── Building Status Panel ─── */
        .status-panel {
          margin: 14px 16px 0;
          background: var(--bg-surface);
          border: 1px solid var(--border-hairline);
          border-radius: 16px;
          overflow: hidden;
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .status-title {
          font-size: 13px;
          font-weight: 700;
          color: var(--status-warn);
          margin: 0 0 8px;
        }
        .status-header-row, .status-row {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 3px 0;
        }
        .status-header-row {
          border-bottom: 1px solid var(--border-hairline);
          padding-bottom: 6px;
          margin-bottom: 2px;
          font-size: 12px;
          font-weight: 700;
          color: var(--ink-muted);
        }
        .status-col-b { flex: 1; font-size: 13px; font-weight: 700; color: var(--ink-primary); }
        .status-col { width: 72px; text-align: center; font-size: 13px; }
        .status-legend { font-size: 11px; color: var(--ink-muted); margin: 6px 0 0; }

        /* ─── History Panel ─── */
        .history-panel {
          margin: 14px 16px 0;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .history-empty {
          padding: 10px 16px;
          font-size: 14px;
          color: var(--ink-muted);
          margin: 0;
        }

        /* ─── Filter bar ─── */
        .filter-row {
          display: flex;
          gap: 10px;
        }
        .filter-col {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 4px;
          min-width: 0;
        }
        .filter-label {
          font-size: 11px;
          font-weight: 700;
          color: var(--ink-muted);
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }
        .filter-select {
          width: 100%;
          padding: 8px 10px;
          border-radius: 10px;
          border: 1.5px solid var(--border-strong);
          background: var(--bg-surface-raised);
          font-size: 13px;
          font-weight: 600;
          color: var(--ink-primary);
          appearance: auto;
        }
        .filter-result {
          font-size: 12px;
          color: var(--ink-muted);
          margin: 0;
        }

        /* Group */
        .hist-group {
          background: var(--bg-surface);
          border: 1px solid var(--border-hairline);
          border-radius: 16px;
          overflow: hidden;
        }
        .hist-group-hd {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 14px;
          background: var(--bg-surface-raised);
          border: none;
          cursor: pointer;
          text-align: left;
          -webkit-tap-highlight-color: transparent;
        }
        .hist-group-icon { font-size: 18px; flex-shrink: 0; }
        .hist-group-label {
          flex: 1;
          font-size: 14px;
          font-weight: 700;
          color: var(--ink-primary);
        }
        .hist-group-count {
          font-size: 12px;
          font-weight: 600;
          background: var(--border-hairline);
          color: var(--ink-muted);
          border-radius: 20px;
          padding: 2px 8px;
        }
        .hist-group-arrow {
          font-size: 18px;
          color: var(--ink-muted);
          line-height: 1;
          flex-shrink: 0;
        }

        /* Rows */
        .hist-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 10px 14px;
          border-top: 1px solid var(--border-hairline);
        }
        .hist-row--today { background: rgba(37,99,235,0.07); }
        .hist-info { display: flex; flex-direction: column; gap: 2px; }
        .hist-location {
          font-size: 13px;
          font-weight: 600;
          color: var(--ink-primary);
        }
        .hist-date {
          font-family: var(--font-mono);
          font-size: 11px;
          color: var(--ink-muted);
        }
        .hist-actions { display: flex; gap: 6px; flex-shrink: 0; }
        .btn-dl {
          background: #217346;
          color: #fff;
          border: none;
          border-radius: 10px;
          padding: 6px 12px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          flex-shrink: 0;
          white-space: nowrap;
        }
        .btn-dl--preview {
          background: #38bdf8;
        }
        .btn-dl-all {
          display: block;
          width: calc(100% - 2px);
          margin: 0 1px 4px;
          padding: 8px 14px;
          background: #f0fdf4;
          color: #15803d;
          border: 1px dashed #86efac;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          text-align: left;
        }
        .btn-dl-all:hover { background: #dcfce7; }
        .btn-dl:disabled { opacity: 0.5; }
        .btn-edit {
          background: var(--bg-surface-raised);
          border: 1px solid var(--border-strong);
          border-radius: 10px;
          padding: 6px 10px;
          font-size: 13px;
          cursor: pointer;
          flex-shrink: 0;
        }
        .btn-del {
          background: var(--status-fail-bg);
          color: var(--status-fail);
          border: 1px solid var(--status-fail);
          border-radius: 10px;
          padding: 6px 10px;
          font-size: 13px;
          cursor: pointer;
          flex-shrink: 0;
        }
        .btn-del:disabled { opacity: 0.5; }

        /* ─── Home Dashboard ─── */
        .dash { padding: 18px 16px 4px; display: flex; flex-direction: column; gap: 6px; }
        .dash-h { font-size: 14px; font-weight: 800; color: var(--ink-primary); margin: 12px 0 4px; }
        .dash-h:first-child { margin-top: 0; }
        .dash-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .dash-card { display: flex; gap: 10px; padding: 12px; background: var(--bg-surface);
          border: 1px solid var(--border-hairline); border-radius: 14px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
        .dash-card-icon { font-size: 22px; flex-shrink: 0; }
        .dash-card-body { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
        .dash-card-title { font-size: 12px; font-weight: 700; color: var(--ink-primary);
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .dash-card-l1 { font-size: 11px; color: var(--ink-secondary); }
        .recent-section {
          display: flex;
          flex-direction: column;
          background: var(--bg-surface);
          border: 1px solid var(--border-hairline);
          border-radius: 14px;
          overflow: hidden;
          box-shadow: 0 1px 4px rgba(0,0,0,0.06);
        }
        .recent-header {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 12px 16px;
          background: var(--bg-surface-raised);
          border-bottom: 1px solid var(--border-hairline);
        }
        .dash-tl { display: flex; flex-direction: column; background: var(--bg-surface); }
        .tl-row {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 14px;
          border-top: 1px solid var(--border-hairline);
          min-width: 0;
        }
        .tl-row:first-child { border-top: none; }
        .tl-icon { font-size: 18px; flex-shrink: 0; width: 24px; text-align: center; }
        .tl-info { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
        .tl-hdr { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
        .tl-label {
          font-size: 13px;
          font-weight: 700;
          color: var(--ink-primary);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tl-when { font-size: 11px; color: var(--ink-muted); white-space: nowrap; }
        .tl-detail {
          font-size: 11px;
          color: var(--ink-muted);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tl-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        .btn-tl {
          padding: 5px 9px;
          border-radius: 8px;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
          border: none;
          font-family: inherit;
          line-height: 1.2;
          transition: opacity 0.12s, transform 0.1s;
        }
        .btn-tl:active { transform: scale(0.96); }
        .btn-tl--preview {
          background: rgba(56, 189, 248, 0.15);
          color: #38bdf8;
          border: 1px solid rgba(56, 189, 248, 0.35);
        }
        .btn-tl--preview:hover {
          background: #38bdf8;
          color: #0b1329;
        }
        .btn-tl--dl {
          background: #217346;
          color: #ffffff;
          border: 1px solid #2e8b57;
        }
        .btn-tl--dl:hover {
          background: #1e6b40;
        }
        .dash-empty { padding: 16px; font-size: 13px; color: var(--ink-muted); text-align: center; margin: 0; }

        /* ── Home foot bars (สถานะ PM · รายการล่าสุด · รายงาน) ── */
        .home-foot { display: flex; flex-direction: column; gap: 10px; padding: 4px 16px 8px; }
        .foot-bar { display: flex; align-items: center; gap: 12px; padding: 14px 16px; width: 100%;
          background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: 14px;
          cursor: pointer; text-align: left; font-family: inherit; box-shadow: 0 1px 3px rgba(0,0,0,0.05);
          -webkit-tap-highlight-color: transparent; }
        .foot-bar:hover { background: var(--bg-surface-raised); }
        .foot-ico { font-size: 22px; flex-shrink: 0; width: 26px; text-align: center; }
        .foot-body { display: flex; flex-direction: column; gap: 1px; flex: 1; min-width: 0; }
        .foot-title { font-size: 14px; font-weight: 700; color: var(--ink-primary); }
        .foot-sub { font-size: 11px; color: var(--ink-muted); }
        .foot-arrow { font-size: 18px; color: var(--ink-muted); flex-shrink: 0; }
        .foot-bar--pm { background: linear-gradient(135deg, #0f766e 0%, #14b8a6 100%); border-color: transparent;
          box-shadow: 0 6px 18px rgba(20,184,166,0.35); }
        .foot-bar--pm .foot-title { color: #fff; }
        .foot-bar--pm .foot-sub { color: rgba(255,255,255,0.8); }
        .foot-bar--pm .foot-arrow { color: rgba(255,255,255,0.8); }

        /* ─── Report View ─── */
        .report-view { padding: 16px; }
        .report-header { margin-bottom: 16px; }
        .report-back { background: none; border: none; color: var(--accent); font-size: 13px;
          font-weight: 600; cursor: pointer; padding: 0 0 8px; font-family: inherit; }
        .report-title  { font-size: 20px; font-weight: 800; color: var(--ink-primary); margin: 0 0 16px; }
        .report-cats {
          display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px;
        }
        .report-cat {
          display: flex; align-items: center; gap: 6px;
          padding: 8px 14px; border: 1.5px solid var(--border-hairline);
          border-radius: 999px; background: var(--bg-surface);
          cursor: pointer; font-size: 13px; font-weight: 600; color: var(--ink-primary);
          transition: background 0.12s, border-color 0.12s;
          -webkit-tap-highlight-color: transparent;
        }
        .report-cat:hover { background: var(--bg-surface-raised); }
        .report-cat--active { background: rgba(37,99,235,0.12); border-color: var(--accent-strong); color: var(--accent-strong); }
        .report-cat-icon  { font-size: 16px; line-height: 1; }
        .report-cat-label { white-space: nowrap; }
        .report-filters {
          display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 12px;
        }
        .report-filters .filter-col { flex: 1; min-width: 140px; max-width: 220px; }
        .report-count-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
        .report-count { font-size: 12px; color: var(--ink-muted); margin: 0; }
        .btn-dl-zip {
          padding: 7px 14px; border-radius: 10px; border: 1.5px solid var(--accent);
          background: var(--accent); color: #fff; font-size: 13px; font-weight: 700;
          cursor: pointer; white-space: nowrap; transition: opacity .12s;
        }
        .btn-dl-zip:disabled { opacity: .6; cursor: default; }
        .report-list  { display: flex; flex-direction: column; gap: 6px; }
        .report-row {
          display: flex; align-items: center; gap: 12px;
          padding: 10px 14px;
          background: var(--bg-surface);
          border: 1px solid var(--border-hairline);
          border-radius: 12px;
        }
        .report-row-icon { font-size: 20px; flex-shrink: 0; width: 28px; text-align: center; }
        .report-row-info { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        .report-row-type { font-size: 13px; font-weight: 700; color: var(--ink-primary); }
        .report-row-loc  { font-size: 12px; color: var(--ink-secondary); }
        .report-row-date { font-size: 11px; color: var(--ink-muted); font-family: var(--font-mono); }

        /* ─── Coming Soon Modal ─── */
        .overlay {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,0.55);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 999;
          padding: 24px;
        }
        .modal {
          background: var(--bg-surface);
          border-radius: 24px;
          padding: 32px 24px;
          width: 100%;
          max-width: 320px;
          text-align: center;
          box-shadow: 0 20px 60px rgba(0,0,0,0.4);
        }
        .modal__icon { font-size: 52px; display: block; margin-bottom: 12px; }
        .modal__title {
          font-size: 20px;
          font-weight: 800;
          color: var(--ink-primary);
          margin: 0 0 8px;
        }
        .modal__msg {
          font-size: 15px;
          color: var(--ink-secondary);
          margin: 0 0 4px;
        }
        .modal__sub {
          font-size: 22px;
          font-weight: 800;
          color: var(--ink-muted);
          letter-spacing: 0.04em;
          margin: 0 0 24px;
        }
        .modal__close {
          width: 100%;
          padding: 13px;
          background: var(--bg-surface-raised);
          border: 1px solid var(--border-strong);
          border-radius: 14px;
          font-size: 15px;
          font-weight: 600;
          color: var(--ink-primary);
          cursor: pointer;
        }
        /* ─── Delete-Request Modal ─── */
        .dr-modal {
          background: var(--bg-surface);
          border: 1px solid var(--border-strong);
          border-radius: 24px;
          width: 100%;
          max-width: 340px;
          overflow: hidden;
          box-shadow: 0 24px 64px rgba(0,0,0,0.6), 0 0 0 1px rgba(37,99,235,0.15);
        }
        .dr-header {
          background: linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 60%, #2563eb 100%);
          padding: 28px 24px 22px;
          text-align: center;
          position: relative;
        }
        .dr-header::after {
          content: '';
          position: absolute;
          bottom: 0; left: 0; right: 0;
          height: 1px;
          background: rgba(255,255,255,0.1);
        }
        .dr-header-icon {
          font-size: 40px;
          line-height: 1;
          margin-bottom: 10px;
          filter: drop-shadow(0 2px 8px rgba(0,0,0,0.4));
        }
        .dr-header-title {
          font-size: 20px;
          font-weight: 800;
          color: #fff;
          margin: 0 0 6px;
          letter-spacing: -0.02em;
        }
        .dr-header-sub {
          font-size: 13px;
          color: rgba(255,255,255,0.7);
          margin: 0;
          line-height: 1.4;
        }
        .dr-body {
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .dr-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .dr-chip {
          font-size: 12px;
          font-weight: 700;
          border-radius: 99px;
          padding: 4px 12px;
          border: 1px solid;
          letter-spacing: 0.02em;
        }
        .dr-chip--type {
          background: rgba(37,99,235,0.15);
          color: var(--accent-strong);
          border-color: rgba(37,99,235,0.4);
        }
        .dr-chip--date {
          background: var(--bg-surface-raised);
          color: var(--ink-secondary);
          border-color: var(--border-strong);
        }
        .dr-chip--loc {
          background: var(--bg-surface-raised);
          color: var(--ink-secondary);
          border-color: var(--border-strong);
        }
        .dr-field {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .dr-label {
          font-size: 13px;
          font-weight: 700;
          color: var(--ink-secondary);
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .dr-required {
          color: var(--status-fail);
          font-size: 15px;
          line-height: 1;
        }
        .dr-textarea {
          width: 100%;
          padding: 12px 14px;
          border-radius: 12px;
          border: 1.5px solid var(--border-strong);
          background: var(--bg-input);
          color: var(--ink-primary);
          font-size: 14px;
          font-family: inherit;
          resize: vertical;
          min-height: 80px;
          transition: border-color 0.15s;
          box-sizing: border-box;
          line-height: 1.5;
        }
        .dr-textarea:focus {
          outline: none;
          border-color: var(--accent-strong);
          box-shadow: 0 0 0 3px rgba(37,99,235,0.2);
        }
        .dr-notice {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          font-size: 12px;
          color: var(--ink-muted);
          background: var(--bg-surface-raised);
          border-radius: 10px;
          padding: 10px 12px;
          line-height: 1.5;
        }
        .dr-notice-dot { flex-shrink: 0; }
        .dr-actions {
          display: grid;
          grid-template-columns: 1fr 1.4fr;
          gap: 8px;
        }
        .dr-btn {
          padding: 13px 16px;
          border-radius: 14px;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
          transition: opacity 0.15s, transform 0.1s;
          font-family: inherit;
          border: none;
        }
        .dr-btn:active { transform: scale(0.97); }
        .dr-btn--cancel {
          background: var(--bg-surface-raised);
          color: var(--ink-secondary);
          border: 1px solid var(--border-strong);
        }
        .dr-btn--submit {
          background: linear-gradient(135deg, #dc2626, #b91c1c);
          color: #fff;
          box-shadow: 0 4px 14px rgba(220,38,38,0.35);
        }
        .dr-btn--submit:disabled {
          opacity: 0.45;
          box-shadow: none;
          cursor: not-allowed;
        }

        .user-box { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
        .role-chip { font-size: 11px; font-weight: 700; border-radius: 8px; padding: 4px 8px; white-space: nowrap; }
        .role-chip--admin   { background: rgba(240,70,70,0.12);  color: var(--status-fail); border: 1px solid var(--status-fail); }
        .role-chip--user    { background: var(--status-pass-bg);  color: var(--status-pass); border: 1px solid var(--status-pass); }
        .role-chip--visitor { background: var(--bg-surface-raised); color: var(--ink-muted); border: 1px solid var(--border-strong); }
        .profile-wrap { position: relative; }
        .avatar-btn { background: none; border: none; cursor: pointer; padding: 0; display: flex; }
        .avatar-fallback { width: 32px; height: 32px; border-radius: 50%; background: var(--accent); color: #fff; font-weight: 700; font-size: 14px; display: flex; align-items: center; justify-content: center; }
        .profile-dropdown {
          position: absolute; right: 0; top: calc(100% + 8px); z-index: 100;
          background: var(--bg-surface, #111d32); border: 1px solid var(--border-hairline, #334155);
          border-radius: 14px; padding: 14px 16px; min-width: 210px;
          box-shadow: 0 12px 40px rgba(0,0,0,0.35);
          display: flex; flex-direction: column; gap: 4px;
        }
        .pd-name { margin: 0; font-size: 14px; font-weight: 700; color: var(--ink-primary); }
        .pd-email { margin: 0; font-size: 11px; color: var(--ink-muted); margin-bottom: 6px; }
        .pd-role { display: inline-block; align-self: flex-start; font-size: 11px; font-weight: 700; border-radius: 8px; padding: 3px 8px; margin-bottom: 8px; }
        .pd-logout { background: none; border: 1px solid var(--border-strong); border-radius: 8px; padding: 6px 12px; font-size: 12px; color: var(--ink-muted); cursor: pointer; font-family: inherit; text-align: left; }
        .pd-logout:hover { color: var(--status-fail); border-color: var(--status-fail); }
        .notif-btn { position: relative; background: none; border: none; font-size: 18px; cursor: pointer; padding: 4px 6px; border-radius: 8px; line-height: 1; }
        .notif-badge { position: absolute; top: 0; right: 0; background: var(--status-fail); color: #fff; border-radius: 99px; font-size: 10px; font-weight: 800; min-width: 16px; height: 16px; display: flex; align-items: center; justify-content: center; padding: 0 3px; transform: translate(30%,-20%); }
        .notif-panel { background: var(--bg-surface); border: 1px solid var(--border-strong); border-radius: 20px; width: 100%; max-width: 440px; max-height: 82dvh; overflow-y: auto; box-shadow: 0 20px 60px rgba(0,0,0,0.5); display: flex; flex-direction: column; }
        .notif-hd { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px 14px; border-bottom: 1px solid var(--border-hairline); position: sticky; top: 0; background: var(--bg-surface); border-radius: 20px 20px 0 0; z-index: 10; }
        .notif-hd-title { font-size: 15px; font-weight: 800; color: var(--ink-primary); display: flex; align-items: center; gap: 6px; }
        .notif-hd-actions { display: flex; align-items: center; gap: 8px; }
        .notif-mark-all { background: rgba(37,99,235,0.12); border: 1px solid rgba(37,99,235,0.3); color: var(--accent-strong); font-size: 11px; font-weight: 700; border-radius: 8px; padding: 4px 8px; cursor: pointer; transition: background 0.12s; }
        .notif-mark-all:hover { background: rgba(37,99,235,0.22); }
        .notif-close { background: none; border: none; font-size: 16px; cursor: pointer; color: var(--ink-muted); padding: 4px 6px; border-radius: 6px; }
        .notif-close:hover { color: var(--ink-primary); background: var(--bg-surface-raised); }
        .notif-tabs { display: flex; border-bottom: 1px solid var(--border-hairline); padding: 0 10px; gap: 6px; background: var(--bg-surface); position: sticky; top: 53px; z-index: 9; }
        .notif-tab { flex: 1; padding: 12px 10px; background: none; border: none; border-bottom: 2.5px solid transparent; font-size: 13px; font-weight: 700; color: var(--ink-muted); cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; transition: color .15s; margin-bottom: -1px; }
        .notif-tab--active { color: var(--accent-strong); border-bottom-color: var(--accent-strong); }
        .notif-tab-badge { background: var(--status-fail); color: #fff; border-radius: 99px; font-size: 10px; font-weight: 800; min-width: 18px; height: 18px; display: flex; align-items: center; justify-content: center; padding: 0 5px; }
        .notif-tab-badge--blue { background: var(--accent); }
        .notif-body { display: flex; flex-direction: column; }
        .notif-empty-wrap { padding: 40px 20px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 8px; }
        .notif-empty { color: var(--ink-muted); font-size: 13px; margin: 0; }
        .notif-item { padding: 14px 18px; border-bottom: 1px solid var(--border-hairline); display: flex; flex-direction: column; gap: 6px; transition: background 0.12s; }
        .notif-item:hover { background: rgba(255,255,255,0.015); }
        .notif-item--unread { background: rgba(37,99,235,0.05); border-left: 3px solid var(--accent); }
        .notif-item--approved { opacity: 0.8; }
        .notif-item-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
        .notif-item-type { font-size: 13px; font-weight: 700; color: var(--ink-primary); line-height: 1.4; display: flex; align-items: center; gap: 4px; }
        .notif-unread-dot { color: var(--accent); font-size: 10px; line-height: 1; flex-shrink: 0; }
        .notif-item-badges { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
        .notif-btn-read { background: var(--bg-surface-raised); border: 1px solid var(--border-strong); color: var(--ink-secondary); font-size: 10px; font-weight: 700; border-radius: 6px; padding: 2px 7px; cursor: pointer; transition: all 0.12s; white-space: nowrap; }
        .notif-btn-read:hover { background: var(--status-pass-bg); border-color: var(--status-pass); color: var(--status-pass); }
        .notif-loc-txt { font-size: 12px; color: var(--ink-secondary); margin: 0; }
        .notif-status { font-size: 11px; font-weight: 700; border-radius: 8px; padding: 3px 8px; white-space: nowrap; flex-shrink: 0; }
        .notif-status--pending  { background: rgba(217,119,6,0.12); color: var(--status-warn); border: 1px solid var(--status-warn); }
        .notif-status--approved { background: var(--status-pass-bg); color: var(--status-pass); border: 1px solid var(--status-pass); }
        .notif-status--rejected { background: var(--status-fail-bg); color: var(--status-fail); border: 1px solid var(--status-fail); }
        .notif-status--edit { background: rgba(37,99,235,0.12); color: var(--accent-strong); border: 1px solid rgba(37,99,235,0.3); }
        .notif-reason-box { font-size: 12px; color: var(--ink-primary); background: var(--bg-surface-raised); border: 1px solid var(--border-hairline); padding: 8px 10px; border-radius: 8px; line-height: 1.5; }
        .notif-reason-lbl { color: var(--ink-muted); font-weight: 700; }
        .notif-reject-box-note { font-size: 12px; color: var(--status-fail); background: var(--status-fail-bg); border: 1px solid rgba(240,70,70,0.3); padding: 6px 10px; border-radius: 8px; }
        .notif-meta { font-size: 11px; color: var(--ink-muted); margin: 2px 0 0; }
        .notif-actions { display: flex; gap: 8px; margin-top: 6px; }
        .notif-btn-approve { flex: 1.2; padding: 8px 12px; border-radius: 10px; border: none; background: var(--status-pass); color: #fff; font-size: 13px; font-weight: 700; cursor: pointer; }
        .notif-btn-approve:disabled { opacity: 0.5; cursor: default; }
        .notif-btn-reject { flex: 0.8; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--status-fail); background: var(--status-fail-bg); color: var(--status-fail); font-size: 13px; font-weight: 700; cursor: pointer; }
        .notif-btn-reject:disabled { opacity: 0.5; cursor: default; }
        .notif-reject-box { margin-top: 8px; display: flex; flex-direction: column; gap: 8px; background: var(--bg-surface-raised); padding: 10px; border-radius: 10px; border: 1px solid var(--border-strong); }
        .notif-reject-input { width: 100%; padding: 8px 10px; border-radius: 8px; border: 1.5px solid var(--border-strong); background: var(--bg-input); color: var(--ink-primary); font-size: 13px; box-sizing: border-box; }
        .notif-btn-reject-confirm { flex: 1; padding: 8px 12px; border-radius: 8px; border: none; background: var(--status-fail); color: #fff; font-size: 13px; font-weight: 700; cursor: pointer; }
        .notif-btn-cancel { flex: 1; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--bg-surface); color: var(--ink-secondary); font-size: 13px; font-weight: 600; cursor: pointer; }
        .notif-item--edit { background: rgba(37,99,235,0.03); }
        .notif-edit-file { font-size: 11px; font-family: var(--font-mono); color: var(--ink-muted); margin: 3px 0; word-break: break-all; line-height: 1.5; }
        .notif-edit-orig { color: var(--status-fail); }
        .notif-edit-arrow { color: var(--ink-muted); }
        .notif-edit-new { color: var(--status-pass); }
        .icon-btn { background: none; border: none; font-size: 16px; cursor: pointer; padding: 4px 6px; border-radius: 8px; color: var(--ink-muted); }
        .icon-btn--inspect {
          background: rgba(16, 185, 129, 0.16);
          border: 1px solid rgba(16, 185, 129, 0.45);
          color: #34d399;
          font-size: 17px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 32px;
          height: 32px;
          border-radius: 8px;
          padding: 0;
          transition: all 0.15s ease;
        }
        .icon-btn--inspect:hover {
          background: rgba(16, 185, 129, 0.32);
          transform: translateY(-1px);
        }
        .admin-badge {
          background: none;
          border: none;
          font-size: 18px;
          cursor: pointer;
          padding: 4px 6px;
          border-radius: 8px;
          color: var(--ink-muted);
          flex-shrink: 0;
        }
        .admin-badge--on {
          background: rgba(240,70,70,0.12);
          color: var(--status-fail);
          font-size: 13px;
          font-weight: 700;
          border: 1px solid var(--status-fail);
          padding: 4px 10px;
        }
        .admin-input {
          width: 100%;
          padding: 12px 14px;
          border-radius: 10px;
          border: 1.5px solid var(--border-strong);
          background: var(--bg-input);
          color: var(--ink-primary);
          font-size: 16px;
          outline: none;
        }
        .admin-input:focus { border-color: var(--accent); }

        .foot-sub--mob { display: none; }
        .foot-sub--desk { display: inline; }

        @media (max-width: 640px) {
          .foot-sub--mob { display: inline; }
          .foot-sub--desk { display: none; }

          .grid {
            padding: 12px 12px 0;
            gap: 10px;
          }
          .card:not(.card--fpg) {
            padding: 10px 10px;
            gap: 8px;
            min-height: 68px;
          }
          .card:not(.card--fpg) .card__arrow {
            display: none !important;
          }
          .card:not(.card--fpg) .card__icon {
            font-size: 20px;
            width: 24px;
          }
          .card:not(.card--fpg) .card__title {
            font-size: 12px;
            line-height: 1.25;
            white-space: normal;
            word-break: break-word;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
          }
          .card:not(.card--fpg) .card__sub {
            font-size: 10px;
            line-height: 1.2;
            opacity: 0.85;
          }
          .card--fpg {
            padding: 12px 14px;
            min-height: 72px;
            gap: 12px;
          }
          .card--fpg .card__title {
            font-size: 14.5px;
          }
          .card--fpg .card__sub {
            font-size: 11px;
          }
          .card--repair,
          .card--inspect {
            padding: 12px 14px;
            min-height: 68px;
            gap: 10px;
          }
          .card--repair .card__title,
          .card--inspect .card__title {
            font-size: 14px;
          }
          .card--repair .card__sub,
          .card--inspect .card__sub {
            font-size: 11px;
          }
          .header {
            padding: 12px 14px 10px;
            gap: 10px;
          }
          .header .logo {
            width: 34px;
            height: 34px;
          }
          .header .title {
            font-size: 16px;
            line-height: 1.2;
          }
          .header .subtitle {
            font-size: 11px;
          }
          .user-box {
            gap: 6px;
          }
          .home-foot {
            padding: 4px 12px 20px;
            gap: 8px;
          }
          .foot-bar {
            padding: 11px 12px;
            gap: 10px;
          }
          .foot-title {
            font-size: 13.5px;
          }
          .foot-sub {
            font-size: 11px;
            line-height: 1.25;
          }
          .foot-ico {
            font-size: 20px;
            width: 22px;
          }
          .recent-header {
            padding: 10px 12px;
            gap: 10px;
          }
          .tl-row {
            padding: 9px 12px;
            gap: 8px;
          }
          .tl-icon {
            font-size: 16px;
            width: 20px;
          }
          .tl-hdr {
            gap: 4px;
          }
          .tl-label {
            font-size: 12px;
            max-width: 140px;
          }
          .tl-when {
            font-size: 10px;
          }
          .tl-detail {
            font-size: 10.5px;
          }
          .tl-actions {
            gap: 4px;
          }
          .btn-tl {
            padding: 4px 7px;
            font-size: 10.5px;
            border-radius: 6px;
          }
          .report-view {
            padding: 14px 12px;
          }
          .report-cats {
            overflow-x: auto;
            flex-wrap: nowrap;
            padding-bottom: 6px;
            -webkit-overflow-scrolling: touch;
          }
          .report-cat {
            padding: 6px 12px;
            font-size: 12px;
            flex-shrink: 0;
          }
          .report-row {
            padding: 9px 10px;
            gap: 8px;
          }
          .report-row-icon {
            font-size: 18px;
            width: 22px;
          }
          .report-row-type {
            font-size: 12.5px;
          }
          .report-row-loc {
            font-size: 11px;
          }
          .report-row-date {
            font-size: 10px;
          }
          .hist-actions .btn-dl,
          .hist-actions .btn-edit,
          .hist-actions .btn-del {
            padding: 4px 7px;
            font-size: 11px;
          }
        }
      `}</style>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={
      <div style={{ minHeight:'100dvh', display:'flex', alignItems:'center', justifyContent:'center', color:'var(--ink-muted)' }}>
        กำลังโหลด...
      </div>
    }>
      <HomePageInner />
    </Suspense>
  );
}
