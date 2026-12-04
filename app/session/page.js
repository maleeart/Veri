'use client';
import { Suspense } from 'react';

/**
 * /session — หน้าตรวจสอบแบบต่อเนื่องทุกเครื่อง
 *
 * Flow:
 *  FP#1 (step 0-5) → FP#2 (step 0-5) → FP#3 (step 0-5) → GEN#1 (step 0-5)
 *  → บันทึก+ดาวน์โหลดรวม → กลับหน้าหลัก
 *
 * Draft: localStorage `session:<date>` เก็บข้อมูลทุกเครื่องพร้อมกัน
 *        ถ้าเปิดหน้านี้ใหม่ กู้คืน draft อัตโนมัติ
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCanWrite } from '../lib/useCanWrite';
import ChecklistSection from '../components/ChecklistSection';
import NumericField from '../components/NumericField';
import GenHoursField from '../components/GenHoursField';
import TextField from '../components/TextField';
import SignaturePad from '../components/SignaturePad';
import ReferencePhotos from '../components/ReferencePhotos';
import { buildEmptyFormData, getMachineTemplate } from '../lib/formSchema';

const MACHINE_STEPS = 6; // steps per machine
const STEP_SHORT = ['ทั่วไป', 'ก่อนเข้า', 'ก่อนเดิน', 'ค่าวัด', 'Test', 'สรุป'];

/** ดึง revision number จาก date entry (building='R1' → 1, ''→ 0) */
function getRev(entry) {
  const m = (entry.building || '').match(/^R(\d+)$/i);
  return m ? parseInt(m[1]) : 0;
}

/** โหลดไฟล์ที่มีอยู่โดย stem (filename ไม่มี .json) */
function loadRecordsByStem(stem, date, fieldMap, setRecords, setMachineIdx, setStepIdx, setIsEditing, setOriginalFilename) {
  fetch(`/api/inspections?filename=${encodeURIComponent(stem)}`)
    .then(r => r.ok ? r.json() : null)
    .then(data => {
      if (!data?.records) return;
      localStorage.removeItem(`session:${date}`);
      const fresh = {};
      for (const m of fieldMap.machines) {
        const saved = data.records[m.id];
        fresh[m.id] = saved ? { ...buildEmptyFormData(fieldMap, m.id, date), ...saved } : buildEmptyFormData(fieldMap, m.id, date);
      }
      setRecords(fresh);
      setMachineIdx(0);
      setStepIdx(0);
      setIsEditing?.(true);
      setOriginalFilename?.(stem);
    });
}

// GitHub มาก่อน: ถ้ามีข้อมูลในไฟล์ → ล้าง draft เก่า → ใช้ข้อมูลไฟล์
// ถ้าไม่มีในไฟล์ → ดู draft → ถ้าไม่มีทั้งคู่ → empty
function loadRecordsForDate(date, fieldMap, setRecords, setMachineIdx, setStepIdx, setIsEditing, setOriginalFilename, setPrevReport) {
  const draftKey = `session:${date}`;
  fetch(`/api/inspections?date=${date}&type=fpg`)
    .then(r => r.ok ? r.json() : null)
    .then(existing => {
      if (existing?.records) {
        localStorage.removeItem(draftKey);
        const fresh = {};
        for (const m of fieldMap.machines) {
          const saved = existing.records[m.id];
          fresh[m.id] = saved
            ? { ...buildEmptyFormData(fieldMap, m.id, date), ...saved }
            : buildEmptyFormData(fieldMap, m.id, date);
        }
        setRecords(fresh);
        setMachineIdx(0);
        setStepIdx(0);
        setIsEditing?.(true);
        setOriginalFilename?.(`fpg_${date}`);
        return;
      }
      // ไม่มีใน GitHub → ดู draft
      try {
        const raw = localStorage.getItem(draftKey);
        if (raw) {
          const saved = JSON.parse(raw);
          setRecords(saved.records || {});
          setMachineIdx(saved.machineIdx || 0);
          setStepIdx(saved.stepIdx || 0);
          return;
        }
      } catch {}
      // ไม่มีทั้งคู่ → fresh แล้วถามว่าจะดึงค่าจากไฟล์ก่อนหน้าไหม (เลือก R ล่าสุดของวันล่าสุด)
      const fresh = {};
      for (const m of fieldMap.machines) fresh[m.id] = buildEmptyFormData(fieldMap, m.id, date);
      fetch('/api/inspections')
        .then(r => r.ok ? r.json() : null)
        .then(list => {
          if (!list?.dates) return null;
          const fpgs = list.dates.filter(d => d.type === 'fpg' && d.date < date);
          if (!fpgs.length) return null;
          fpgs.sort((a, b) => b.date !== a.date ? b.date.localeCompare(a.date) : getRev(b) - getRev(a));
          const best = fpgs[0];
          const stem = (best._path || '').split('/').pop().replace(/\.json$/, '') || `fpg_${best.date}`;
          return fetch(`/api/inspections?filename=${encodeURIComponent(stem)}`).then(r => r.ok ? r.json() : null).then(d => d ? { ...d, _date: best.date } : null);
        })
        .then(prev => {
          if (prev?._date && prev._date < date && prev.records) {
            setPrevReport({ date: prev._date, records: prev.records });
          }
        })
        .catch(() => {})
        .finally(() => { setRecords(fresh); setMachineIdx(0); setStepIdx(0); });
    })
    .catch(() => {
      try {
        const raw = localStorage.getItem(draftKey);
        if (raw) {
          const saved = JSON.parse(raw);
          setRecords(saved.records || {});
          setMachineIdx(saved.machineIdx || 0);
          setStepIdx(saved.stepIdx || 0);
          return;
        }
      } catch {}
      const fresh = {};
      for (const m of fieldMap.machines) fresh[m.id] = buildEmptyFormData(fieldMap, m.id, date);
      setRecords(fresh);
      setMachineIdx(0);
      setStepIdx(0);
    });
}

function SessionPageInner() {
  const router = useRouter();
  const canWrite = useCanWrite();
  const searchParams = useSearchParams();
  const date = searchParams.get('date') || new Date().toISOString().slice(0, 10);
  const DRAFT_KEY = `session:${date}`;

  const [fieldMap, setFieldMap] = useState(null);
  const [records, setRecords] = useState({});   // { machineId: formData }
  const [machineIdx, setMachineIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [submitState, setSubmitState] = useState('idle');
  const [submitError, setSubmitError] = useState(null);
  const [validationError, setValidationError] = useState(null);
  const [pageStep, setPageStep] = useState(0); // 0=เลือกวันที่, 1=กรอกฟอร์ม
  const [sessionDate, setSessionDate] = useState(date);
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmSaving, setConfirmSaving] = useState(false);
  const [showSummaryPage, setShowSummaryPage] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editReason, setEditReason] = useState('');
  const [originalFilename, setOriginalFilename] = useState(null);
  const [prevReport, setPrevReport] = useState(null);
  const [hasDraft, setHasDraft] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState(null); // { inspectedBy, inspectorSignature }
  const [fileChoices, setFileChoices] = useState(null); // array ของไฟล์ที่มีในวันนั้น (กรณีหลายไฟล์)
  const saveTimerRef = useRef(null);

  const applyPrevReport = () => {
    if (!prevReport || !fieldMap) return;
    setRecords(prev => {
      const next = { ...prev };
      for (const m of fieldMap.machines) {
        const p = prevReport.records[m.id];
        if (!p) continue;
        next[m.id] = { ...next[m.id], generalData: { ...next[m.id].generalData } };
        if (p.afterRun?.fuelAfter)         next[m.id].generalData.fuelBefore         = p.afterRun.fuelAfter;
        if (p.afterRun?.runningHoursAfter) next[m.id].generalData.runningHoursBefore = p.afterRun.runningHoursAfter;
      }
      return next;
    });
    setPrevReport(null);
  };

  const handleDateChange = (newDate) => {
    setSessionDate(newDate);
    if (!fieldMap) return;
    loadRecordsForDate(newDate, fieldMap, setRecords, setMachineIdx, setStepIdx, setIsEditing, setOriginalFilename, setPrevReport);
  };

  // โหลด field-map
  useEffect(() => {
    fetch('/api/field-map').then(r => r.json()).then(setFieldMap).catch(console.error);
  }, []);

  // init: โหลด field-map แล้วรอ แต่ถ้า date มาจาก query (edit mode) ให้ข้ามไปเลย
  useEffect(() => {
    if (!fieldMap) return;
    if (searchParams.get('date')) {
      setPageStep(1);
      loadRecordsForDate(date, fieldMap, setRecords, setMachineIdx, setStepIdx, setIsEditing, setOriginalFilename, setPrevReport);
    }
  }, [fieldMap]);

  const handleStart = async () => {
    const list = await fetch('/api/inspections').then(r => r.json()).catch(() => ({ dates: [] }));
    const same = (list.dates || []).filter(d => d.type === 'fpg' && d.date === sessionDate);
    if (same.length > 1) {
      // เรียง R มากสุดก่อน
      same.sort((a, b) => getRev(b) - getRev(a));
      setFileChoices(same);
      return;
    }
    setPageStep(1);
    loadRecordsForDate(sessionDate, fieldMap, setRecords, setMachineIdx, setStepIdx, setIsEditing, setOriginalFilename, setPrevReport);
  };

  const handlePickFile = (entry) => {
    setFileChoices(null);
    const stem = (entry._path || '').split('/').pop().replace(/\.json$/, '') || `fpg_${entry.date}`;
    setPageStep(1);
    loadRecordsByStem(stem, sessionDate, fieldMap, setRecords, setMachineIdx, setStepIdx, setIsEditing, setOriginalFilename);
  };

  // autosave draft ทุกครั้งที่ records/machineIdx/stepIdx เปลี่ยน
  useEffect(() => {
    if (!fieldMap || Object.keys(records).length === 0) return;
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ records, machineIdx, stepIdx, savedAt: Date.now() }));
        setHasDraft(true);
      } catch {}
    }, 600);
    return () => clearTimeout(saveTimerRef.current);
  }, [records, machineIdx, stepIdx, fieldMap]);

  if (!fieldMap) {
    return <main style={{ padding: 40, color: 'var(--ink-muted)' }}>กำลังโหลด...</main>;
  }

  if (pageStep === 0) return (
    <main className="page">
      <header className="header">
        <button className="back-btn" onClick={() => router.push('/')}>‹</button>
        <div className="header-mid"><span className="machine-label">FPG Report</span></div>
      </header>

      {fileChoices && (
        <div className="overlay" onClick={() => setFileChoices(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <p className="modal-icon">📂</p>
            <h2 className="modal-title">พบหลายไฟล์ในวันนี้</h2>
            <p className="modal-msg">เลือกไฟล์ที่ต้องการเปิด</p>
            {fileChoices.map((entry, i) => {
              const rev = getRev(entry);
              const label = rev === 0 ? 'ต้นฉบับ' : `Revise ${rev}`;
              return (
                <button key={i} className="modal-btn modal-btn--primary" style={i > 0 ? { background: 'var(--bg-surface-raised)', color: 'var(--ink-primary)', border: '1px solid var(--border-hairline)' } : {}}
                  onClick={() => handlePickFile(entry)}>
                  {label}
                </button>
              );
            })}
            <button className="modal-btn" style={{ fontSize: 12, opacity: 0.6, marginTop: 4 }} onClick={() => setFileChoices(null)}>ยกเลิก</button>
          </div>
        </div>
      )}

      <section className="section" style={{ padding: '24px 20px' }}>
        <p style={{ fontSize: 13, color: 'var(--ink-muted)', marginBottom: 16 }}>เลือกวันที่ตรวจสอบ</p>
        <input type="date" className="date-input"
          value={sessionDate}
          onChange={e => setSessionDate(e.target.value)}
          style={{ width: '100%', marginBottom: 20 }} />
        <button className="btn-next" onClick={handleStart}>ถัดไป</button>
      </section>
      <style jsx>{`
        .page { min-height:100dvh; display:flex; flex-direction:column; }
        .header { display:flex; align-items:center; gap:10px; padding:10px 14px; border-bottom:1px solid var(--border-hairline); }
        .back-btn { background:none; border:none; color:var(--ink-muted); font-size:20px; cursor:pointer; padding:4px 6px; }
        .header-mid { flex:1; }
        .machine-label { font-size:15px; font-weight:700; color:var(--ink-primary); }
        .section { display:flex; flex-direction:column; }
        .date-input { background:var(--bg-input); border:1px solid var(--border-hairline); border-radius:var(--radius-md); color:var(--ink-primary); padding:10px 12px; font-size:15px; font-family:inherit; }
        .btn-next { background:var(--accent); color:#fff; border:none; border-radius:var(--radius-md); padding:14px; font-size:15px; font-weight:700; font-family:inherit; cursor:pointer; }
        .overlay { position:fixed; inset:0; background:rgba(0,0,0,0.6); display:flex; align-items:center; justify-content:center; z-index:200; padding:20px; }
        .modal-box { background:var(--bg-surface-raised,#1e2d45); border:1px solid var(--border-strong,#475569); border-radius:20px; padding:28px 24px; max-width:360px; width:100%; display:flex; flex-direction:column; align-items:center; gap:10px; text-align:center; box-shadow:0 24px 64px rgba(0,0,0,0.6); }
        .modal-icon { font-size:32px; margin:0; }
        .modal-title { margin:0; font-size:17px; font-weight:800; color:var(--ink-primary); }
        .modal-msg { margin:0; font-size:13px; color:var(--ink-muted); }
        .modal-btn { width:100%; padding:12px; border-radius:12px; border:none; font-size:14px; font-weight:700; font-family:inherit; cursor:pointer; background:var(--bg-surface-raised,#172340); color:var(--ink-secondary,#94a3b8); }
        .modal-btn--primary { background:var(--accent); color:#fff; }
      `}</style>
    </main>
  );

  if (Object.keys(records).length === 0) {
    return <main style={{ padding: 40, color: 'var(--ink-muted)' }}>กำลังโหลด...</main>;
  }

  const machines = fieldMap.machines;
  const totalMachines = machines.length;
  const currentMachine = machines[machineIdx];
  const currentData = records[currentMachine?.id] || {};
  const { tpl, isGen } = getMachineTemplate(fieldMap, currentMachine?.id) || {};

  const isLastMachine = machineIdx === totalMachines - 1;
  const isLastStep = stepIdx === MACHINE_STEPS - 1;
  const isVeryLast = isLastMachine && isLastStep;

  // progress overall
  const totalSteps = totalMachines * MACHINE_STEPS;
  const doneSteps = machineIdx * MACHINE_STEPS + stepIdx;
  const pct = Math.round((doneSteps / totalSteps) * 100);

  const updateCurrentData = (updated) => {
    setRecords(prev => ({ ...prev, [currentMachine.id]: updated }));
  };

  const saveToGithub = async (recs) => {
    if (!canWrite) { alert('บัญชีผู้เยี่ยมชม ไม่มีสิทธิ์บันทึก'); return; }
    await fetch('/api/save-record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: sessionDate, records: recs, type: 'fpg' }),
    });
  };

  const goNext = () => {
    setValidationError(null);
    if (isVeryLast) {
      setShowSummaryPage(true);
      return;
    }
    if (isLastStep) {
      setShowConfirm(true);
      return;
    }
    setStepIdx(i => i + 1);
  };

  const handleConfirmSave = async (doSave) => {
    if (doSave) {
      setConfirmSaving(true);
      try { await saveToGithub(records); } catch {}
      setConfirmSaving(false);
      setShowConfirm(false);
      setShowSummaryPage(true);
    } else {
      setShowConfirm(false);
      setMachineIdx(i => i + 1);
      setStepIdx(0);
    }
  };

  const handleSaveAll = () => setShowSummaryPage(true);

  const goPrev = () => {
    if (stepIdx > 0) {
      setStepIdx(i => i - 1);
    } else if (machineIdx > 0) {
      setMachineIdx(i => i - 1);
      setStepIdx(MACHINE_STEPS - 1);
    }
  };

  const isFirst = machineIdx === 0 && stepIdx === 0;

  // รับ inspector data โดยตรงจาก SummaryPage เพื่อหลีกเลี่ยง race กับ setRecords
  const doSave = async (inspectedBy, inspectorSignature, overwrite) => {
    setSubmitState('submitting');
    setSubmitError(null);
    try {
      const sharedInspector = { inspectedBy, inspectorSignature };
      const mergedRecords = {};
      for (const m of machines) {
        mergedRecords[m.id] = {
          ...records[m.id],
          afterRun: { ...records[m.id]?.afterRun, ...sharedInspector },
        };
      }
      let body;
      if (!isEditing || overwrite) {
        // บันทึกทับหรือใหม่
        body = { date: sessionDate, records: mergedRecords, type: 'fpg',
          ...(isEditing && editReason.trim() ? { editReason: editReason.trim() } : {}),
          ...(isEditing && originalFilename ? { originalFilename } : {}) };
      } else {
        // สร้างใหม่ (Revise) — หาลำดับ R ถัดไปจาก list
        const list = await fetch('/api/inspections').then(r => r.json());
        const sameDate = (list.dates || []).filter(d => d.type === 'fpg' && d.date === sessionDate);
        const nextR = `R${sameDate.length}`;
        body = { date: sessionDate, records: mergedRecords, type: 'fpg', building: nextR };
      }
      const resp = await fetch('/api/save-record', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!resp.ok) {
        const e = await resp.json().catch(() => ({}));
        throw new Error(e.error || `HTTP ${resp.status}`);
      }
      localStorage.removeItem(DRAFT_KEY);
      router.push(`/?saved=${sessionDate}`);
    } catch (err) {
      setSubmitError(String(err.message || err));
      setSubmitState('error');
    }
  };

  const handleFinalSubmit = async (inspectedBy, inspectorSignature) => {
    if (!canWrite) { setSubmitError('บัญชีผู้เยี่ยมชม ไม่มีสิทธิ์บันทึก'); return; }
    if (isEditing) {
      setPendingSubmit({ inspectedBy, inspectorSignature });
      return;
    }
    await doSave(inspectedBy, inspectorSignature, false);
  };

  const visFields = tpl?.sheet_visual_fields;
  const dataFields = tpl?.sheet_data_fields;
  const preVisualItems = visFields?.checklist_0_items || [];
  const preRunItems = dataFields?.checklist_1_items || [];

  // label สำหรับ step ปัจจุบัน
  const stepTitles = [
    'ข้อมูลทั่วไป',
    '0. ตรวจสอบก่อนเข้าใช้งาน',
    '1. ตรวจสภาพก่อนเดินเครื่อง',
    'ค่าที่บันทึกได้',
    '2. Test-Run',
    'สรุปผล',
  ];

  const conclusionDefault = (dataFields?.conclusion_default || []).join('\n');

  const lastMachine = machines[machines.length - 1];
  const updateInspector = (patch) => {
    setRecords(prev => ({
      ...prev,
      [lastMachine.id]: {
        ...prev[lastMachine.id],
        afterRun: { ...prev[lastMachine.id]?.afterRun, ...patch },
      },
    }));
  };

  if (showSummaryPage) {
    const lastAfterRun = records[lastMachine.id]?.afterRun || {};
    return (
      <>
        {pendingSubmit && (
          <div onClick={() => setPendingSubmit(null)} style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.65)', zIndex:300, display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}>
            <div onClick={e => e.stopPropagation()} style={{ background:'var(--bg-surface-raised,#1e2d45)', border:'1px solid var(--border-strong,#475569)', borderRadius:24, padding:'28px 20px 20px', maxWidth:360, width:'100%', display:'flex', flexDirection:'column', gap:16, boxShadow:'0 24px 64px rgba(0,0,0,0.7)' }}>
              <div style={{ textAlign:'center', display:'flex', flexDirection:'column', alignItems:'center', gap:6 }}>
                <span style={{ fontSize:36 }}>📁</span>
                <h2 style={{ fontSize:17, fontWeight:800, color:'var(--ink-primary)', margin:0 }}>พบไฟล์เดิมอยู่แล้ว</h2>
                <p style={{ fontSize:13, color:'var(--ink-muted)', margin:0 }}>เลือกวิธีบันทึกข้อมูล</p>
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
                <button onClick={() => { const p = pendingSubmit; setPendingSubmit(null); doSave(p.inspectedBy, p.inspectorSignature, true); }}
                  style={{ display:'flex', alignItems:'center', gap:14, padding:'14px 16px', borderRadius:16, border:'1.5px solid #ef4444', background:'rgba(239,68,68,0.08)', cursor:'pointer', textAlign:'left', fontFamily:'inherit', width:'100%' }}>
                  <span style={{ fontSize:26, flexShrink:0 }}>♻️</span>
                  <div style={{ display:'flex', flexDirection:'column', gap:3 }}>
                    <span style={{ fontSize:14, fontWeight:700, color:'#ef4444' }}>บันทึกทับไฟล์เดิม</span>
                    <span style={{ fontSize:12, color:'var(--ink-muted)', lineHeight:1.4 }}>แทนที่ข้อมูลเดิมด้วยข้อมูลใหม่</span>
                  </div>
                </button>
                <button onClick={() => { const p = pendingSubmit; setPendingSubmit(null); doSave(p.inspectedBy, p.inspectorSignature, false); }}
                  style={{ display:'flex', alignItems:'center', gap:14, padding:'14px 16px', borderRadius:16, border:'1.5px solid var(--accent,#2563eb)', background:'rgba(37,99,235,0.08)', cursor:'pointer', textAlign:'left', fontFamily:'inherit', width:'100%' }}>
                  <span style={{ fontSize:26, flexShrink:0 }}>📄</span>
                  <div style={{ display:'flex', flexDirection:'column', gap:3 }}>
                    <span style={{ fontSize:14, fontWeight:700, color:'var(--accent,#2563eb)' }}>สร้างไฟล์ใหม่ (Revise)</span>
                    <span style={{ fontSize:12, color:'var(--ink-muted)', lineHeight:1.4 }}>เก็บไฟล์เดิมไว้ สร้างเพิ่มเป็น R2, R3…</span>
                  </div>
                </button>
              </div>
              <button onClick={() => setPendingSubmit(null)} style={{ background:'none', border:'none', fontSize:13, color:'var(--ink-muted)', cursor:'pointer', padding:'8px', fontFamily:'inherit' }}>ยกเลิก</button>
            </div>
          </div>
        )}
        <SummaryPage
          machines={machines}
          records={records}
          inspectedBy={lastAfterRun.inspectedBy || ''}
          inspectorSignature={lastAfterRun.inspectorSignature || null}
          onUpdateInspector={updateInspector}
          onBack={() => setShowSummaryPage(false)}
          onGoToMachine={(mId) => {
            setShowSummaryPage(false);
            setMachineIdx(machines.findIndex(m => m.id === mId));
            setStepIdx(5);
          }}
          onSubmit={handleFinalSubmit}
          submitState={submitState}
          submitError={submitError}
          canWrite={canWrite}
          isEditing={isEditing}
          editReason={editReason}
          onEditReasonChange={setEditReason}
          sessionDate={sessionDate}
        />
      </>
    );
  }

  return (
    <main className="page">
      {/* modal ถามใช้ค่าจากรอบก่อน */}
      {prevReport && (
        <div className="overlay" onClick={() => setPrevReport(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <p className="modal-icon">📋</p>
            <h2 className="modal-title">พบข้อมูลรอบก่อนหน้า</h2>
            <p className="modal-msg">ดึงค่า น้ำมัน และ ชั่วโมง หลังทดสอบ ({prevReport.date}) มาเติมเป็นค่าก่อนทดสอบรอบนี้ไหม?</p>
            <button className="modal-btn modal-btn--primary" onClick={applyPrevReport}>ใช้ค่าจากรอบก่อน</button>
            <button className="modal-btn" onClick={() => setPrevReport(null)}>เริ่มจาก form เปล่า</button>
          </div>
        </div>
      )}

      {/* Popup บันทึกทับ / สร้างใหม่ */}
      {pendingSubmit && (
        <div className="overlay" onClick={() => setPendingSubmit(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <p className="modal-icon">💾</p>
            <h2 className="modal-title">วันที่นี้มีไฟล์อยู่แล้ว</h2>
            <p className="modal-msg">ต้องการบันทึกทับไฟล์เดิม หรือสร้างเป็นไฟล์ใหม่ (Revise)?</p>
            <button className="modal-btn modal-btn--primary" onClick={() => { const p = pendingSubmit; setPendingSubmit(null); doSave(p.inspectedBy, p.inspectorSignature, true); }}>
              บันทึกทับ
            </button>
            <button className="modal-btn" onClick={() => { const p = pendingSubmit; setPendingSubmit(null); doSave(p.inspectedBy, p.inspectorSignature, false); }}>
              สร้างใหม่ (Revise)
            </button>
            <button className="modal-btn" style={{marginTop:4,fontSize:12,opacity:0.6}} onClick={() => setPendingSubmit(null)}>ยกเลิก</button>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="header">
        <button className="back-btn" onClick={() => router.push('/')}>‹</button>
        <div className="header-mid">
          {currentMachine?.location_default && (
            <span className="loc-badge">{currentMachine.location_default}</span>
          )}
          <span className="machine-label">{currentMachine?.label}</span>
          <span className="step-label">{stepTitles[stepIdx]}</span>
        </div>
        <button className="draft-clear-btn" title={isEditing ? 'โหลดจากไฟล์ใหม่' : 'ล้าง draft'} onClick={() => {
          localStorage.removeItem(DRAFT_KEY);
          loadRecordsForDate(sessionDate, fieldMap, setRecords, setMachineIdx, setStepIdx, setIsEditing, setOriginalFilename, setPrevReport);
        }}>✕ เริ่มใหม่</button>
        {canWrite && (
          <button className="save-all-btn" onClick={handleSaveAll} disabled={submitState === 'submitting'}>
            {submitState === 'submitting' ? '...' : '💾 บันทึกทั้งหมด'}
          </button>
        )}
      </header>

      {/* Popup ยืนยันบันทึกเครื่องปัจจุบัน */}
      {showConfirm && (
        <div className="confirm-overlay">
          <div className="confirm-box">
            <p className="confirm-title">บันทึก {currentMachine?.label}?</p>
            <p className="confirm-sub">ต้องการบันทึกข้อมูลเครื่องนี้ลง GitHub ด้วยไหม?</p>
            <div className="confirm-btns">
              <button className="cbtn cbtn--save" onClick={() => handleConfirmSave(true)} disabled={confirmSaving || !canWrite}>
                {confirmSaving ? 'กำลังบันทึก...' : !canWrite ? '🔒 ไม่มีสิทธิ์บันทึก' : '💾 บันทึกและส่ง'}
              </button>
              <button className="cbtn cbtn--skip" onClick={() => handleConfirmSave(false)} disabled={confirmSaving}>
                ไปเครื่องถัดไป
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Machine tabs */}
      <div className="machine-tabs">
        {machines.map((m, idx) => (
          <button key={m.id}
            className={`tab ${idx === machineIdx ? 'tab--active' : ''} ${idx < machineIdx ? 'tab--done' : ''}`}
            onClick={() => { setMachineIdx(idx); setStepIdx(0); }}>
            {idx < machineIdx ? '✓' : m.label.replace('Fire Pump', 'FP').replace('Generator', 'GEN')}
          </button>
        ))}
      </div>

      {/* Step sub-bar */}
      <div className="step-tabs">
        {stepTitles.map((title, idx) => (
          <button key={idx}
            className={`step-tab ${idx === stepIdx ? 'step-tab--active' : ''}`}
            onClick={() => setStepIdx(idx)}
            title={title}>
            <span className="step-tab-num">{idx + 1}</span>
            <span className="step-tab-lbl">{STEP_SHORT[idx]}</span>
          </button>
        ))}
      </div>

      {/* Form body */}
      <section className="body">
        <h2 className="step-title">{stepTitles[stepIdx]}</h2>

        {stepIdx === 0 && (
          <GeneralStep
            data={currentData} setData={updateCurrentData}
            machine={currentMachine} isGen={isGen} />
        )}
        {stepIdx === 1 && (
          <ChecklistSection
            title="" items={preVisualItems.map(i => ({ label: i.text }))}
            values={currentData.preVisual || []} mode="2way"
            onChange={next => updateCurrentData({ ...currentData, preVisual: next })} />
        )}
        {stepIdx === 2 && (
          <ChecklistSection
            title="" items={preRunItems.map(i => ({ label: i.text }))}
            values={currentData.preRunVisual || []} mode="3way"
            onChange={next => updateCurrentData({ ...currentData, preRunVisual: next })} />
        )}
        {stepIdx === 3 && (
          <ReadingsStep data={currentData} setData={updateCurrentData} isGen={isGen} />
        )}
        {stepIdx === 4 && (
          <TestRunStep data={currentData} setData={updateCurrentData} isGen={isGen} />
        )}
        {stepIdx === 5 && (
          <AfterRunStep
            data={currentData} setData={updateCurrentData}
            isGen={isGen} conclusionDefault={conclusionDefault} />
        )}
      </section>

      {(validationError || submitError) && (
        <p className="err-banner">{validationError || submitError}</p>
      )}

      {/* Nav */}
      <nav className="nav">
        <button className="nav-btn nav-btn--ghost" onClick={goPrev} disabled={isFirst || submitState === 'submitting'}>
          ย้อนกลับ
        </button>
        <span className="nav-indicator">
          {machineIdx * MACHINE_STEPS + stepIdx + 1}/{totalSteps}
        </span>
        <button
          className={`nav-btn ${isVeryLast ? 'nav-btn--save' : 'nav-btn--primary'}`}
          onClick={goNext}
          disabled={submitState === 'submitting'}>
          {isVeryLast
            ? 'สรุปผล →'
            : (isLastStep ? `ไป ${machines[machineIdx + 1]?.label || ''}` : 'ถัดไป')}
        </button>
      </nav>

      <style jsx>{`
        .overlay { position:fixed; inset:0; background:rgba(0,0,0,0.45); z-index:100; display:flex; align-items:center; justify-content:center; padding:20px; }
        .modal-box { background:var(--bg-surface-raised,#1e2d45); border:1px solid var(--border-strong,#475569); border-radius:20px; padding:28px 24px; max-width:360px; width:100%; display:flex; flex-direction:column; align-items:center; gap:10px; text-align:center; box-shadow:0 24px 64px rgba(0,0,0,0.6); }
        .modal-icon { font-size:32px; margin:0; }
        .modal-title { font-size:16px; font-weight:700; color:var(--ink-primary); margin:0; }
        .modal-msg { font-size:13px; color:var(--ink-secondary); margin:0; line-height:1.6; }
        .modal-btn { width:100%; padding:12px; border-radius:12px; border:1px solid var(--border-strong); background:var(--bg-surface-raised); color:var(--ink-primary); font-size:14px; font-weight:600; font-family:inherit; cursor:pointer; margin-top:4px; }
        .modal-btn--primary { background:var(--accent); color:#fff; border-color:var(--accent); }

        /* ── save-conflict modal ── */
        .save-overlay { position:fixed; inset:0; background:rgba(0,0,0,0.6); z-index:200; display:flex; align-items:center; justify-content:center; padding:20px; }
        .save-modal { background:var(--bg-surface-raised,#1e2d45); border:1px solid var(--border-strong,#475569); border-radius:24px; padding:28px 20px 20px; max-width:360px; width:100%; display:flex; flex-direction:column; gap:16px; box-shadow:0 24px 64px rgba(0,0,0,0.6); }
        .save-modal-header { text-align:center; display:flex; flex-direction:column; align-items:center; gap:6px; }
        .save-modal-icon { font-size:36px; line-height:1; }
        .save-modal-title { font-size:17px; font-weight:800; color:var(--ink-primary); margin:0; }
        .save-modal-sub { font-size:13px; color:var(--ink-muted); margin:0; }
        .save-choices { display:flex; flex-direction:column; gap:10px; }
        .save-choice { display:flex; align-items:center; gap:14px; padding:14px 16px; border-radius:16px; border:1.5px solid var(--border-hairline); background:var(--bg-surface,#111d32); cursor:pointer; text-align:left; transition:border-color 0.15s, background 0.15s; font-family:inherit; }
        .save-choice:hover { background:var(--bg-surface-raised,#1e2d45); }
        .save-choice--overwrite:hover { border-color:#ef4444; }
        .save-choice--revise:hover { border-color:var(--accent); }
        .save-choice-icon { font-size:26px; flex-shrink:0; }
        .save-choice-text { display:flex; flex-direction:column; gap:3px; }
        .save-choice-label { font-size:14px; font-weight:700; color:var(--ink-primary); }
        .save-choice--overwrite .save-choice-label { color:#ef4444; }
        .save-choice-desc { font-size:12px; color:var(--ink-muted); line-height:1.4; }
        .save-cancel { width:100%; padding:12px; background:none; border:none; font-size:13px; color:var(--ink-muted); cursor:pointer; font-family:inherit; border-radius:12px; }
        .save-cancel:hover { background:var(--bg-surface,#111d32); }

        .page { min-height:100dvh; display:flex; flex-direction:column; overflow-x:hidden; }

        .header {
          display:flex; align-items:center; gap:10px;
          padding:10px 14px; border-bottom:1px solid var(--border-hairline); flex-shrink:0;
        }
        .draft-clear-btn {
          font-size:16px; padding:4px 6px; border-radius:8px; flex-shrink:0;
          background:none; color:var(--ink-muted);
          border:none; cursor:pointer; line-height:1;
        }
        .draft-clear-btn:hover { color:var(--status-fail); }
        .back-btn {
          background:none; border:none; color:var(--ink-muted);
          font-size:20px; cursor:pointer; padding:4px 6px; flex-shrink:0;
        }
        .header-mid { flex:1; min-width:0; }
        .loc-badge {
          display:block; font-size:17px; font-weight:800; color:var(--accent);
          overflow:hidden; text-overflow:ellipsis; white-space:nowrap; letter-spacing:-0.3px;
        }
        .machine-label {
          display:block; font-size:11px; font-weight:600; color:var(--ink-muted);
          overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
        }
        .step-label { font-size:11px; color:var(--ink-muted); }

        /* Machine tabs */
        .machine-tabs {
          display:flex; padding:8px 14px; gap:6px; overflow-x:auto;
          border-bottom:1px solid var(--border-hairline); flex-shrink:0;
          -webkit-overflow-scrolling:touch;
        }
        .tab {
          flex-shrink:0; padding:5px 12px; border-radius:20px; font-size:12px;
          font-weight:600; border:1px solid var(--border-hairline); cursor:pointer;
          background:var(--bg-surface); color:var(--ink-muted);
          white-space:nowrap;
        }
        .tab--active { background:var(--accent); color:var(--accent-ink); border-color:var(--accent); }
        .tab--done { background:var(--status-pass-bg); color:var(--status-pass); border-color:var(--status-pass); }

        /* Step sub-bar */
        .step-tabs {
          display:flex; padding:6px 14px; gap:4px;
          border-bottom:2px solid var(--border-hairline); flex-shrink:0;
          background:var(--bg-surface-raised);
        }
        .step-tab {
          flex:1; display:flex; flex-direction:column; align-items:center; gap:1px;
          padding:5px 2px; border-radius:8px; border:none; cursor:pointer;
          background:transparent; color:var(--ink-muted);
          transition:background 0.1s;
        }
        .step-tab--active {
          background:var(--accent); color:var(--accent-ink);
        }
        .step-tab-num { font-size:13px; font-weight:700; line-height:1; }
        .step-tab-lbl { font-size:9px; font-weight:500; line-height:1; white-space:nowrap; }

        .body { flex:1; padding:14px 14px 140px; overflow-x:hidden; width:100%; box-sizing:border-box; }
        .date-row {
          display:flex; align-items:center; justify-content:space-between;
          padding:10px 12px; margin-bottom:12px;
          background:var(--bg-surface); border:1.5px solid var(--accent);
          border-radius:var(--radius-md);
        }
        .date-label { font-size:13px; font-weight:700; color:var(--ink-primary); }
        .date-input {
          border:none; background:transparent; font-size:14px; font-weight:600;
          color:var(--accent); font-family:var(--font-mono); outline:none; cursor:pointer;
        }
        .step-title { font-size:16px; font-weight:700; margin:0 0 12px; }

        .err-banner { margin:0 14px 8px; padding:10px 12px;
          background:var(--status-fail-bg); color:var(--status-fail);
          border-radius:var(--radius-sm); font-size:13px; }

        .nav {
          position:sticky; bottom:0; display:flex; align-items:center;
          gap:8px; padding:10px 14px calc(10px + env(safe-area-inset-bottom));
          background:var(--bg-surface); border-top:1px solid var(--border-hairline);
        }
        .nav-indicator { font-family:var(--font-mono); font-size:12px; color:var(--ink-muted);
          flex-shrink:0; min-width:40px; text-align:center; }
        .nav-btn {
          min-height:46px; padding:0 14px; border-radius:var(--radius-md);
          font-size:14px; font-weight:600; cursor:pointer; border:none;
          -webkit-tap-highlight-color:transparent;
        }
        .nav-btn:disabled { opacity:0.4; }
        .nav-btn--ghost {
          background:transparent; color:var(--ink-secondary);
          border:1px solid var(--border-hairline); min-width:80px;
        }
        .nav-btn--primary { background:var(--accent); color:var(--accent-ink); flex:1; }
        .nav-btn--save { background:var(--status-pass); color:#fff; flex:1; }

        .save-all-btn {
          flex-shrink:0; padding:6px 10px; border-radius:var(--radius-sm);
          font-size:12px; font-weight:700; cursor:pointer;
          background:var(--status-pass); color:#fff; border:none;
          white-space:nowrap; -webkit-tap-highlight-color:transparent;
        }
        .save-all-btn:disabled { opacity:0.5; }

        .confirm-overlay {
          position:fixed; inset:0; background:rgba(0,0,0,0.5);
          display:flex; align-items:center; justify-content:center;
          z-index:999; padding:20px;
        }
        .confirm-box {
          background:var(--bg-surface); border-radius:var(--radius-md);
          padding:20px; width:100%; max-width:320px;
          display:flex; flex-direction:column; gap:10px;
        }
        .confirm-title { margin:0; font-size:16px; font-weight:700; color:var(--ink-primary); }
        .confirm-sub { margin:0; font-size:13px; color:var(--ink-muted); }
        .confirm-btns { display:flex; flex-direction:column; gap:8px; margin-top:4px; }
        .cbtn {
          min-height:46px; border-radius:var(--radius-md); font-size:14px;
          font-weight:700; cursor:pointer; border:none;
          -webkit-tap-highlight-color:transparent;
        }
        .cbtn:disabled { opacity:0.5; }
        .cbtn--save { background:var(--status-pass); color:#fff; }
        .cbtn--skip { background:var(--bg-base); color:var(--ink-secondary); border:1px solid var(--border-hairline); }
      `}</style>
    </main>
  );
}

// ──────── Step Components ────────────────────────────────────────────────────

function GeneralStep({ data, setData, machine, isGen }) {
  const g = data.generalData || {};
  const upd = p => setData({ ...data, generalData: { ...g, ...p } });
  return (
    <div className="stack">
      <div className="machine-header">
        <strong>{machine.label}</strong>
        <span>{machine.location_default}</span>
      </div>
      <ReferencePhotos imageDir={machine.image_dir} imageFiles={machine.image_files} />
      <div className="badges">
        <div className="badge"><div className="bk">Model</div><div className="bv">{machine.model_default}</div></div>
        <div className="badge"><div className="bk">Serial</div><div className="bv">{machine.serial_default}</div></div>
      </div>
      {!isGen ? (
        <div className="r2">
          <NumericField label="น้ำมัน (ก่อน)" unit="L" value={g.fuelBefore} onChange={v => upd({ fuelBefore: v })} />
          <NumericField label="ชม. (ก่อน)" unit="Hrs" value={g.runningHoursBefore} placeholder="124.5" hint="ทศนิยม 1–10 (.0–.9)" onChange={v => upd({ runningHoursBefore: v })} />
        </div>
      ) : (
        <GenHoursField label="ชม.ทำงาน (ก่อน)" hint="รูปแบบ ชั่วโมง : นาที" value={g.runningHoursBefore} onChange={v => upd({ runningHoursBefore: v })} />
      )}
      <NumericField label="ระยะเวลาเดินเครื่อง" unit="นาที" value={g.runDurationMins} onChange={v => upd({ runDurationMins: v })} />
      <style jsx>{`
        .stack{display:flex;flex-direction:column;gap:12px;width:100%}
        .machine-header{padding:10px 12px;background:var(--bg-surface);border:1px solid var(--border-hairline);border-radius:var(--radius-md);}
        .machine-header strong{display:block;font-size:16px;color:var(--ink-primary);}
        .machine-header span{font-size:13px;color:var(--ink-muted);}
        .badges{display:flex;gap:8px;}
        .badge{flex:1;min-width:0;background:var(--bg-surface);border:1px solid var(--border-hairline);border-radius:var(--radius-sm);padding:8px 10px;overflow:hidden;}
        .bk{font-size:10px;color:var(--ink-muted);text-transform:uppercase;}
        .bv{font-family:var(--font-mono);font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
        .r2{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
        .r2>:global(*){min-width:0}
      `}</style>
    </div>
  );
}

function ReadingsStep({ data, setData, isGen }) {
  const r = data.readings || {};
  const upd = p => setData({ ...data, readings: { ...r, ...p } });
  const updJP = p => upd({ jockeyPump: { ...(r.jockeyPump || {}), ...p } });
  const updEl = p => upd({ electrical: { ...(r.electrical || {}), ...p } });

  if (isGen) {
    const el = r.electrical || {};
    return (
      <div className="stack">
        <NumericField label="แรงดันแบตเตอรี่" unit="V" value={r.batteryVoltage} onChange={v => upd({ batteryVoltage: v })} />
        <div className="sub">ค่าแรงดัน Off Load (V)</div>
        <div className="r3">
          <NumericField label="L1-N" unit="V" value={el.offload_L1N} onChange={v => updEl({ offload_L1N: v })} />
          <NumericField label="L2-N" unit="V" value={el.offload_L2N} onChange={v => updEl({ offload_L2N: v })} />
          <NumericField label="L3-N" unit="V" value={el.offload_L3N} onChange={v => updEl({ offload_L3N: v })} />
        </div>
        <div className="r3">
          <NumericField label="L1-L2" unit="V" value={el.offload_L1L2} onChange={v => updEl({ offload_L1L2: v })} />
          <NumericField label="L2-L3" unit="V" value={el.offload_L2L3} onChange={v => updEl({ offload_L2L3: v })} />
          <NumericField label="L1-L3" unit="V" value={el.offload_L1L3} onChange={v => updEl({ offload_L1L3: v })} />
        </div>
        <div className="sub">กระแสไฟฟ้า (A)</div>
        <div className="r3">
          <NumericField label="L1" unit="A" value={el.current_L1} onChange={v => updEl({ current_L1: v })} />
          <NumericField label="L2" unit="A" value={el.current_L2} onChange={v => updEl({ current_L2: v })} />
          <NumericField label="L3" unit="A" value={el.current_L3} onChange={v => updEl({ current_L3: v })} />
        </div>
        <style jsx>{`.stack{display:flex;flex-direction:column;gap:10px;width:100%} .sub{font-size:13px;font-weight:600;color:var(--ink-secondary);margin-top:4px;} .r3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;} .r3>:global(*){min-width:0}`}</style>
      </div>
    );
  }

  const jp = r.jockeyPump || {};
  return (
    <div className="stack">
      <NumericField label="แรงดันน้ำในระบบ" unit="Psi" value={r.waterPressure} onChange={v => upd({ waterPressure: v })} />
      <div className="sub">Battery</div>
      <div className="r2">
        <NumericField label="#1" unit="V" value={r.battery1Voltage} onChange={v => upd({ battery1Voltage: v })} />
        <NumericField label="#2" unit="V" value={r.battery2Voltage} onChange={v => upd({ battery2Voltage: v })} />
      </div>
      <div className="sub">Jockey Pump แรงดัน (V)</div>
      <div className="r3">
        <NumericField label="L1-L2" unit="V" value={jp.voltageL1L2} onChange={v => updJP({ voltageL1L2: v })} />
        <NumericField label="L2-L3" unit="V" value={jp.voltageL2L3} onChange={v => updJP({ voltageL2L3: v })} />
        <NumericField label="L1-L3" unit="V" value={jp.voltageL1L3} onChange={v => updJP({ voltageL1L3: v })} />
      </div>
      <div className="sub">Jockey Pump กระแส (A)</div>
      <div className="r3">
        <NumericField label="L1" unit="A" value={jp.currentL1} onChange={v => updJP({ currentL1: v })} />
        <NumericField label="L2" unit="A" value={jp.currentL2} onChange={v => updJP({ currentL2: v })} />
        <NumericField label="L3" unit="A" value={jp.currentL3} onChange={v => updJP({ currentL3: v })} />
      </div>
      <style jsx>{`.stack{display:flex;flex-direction:column;gap:10px;width:100%} .sub{font-size:13px;font-weight:600;color:var(--ink-secondary);margin-top:4px;} .r2{display:grid;grid-template-columns:1fr 1fr;gap:8px;} .r2>:global(*){min-width:0} .r3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;} .r3>:global(*){min-width:0}`}</style>
    </div>
  );
}

function TestRunStep({ data, setData, isGen }) {
  const t = data.testRun || {};
  const upd = p => setData({ ...data, testRun: { ...t, ...p } });
  return (
    <div className="stack">
      <NumericField label="ความเร็วรอบ" unit="RPM" value={t.rpm} onChange={v => upd({ rpm: v })} />
      <NumericField label="แรงดันน้ำมันเครื่อง" unit="Psi" value={t.oilPressure} onChange={v => upd({ oilPressure: v })} />
      <NumericField label="อุณหภูมิน้ำหล่อเย็น" unit="°C" value={t.coolantTemp} onChange={v => upd({ coolantTemp: v })} />
      {!isGen ? (
        <>
          <NumericField label="แรงดันน้ำระบาย" unit="Psi" value={t.coolingPressure} onChange={v => upd({ coolingPressure: v })} />
          <NumericField label="แรงดันน้ำในระบบ" unit="Psi" value={t.systemPressure} onChange={v => upd({ systemPressure: v })} />
        </>
      ) : (
        <>
          <NumericField label="แรงดันชาร์จแบต" unit="V" value={t.chargeVoltage} onChange={v => upd({ chargeVoltage: v })} />
          <NumericField label="ความถี่ไฟฟ้า" unit="Hz" value={t.frequency} onChange={v => upd({ frequency: v })} />
        </>
      )}
      <NumericField label="อัตราการใช้เชื้อเพลิง" unit="L" value={t.fuelConsumption} onChange={v => upd({ fuelConsumption: v })} />
      <style jsx>{`.stack{display:flex;flex-direction:column;gap:10px;width:100%}`}</style>
    </div>
  );
}

function AfterRunStep({ data, setData, isGen, conclusionDefault }) {
  const a = data.afterRun || {};
  const g = data.generalData || {};
  const upd = p => setData({ ...data, afterRun: { ...a, ...p } });
  const updGen = p => setData({ ...data, generalData: { ...g, ...p } });
  const conclusionVal = a.conclusionText || conclusionDefault;

  return (
    <div className="stack">
      <div className="abox">
        <div className="abox-label">บันทึกค่าหลังทดสอบ</div>
        <div className="r2">
          {!isGen ? (
            <>
              <NumericField label="น้ำมัน (หลัง)" unit="L" value={a.fuelAfter} onChange={v => upd({ fuelAfter: v })} />
              <NumericField label="ชม. (หลัง)" unit="Hrs" value={a.runningHoursAfter} placeholder="124.5" hint="ทศนิยม 1–10 (.0–.9)" onChange={v => upd({ runningHoursAfter: v })} />
            </>
          ) : (
            <>
              <NumericField label="จำนวนครั้งทำงาน" unit="ครั้ง" value={g.runCount} onChange={v => updGen({ runCount: v })} />
              <GenHoursField label="ชม.ทำงาน (หลัง)" hint="รูปแบบ ชั่วโมง : นาที" value={a.runningHoursAfter} onChange={v => upd({ runningHoursAfter: v })} />
            </>
          )}
        </div>
      </div>
      <TextField label="หมายเหตุ" multiline value={a.comment} onChange={v => upd({ comment: v })}
        placeholder="เช่น น้ำมันหล่อลื่นรั่วซึม..." />
      <TextField label="สรุปผล" multiline value={conclusionVal} onChange={v => upd({ conclusionText: v })} />
      <style jsx>{`
        .stack{display:flex;flex-direction:column;gap:12px;width:100%}
        .abox{background:var(--bg-surface);border:1px solid var(--status-warn);border-radius:var(--radius-md);padding:10px;}
        .abox-label{font-size:11px;font-weight:700;color:var(--status-warn);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:8px;}
        .r2{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
        .r2>:global(*){min-width:0}
      `}</style>
    </div>
  );
}

function SummaryPage({ machines, records, inspectedBy, inspectorSignature, onUpdateInspector, onBack, onGoToMachine, onSubmit, submitState, submitError, sessionDate, canWrite, isEditing, editReason, onEditReasonChange }) {
  const [localName, setLocalName] = useState(inspectedBy);
  const [localSig, setLocalSig] = useState(inspectorSignature);
  const [error, setError] = useState(null);
  const [showIncomplete, setShowIncomplete] = useState(false);

  const getIncomplete = () => machines.filter(m => {
    const rec = records[m.id] || {};
    const isGenM = m.id?.startsWith('gen');
    return !rec.generalData?.runningHoursBefore || !rec.afterRun?.runningHoursAfter
      || (!isGenM && (!rec.generalData?.fuelBefore || !rec.afterRun?.fuelAfter));
  });

  const handleSubmit = () => {
    if (!localName.trim()) { setError('กรุณากรอกชื่อผู้ตรวจสอบ'); return; }
    if (!localSig) { setError('กรุณาลงลายเซ็นผู้ตรวจสอบ'); return; }
    if (isEditing && !editReason?.trim()) { setError('กรุณาระบุเหตุผลในการแก้ไขก่อนบันทึก'); return; }
    const incomplete = getIncomplete();
    if (incomplete.length > 0) { setShowIncomplete(true); return; }
    doSubmit();
  };

  const doSubmit = () => {
    onSubmit(localName, localSig); // ส่งตรง ไม่ผ่าน setRecords เพื่อกัน race condition
  };

  return (
    <main className="page">
      <header className="sum-header">
        <button className="back-btn" onClick={onBack}>‹ ย้อนกลับ</button>
        <span className="sum-title">สรุปผลการตรวจสอบ</span>
        <span className="sum-date">{sessionDate}</span>
      </header>

      <section className="sum-body">
        {/* สรุปทุกเครื่อง */}
        <div className="summary-box">
          <div className="summary-title">สรุปทุกเครื่อง</div>
          {machines.map(m => {
            const rec = records[m.id] || {};
            const hrBefore   = rec.generalData?.runningHoursBefore;
            const hrAfter    = rec.afterRun?.runningHoursAfter;
            const fuelBefore = rec.generalData?.fuelBefore;
            const fuelAfter  = rec.afterRun?.fuelAfter;
            const isGenM     = m.id?.startsWith('gen');
            const missing    = [
              !hrBefore && 'ชม.ก่อน',
              !hrAfter  && 'ชม.หลัง',
              !isGenM && !fuelBefore && 'น้ำมันก่อน',
              !isGenM && !fuelAfter  && 'น้ำมันหลัง',
            ].filter(Boolean);
            const ok = missing.length === 0;
            return (
              <div key={m.id} className={`summary-row ${ok ? 'summary-row--ok' : 'summary-row--warn'}`}>
                <span className="summary-icon">{ok ? '✓' : '!'}</span>
                <div className="summary-info">
                  <span className="summary-machine">{m.label.replace('Fire Pump', 'FP').replace('Generator', 'GEN')}</span>
                  <span className="summary-detail">
                    Hrs: {hrBefore || '–'} → {hrAfter || '–'}
                    {!isGenM && `  ·  น้ำมัน: ${fuelBefore || '–'} → ${fuelAfter || '–'} L`}
                  </span>
                  {!ok && <span className="summary-warn-text">ยังไม่ได้กรอก: {missing.join(', ')}</span>}
                </div>
              </div>
            );
          })}
        </div>

        {/* เหตุผลการแก้ไข (แสดงเฉพาะ edit mode) */}
        {isEditing && (
          <div className="edit-reason-box">
            <div className="edit-reason-title">เหตุผลในการแก้ไข <span style={{color:'var(--status-fail)'}}>*</span></div>
            <textarea
              className="edit-reason-input"
              rows={2}
              placeholder="เช่น แก้ไขค่าที่บันทึกผิด / อัปเดตผลหลังตรวจซ้ำ"
              value={editReason || ''}
              onChange={e => { onEditReasonChange?.(e.target.value); setError(null); }}
            />
          </div>
        )}

        {/* ผู้ตรวจสอบ */}
        <div className="insp-box">
          <div className="insp-title">ผู้ตรวจสอบ (ใช้กับทุกเครื่อง)</div>
          <SignaturePad label="ลายเซ็นผู้ตรวจสอบ *" value={localSig}
            onChange={sig => { setLocalSig(sig); setError(null); }} />
          <TextField label="ชื่อผู้ตรวจสอบ *" value={localName}
            onChange={v => { setLocalName(v); setError(null); }} />
        </div>

        {(error || submitError) && (
          <p className="err-banner">{error || submitError}</p>
        )}
      </section>

      <nav className="sum-nav">
        {canWrite === false
          ? <p className="err-banner">🔒 บัญชีผู้เยี่ยมชม ไม่มีสิทธิ์บันทึก</p>
          : <button className="sum-submit" onClick={handleSubmit} disabled={submitState === 'submitting'}>
              {submitState === 'submitting' ? 'กำลังบันทึก...' : '✓ ยืนยันและบันทึกลง GitHub'}
            </button>
        }
      </nav>

      {showIncomplete && (
        <div className="confirm-overlay">
          <div className="confirm-box">
            <p className="confirm-title">ข้อมูลยังไม่ครบ</p>
            <p className="confirm-sub">เครื่องต่อไปนี้ยังกรอกไม่ครบ กดเพื่อกลับไปกรอก หรือบันทึกต่อไปเลย</p>
            <div className="inc-list">
              {getIncomplete().map(m => (
                <button key={m.id} className="inc-btn" onClick={() => { setShowIncomplete(false); onGoToMachine(m.id); }}>
                  ‹ {m.label.replace('Fire Pump', 'FP').replace('Generator', 'GEN')}
                </button>
              ))}
            </div>
            <div className="confirm-btns" style={{marginTop:8}}>
              <button className="cbtn cbtn--save" onClick={() => { setShowIncomplete(false); doSubmit(); }}>
                บันทึกต่อไปเลย
              </button>
              <button className="cbtn cbtn--skip" onClick={() => setShowIncomplete(false)}>
                กลับไปตรวจสอบ
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .page{min-height:100dvh;display:flex;flex-direction:column;}
        .sum-header{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--border-hairline);flex-shrink:0;}
        .back-btn{background:none;border:none;color:var(--ink-muted);font-size:14px;cursor:pointer;padding:4px 6px;flex-shrink:0;white-space:nowrap;}
        .sum-title{flex:1;font-size:15px;font-weight:700;color:var(--ink-primary);}
        .sum-date{font-size:12px;color:var(--ink-muted);font-family:var(--font-mono);}
        .sum-body{flex:1;padding:14px 14px 120px;display:flex;flex-direction:column;gap:14px;overflow-x:hidden;}
        .summary-box{background:var(--bg-surface);border:1.5px solid var(--accent);border-radius:var(--radius-md);padding:12px;display:flex;flex-direction:column;gap:8px;}
        .summary-title{font-size:11px;font-weight:700;color:var(--accent);text-transform:uppercase;letter-spacing:0.05em;}
        .summary-row{display:flex;align-items:flex-start;gap:8px;padding:8px;border-radius:8px;}
        .summary-row--ok{background:var(--status-pass-bg);}
        .summary-row--warn{background:var(--status-fail-bg);}
        .summary-icon{font-size:14px;font-weight:700;flex-shrink:0;margin-top:1px;}
        .summary-row--ok .summary-icon{color:var(--status-pass);}
        .summary-row--warn .summary-icon{color:var(--status-fail);}
        .summary-info{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0;}
        .summary-machine{font-size:13px;font-weight:700;color:var(--ink-primary);}
        .summary-detail{font-size:11px;color:var(--ink-muted);}
        .summary-warn-text{font-size:11px;color:var(--status-fail);font-weight:600;}
        .insp-box{background:var(--bg-surface);border:1.5px solid var(--status-pass);border-radius:var(--radius-md);padding:12px;display:flex;flex-direction:column;gap:10px;}
        .insp-title{font-size:11px;font-weight:700;color:var(--status-pass);text-transform:uppercase;letter-spacing:0.05em;}
        .edit-reason-box{background:rgba(217,119,6,0.08);border:1.5px solid var(--status-warn);border-radius:var(--radius-md);padding:12px;display:flex;flex-direction:column;gap:6px;}
        .edit-reason-title{font-size:11px;font-weight:700;color:var(--status-warn);text-transform:uppercase;letter-spacing:0.05em;}
        .edit-reason-input{width:100%;padding:8px 10px;border-radius:8px;border:1.5px solid var(--border-strong);background:var(--bg-input);color:var(--ink-primary);font-size:14px;font-family:inherit;resize:vertical;box-sizing:border-box;}
        .err-banner{padding:10px 12px;background:var(--status-fail-bg);color:var(--status-fail);border-radius:var(--radius-sm);font-size:13px;margin:0;}
        .sum-nav{position:sticky;bottom:0;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:var(--bg-surface);border-top:1px solid var(--border-hairline);}
        .sum-submit{width:100%;min-height:50px;border-radius:var(--radius-md);font-size:15px;font-weight:700;cursor:pointer;border:none;background:var(--status-pass);color:#fff;}
        .sum-submit:disabled{opacity:0.5;}
        .confirm-overlay{position:fixed;inset:0;background:rgba(0,0,0,0.55);display:flex;align-items:center;justify-content:center;z-index:999;padding:20px;}
        .confirm-box{background:var(--bg-surface);border-radius:var(--radius-md);padding:20px;width:100%;max-width:320px;display:flex;flex-direction:column;gap:10px;}
        .confirm-title{margin:0;font-size:16px;font-weight:700;color:var(--ink-primary);}
        .confirm-sub{margin:0;font-size:13px;color:var(--ink-muted);}
        .inc-list{display:flex;flex-direction:column;gap:6px;}
        .inc-btn{padding:10px 14px;border-radius:var(--radius-sm);border:1.5px solid var(--status-fail);background:var(--status-fail-bg);color:var(--status-fail);font-size:13px;font-weight:700;cursor:pointer;text-align:left;}
        .confirm-btns{display:flex;flex-direction:column;gap:8px;}
        .cbtn{min-height:44px;border-radius:var(--radius-md);font-size:14px;font-weight:700;cursor:pointer;border:none;}
        .cbtn--save{background:var(--status-pass);color:#fff;}
        .cbtn--skip{background:var(--bg-base);color:var(--ink-secondary);border:1px solid var(--border-hairline);}
      `}</style>
    </main>
  );
}

export default function SessionPage() {
  return (
    <Suspense fallback={<main style={{padding:40,color:'var(--ink-muted)'}}>กำลังโหลด...</main>}>
      <SessionPageInner />
    </Suspense>
  );
}
