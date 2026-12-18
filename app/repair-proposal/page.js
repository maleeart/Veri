'use client';

import { useState, useEffect, useMemo, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Sidenav from '../components/Sidenav';

function getDocYear(item) {
  if (!item) return null;
  if (item.docDate) {
    const match = String(item.docDate).match(/(25\d{2}|20\d{2})/);
    if (match) {
      let y = parseInt(match[1], 10);
      if (y < 2500) y += 543;
      return String(y);
    }
  }
  if (item.docDateISO) {
    const y = parseInt(String(item.docDateISO).slice(0, 4), 10);
    if (!isNaN(y)) return String(y > 2500 ? y : y + 543);
  }
  if (item.refNo) {
    const matchRef = String(item.refNo).match(/^REP-(\d{2})-/i);
    if (matchRef) {
      return '25' + matchRef[1];
    }
  }
  if (item.createdAt) {
    const y = new Date(item.createdAt).getFullYear();
    if (!isNaN(y)) return String(y > 2500 ? y : y + 543);
  }
  return null;
}

function compareRefNo(aRef, bRef) {
  if (!aRef && !bRef) return 0;
  if (!aRef) return 1;
  if (!bRef) return -1;
  return String(aRef).localeCompare(String(bRef), undefined, { numeric: true, sensitivity: 'base' });
}

function getDocTimestamp(item) {
  if (!item) return 0;
  if (item.createdAt) {
    const t = new Date(item.createdAt).getTime();
    if (!isNaN(t)) return t;
  }
  if (item.docDateISO) {
    const t = new Date(item.docDateISO).getTime();
    if (!isNaN(t)) return t;
  }
  if (item.docDate) {
    const m = String(item.docDate).match(/(\d{1,2})\s*([^\s\d]+)\s*(\d{4})/);
    if (m) {
      let day = parseInt(m[1], 10);
      let monthName = m[2];
      let year = parseInt(m[3], 10);
      if (year > 2500) year -= 543;
      const thaiMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
      let monthIdx = thaiMonths.findIndex(tm => monthName.includes(tm.replace('.', '')));
      if (monthIdx === -1) monthIdx = 0;
      return new Date(year, monthIdx, day).getTime();
    }
  }
  return 0;
}

function formatShortDate(item) {
  if (!item) return '';
  if (item.docDate) return item.docDate;
  if (item.docDateISO) {
    const parts = item.docDateISO.split('-');
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10) + 543;
      return `${parseInt(parts[2], 10)}/${parseInt(parts[1], 10)}/${y}`;
    }
    return item.docDateISO;
  }
  if (item.createdAt) {
    try {
      const d = new Date(item.createdAt);
      return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {}
  }
  return '';
}

function sortProposals(items, sortBy) {
  return [...items].sort((a, b) => {
    if (sortBy === 'ref_asc') {
      let cmp = compareRefNo(a.refNo, b.refNo);
      if (cmp === 0) cmp = getDocTimestamp(a) - getDocTimestamp(b);
      return cmp;
    }
    if (sortBy === 'date_desc') {
      let cmp = getDocTimestamp(b) - getDocTimestamp(a);
      if (cmp === 0) cmp = compareRefNo(b.refNo, a.refNo);
      return cmp;
    }
    if (sortBy === 'date_asc') {
      let cmp = getDocTimestamp(a) - getDocTimestamp(b);
      if (cmp === 0) cmp = compareRefNo(a.refNo, b.refNo);
      return cmp;
    }
    // default: ref_desc (เลขที่ใบงาน ล่าสุด -> เก่าสุด)
    let cmp = compareRefNo(b.refNo, a.refNo);
    if (cmp === 0) cmp = getDocTimestamp(b) - getDocTimestamp(a);
    return cmp;
  });
}

function RepairProposalListInner() {
  const router = useRouter();
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === 'admin';
  const [proposals, setProposals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedDoc, setSelectedDoc] = useState('all');
  const [selectedBuilding, setSelectedBuilding] = useState('all');
  const [selectedYear, setSelectedYear] = useState('all');
  const [sortBy, setSortBy] = useState('ref_desc');
  const [deletingRef, setDeletingRef] = useState(null);
  const [updatingStatusRef, setUpdatingStatusRef] = useState(null);
  const [poModalItem, setPoModalItem] = useState(null);
  const [poNumberInput, setPoNumberInput] = useState('');
  const [poNoteInput, setPoNoteInput] = useState('');
  const [completeModalItem, setCompleteModalItem] = useState(null);
  const [completionNoteInput, setCompletionNoteInput] = useState('');

  // Fetch proposals from API
  const fetchProposals = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/repair-proposals', { cache: 'no-store' });
      const json = await res.json();
      if (json && json.proposals) {
        setProposals(json.proposals);
      }
    } catch (err) {
      console.error('Fetch proposals error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProposals();
  }, []);

  const handleUpdatePoStatus = async (refNo, nextStatus, poNumber = '', poNote = '', completionNote = '') => {
    setUpdatingStatusRef(refNo);
    try {
      const res = await fetch('/api/repair-proposals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          refNo,
          status: nextStatus,
          poNumber,
          poNote,
          completionNote
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && data.proposal) {
        setProposals(prev => prev.map(p => (p.refNo === refNo ? { ...p, ...data.proposal } : p)));
        setPoModalItem(null);
        setPoNumberInput('');
        setPoNoteInput('');
        setCompleteModalItem(null);
        setCompletionNoteInput('');
      } else {
        alert('อัปเดตสถานะไม่สำเร็จ: ' + (data?.error || 'กรุณาลองใหม่อีกครั้ง'));
      }
    } catch (err) {
      alert('เกิดข้อผิดพลาดในการเชื่อมต่อ');
    } finally {
      setUpdatingStatusRef(null);
    }
  };

  const handleDelete = async (refNo) => {
    if (!confirm(`ยืนยันการลบใบเสนอแจ้งซ่อมเลขที่ ${refNo} ใช่หรือไม่?`)) return;
    setDeletingRef(refNo);
    try {
      const res = await fetch(`/api/repair-proposals?refNo=${encodeURIComponent(refNo)}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setProposals(prev => prev.filter(p => p.refNo !== refNo));
      } else {
        alert('ลบไม่สำเร็จ: ' + (data?.error || 'กรุณาลองใหม่อีกครั้ง'));
      }
    } catch (err) {
      alert('เกิดข้อผิดพลาดในการเชื่อมต่อ');
    } finally {
      setDeletingRef(null);
    }
  };

  // Available options for dropdown filters
  const availableDocs = useMemo(() => {
    const list = proposals.map(p => ({
      refNo: p.refNo,
      jobTitle: p.jobTitle || 'ไม่มีชื่อระบุ',
      date: p.docDate || p.docDateISO || '',
      displayDate: formatShortDate(p),
      item: p
    }));

    return list.sort((a, b) => {
      if (sortBy === 'ref_asc') {
        let cmp = compareRefNo(a.refNo, b.refNo);
        if (cmp === 0) cmp = getDocTimestamp(a.item) - getDocTimestamp(b.item);
        return cmp;
      }
      if (sortBy === 'date_desc') {
        let cmp = getDocTimestamp(b.item) - getDocTimestamp(a.item);
        if (cmp === 0) cmp = compareRefNo(b.refNo, a.refNo);
        return cmp;
      }
      if (sortBy === 'date_asc') {
        let cmp = getDocTimestamp(a.item) - getDocTimestamp(b.item);
        if (cmp === 0) cmp = compareRefNo(a.refNo, b.refNo);
        return cmp;
      }
      // default: ref_desc
      let cmp = compareRefNo(b.refNo, a.refNo);
      if (cmp === 0) cmp = getDocTimestamp(b.item) - getDocTimestamp(a.item);
      return cmp;
    });
  }, [proposals, sortBy]);

  const availableBuildings = useMemo(() => {
    const set = new Set();
    proposals.forEach(p => {
      p.surveyPoints?.forEach(sp => {
        if (sp.building && sp.building.trim()) {
          set.add(sp.building.trim());
        }
      });
    });
    return Array.from(set).sort();
  }, [proposals]);

  const availableYears = useMemo(() => {
    const set = new Set();
    proposals.forEach(p => {
      const y = getDocYear(p);
      if (y) set.add(y);
    });
    return Array.from(set).sort().reverse();
  }, [proposals]);

  const hasActiveFilter = selectedDoc !== 'all' || statusFilter !== 'all' || selectedBuilding !== 'all' || selectedYear !== 'all' || search.trim() !== '' || sortBy !== 'ref_desc';

  const handleResetFilters = () => {
    setSelectedDoc('all');
    setStatusFilter('all');
    setSelectedBuilding('all');
    setSelectedYear('all');
    setSearch('');
    setSortBy('ref_desc');
  };

  // Filtered and sorted proposals
  const filteredProposals = useMemo(() => {
    const matched = proposals.filter(item => {
      // 1. Doc selection filter
      if (selectedDoc !== 'all' && item.refNo !== selectedDoc) {
        return false;
      }

      // 2. Status filter
      const itemStatus = item.status || 'pending_approval';
      if (statusFilter !== 'all' && itemStatus !== statusFilter) {
        return false;
      }

      // 3. Building filter
      if (selectedBuilding !== 'all') {
        const hasBuilding = item.surveyPoints?.some(sp => sp.building && sp.building.trim() === selectedBuilding);
        if (!hasBuilding) return false;
      }

      // 4. Year filter
      if (selectedYear !== 'all') {
        const itemYear = getDocYear(item);
        if (itemYear !== selectedYear) return false;
      }

      // 5. Search text query
      const q = search.trim().toLowerCase();
      if (q) {
        const matchSearch =
          (item.refNo && item.refNo.toLowerCase().includes(q)) ||
          (item.fmRefNo && item.fmRefNo.toLowerCase().includes(q)) ||
          (item.poNumber && item.poNumber.toLowerCase().includes(q)) ||
          (item.jobTitle && item.jobTitle.toLowerCase().includes(q)) ||
          (item.inspector?.name && item.inspector.name.toLowerCase().includes(q)) ||
          (item.surveyPoints && item.surveyPoints.some(sp => sp.building && sp.building.toLowerCase().includes(q)));
        if (!matchSearch) return false;
      }

      return true;
    });

    return sortProposals(matched, sortBy);
  }, [proposals, selectedDoc, statusFilter, selectedBuilding, selectedYear, search, sortBy]);

  // Statistics
  const totalCount = proposals.length;
  const pendingCount = proposals.filter(p => p.status === 'pending_approval' || !p.status).length;
  const approvedCount = proposals.filter(p => p.status === 'approved').length;
  const poIssuedCount = proposals.filter(p => p.status === 'po_issued').length;
  const completedCount = proposals.filter(p => p.status === 'completed').length;
  const totalDefectPoints = proposals.reduce((acc, p) => acc + (p.surveyPoints?.length || 0), 0);

  return (
    <div className="sn-shell" style={{ minHeight: '100vh', background: 'var(--bg-base, #0c1220)', color: 'var(--ink-primary, #eef2ff)' }}>
      <Sidenav />
      
      <main className="sn-shell-main" style={{ flex: 1, padding: '24px 28px', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16, marginBottom: 24 }}>
          <div>
            <button
              type="button"
              onClick={() => router.push('/')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                marginBottom: 10,
                padding: '6px 14px',
                borderRadius: 9999,
                background: 'rgba(30, 41, 59, 0.75)',
                border: '1.5px solid rgba(148, 163, 184, 0.35)',
                color: '#cbd5e1',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ‹ กลับหน้าหลัก
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 32 }}>📝</span>
              <div>
                <h1 style={{ fontSize: 24, fontWeight: 800, color: 'var(--ink-primary, #eef2ff)', margin: 0 }}>
                  ใบเสนอแจ้งซ่อม / เปลี่ยนทดแทนอุปกรณ์
                </h1>
                <p style={{ fontSize: 13, color: 'var(--ink-secondary, #94a3c4)', margin: '4px 0 0' }}>
                  ระบบจัดทำ จัดเก็บ และตรวจสอบประวัติใบเสนอจัดซื้อเปลี่ยนอุปกรณ์/อะไหล่สำหรับแก้ไขงาน
                </p>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {isAdmin && (
              <button 
                onClick={() => router.push('/repair-proposal/new?admin=1')}
                title="ตั้งค่าระบบแอดมิน (หัวกระดาษบริษัท, ลายเซ็นผู้อนุมัติ, รหัสเอกสาร และรับรองเอกสาร)"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1.5px solid rgba(245, 158, 11, 0.45)',
                  color: '#fbbf24',
                  fontWeight: 700,
                  fontSize: 14,
                  padding: '9.5px 16px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(245, 158, 11, 0.15)',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(245, 158, 11, 0.25)';
                  e.currentTarget.style.borderColor = 'rgba(245, 158, 11, 0.65)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'rgba(245, 158, 11, 0.14)';
                  e.currentTarget.style.borderColor = 'rgba(245, 158, 11, 0.45)';
                }}>
                <span style={{ fontSize: 16 }}>⚙️</span>
                <span>ตั้งค่าระบบแอดมิน</span>
              </button>
            )}

            <button 
              onClick={() => router.push('/repair-proposal/new')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: 'var(--accent, #2563eb)',
                color: 'white',
                fontWeight: 700,
                fontSize: 14,
                padding: '10px 18px',
                borderRadius: 8,
                border: 'none',
                cursor: 'pointer',
                boxShadow: '0 2px 10px rgba(37, 99, 235, 0.35)',
                transition: 'background 0.15s'
              }}>
              <span>➕ สร้างใบเสนอซ่อมใหม่</span>
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 14, marginBottom: 24 }}>
          <div style={{ background: 'var(--bg-surface, #111d32)', border: '1px solid var(--border-hairline, #1e2e4a)', borderRadius: 12, padding: '16px 18px', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }}>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary, #94a3c4)', fontWeight: 600 }}>ใบเสนอทั้งหมด</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--ink-primary, #eef2ff)', marginTop: 4 }}>{totalCount} <span style={{ fontSize: 14, fontWeight: 500 }}>ฉบับ</span></div>
          </div>
          <div style={{ background: 'var(--bg-surface, #111d32)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: 12, padding: '16px 18px', boxShadow: '0 2px 8px rgba(0,0,0,0.2)', borderLeft: '4px solid #f59e0b' }}>
            <div style={{ fontSize: 12, color: '#fcd34d', fontWeight: 600 }}>รอพิจารณาอนุมัติ</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: '#fbbf24', marginTop: 4 }}>{pendingCount} <span style={{ fontSize: 14, fontWeight: 500 }}>ฉบับ</span></div>
          </div>
          <div style={{ background: 'var(--bg-surface, #111d32)', border: '1px solid rgba(34, 197, 94, 0.3)', borderRadius: 12, padding: '16px 18px', boxShadow: '0 2px 8px rgba(0,0,0,0.2)', borderLeft: '4px solid #22c55e' }}>
            <div style={{ fontSize: 12, color: '#86efac', fontWeight: 600 }}>อนุมัติเรียบร้อย</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: '#4ade80', marginTop: 4 }}>{approvedCount} <span style={{ fontSize: 14, fontWeight: 500 }}>ฉบับ</span></div>
          </div>
          <div style={{ background: 'var(--bg-surface, #111d32)', border: '1px solid rgba(139, 92, 246, 0.35)', borderRadius: 12, padding: '16px 18px', boxShadow: '0 2px 8px rgba(0,0,0,0.2)', borderLeft: '4px solid #8b5cf6' }}>
            <div style={{ fontSize: 12, color: '#ddd6fe', fontWeight: 600 }}>ดำเนินการแล้ว (ออก PO)</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: '#c4b5fd', marginTop: 4 }}>{poIssuedCount} <span style={{ fontSize: 14, fontWeight: 500 }}>ฉบับ</span></div>
          </div>
          <div style={{ background: 'var(--bg-surface, #111d32)', border: '1px solid rgba(20, 184, 166, 0.35)', borderRadius: 12, padding: '16px 18px', boxShadow: '0 2px 8px rgba(0,0,0,0.2)', borderLeft: '4px solid #14b8a6' }}>
            <div style={{ fontSize: 12, color: '#99f6e4', fontWeight: 600 }}>เปลี่ยนเสร็จ / ปิดงานแล้ว</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: '#2dd4bf', marginTop: 4 }}>{completedCount} <span style={{ fontSize: 14, fontWeight: 500 }}>ฉบับ</span></div>
          </div>
          <div style={{ background: 'var(--bg-surface, #111d32)', border: '1px solid rgba(59, 130, 246, 0.3)', borderRadius: 12, padding: '16px 18px', boxShadow: '0 2px 8px rgba(0,0,0,0.2)', borderLeft: '4px solid #3b82f6' }}>
            <div style={{ fontSize: 12, color: '#93c5fd', fontWeight: 600 }}>รวมจุดสำรวจชำรุด</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: '#60a5fa', marginTop: 4 }}>{totalDefectPoints} <span style={{ fontSize: 14, fontWeight: 500 }}>จุด</span></div>
          </div>
        </div>

        {/* Filter and Search Bar with Dropdown Lists */}
        <div style={{ 
          background: 'var(--bg-surface, #111d32)', 
          border: '1px solid var(--border-hairline, #1e2e4a)', 
          borderRadius: 12, 
          padding: '16px 18px', 
          marginBottom: 20, 
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12
        }}>
          {/* Row 1: Search input + Actions */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 10, flex: 1, minWidth: 260 }}>
              <div style={{ position: 'relative', width: '100%' }}>
                <input 
                  type="text" 
                  placeholder="🔍 ค้นหาเลขที่ใบแจ้งซ่อม, ชื่องาน, รหัสอาคาร, หรือชื่อผู้แจ้ง..." 
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '9px 32px 9px 14px',
                    borderRadius: 8,
                    border: '1px solid var(--border-strong, #2d3f5e)',
                    background: 'var(--bg-input, #080e1a)',
                    color: 'var(--ink-primary, #eef2ff)',
                    fontSize: 13,
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    title="ล้างข้อความค้นหา"
                    style={{
                      position: 'absolute',
                      right: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--ink-secondary, #94a3c4)',
                      cursor: 'pointer',
                      fontSize: 12,
                      padding: 2
                    }}>
                    ✕
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {hasActiveFilter && (
                <button
                  onClick={handleResetFilters}
                  title="ล้างตัวกรองทั้งหมดกลับสู่ค่าเริ่มต้น"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 13px',
                    borderRadius: 8,
                    border: '1px solid rgba(239, 68, 68, 0.45)',
                    background: 'rgba(239, 68, 68, 0.12)',
                    color: '#f87171',
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s'
                  }}>
                  <span>✕</span>
                  <span>ล้างตัวกรอง</span>
                </button>
              )}

              <button 
                onClick={fetchProposals}
                title="รีเฟรชข้อมูล"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 12px',
                  background: 'var(--bg-surface-raised, #172340)',
                  border: '1px solid var(--border-strong, #2d3f5e)',
                  borderRadius: 8,
                  color: 'var(--ink-primary, #eef2ff)',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 600
                }}>
                <span>🔄</span>
                <span>รีเฟรช</span>
              </button>
            </div>
          </div>

          {/* Row 2: Dropdown List Filters */}
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', 
            gap: 12, 
            paddingTop: 12, 
            borderTop: '1px solid var(--border-hairline, #1e2e4a)' 
          }}>
            {/* Dropdown 1: Sort By */}
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-secondary, #94a3c4)', display: 'block', marginBottom: 5 }}>
                🔃 เลือกดู โดยเรียงลำดับ จาก:
              </label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: sortBy !== 'ref_desc' ? '1.5px solid var(--accent, #3b82f6)' : '1px solid var(--border-strong, #2d3f5e)',
                  background: sortBy !== 'ref_desc' ? 'rgba(59, 130, 246, 0.12)' : 'var(--bg-input, #080e1a)',
                  color: 'var(--ink-primary, #eef2ff)',
                  fontSize: 12.5,
                  cursor: 'pointer',
                  outline: 'none'
                }}>
                <option value="ref_desc" style={{ background: '#0c1220', color: '#eef2ff' }}>
                  🔢 เลขที่ใบงาน (ล่าสุด → เก่าสุด)
                </option>
                <option value="ref_asc" style={{ background: '#0c1220', color: '#eef2ff' }}>
                  🔢 เลขที่ใบงาน (เก่าสุด → ล่าสุด)
                </option>
                <option value="date_desc" style={{ background: '#0c1220', color: '#eef2ff' }}>
                  📅 วันที่สร้าง (ล่าสุด → เก่าสุด)
                </option>
                <option value="date_asc" style={{ background: '#0c1220', color: '#eef2ff' }}>
                  📅 วันที่สร้าง (เก่าสุด → ล่าสุด)
                </option>
              </select>
            </div>

            {/* Dropdown 2: Select / Filter Document */}
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-secondary, #94a3c4)', display: 'block', marginBottom: 5 }}>
                📄 กรองดูเอกสารเฉพาะฉบับ:
              </label>
              <select
                value={selectedDoc}
                onChange={(e) => setSelectedDoc(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: selectedDoc !== 'all' ? '1.5px solid var(--accent, #3b82f6)' : '1px solid var(--border-strong, #2d3f5e)',
                  background: selectedDoc !== 'all' ? 'rgba(59, 130, 246, 0.12)' : 'var(--bg-input, #080e1a)',
                  color: 'var(--ink-primary, #eef2ff)',
                  fontSize: 12.5,
                  cursor: 'pointer',
                  outline: 'none',
                  textOverflow: 'ellipsis'
                }}>
                <option value="all" style={{ background: '#0c1220', color: '#eef2ff' }}>
                  -- แสดงเอกสารทั้งหมด ({totalCount} ฉบับ) --
                </option>
                {availableDocs.map((d) => (
                  <option key={d.refNo} value={d.refNo} style={{ background: '#0c1220', color: '#eef2ff' }}>
                    {d.refNo} {d.displayDate ? `(${d.displayDate})` : ''} : {d.jobTitle && d.jobTitle.length > 28 ? d.jobTitle.slice(0, 28) + '...' : d.jobTitle}
                  </option>
                ))}
              </select>
            </div>

            {/* Dropdown 2: Approval Status */}
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-secondary, #94a3c4)', display: 'block', marginBottom: 5 }}>
                🛡️ สถานะการอนุมัติ:
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: statusFilter !== 'all' ? '1.5px solid var(--accent, #3b82f6)' : '1px solid var(--border-strong, #2d3f5e)',
                  background: statusFilter !== 'all' ? 'rgba(59, 130, 246, 0.12)' : 'var(--bg-input, #080e1a)',
                  color: 'var(--ink-primary, #eef2ff)',
                  fontSize: 12.5,
                  cursor: 'pointer',
                  outline: 'none'
                }}>
                <option value="all" style={{ background: '#0c1220', color: '#eef2ff' }}>ทุกสถานะ ({totalCount})</option>
                <option value="pending_approval" style={{ background: '#0c1220', color: '#eef2ff' }}>⏳ รอพิจารณาอนุมัติ ({pendingCount})</option>
                <option value="approved" style={{ background: '#0c1220', color: '#eef2ff' }}>✅ อนุมัติเรียบร้อย ({approvedCount})</option>
                <option value="po_issued" style={{ background: '#0c1220', color: '#eef2ff' }}>📦 ดำเนินการเรียบร้อยแล้ว (ออก PO แล้ว) ({poIssuedCount})</option>
                <option value="completed" style={{ background: '#0c1220', color: '#eef2ff' }}>🏁 เปลี่ยนเสร็จ / ปิดงานแล้ว ({completedCount})</option>
              </select>
            </div>

            {/* Dropdown 3: Building */}
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-secondary, #94a3c4)', display: 'block', marginBottom: 5 }}>
                🏢 อาคาร / สถานที่สำรวจ:
              </label>
              <select
                value={selectedBuilding}
                onChange={(e) => setSelectedBuilding(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: selectedBuilding !== 'all' ? '1.5px solid var(--accent, #3b82f6)' : '1px solid var(--border-strong, #2d3f5e)',
                  background: selectedBuilding !== 'all' ? 'rgba(59, 130, 246, 0.12)' : 'var(--bg-input, #080e1a)',
                  color: 'var(--ink-primary, #eef2ff)',
                  fontSize: 12.5,
                  cursor: 'pointer',
                  outline: 'none'
                }}>
                <option value="all" style={{ background: '#0c1220', color: '#eef2ff' }}>
                  -- ทุกอาคาร ({availableBuildings.length} อาคาร) --
                </option>
                {availableBuildings.map((b) => (
                  <option key={b} value={b} style={{ background: '#0c1220', color: '#eef2ff' }}>
                    🏢 {b}
                  </option>
                ))}
              </select>
            </div>

            {/* Dropdown 4: Year */}
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-secondary, #94a3c4)', display: 'block', marginBottom: 5 }}>
                📅 ปี พ.ศ. เอกสาร:
              </label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: selectedYear !== 'all' ? '1.5px solid var(--accent, #3b82f6)' : '1px solid var(--border-strong, #2d3f5e)',
                  background: selectedYear !== 'all' ? 'rgba(59, 130, 246, 0.12)' : 'var(--bg-input, #080e1a)',
                  color: 'var(--ink-primary, #eef2ff)',
                  fontSize: 12.5,
                  cursor: 'pointer',
                  outline: 'none'
                }}>
                <option value="all" style={{ background: '#0c1220', color: '#eef2ff' }}>
                  -- ทุกปี พ.ศ. ({availableYears.length} ปี) --
                </option>
                {availableYears.map((y) => (
                  <option key={y} value={y} style={{ background: '#0c1220', color: '#eef2ff' }}>
                    📅 ปี พ.ศ. {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 3: Result Summary Info */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--ink-secondary, #94a3c4)', paddingTop: 2, flexWrap: 'wrap', gap: 6 }}>
            <div>
              แสดงผลลัพธ์ <strong style={{ color: 'var(--ink-primary, #eef2ff)' }}>{filteredProposals.length}</strong> จากทั้งหมด {totalCount} รายการ
              {hasActiveFilter && (
                <span style={{ color: '#60a5fa', marginLeft: 6, fontWeight: 600 }}>
                  (กำลังใช้งานตัวกรอง)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Proposals List */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--ink-secondary, #94a3c4)' }}>
            <div style={{ fontSize: 28, marginBottom: 8 }}>⏳</div>
            <div>กำลังโหลดข้อมูลประวัติใบเสนอแจ้งซ่อม...</div>
          </div>
        ) : filteredProposals.length === 0 ? (
          <div style={{ background: 'var(--bg-surface, #111d32)', border: '1px dashed var(--border-strong, #2d3f5e)', borderRadius: 12, padding: '60px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>{hasActiveFilter ? '🔍' : '📋'}</div>
            <h3 style={{ fontSize: 18, color: 'var(--ink-primary, #eef2ff)', margin: '0 0 6px' }}>
              {hasActiveFilter ? 'ไม่พบเอกสารใบเสนอซ่อมที่ตรงกับตัวกรอง' : 'ยังไม่มีรายการใบเสนอแจ้งซ่อม'}
            </h3>
            <p style={{ fontSize: 13, color: 'var(--ink-secondary, #94a3c4)', margin: '0 0 16px' }}>
              {hasActiveFilter 
                ? 'ลองปรับเปลี่ยนการเลือก หรือกดล้างตัวกรองเพื่อดูรายการทั้งหมด'
                : 'สามารถเริ่มต้นสร้างใบเสนอแจ้งซ่อมฉบับแรก หรือเปิดตัวอย่างได้ทันที'}
            </p>
            {hasActiveFilter ? (
              <button 
                onClick={handleResetFilters}
                style={{
                  background: 'var(--bg-surface-raised, #172340)',
                  color: 'var(--ink-primary, #eef2ff)',
                  border: '1px solid var(--border-strong, #2d3f5e)',
                  fontWeight: 600,
                  fontSize: 14,
                  padding: '10px 20px',
                  borderRadius: 8,
                  cursor: 'pointer'
                }}>
                🔄 ล้างตัวกรองทั้งหมด
              </button>
            ) : (
              <button 
                onClick={() => router.push('/repair-proposal/new')}
                style={{
                  background: 'var(--accent, #2563eb)',
                  color: 'white',
                  fontWeight: 600,
                  fontSize: 14,
                  padding: '10px 20px',
                  borderRadius: 8,
                  border: 'none',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(37, 99, 235, 0.3)'
                }}>
                ➕ สร้างใบเสนอซ่อมฉบับใหม่
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {filteredProposals.map((item) => {
              const pointCount = item.surveyPoints?.length || 0;
              const itemsList = (item.itemsRequested && item.itemsRequested.length > 0)
                ? item.itemsRequested
                : [{
                    name: item.bomName || 'อุปกรณ์/อะไหล่',
                    qty: item.bomQty || pointCount || 1,
                    unit: item.bomUnit || 'ตัว'
                  }];
              const itemStatus = item.status || 'pending_approval';
              const isApproved = itemStatus === 'approved';
              const isPoIssued = itemStatus === 'po_issued';
              const isCompleted = itemStatus === 'completed';
              const isBusy = updatingStatusRef === item.refNo;

              return (
                <div 
                  key={item.refNo}
                  style={{
                    background: 'var(--bg-surface, #111d32)',
                    border: isPoIssued ? '1px solid rgba(139, 92, 246, 0.4)' : '1px solid var(--border-hairline, #1e2e4a)',
                    borderRadius: 12,
                    padding: '18px 22px',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                    transition: 'border-color 0.15s, transform 0.15s'
                  }}>
                  
                  {/* Card Top */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, borderBottom: '1px solid var(--border-hairline, #1e2e4a)', paddingBottom: 12 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                        <span style={{ 
                          background: 'rgba(37, 99, 235, 0.22)', 
                          color: '#60a5fa', 
                          fontWeight: 800, 
                          fontSize: 13, 
                          padding: '3px 9px', 
                          borderRadius: 6,
                          border: '1px solid rgba(59, 130, 246, 0.4)'
                        }}>
                          {item.refNo}
                        </span>
                        <span style={{ fontSize: 13, color: 'var(--ink-secondary, #94a3c4)' }}>• วันที่ {item.docDate || item.docDateISO}</span>
                        {item.fmRefNo && (
                          <span style={{ 
                            background: 'rgba(2, 132, 199, 0.18)', 
                            color: '#38bdf8', 
                            fontSize: 11.5, 
                            fontWeight: 700, 
                            padding: '2px 8px', 
                            borderRadius: 4, 
                            border: '1px solid rgba(2, 132, 199, 0.35)' 
                          }}>
                            FM: {item.fmRefNo}
                          </span>
                        )}
                        {isPoIssued && item.poNumber && (
                          <span style={{
                            background: 'rgba(139, 92, 246, 0.2)',
                            color: '#ddd6fe',
                            fontSize: 11.5,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 4,
                            border: '1px solid rgba(167, 139, 250, 0.4)'
                          }}>
                            PO: {item.poNumber}
                          </span>
                        )}
                      </div>
                      <h2 style={{ fontSize: 17, fontWeight: 700, color: 'var(--ink-primary, #eef2ff)', margin: '4px 0' }}>
                        {item.jobTitle}
                      </h2>
                      {(isPoIssued || isCompleted) && (item.poIssuedAt || item.poNote) && (
                        <div style={{ fontSize: 11.5, color: '#c4b5fd', marginTop: 3 }}>
                          {item.poIssuedAt ? `ยืนยันออก PO เมื่อ ${new Date(item.poIssuedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                          {item.poIssuedBy ? ` โดย ${item.poIssuedBy}` : ''}
                          {item.poNote ? ` • หมายเหตุ: ${item.poNote}` : ''}
                        </div>
                      )}
                      {isCompleted && (item.completedAt || item.completionNote) && (
                        <div style={{ fontSize: 11.5, color: '#5eead4', marginTop: 2 }}>
                          {item.completedAt ? `🏁 เปลี่ยนเสร็จ/ปิดงาน เมื่อ ${new Date(item.completedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}` : '🏁 ปิดงานแล้ว'}
                          {item.completedBy ? ` โดย ${item.completedBy}` : ''}
                          {item.completionNote ? ` • ${item.completionNote}` : ''}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 12,
                        fontWeight: 700,
                        padding: '4px 11px',
                        borderRadius: 20,
                        background: isCompleted
                          ? 'rgba(20, 184, 166, 0.22)'
                          : (isPoIssued
                            ? 'rgba(139, 92, 246, 0.22)'
                            : (isApproved ? 'rgba(34, 197, 94, 0.18)' : 'rgba(245, 158, 11, 0.18)')),
                        color: isCompleted
                          ? '#5eead4'
                          : (isPoIssued
                            ? '#c4b5fd'
                            : (isApproved ? '#4ade80' : '#fbbf24')),
                        border: `1px solid ${isCompleted
                          ? 'rgba(45, 212, 191, 0.5)'
                          : (isPoIssued
                            ? 'rgba(167, 139, 250, 0.5)'
                            : (isApproved ? 'rgba(34, 197, 94, 0.4)' : 'rgba(245, 158, 11, 0.4)'))}`
                      }}>
                        {isCompleted
                          ? '🏁 เปลี่ยนเสร็จ / ปิดงานแล้ว'
                          : (isPoIssued
                            ? '📦 ดำเนินการเรียบร้อยแล้ว (ออก PO แล้ว)'
                            : (isApproved ? '✅ อนุมัติแล้ว' : '⏳ รอพิจารณาอนุมัติ'))}
                      </span>
                    </div>
                  </div>

                  {/* 4-Step Visual Workflow Stepper */}
                  {(() => {
                    const stepIdx = isCompleted ? 3 : isPoIssued ? 2 : isApproved ? 1 : 0;
                    const steps = [
                      { label: '1. รออนุมัติ', color: '#fbbf24' },
                      { label: '2. ลงนามรับรอง', color: '#4ade80' },
                      { label: '3. ออก PO แล้ว', color: '#c4b5fd' },
                      { label: '4. ปิดงานแล้ว', color: '#5eead4' },
                    ];
                    return (
                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                        gap: 6,
                        marginTop: 12,
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'rgba(8, 14, 26, 0.55)',
                        border: '1px solid rgba(148, 163, 184, 0.14)',
                      }}>
                        {steps.map((st, idx) => {
                          const done = idx < stepIdx || (idx === 3 && isCompleted);
                          const current = idx === stepIdx && !isCompleted;
                          return (
                            <div
                              key={st.label}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 5,
                                padding: '5px 6px',
                                borderRadius: 7,
                                fontSize: 11.5,
                                fontWeight: done || current ? 700 : 500,
                                background: current
                                  ? 'rgba(59, 130, 246, 0.18)'
                                  : done
                                    ? 'rgba(34, 197, 94, 0.12)'
                                    : 'transparent',
                                border: current
                                  ? `1px solid ${st.color}`
                                  : done
                                    ? '1px solid rgba(34, 197, 94, 0.3)'
                                    : '1px solid rgba(148, 163, 184, 0.12)',
                                color: current
                                  ? st.color
                                  : done
                                    ? '#86efac'
                                    : '#64748b',
                                textAlign: 'center',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              <span>{done ? '✓' : current ? '●' : '○'}</span>
                              <span>{st.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {/* Card Body */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, margin: '14px 0' }}>
                    <div style={{ background: 'var(--bg-surface-raised, #172340)', padding: '12px 14px', borderRadius: 8, border: '1px solid var(--border-hairline, #1e2e4a)' }}>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-secondary, #94a3c4)', fontWeight: 600, marginBottom: 8 }}>
                        📦 รายการอุปกรณ์ที่ขอจัดซื้อทดแทน ({itemsList.length} รายการ):
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {itemsList.map((it, idx) => (
                          <div 
                            key={it.id || idx} 
                            style={{ 
                              display: 'flex', 
                              justifyContent: 'space-between', 
                              alignItems: 'baseline', 
                              gap: 12,
                              paddingBottom: idx < itemsList.length - 1 ? 5 : 0,
                              borderBottom: idx < itemsList.length - 1 ? '1px dashed rgba(255,255,255,0.08)' : 'none'
                            }}>
                            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-primary, #eef2ff)', wordBreak: 'break-word', flex: 1 }}>
                              {itemsList.length > 1 ? `${idx + 1}. ` : ''}{it.name || 'อุปกรณ์/อะไหล่'}
                            </span>
                            <span style={{ fontSize: 12.5, fontWeight: 700, color: '#60a5fa', whiteSpace: 'nowrap', flexShrink: 0 }}>
                              {it.qty ?? 1} {it.unit || 'ตัว'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={{ background: 'var(--bg-surface-raised, #172340)', padding: '12px 14px', borderRadius: 8, border: '1px solid var(--border-hairline, #1e2e4a)' }}>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-secondary, #94a3c4)', fontWeight: 600 }}>📍 จุดติดตั้งที่พบปัญหา ({pointCount} จุด):</div>
                      <div style={{ fontSize: 13, color: 'var(--ink-primary, #eef2ff)', marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {item.surveyPoints?.slice(0, 6).map((p, idx) => (
                          <span key={idx} style={{ background: 'var(--bg-input, #080e1a)', color: '#eef2ff', border: '1px solid var(--border-strong, #2d3f5e)', padding: '2px 7px', borderRadius: 4, fontSize: 11.5, fontWeight: 600 }}>
                            {p.building}
                          </span>
                        ))}
                        {pointCount > 6 && (
                          <span style={{ fontSize: 11.5, color: 'var(--ink-secondary, #94a3c4)', alignSelf: 'center' }}>+{pointCount - 6} จุด...</span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-secondary, #94a3c4)', marginTop: 6 }}>
                        ผู้สำรวจและวิเคราะห์: {item.inspector?.name || 'ช่างสำรวจหน้างาน'}
                      </div>
                    </div>
                  </div>

                  {/* Card Footer Actions — แยกฝั่งชัดเจน: ซ้าย = ขั้นตอนดำเนินการของ Admin (ทีละขั้นไม่ปนกัน), ขวา = จัดการเอกสาร */}
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                    borderTop: '1px solid var(--border-hairline, #1e2e4a)',
                    paddingTop: 12
                  }}>
                    {/* ฝั่งซ้าย: สิทธิ์แอดมิน (ลงนามยืนยัน -> ยืนยันออก PO -> ยืนยันปิดงาน ตามลำดับ) */}
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      {isAdmin && !isApproved && !isPoIssued && !isCompleted && (
                        <button 
                          onClick={() => router.push(`/repair-proposal/new?refNo=${encodeURIComponent(item.refNo)}&admin=1`)}
                          title="สำหรับแอดมิน: ตรวจสอบและลงนามยืนยันรับรองเอกสาร"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.28), rgba(217, 119, 6, 0.22))',
                            color: '#fde68a',
                            fontWeight: 700,
                            fontSize: 13,
                            padding: '8px 15px',
                            borderRadius: 8,
                            border: '1.5px solid rgba(245, 158, 11, 0.55)',
                            cursor: 'pointer'
                          }}>
                          <span>🛡️ ขั้นถัดไป: ลงนามยืนยัน (Admin)</span>
                        </button>
                      )}

                      {isAdmin && isApproved && !isPoIssued && !isCompleted && (
                        <button
                          onClick={() => {
                            setPoNumberInput(item.poNumber || '');
                            setPoNoteInput(item.poNote || '');
                            setPoModalItem(item);
                          }}
                          disabled={isBusy}
                          title="สำหรับแอดมิน: ยืนยันว่าดำเนินการออก PO เรียบร้อยแล้ว"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            background: 'linear-gradient(135deg, rgba(124, 58, 237, 0.35), rgba(109, 40, 217, 0.28))',
                            color: '#e9d5ff',
                            fontWeight: 700,
                            fontSize: 13,
                            padding: '8px 15px',
                            borderRadius: 8,
                            border: '1.5px solid rgba(167, 139, 250, 0.6)',
                            cursor: isBusy ? 'wait' : 'pointer'
                          }}>
                          <span>📦 {isBusy ? 'กำลังบันทึก...' : 'ขั้นถัดไป: ยืนยันออก PO'}</span>
                        </button>
                      )}

                      {isAdmin && isPoIssued && (
                        <>
                          <button
                            onClick={() => {
                              setCompletionNoteInput(item.completionNote || '');
                              setCompleteModalItem(item);
                            }}
                            disabled={isBusy}
                            title="สำหรับแอดมิน: ยืนยันว่าเปลี่ยนอุปกรณ์เสร็จและปิดงานเรียบร้อยแล้ว"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              background: 'linear-gradient(135deg, rgba(20, 184, 166, 0.32), rgba(13, 148, 136, 0.25))',
                              color: '#99f6e4',
                              fontWeight: 700,
                              fontSize: 13,
                              padding: '8px 15px',
                              borderRadius: 8,
                              border: '1.5px solid rgba(45, 212, 191, 0.6)',
                              cursor: isBusy ? 'wait' : 'pointer'
                            }}>
                            <span>🏁 {isBusy ? 'กำลังบันทึก...' : 'ขั้นถัดไป: ยืนยันปิดงาน'}</span>
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`ต้องการยกเลิกสถานะ "ออก PO แล้ว" ของเอกสาร ${item.refNo} และเปลี่ยนกลับเป็น "อนุมัติแล้ว" ใช่หรือไม่?`)) {
                                handleUpdatePoStatus(item.refNo, 'approved');
                              }
                            }}
                            disabled={isBusy}
                            title="สำหรับแอดมิน: ย้อนสถานะกลับเป็นอนุมัติแล้ว"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              background: 'transparent',
                              color: '#94a3b8',
                              fontWeight: 600,
                              fontSize: 12,
                              padding: '7px 10px',
                              borderRadius: 8,
                              border: '1px solid rgba(148, 163, 184, 0.28)',
                              cursor: isBusy ? 'wait' : 'pointer'
                            }}>
                            <span>↩️ ย้อนสถานะ</span>
                          </button>
                        </>
                      )}

                      {isAdmin && isCompleted && (
                        <button
                          onClick={() => {
                            if (confirm(`ต้องการเปลี่ยนสถานะของ ${item.refNo} กลับเป็น "ออก PO แล้ว" ใช่หรือไม่?`)) {
                              handleUpdatePoStatus(item.refNo, 'po_issued', item.poNumber || '', item.poNote || '');
                            }
                          }}
                          disabled={isBusy}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            background: 'transparent',
                            color: '#94a3b8',
                            fontWeight: 600,
                            fontSize: 12,
                            padding: '7px 10px',
                            borderRadius: 8,
                            border: '1px solid rgba(148, 163, 184, 0.28)',
                            cursor: isBusy ? 'wait' : 'pointer'
                          }}>
                          <span>↩️ {isBusy ? 'กำลังบันทึก...' : 'ย้อนกลับสถานะ PO'}</span>
                        </button>
                      )}
                    </div>

                    {/* ฝั่งขวา: จัดการเอกสารทั่วไป */}
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <button 
                        onClick={() => router.push(`/repair-proposal/new?refNo=${encodeURIComponent(item.refNo)}`)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          background: 'var(--bg-surface-raised, #172340)',
                          color: 'var(--ink-primary, #eef2ff)',
                          fontWeight: 600,
                          fontSize: 13,
                          padding: '7px 14px',
                          borderRadius: 8,
                          border: '1px solid var(--border-strong, #2d3f5e)',
                          cursor: 'pointer'
                        }}>
                        <span>👁️ เปิดดู / พิมพ์ A4</span>
                      </button>

                      <button 
                        onClick={() => router.push(`/repair-proposal/new?edit=${encodeURIComponent(item.refNo)}`)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          background: 'rgba(37, 99, 235, 0.18)',
                          color: '#60a5fa',
                          fontWeight: 600,
                          fontSize: 13,
                          padding: '7px 14px',
                          borderRadius: 8,
                          border: '1px solid rgba(59, 130, 246, 0.35)',
                          cursor: 'pointer'
                        }}>
                        <span>✏️ แก้ไข</span>
                      </button>

                      {isAdmin && (
                        <button 
                          onClick={() => handleDelete(item.refNo)}
                          disabled={deletingRef === item.refNo}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            background: 'rgba(239, 68, 68, 0.15)',
                            color: '#f87171',
                            fontWeight: 600,
                            fontSize: 13,
                            padding: '7px 12px',
                            borderRadius: 8,
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            cursor: 'pointer'
                          }}>
                          <span>{deletingRef === item.refNo ? 'กำลังลบ...' : '🗑️ ลบ'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                </div>
              );
            })}
          </div>
        )}

        {/* Admin PO Confirmation Modal */}
        {poModalItem && (
          <div
            onClick={() => !updatingStatusRef && setPoModalItem(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(2, 6, 23, 0.78)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
              zIndex: 1000
            }}>
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 460,
                background: 'var(--bg-surface, #111d32)',
                border: '1.5px solid rgba(167, 139, 250, 0.5)',
                borderRadius: 14,
                padding: 22,
                boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
                color: 'var(--ink-primary, #eef2ff)'
              }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <span style={{ fontSize: 26 }}>📦</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800 }}>
                    ยืนยันดำเนินการเรียบร้อยแล้ว (ออก PO แล้ว)
                  </h3>
                  <div style={{ fontSize: 12, color: '#c4b5fd', marginTop: 2 }}>
                    เอกสาร: {poModalItem.refNo}
                  </div>
                </div>
              </div>

              <div style={{
                background: 'var(--bg-surface-raised, #172340)',
                border: '1px solid var(--border-hairline, #1e2e4a)',
                borderRadius: 8,
                padding: '10px 12px',
                fontSize: 12.5,
                color: 'var(--ink-secondary, #cbd5e1)',
                marginBottom: 14
              }}>
                {poModalItem.jobTitle}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 18 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--ink-secondary, #94a3c4)', marginBottom: 5 }}>
                    เลขที่ใบสั่งซื้อ (PO No.) <span style={{ fontWeight: 400 }}>(ไม่บังคับ)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น PO-69-00123"
                    value={poNumberInput}
                    onChange={(e) => setPoNumberInput(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--border-strong, #2d3f5e)',
                      background: 'var(--bg-input, #080e1a)',
                      color: 'var(--ink-primary, #eef2ff)',
                      fontSize: 13,
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--ink-secondary, #94a3c4)', marginBottom: 5 }}>
                    หมายเหตุเพิ่มเติม <span style={{ fontWeight: 400 }}>(ไม่บังคับ)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น ส่งมอบงาน/สั่งซื้อกับผู้ขายเรียบร้อย"
                    value={poNoteInput}
                    onChange={(e) => setPoNoteInput(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--border-strong, #2d3f5e)',
                      background: 'var(--bg-input, #080e1a)',
                      color: 'var(--ink-primary, #eef2ff)',
                      fontSize: 13,
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  disabled={!!updatingStatusRef}
                  onClick={() => setPoModalItem(null)}
                  style={{
                    padding: '9px 16px',
                    borderRadius: 8,
                    border: '1px solid var(--border-strong, #2d3f5e)',
                    background: 'var(--bg-surface-raised, #172340)',
                    color: 'var(--ink-secondary, #cbd5e1)',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}>
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={!!updatingStatusRef}
                  onClick={() => handleUpdatePoStatus(poModalItem.refNo, 'po_issued', poNumberInput, poNoteInput)}
                  style={{
                    padding: '9px 18px',
                    borderRadius: 8,
                    border: 'none',
                    background: '#7c3aed',
                    color: '#ffffff',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: updatingStatusRef ? 'wait' : 'pointer',
                    boxShadow: '0 4px 14px rgba(124, 58, 237, 0.4)'
                  }}>
                  {updatingStatusRef === poModalItem.refNo ? 'กำลังบันทึก...' : '✅ ยืนยัน (ออก PO แล้ว)'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Admin Complete / Close Job Modal */}
        {completeModalItem && (
          <div
            onClick={() => !updatingStatusRef && setCompleteModalItem(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(2, 6, 23, 0.78)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
              zIndex: 1000
            }}>
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 460,
                background: 'var(--bg-surface, #111d32)',
                border: '1.5px solid rgba(45, 212, 191, 0.5)',
                borderRadius: 14,
                padding: 22,
                boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
                color: 'var(--ink-primary, #eef2ff)'
              }}>
              <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800, color: '#5eead4' }}>
                🏁 ยืนยันเปลี่ยนอุปกรณ์เสร็จ / ปิดงาน
              </h3>
              <p style={{ margin: '0 0 14px', fontSize: 13, color: '#94a3c4' }}>
                เอกสาร <strong style={{ color: '#fff' }}>{completeModalItem.refNo}</strong> — {completeModalItem.jobTitle}
              </p>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: '#cbd5e1', marginBottom: 6 }}>
                  หมายเหตุการตรวจรับ / ติดตั้ง (ไม่บังคับ)
                </label>
                <textarea
                  rows={3}
                  value={completionNoteInput}
                  onChange={(e) => setCompletionNoteInput(e.target.value)}
                  placeholder="เช่น เปลี่ยนอุปกรณ์และทดสอบใช้งานปกติเรียบร้อยแล้ว..."
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--border-strong, #2d3f5e)',
                    background: 'var(--bg-input, #080e1a)',
                    color: '#eef2ff',
                    fontSize: 13.5,
                    boxSizing: 'border-box',
                    resize: 'vertical'
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  disabled={!!updatingStatusRef}
                  onClick={() => setCompleteModalItem(null)}
                  style={{
                    padding: '9px 16px',
                    borderRadius: 8,
                    border: '1px solid var(--border-strong, #2d3f5e)',
                    background: 'var(--bg-surface-raised, #172340)',
                    color: 'var(--ink-secondary, #cbd5e1)',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}>
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={!!updatingStatusRef}
                  onClick={() => handleUpdatePoStatus(
                    completeModalItem.refNo,
                    'completed',
                    completeModalItem.poNumber || '',
                    completeModalItem.poNote || '',
                    completionNoteInput
                  )}
                  style={{
                    padding: '9px 18px',
                    borderRadius: 8,
                    border: 'none',
                    background: '#0d9488',
                    color: '#ffffff',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: updatingStatusRef ? 'wait' : 'pointer',
                    boxShadow: '0 4px 14px rgba(13, 148, 136, 0.4)'
                  }}>
                  {updatingStatusRef === completeModalItem.refNo ? 'กำลังบันทึก...' : '🏁 ยืนยันปิดงาน'}
                </button>
              </div>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}

export default function RepairProposalListPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: 'center' }}>กำลังโหลดหน้าใบเสนอแจ้งซ่อม...</div>}>
      <RepairProposalListInner />
    </Suspense>
  );
}
