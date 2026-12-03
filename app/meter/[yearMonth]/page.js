'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useCanWrite } from '../../lib/useCanWrite';
import { recognizeMeterPhoto, selectBestValueForField, METER_CODE_MAP } from '../../lib/meterOcr';

function getPrevFields(days, beforeDay) {
  const keys = Object.keys(days || {}).filter(k => !days[k]?.holiday && k < beforeDay).sort().reverse();
  const prev = {};
  const fields = ['m10', 'm11', 'm12', 'm20', 'm21', 'm22', 'm31', 'm32', 'm60', 'm61'];
  for (const k of keys) {
    const e = days[k];
    if (!e) continue;
    for (const f of fields) {
      if (prev[f] === undefined && e[f] !== null && e[f] !== undefined && e[f] !== '') {
        prev[f] = e[f];
      }
    }
  }
  return prev;
}

const THAI_DAYS   = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
const THAI_MONTHS = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน',
                     'กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];

function pad2(n) { return String(n).padStart(2, '0'); }

function daysInMonth(yearMonth) {
  const [y, m] = yearMonth.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

function thaiMonthYear(yearMonth) {
  const [y, m] = yearMonth.split('-').map(Number);
  return `${THAI_MONTHS[m - 1]} ${y + 543}`;
}

/** Scan days object in descending order to find last value for auto-carry fields */
function getLastValues(days, beforeDay) {
  const keys = Object.keys(days).filter(k => !days[k].holiday && k < beforeDay).sort().reverse();
  for (const k of keys) {
    const e = days[k];
    if (e.m20 != null) return { m20: e.m20, m21: e.m21, m22: e.m22, m61: e.m61 };
  }
  return {};
}

const BLANK_ENTRY = { time: '08:30', m10: '', m11: '', m12: '', m20: '', m21: '', m22: '', m31: '', m32: '', m60: '', m61: '' };

export default function MeterMonthPage() {
  const router = useRouter();
  const { yearMonth } = useParams();

  const canWrite = useCanWrite();
  const [days, setDays] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // modal state
  const [modal, setModal] = useState(null); // { dayStr, entry }
  const [form, setForm] = useState({});
  const ocrInputRef = useRef(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrStatus, setOcrStatus] = useState(null);
  const [scannedFields, setScannedFields] = useState({});

  // holiday modal
  const [holidayModal, setHolidayModal] = useState(null); // { dayStr }
  const [holidayName, setHolidayName] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/save-meter?month=${yearMonth}`);
      const data = await res.json();
      setDays(data.days || {});
    } catch {}
    setLoading(false);
  }, [yearMonth]);

  useEffect(() => { load(); }, [load]);

  const closeWorkdayModal = () => {
    setOcrStatus(prev => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setScannedFields({});
    setOcrLoading(false);
    setModal(null);
  };

  const openWorkday = (dayStr) => {
    const existing = days[dayStr];
    const carried = getLastValues(days, dayStr);
    const entry = existing && !existing.holiday
      ? existing
      : { ...BLANK_ENTRY, m20: carried.m20 ?? '', m21: carried.m21 ?? '', m22: carried.m22 ?? '', m61: carried.m61 ?? '' };
    setForm({ ...entry });
    setOcrStatus(prev => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setScannedFields({});
    setOcrLoading(false);
    setModal({ dayStr });
  };

  const handleOcrFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    setOcrLoading(true);
    setOcrStatus(prev => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return { previewUrl, scanning: true };
    });

    try {
      const prevFields = modal?.dayStr ? getPrevFields(days, modal.dayStr) : {};
      const res = await recognizeMeterPhoto(file, prevFields);
      if (res.field && res.value) {
        setForm(prev => ({ ...prev, [res.field]: res.value }));
        setScannedFields(prev => ({ ...prev, [res.field]: true }));
        setOcrStatus({
          previewUrl,
          code: res.code,
          code3: res.code3,
          field: res.field,
          label: res.label,
          value: res.value,
          prevValue: res.prevValue,
          delta: res.delta,
          trendWarning: res.trendWarning,
          candidates: res.candidates,
          applied: true,
        });
      } else {
        setOcrStatus({
          previewUrl,
          code: res.code || '',
          code3: res.code3 || '',
          field: res.field || '',
          label: res.label || '',
          value: res.value || '',
          prevValue: res.prevValue,
          delta: res.delta,
          trendWarning: res.trendWarning,
          candidates: res.candidates || [],
          applied: false,
          warning: !res.code
            ? 'ไม่พบรหัสตำแหน่งมุมบนซ้าย (010–061) กรุณาเลือกรหัสด้วยตนเอง'
            : 'ไม่พบตัวเลขค่ามิเตอร์ในรูป',
        });
      }
    } catch (err) {
      setOcrStatus({
        previewUrl,
        applied: false,
        error: 'อ่านค่า OCR ไม่สำเร็จ: ' + (err?.message || err),
      });
    } finally {
      setOcrLoading(false);
    }
  };

  const applyManualOcrCode = (newCode) => {
    if (!newCode || !METER_CODE_MAP[newCode]) return;
    const target = METER_CODE_MAP[newCode];
    const prevFields = modal?.dayStr ? getPrevFields(days, modal.dayStr) : {};
    const best = ocrStatus?.candidates?.length
      ? selectBestValueForField(ocrStatus.candidates, target.field, prevFields)
      : { value: ocrStatus?.value || '', prevValue: prevFields[target.field] ?? null, delta: null, trendWarning: null };

    const chosenVal = best.value || ocrStatus?.value || '';
    if (!chosenVal) return;

    setForm(prev => ({ ...prev, [target.field]: chosenVal }));
    setScannedFields(prev => ({ ...prev, [target.field]: true }));
    setOcrStatus(prev => prev ? {
      ...prev,
      code: newCode,
      code3: target.code3,
      field: target.field,
      label: target.label,
      value: chosenVal,
      prevValue: best.prevValue,
      delta: best.delta,
      trendWarning: best.trendWarning,
      applied: true,
      warning: undefined,
    } : null);
  };

  const saveWorkday = async () => {
    if (!canWrite) { alert('บัญชีผู้เยี่ยมชม ไม่มีสิทธิ์บันทึก'); return; }
    setSaving(true);
    const entry = {};
    for (const [k, v] of Object.entries(form)) {
      entry[k] = v === '' ? null : (k === 'time' ? v : parseFloat(v));
    }
    entry.time = form.time || '08:30';
    try {
      await fetch('/api/save-meter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ yearMonth, day: modal.dayStr, entry }),
      });
      setDays(prev => ({ ...prev, [modal.dayStr]: entry }));
      setModal(null);
    } catch (e) { alert('บันทึกไม่สำเร็จ: ' + e.message); }
    setSaving(false);
  };

  const deleteEntry = async (dayStr) => {
    if (!confirm('ลบข้อมูลวันนี้?')) return;
    await fetch('/api/save-meter', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ yearMonth, day: dayStr }),
    });
    setDays(prev => { const n = { ...prev }; delete n[dayStr]; return n; });
    setModal(null);
  };

  const saveHoliday = async () => {
    if (!canWrite) { alert('บัญชีผู้เยี่ยมชม ไม่มีสิทธิ์บันทึก'); return; }
    if (!holidayName.trim()) return;
    const entry = { holiday: holidayName.trim() };
    await fetch('/api/save-meter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ yearMonth, day: holidayModal.dayStr, entry }),
    });
    setDays(prev => ({ ...prev, [holidayModal.dayStr]: entry }));
    setHolidayModal(null);
    setHolidayName('');
  };

  const removeHoliday = async (dayStr) => {
    await fetch('/api/save-meter', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ yearMonth, day: dayStr }),
    });
    setDays(prev => { const n = { ...prev }; delete n[dayStr]; return n; });
  };

  const total = daysInMonth(yearMonth);
  const [y, m] = yearMonth.split('-').map(Number);

  const dayRows = Array.from({ length: total }, (_, i) => {
    const d = i + 1;
    const dayStr = pad2(d);
    const date = new Date(y, m - 1, d);
    const dow = date.getDay();
    const isWeekend = dow === 0 || dow === 6;
    const entry = days[dayStr];
    return { d, dayStr, dow, isWeekend, entry };
  });

  return (
    <div className="root">
      <header className="hdr">
        <button className="back" onClick={() => router.push('/meter')}>‹</button>
        <div>
          <h1 className="title">⚡ {thaiMonthYear(yearMonth)}</h1>
          <p className="sub">Meter กฟน. Main</p>
        </div>
      </header>

      {loading ? (
        <p className="loading">กำลังโหลด...</p>
      ) : (
        <ul className="day-list">
          {dayRows.map(({ d, dayStr, dow, isWeekend, entry }) => {
            const hasHoliday = entry?.holiday;
            const hasData = entry && !hasHoliday;

            let rowClass = 'day-row';
            if (isWeekend) rowClass += ' day-row--weekend';
            else if (hasHoliday) rowClass += ' day-row--holiday';
            else if (hasData) rowClass += ' day-row--done';

            return (
              <li key={dayStr} className={rowClass}>
                <div className="day-info">
                  <span className="day-name">{THAI_DAYS[dow]}</span>
                  <span className="day-num">{d}</span>
                  {hasHoliday && <span className="holiday-badge">{entry.holiday}</span>}
                  {hasData && <span className="time-badge">{entry.time || ''}</span>}
                </div>
                <div className="day-actions">
                  {isWeekend ? (
                    <span className="day-dash">-</span>
                  ) : hasHoliday ? (
                    <>
                      <button className="btn-sm btn-sm--edit" onClick={() => { setHolidayName(entry.holiday); setHolidayModal({ dayStr }); }}>✏️</button>
                      <button className="btn-sm btn-sm--del" onClick={() => removeHoliday(dayStr)}>✕</button>
                    </>
                  ) : (
                    <>
                      {hasData ? (
                        <button className="btn-sm btn-sm--done" onClick={() => openWorkday(dayStr)}>✓ แก้ไข</button>
                      ) : (
                        <button className="btn-sm btn-sm--fill" onClick={() => openWorkday(dayStr)}>กรอกข้อมูล</button>
                      )}
                      <button className="btn-sm btn-sm--hol" onClick={() => { setHolidayName(''); setHolidayModal({ dayStr }); }}>วันหยุด</button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Workday modal */}
      {modal && (
        <div className="overlay" onClick={closeWorkdayModal}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h2 className="modal-title">วันที่ {parseInt(modal.dayStr, 10)}</h2>

            {/* OCR Photo Scanner */}
            <div className="ocr-card">
              <input
                ref={ocrInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleOcrFileChange}
              />
              <div className="ocr-header">
                <div>
                  <div className="ocr-title">📷 อ่านค่าจากรูปมิเตอร์ (OCR)</div>
                  <div className="ocr-sub">อ้างอิงรหัสมุมบนซ้าย (010, 011, 012, 020–061) และเทียบแนวโน้มกับค่าวันก่อนหน้า</div>
                </div>
                <button
                  type="button"
                  className="ocr-btn"
                  disabled={ocrLoading}
                  onClick={() => ocrInputRef.current?.click()}
                >
                  {ocrLoading ? '⏳ กำลังอ่าน...' : (ocrStatus ? '📷 แนบรูปถัดไป' : '📷 แนบรูป OCR')}
                </button>
              </div>

              {Object.keys(scannedFields).length > 0 && (
                <div className="ocr-chips">
                  {Object.keys(METER_CODE_MAP).map((code) => {
                    const fKey = METER_CODE_MAP[code].field;
                    const code3 = METER_CODE_MAP[code].code3;
                    const done = scannedFields[fKey];
                    return (
                      <span key={code} className={`ocr-chip ${done ? 'ocr-chip--done' : ''}`}>
                        {done ? `✓ ${code3}` : code3}
                      </span>
                    );
                  })}
                </div>
              )}

              {ocrStatus && (
                <div className="ocr-result">
                  {ocrStatus.previewUrl && (
                    <img src={ocrStatus.previewUrl} alt="OCR preview" className="ocr-thumb" />
                  )}
                  <div className="ocr-result-body">
                    {ocrStatus.scanning ? (
                      <div className="ocr-msg">⏳ กำลังวิเคราะห์รหัสมุมบนซ้ายและตัวเลข...</div>
                    ) : ocrStatus.error ? (
                      <div className="ocr-msg ocr-msg--err">{ocrStatus.error}</div>
                    ) : (
                      <>
                        {ocrStatus.applied ? (
                          <div className="ocr-msg ocr-msg--ok">
                            ✓ รหัส <strong>{ocrStatus.code3 || ocrStatus.code}</strong> → ใส่ค่า <strong>{ocrStatus.value}</strong> ในช่อง {ocrStatus.label} แล้ว
                            {ocrStatus.prevValue != null && (
                              <span style={{ display: 'block', fontSize: 11, color: '#cbd5e1', marginTop: 2 }}>
                                วันก่อนหน้า: {ocrStatus.prevValue}
                                {ocrStatus.delta != null ? ` (${ocrStatus.delta >= 0 ? '+' : ''}${ocrStatus.delta})` : ''}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="ocr-msg ocr-msg--warn">{ocrStatus.warning}</div>
                        )}
                        {ocrStatus.trendWarning && (
                          <div className="ocr-msg ocr-msg--warn" style={{ marginTop: 4 }}>
                            ⚠ {ocrStatus.trendWarning}
                          </div>
                        )}
                        {ocrStatus.value && (
                          <div className="ocr-manual-row">
                            <span className="ocr-val-pill">ค่าที่อ่านได้: <strong>{ocrStatus.value}</strong></span>
                            <select
                              className="ocr-select"
                              value={ocrStatus.code || ''}
                              onChange={e => applyManualOcrCode(e.target.value)}
                            >
                              <option value="">เลือกรหัสช่อง...</option>
                              {Object.entries(METER_CODE_MAP).map(([code, meta]) => (
                                <option key={code} value={code}>{meta.code3} — {meta.label}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            <label className="field-label">เวลา</label>
            <input className="field-input" type="time" value={form.time || '08:30'}
              onChange={e => setForm(p => ({ ...p, time: e.target.value }))} />

            {[
              {
                title: '── Electrical Consumption ──',
                fields: [['m10','มิเตอร์ 10 (kWh Total)'],['m11','มิเตอร์ 11 (On Peak kWh)'],['m12','มิเตอร์ 12 (Off Peak kWh)']],
              },
              {
                title: '── Previous (ต้นเดือน) ──',
                fields: [['m20','มิเตอร์ 20'],['m21','มิเตอร์ 21'],['m22','มิเตอร์ 22']],
              },
              {
                title: '── Maximum Demand ──',
                fields: [['m31','มิเตอร์ 31 (On Peak kW)'],['m32','มิเตอร์ 32 (Off Peak kW)']],
              },
              {
                title: '── Power Reactive ──',
                fields: [['m60','มิเตอร์ 60 (kVarh)'],['m61','มิเตอร์ 61 (kVar)']],
              },
            ].map((sec) => (
              <div key={sec.title}>
                <p className="section-label">{sec.title}</p>
                {sec.fields.map(([k, lbl]) => (
                  <div key={k}>
                    <label className="field-label">
                      {lbl}
                      {scannedFields[k] && <span className="ocr-field-tag">📷 OCR</span>}
                    </label>
                    <input
                      className={`field-input ${scannedFields[k] ? 'field-input--ocr' : ''}`}
                      inputMode="decimal"
                      value={form[k] ?? ''}
                      onChange={e => setForm(p => ({ ...p, [k]: e.target.value }))}
                    />
                  </div>
                ))}
              </div>
            ))}

            <div className="modal-actions">
              <button className="btn-cancel" onClick={closeWorkdayModal}>ยกเลิก</button>
              {days[modal.dayStr] && !days[modal.dayStr].holiday && (
                <button className="btn-del-entry" onClick={() => deleteEntry(modal.dayStr)}>ลบ</button>
              )}
              <button className="btn-save" disabled={saving} onClick={saveWorkday}>
                {saving ? 'กำลังบันทึก...' : 'บันทึก'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Holiday modal */}
      {holidayModal && (
        <div className="overlay" onClick={() => setHolidayModal(null)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h2 className="modal-title">ชื่อวันหยุด</h2>
            <input className="field-input" placeholder="เช่น วันสุนทรภู่" value={holidayName}
              onChange={e => setHolidayName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && saveHoliday()}
              autoFocus />
            <div className="modal-actions" style={{marginTop:16}}>
              <button className="btn-cancel" onClick={() => setHolidayModal(null)}>ยกเลิก</button>
              <button className="btn-save" onClick={saveHoliday}>บันทึก</button>
            </div>
          </div>
        </div>
      )}

      <div className="footer">
        <button className="export-btn" onClick={() => { window.location.href = `/api/export-meter?month=${yearMonth}`; }}>
          ⬇ Export เดือนนี้
        </button>
      </div>

      <style jsx>{`
        .root { min-height: 100dvh; max-width: 480px; margin: 0 auto; display: flex; flex-direction: column; padding-bottom: 80px; }
        .hdr { display: flex; align-items: center; gap: 12px; padding: 20px 16px 16px; border-bottom: 1px solid var(--border-hairline); }
        .back { background: none; border: none; font-size: 28px; color: var(--ink-muted); cursor: pointer; padding: 0 6px 0 0; line-height: 1; }
        .title { font-size: 19px; font-weight: 800; color: var(--ink-primary); margin: 0; }
        .sub { font-size: 13px; color: var(--ink-muted); margin: 2px 0 0; }
        .loading { padding: 24px 16px; color: var(--ink-muted); font-size: 14px; }
        .day-list { list-style: none; margin: 0; padding: 8px 0; }
        .day-row {
          display: flex; align-items: center; justify-content: space-between;
          padding: 10px 16px; border-bottom: 1px solid var(--border-hairline);
        }
        .day-row--weekend { opacity: 0.45; }
        .day-row--holiday { background: rgba(120,53,15,0.2); }
        .day-row--done { background: rgba(22,163,74,0.07); }
        .day-info { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
        .day-name { font-size: 13px; color: var(--ink-muted); width: 70px; flex-shrink: 0; }
        .day-num { font-size: 15px; font-weight: 700; color: var(--ink-primary); width: 28px; flex-shrink: 0; }
        .holiday-badge { font-size: 12px; color: #fbbf24; background: rgba(251,191,36,0.15); border-radius: 8px; padding: 2px 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .time-badge { font-size: 12px; color: var(--ink-muted); }
        .day-actions { display: flex; gap: 6px; flex-shrink: 0; }
        .day-dash { color: var(--ink-muted); font-size: 14px; }
        .btn-sm { border: none; border-radius: 10px; padding: 6px 10px; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; }
        .btn-sm--fill { background: linear-gradient(135deg,#78350f,#d97706); color: #fff; }
        .btn-sm--done { background: rgba(22,163,74,0.2); color: #4ade80; }
        .btn-sm--hol  { background: var(--bg-surface-raised); color: var(--ink-muted); border: 1px solid var(--border-hairline); }
        .btn-sm--edit { background: var(--bg-surface-raised); color: var(--ink-muted); border: 1px solid var(--border-hairline); }
        .btn-sm--del  { background: rgba(220,38,38,0.15); color: #f87171; }

        /* modal */
        .overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.6); display: flex; align-items: flex-end; justify-content: center; z-index: 999; padding: 0; }
        .modal { background: var(--bg-surface); border-radius: 24px 24px 0 0; padding: 24px 20px 32px; width: 100%; max-width: 480px; max-height: 85dvh; overflow-y: auto; }
        .modal-title { font-size: 18px; font-weight: 800; color: var(--ink-primary); margin: 0 0 16px; }
        .section-label { font-size: 12px; font-weight: 700; color: var(--ink-muted); margin: 16px 0 8px; text-transform: uppercase; letter-spacing: 0.05em; }
        .field-label { font-size: 12px; color: var(--ink-muted); display: block; margin-bottom: 4px; }
        .field-input {
          width: 100%; padding: 10px 12px; border-radius: 10px; border: 1.5px solid var(--border-strong);
          background: var(--bg-input); color: var(--ink-primary); font-size: 16px; outline: none; box-sizing: border-box; margin-bottom: 10px;
        }
        .field-input:focus { border-color: #d97706; }
        .field-input--ocr { border-color: #22c55e; background: rgba(22, 163, 74, 0.08); }
        .ocr-field-tag { margin-left: 6px; font-size: 10px; font-weight: 700; color: #4ade80; background: rgba(22, 163, 74, 0.18); padding: 1px 6px; border-radius: 6px; }
        .ocr-card { background: var(--bg-surface-raised); border: 1.5px solid var(--border-strong); border-radius: 14px; padding: 12px; margin-bottom: 14px; }
        .ocr-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
        .ocr-title { font-size: 13px; font-weight: 800; color: var(--ink-primary); }
        .ocr-sub { font-size: 11px; color: var(--ink-muted); margin-top: 2px; line-height: 1.35; }
        .ocr-btn { flex-shrink: 0; border: none; border-radius: 10px; padding: 9px 12px; background: linear-gradient(135deg, #1d4ed8, #2563eb); color: #fff; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; }
        .ocr-btn:disabled { opacity: 0.6; cursor: wait; }
        .ocr-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 10px; }
        .ocr-chip { font-size: 10.5px; padding: 2px 7px; border-radius: 999px; background: var(--bg-input); color: var(--ink-muted); border: 1px solid var(--border-hairline); font-weight: 600; }
        .ocr-chip--done { background: rgba(22, 163, 74, 0.2); color: #4ade80; border-color: rgba(34, 197, 94, 0.4); }
        .ocr-result { display: flex; gap: 10px; align-items: flex-start; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border-hairline); }
        .ocr-thumb { width: 56px; height: 56px; object-fit: cover; border-radius: 8px; border: 1px solid var(--border-strong); flex-shrink: 0; }
        .ocr-result-body { flex: 1; min-width: 0; }
        .ocr-msg { font-size: 12px; line-height: 1.4; color: var(--ink-primary); }
        .ocr-msg--ok { color: #4ade80; }
        .ocr-msg--warn { color: #fbbf24; }
        .ocr-msg--err { color: #f87171; }
        .ocr-manual-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }
        .ocr-val-pill { font-size: 11.5px; color: var(--ink-primary); background: var(--bg-input); border: 1px solid var(--border-strong); border-radius: 6px; padding: 3px 8px; }
        .ocr-select { flex: 1; min-width: 130px; padding: 4px 8px; border-radius: 6px; border: 1px solid var(--border-strong); background: var(--bg-input); color: var(--ink-primary); font-size: 12px; }
        .modal-actions { display: flex; gap: 8px; margin-top: 8px; }
        .btn-cancel { flex: 1; padding: 13px; background: var(--bg-surface-raised); border: 1px solid var(--border-strong); border-radius: 14px; font-size: 15px; font-weight: 600; color: var(--ink-primary); cursor: pointer; }
        .btn-save { flex: 2; padding: 13px; background: linear-gradient(135deg,#78350f,#d97706); border: none; border-radius: 14px; font-size: 15px; font-weight: 700; color: #fff; cursor: pointer; }
        .btn-save:disabled { opacity: 0.6; }
        .btn-del-entry { padding: 13px 16px; background: rgba(220,38,38,0.15); border: 1px solid #f87171; border-radius: 14px; font-size: 15px; font-weight: 600; color: #f87171; cursor: pointer; }

        .footer { position: fixed; bottom: 0; left: 50%; transform: translateX(-50%); width: 100%; max-width: 480px; padding: 12px 16px; background: var(--bg-base); border-top: 1px solid var(--border-hairline); }
        .export-btn { width: 100%; padding: 14px; background: linear-gradient(135deg,#78350f,#d97706); color: #fff; border: none; border-radius: 14px; font-size: 15px; font-weight: 700; cursor: pointer; }
      `}</style>
    </div>
  );
}
