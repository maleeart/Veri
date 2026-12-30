'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  createDefaultAnnualPmPlan,
  evaluateAnnualPmPlan,
  buildMonthlyPmWorkOrders,
  PM_PLAN_MONTHS_TH,
  PM_PLAN_MONTHS_FULL,
  PM_SYSTEMS_META,
} from '../../src/lib/pmMasterPlan';
import { getBuildingName } from '../lib/buildings';

export default function AnnualPmPlanPanel({ inspections = [], isAdmin = false }) {
  const router = useRouter();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [plan, setPlan] = useState(() => createDefaultAnnualPmPlan(thisYear));
  const [mdbInspectedMap, setMdbInspectedMap] = useState({});
  const [isDefaultPlan, setIsDefaultPlan] = useState(true);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [activeSystem, setActiveSystem] = useState('smoke');
  const [editCell, setEditCell] = useState(null); // { sysKey, rowId, building, month, planText, manualActual }
  const [editPlanInput, setEditPlanInput] = useState('');
  const [editActualInput, setEditActualInput] = useState('');
  const [stoxyModalOpen, setStoxyModalOpen] = useState(false);
  const [stoxyMonth, setStoxyMonth] = useState(() => new Date().getMonth() + 1);
  const [stoxySelectedKeys, setStoxySelectedKeys] = useState([]);
  const [sendingStoxy, setSendingStoxy] = useState(false);
  const [stoxyResult, setStoxyResult] = useState(null);

  const yearOptions = [thisYear + 1, thisYear, thisYear - 1];

  useEffect(() => {
    let active = true;
    setLoadingPlan(true);
    setSaveMsg('');
    fetch(`/api/pm-plan?year=${year}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (!active) return;
        if (res?.plan) {
          setPlan(res.plan);
          setIsDefaultPlan(Boolean(res.isDefault));
          setMdbInspectedMap(res.mdbInspectedMap || {});
        } else {
          setPlan(createDefaultAnnualPmPlan(year));
          setIsDefaultPlan(true);
          setMdbInspectedMap({});
        }
      })
      .catch(() => {
        if (active) setPlan(createDefaultAnnualPmPlan(year));
      })
      .finally(() => {
        if (active) setLoadingPlan(false);
      });
    return () => { active = false; };
  }, [year]);

  const evaluated = useMemo(
    () => evaluateAnnualPmPlan(plan, inspections, null, mdbInspectedMap),
    [plan, inspections, mdbInspectedMap]
  );

  const previewOrders = useMemo(
    () => buildMonthlyPmWorkOrders(plan, year, stoxyMonth, typeof window !== 'undefined' ? window.location.origin : ''),
    [plan, year, stoxyMonth]
  );

  const openStoxyModal = () => {
    const m = new Date().getMonth() + 1;
    setStoxyMonth(m);
    const list = buildMonthlyPmWorkOrders(plan, year, m, typeof window !== 'undefined' ? window.location.origin : '');
    setStoxySelectedKeys(list.map((o) => o.systemKey));
    setStoxyResult(null);
    setStoxyModalOpen(true);
  };

  const handleStoxyMonthChange = (nextM) => {
    setStoxyMonth(nextM);
    const list = buildMonthlyPmWorkOrders(plan, year, nextM, typeof window !== 'undefined' ? window.location.origin : '');
    setStoxySelectedKeys(list.map((o) => o.systemKey));
    setStoxyResult(null);
  };

  const toggleStoxyKey = (k) => {
    setStoxySelectedKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  };

  const handleSendToStoxy = async () => {
    if (sendingStoxy || stoxySelectedKeys.length === 0) return;
    setSendingStoxy(true);
    setStoxyResult(null);
    try {
      const res = await fetch('/api/pm-to-stoxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, month: stoxyMonth, selectedKeys: stoxySelectedKeys }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'ส่งใบงานไม่สำเร็จ');
      setStoxyResult({
        ok: true,
        text: `สร้างใบงาน FM ใน Stoxy สำเร็จ ${json.createdCount || 0} ใบ${json.skippedCount ? ` (ข้ามที่มีอยู่แล้ว ${json.skippedCount} ใบ)` : ''}`,
      });
    } catch (e) {
      setStoxyResult({ ok: false, text: String(e.message || e) });
    } finally {
      setSendingStoxy(false);
    }
  };

  const activeSysData = evaluated.systems[activeSystem];
  const beYear = year + 543;
  const curMonth = new Date().getMonth() + 1;

  const persistPlan = async (nextPlan, successText = 'บันทึกแผน PM เรียบร้อยแล้ว') => {
    setSaving(true);
    setSaveMsg('');
    try {
      const res = await fetch('/api/pm-plan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextPlan),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'บันทึกไม่สำเร็จ');
      setPlan(json.plan);
      setIsDefaultPlan(false);
      setSaveMsg(`✅ ${successText}`);
      setTimeout(() => setSaveMsg(''), 3500);
    } catch (e) {
      setSaveMsg(`❌ ${String(e.message || e)}`);
    } finally {
      setSaving(false);
    }
  };

  const openCellEditor = (sysKey, row, month) => {
    if (!isAdmin) return;
    const cell = row.cells[month] || {};
    setEditCell({ sysKey, rowId: row.id, building: row.building, month });
    setEditPlanInput(cell.planText || '');
    setEditActualInput(cell.manualActual || '');
  };

  const handleSaveCellEdit = async () => {
    if (!editCell) return;
    const { sysKey, rowId, month } = editCell;
    const nextSystems = {
      ...plan.systems,
      [sysKey]: (plan.systems[sysKey] || []).map((r) => {
        if (r.id !== rowId) return r;
        const nextPlan = { ...(r.plan || {}) };
        const nextActuals = { ...(r.actuals || {}) };
        if (editPlanInput.trim()) nextPlan[month] = editPlanInput.trim();
        else delete nextPlan[month];
        if (editActualInput.trim()) nextActuals[month] = editActualInput.trim();
        else delete nextActuals[month];
        return { ...r, plan: nextPlan, actuals: nextActuals };
      }),
    };
    const nextPlanObj = { ...plan, year, systems: nextSystems };
    setEditCell(null);
    await persistPlan(nextPlanObj, `อัปเดตแผน ${editCell.building} เดือน${PM_PLAN_MONTHS_TH[month - 1]} แล้ว`);
  };

  const activeManualActualCount = (plan?.systems?.[activeSystem] || []).reduce(
    (sum, r) => sum + Object.values(r.actuals || {}).filter((v) => String(v || '').trim()).length,
    0
  );

  const handleClearManualActualsForSystem = async () => {
    if (!isAdmin || activeManualActualCount === 0) return;
    if (!window.confirm(`ต้องการล้างวันที่ Actual ที่กรอกด้วยมือทั้งหมด (${activeManualActualCount} ช่อง) ของระบบนี้ เพื่อให้ระบบซิงค์สถานะจริงจากรูป/ใบตรวจอัตโนมัติหรือไม่?`)) {
      return;
    }
    const nextSystems = {
      ...plan.systems,
      [activeSystem]: (plan.systems[activeSystem] || []).map((r) => ({ ...r, actuals: {} })),
    };
    await persistPlan({ ...plan, year, systems: nextSystems }, 'ล้าง Actual ที่กรอกมือแล้ว — กำลังซิงค์จากข้อมูลจริงอัตโนมัติ');
  };

  return (
    <div className="pmp-root">
      {/* Top Bar: Year Selector + Export Excel */}
      <div className="pmp-topbar">
        <div className="pmp-topbar-left">
          <span className="pmp-title">📅 แผนงาน PM ประจำปี พ.ศ. {beYear}</span>
          <span className="pmp-sub">
            Plan vs Actual (Auto-Sync จากผลการตรวจจริงในแอพ)
            {isDefaultPlan ? ' · แผนมาตรฐานต้นแบบ' : ' · แผนที่บันทึกปรับแต่งแล้ว'}
          </span>
        </div>
        <div className="pmp-topbar-actions">
          <select
            className="pmp-year-select"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>ปี พ.ศ. {y + 543} ({y})</option>
            ))}
          </select>
          {isAdmin && (
            <button
              type="button"
              className="pmp-btn-stoxy"
              onClick={openStoxyModal}
              title="สร้างใบงาน FM ประจำเดือนเข้าสู่แอพ Stoxy"
            >
              📤 สร้างใบงาน FM (Stoxy)
            </button>
          )}
          <a
            className="pmp-btn-excel"
            href={`/api/export-pm-plan?year=${year}`}
            download
          >
            📊 Export Excel แผน PM
          </a>
        </div>
      </div>

      {saveMsg && <div className="pmp-toast">{saveMsg}</div>}

      {/* KPI Summary Strip */}
      <div className="pmp-kpi-grid">
        <div className="pmp-kpi pmp-kpi--blue">
          <div className="pmp-kpi-val">{evaluated.summary.complianceYtd}%</div>
          <div className="pmp-kpi-lbl">PM Compliance (ถึงเดือนนี้)</div>
          <div className="pmp-kpi-sub">{evaluated.summary.totalDoneYtd} / {evaluated.summary.totalPlannedYtd} รายการ</div>
        </div>
        <div className="pmp-kpi pmp-kpi--amber">
          <div className="pmp-kpi-val">{evaluated.summary.dueThisMonthCount}</div>
          <div className="pmp-kpi-lbl">งานค้างในเดือนนี้ ({PM_PLAN_MONTHS_TH[curMonth - 1]})</div>
          <div className="pmp-kpi-sub">กดเลือกอาคารด้านล่างเพื่อเริ่มตรวจ</div>
        </div>
        <div className="pmp-kpi pmp-kpi--red">
          <div className="pmp-kpi-val">{evaluated.summary.totalOverdue}</div>
          <div className="pmp-kpi-lbl">เกินกำหนดตามแผน</div>
          <div className="pmp-kpi-sub">ยังไม่มีบันทึกผลตรวจจริง</div>
        </div>
        <div className="pmp-kpi pmp-kpi--green">
          <div className="pmp-kpi-val">{evaluated.summary.totalDoneYear} / {evaluated.summary.totalPlannedYear}</div>
          <div className="pmp-kpi-lbl">ความคืบหน้าทั้งปี {beYear}</div>
          <div className="pmp-kpi-sub">ทำแล้ว {evaluated.summary.complianceYear}% ของแผนทั้งปี</div>
        </div>
      </div>

      {/* Due This Month Action Strip */}
      {year === thisYear && evaluated.dueThisMonth.length > 0 && (
        <div className="pmp-due-box">
          <div className="pmp-due-hdr">
            <span>🔔 งานตามแผนเดือน{PM_PLAN_MONTHS_FULL[curMonth - 1]} ({evaluated.dueThisMonth.length} รายการที่ยังไม่บันทึก)</span>
          </div>
          <div className="pmp-due-pills">
            {evaluated.dueThisMonth.slice(0, 14).map((d, i) => (
              <button
                key={`${d.systemKey}_${d.building}_${i}`}
                type="button"
                className={`pmp-due-pill ${d.status === 'overdue' ? 'pmp-due-pill--overdue' : ''}`}
                onClick={() => router.push(d.href)}
                title={`กดเพื่อไปหน้ากรอก ${d.systemLabel} อาคาร ${d.building}`}
              >
                <span>{d.icon} {d.systemLabel}</span>
                <strong>{d.building}</strong>
                <span className="pmp-due-date">({d.planText})</span>
              </button>
            ))}
            {evaluated.dueThisMonth.length > 14 && (
              <span className="pmp-due-more">+{evaluated.dueThisMonth.length - 14} รายการ</span>
            )}
          </div>
        </div>
      )}

      {/* System Tabs */}
      <div className="pmp-sys-tabs">
        {PM_SYSTEMS_META.map((meta) => {
          const st = evaluated.systems[meta.key]?.stats || {};
          const active = activeSystem === meta.key;
          return (
            <button
              key={meta.key}
              type="button"
              className={`pmp-sys-tab ${active ? 'pmp-sys-tab--active' : ''}`}
              onClick={() => setActiveSystem(meta.key)}
            >
              <span>{meta.icon} {meta.shortLabel}</span>
              <span className={`pmp-sys-badge ${(st.overdue || 0) > 0 ? 'pmp-sys-badge--warn' : ''}`}>
                {(st.plannedYtd || 0) > 0
                  ? `${st.complianceYtd ?? 0}%`
                  : `${st.doneYear || 0}/${st.plannedYear || 0}`}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active System Plan vs Actual 12-Month Matrix */}
      {loadingPlan ? (
        <div className="pmp-loading">กำลังโหลดแผน PM ประจำปี พ.ศ. {beYear}...</div>
      ) : activeSysData && (
        <div className="pmp-table-card">
          <div className="pmp-table-hdr">
            <div>
              <h3 className="pmp-table-title">
                {activeSysData.meta.icon} {activeSysData.meta.label} — {activeSysData.meta.cycleLabel}
              </h3>
              <p className="pmp-table-sub">
                จำนวน {activeSysData.rows.length} อาคาร · ทำแล้ว {activeSysData.stats.doneYear}/{activeSysData.stats.plannedYear} รายการ ({activeSysData.stats.complianceYear}% ของแผนทั้งปี)
                {(activeSysData.stats.plannedYtd || 0) > 0
                  ? ` · Compliance ถึงเดือนนี้ ${activeSysData.stats.complianceYtd}%`
                  : ' · รอบแผนช่วงปลายปี'}
                {isAdmin ? ' · แตะที่ช่องเดือนใดก็ได้เพื่อแก้ไข Plan / Actual (Admin)' : ''}
              </p>
            </div>
            <div className="pmp-legend">
              {isAdmin && activeManualActualCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearManualActualsForSystem}
                  disabled={saving}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 8,
                    border: '1px solid rgba(251,191,36,0.5)',
                    background: 'rgba(245,158,11,0.16)',
                    color: '#fde68a',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                  title="ล้างวันที่ Actual ที่กรอกด้วยมือ เพื่อให้ระบบซิงค์สถานะจริงอัตโนมัติ"
                >
                  🔄 ล้าง Actual กรอกมือ ({activeManualActualCount})
                </button>
              )}
              <span className="pmp-lg pmp-lg--plan">Plan</span>
              <span className="pmp-lg pmp-lg--done">✓ ทำแล้ว</span>
              <span className="pmp-lg pmp-lg--due">● เดือนนี้</span>
              <span className="pmp-lg pmp-lg--overdue">! เกินกำหนด</span>
            </div>
          </div>

          <div className="pmp-table-scroll">
            <table className="pmp-tbl">
              <thead>
                <tr>
                  <th className="col-bld">อาคาร / พื้นที่</th>
                  {PM_PLAN_MONTHS_TH.map((mLabel, idx) => (
                    <th key={mLabel} className={`col-m ${year === thisYear && idx + 1 === curMonth ? 'col-m--now' : ''}`}>
                      {mLabel}
                    </th>
                  ))}
                  <th className="col-act">กรอกผล</th>
                </tr>
              </thead>
              <tbody>
                {activeSysData.rows.map((row) => {
                  const bName = getBuildingName(row.building);
                  return (
                    <tr key={row.id}>
                      <td className="col-bld">
                        <div className="bld-code">{row.building}</div>
                        <div className="bld-desc">{bName || row.floors}</div>
                      </td>
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
                        const cell = row.cells[m] || {};
                        const cls =
                          cell.status === 'done' ? 'mc--done'
                            : cell.status === 'overdue' ? 'mc--overdue'
                              : cell.status === 'due' ? 'mc--due'
                                : cell.planned ? 'mc--plan' : 'mc--empty';
                        return (
                          <td
                            key={m}
                            className={`col-m ${cls} ${isAdmin ? 'mc--editable' : ''}`}
                            onClick={() => isAdmin && openCellEditor(activeSystem, row, m)}
                            title={
                              cell.planned
                                ? `Plan: ${cell.planText}${cell.actualText ? ` | Actual: ${cell.actualText}` : ' | ยังไม่บันทึก'}${isAdmin ? ' (คลิกเพื่อแก้ไข)' : ''}`
                                : (isAdmin ? 'คลิกเพื่อเพิ่มแผนในเดือนนี้' : '')
                            }
                          >
                            {cell.planText && <div className="mc-plan">{cell.planText}</div>}
                            {cell.actualText && <div className="mc-act">✓ {cell.actualText}</div>}
                            {cell.planned && !cell.actualText && cell.status === 'overdue' && (
                              <div className="mc-miss">ค้าง</div>
                            )}
                          </td>
                        );
                      })}
                      <td className="col-act">
                        <button
                          type="button"
                          className="pmp-go-btn"
                          onClick={() => router.push(activeSysData.meta.formHref(new Date().toISOString().slice(0, 10), row.building))}
                        >
                          ตรวจ ›
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admin Send Monthly PM Work Orders to Stoxy Modal */}
      {stoxyModalOpen && (
        <div className="pmp-modal-ov" onClick={() => !sendingStoxy && setStoxyModalOpen(false)}>
          <div className="pmp-modal-box" style={{ maxWidth: 560, maxHeight: '86vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', fontSize: 16.5, fontWeight: 800, color: '#f8fafc' }}>
              📤 สร้างใบงาน FM (Stoxy) จากแผน PM ประจำเดือน
            </h3>
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: '#94a3b8' }}>
              เลือกเดือนและตรวจสอบใบงานที่จะสร้างเข้า Stoxy (ไม่ยิงแจ้งเตือน LINE · กันสร้างใบงานซ้ำอัตโนมัติ)
            </p>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <label style={{ fontSize: 13, fontWeight: 700, color: '#cbd5e1' }}>รอบเดือน:</label>
              <select
                className="pmp-year-select"
                value={stoxyMonth}
                onChange={(e) => handleStoxyMonthChange(Number(e.target.value))}
              >
                {PM_PLAN_MONTHS_FULL.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>{mName} {beYear}</option>
                ))}
              </select>
              <span style={{ fontSize: 12, color: '#93c5fd' }}>พบ {previewOrders.length} ใบงาน</span>
            </div>

            {previewOrders.length === 0 ? (
              <div style={{ padding: 16, borderRadius: 10, background: 'rgba(15, 23, 42, 0.6)', color: '#94a3b8', fontSize: 13, textAlign: 'center', marginBottom: 14 }}>
                ไม่มีงาน PM ตามแผนในเดือนนี้
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                {previewOrders.map((ord) => {
                  const checked = stoxySelectedKeys.includes(ord.systemKey);
                  return (
                    <label
                      key={ord.workOrderNumber}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 10,
                        background: checked ? 'rgba(37, 99, 235, 0.14)' : 'rgba(15, 23, 42, 0.5)',
                        border: `1px solid ${checked ? 'rgba(96, 165, 250, 0.55)' : 'rgba(148, 163, 184, 0.18)'}`,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStoxyKey(ord.systemKey)}
                        style={{ marginTop: 3 }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 11.5, fontWeight: 800, color: '#93c5fd', background: 'rgba(37, 99, 235, 0.25)', padding: '1px 7px', borderRadius: 5 }}>
                            {ord.workOrderNumber}
                          </span>
                          <span style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>
                            {ord.icon} {ord.title}
                          </span>
                        </div>
                        <div style={{ fontSize: 11.5, color: '#cbd5e1', whiteSpace: 'pre-line', marginTop: 5, lineHeight: 1.45 }}>
                          {ord.description}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            {stoxyResult && (
              <div style={{
                padding: '9px 12px',
                borderRadius: 8,
                marginBottom: 12,
                fontSize: 13,
                fontWeight: 700,
                background: stoxyResult.ok ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.18)',
                border: `1px solid ${stoxyResult.ok ? 'rgba(52, 211, 153, 0.5)' : 'rgba(248, 113, 113, 0.5)'}`,
                color: stoxyResult.ok ? '#6ee7b7' : '#fca5a5',
              }}>
                {stoxyResult.ok ? '✅ ' : '❌ '}{stoxyResult.text}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="pmp-m-cancel" disabled={sendingStoxy} onClick={() => setStoxyModalOpen(false)}>
                ปิด
              </button>
              <button
                type="button"
                className="pmp-m-save"
                disabled={sendingStoxy || stoxySelectedKeys.length === 0}
                onClick={handleSendToStoxy}
              >
                {sendingStoxy ? '⏳ กำลังส่งเข้า Stoxy...' : `✅ ยืนยันสร้างใบงาน (${stoxySelectedKeys.length} ใบ)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Cell Edit Modal */}
      {editCell && (
        <div className="pmp-modal-ov" onClick={() => !saving && setEditCell(null)}>
          <div className="pmp-modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>
              ✏️ แก้ไขแผน PM — {editCell.building} ({PM_PLAN_MONTHS_FULL[editCell.month - 1]} {beYear})
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: 12.5, color: '#94a3b8' }}>
              เว้นว่างช่อง Plan หากต้องการยกเลิกแผนในเดือนนี้ · ช่อง Actual ระบบจะดึงอัตโนมัติจากผลตรวจ แต่แอดมินสามารถระบุทับได้
            </p>
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: '#93c5fd', marginBottom: 4 }}>
                ช่วงวันที่ตามแผน (Plan) เช่น 20-24 หรือ ทุกสัปดาห์
              </label>
              <input
                type="text"
                value={editPlanInput}
                onChange={(e) => setEditPlanInput(e.target.value)}
                placeholder="เช่น 10-14"
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 13.5, boxSizing: 'border-box' }}
              />
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: '#6ee7b7', marginBottom: 4 }}>
                วันที่ทำจริง (Actual — ระบุเองถ้าต้องการแทนที่ Auto-Sync)
              </label>
              <input
                type="text"
                value={editActualInput}
                onChange={(e) => setEditActualInput(e.target.value)}
                placeholder="เช่น 12 มี.ค. (เว้นว่างเพื่อให้ระบบดึงอัตโนมัติ)"
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #334155', background: '#0f172a', color: '#f8fafc', fontSize: 13.5, boxSizing: 'border-box' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="pmp-m-cancel" disabled={saving} onClick={() => setEditCell(null)}>ยกเลิก</button>
              <button type="button" className="pmp-m-save" disabled={saving} onClick={handleSaveCellEdit}>
                {saving ? 'กำลังบันทึก...' : '💾 บันทึกแผน'}
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        .pmp-root { display: flex; flex-direction: column; gap: 14px; }
        .pmp-topbar {
          display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;
          background: var(--bg-surface, #111d32); border: 1px solid var(--border-hairline, #1e2e4a);
          border-radius: 14px; padding: 14px 18px;
        }
        .pmp-topbar-left { display: flex; flex-direction: column; gap: 2px; }
        .pmp-title { font-size: 16px; font-weight: 800; color: var(--ink-primary, #eef2ff); }
        .pmp-sub { font-size: 12px; color: var(--ink-muted, #94a3c4); }
        .pmp-topbar-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .pmp-year-select {
          padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border-strong, #2d3f5e);
          background: var(--bg-input, #080e1a); color: #eef2ff; font-size: 13px; font-weight: 700; cursor: pointer;
        }
        .pmp-btn-excel {
          padding: 8px 14px; border-radius: 8px; background: #059669; color: #fff;
          font-size: 13px; font-weight: 700; text-decoration: none; display: inline-flex; align-items: center; gap: 6px;
        }
        .pmp-btn-excel:hover { background: #047857; }
        .pmp-btn-stoxy {
          padding: 8px 14px; border-radius: 8px; border: 1px solid rgba(167, 139, 250, 0.55);
          background: rgba(124, 58, 237, 0.28); color: #e9d5ff;
          font-size: 13px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
        }
        .pmp-btn-stoxy:hover { background: #7c3aed; color: #fff; }
        .pmp-toast {
          padding: 10px 14px; border-radius: 10px; background: rgba(16, 185, 129, 0.16);
          border: 1px solid rgba(52, 211, 153, 0.45); color: #6ee7b7; font-size: 13px; font-weight: 700;
        }
        .pmp-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
        @media (max-width: 768px) { .pmp-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        .pmp-kpi {
          background: var(--bg-surface, #111d32); border: 1px solid var(--border-hairline, #1e2e4a);
          border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px;
        }
        .pmp-kpi--blue { border-left: 3px solid #3b82f6; }
        .pmp-kpi--amber { border-left: 3px solid #f59e0b; }
        .pmp-kpi--red { border-left: 3px solid #ef4444; }
        .pmp-kpi--green { border-left: 3px solid #10b981; }
        .pmp-kpi-val { font-size: 22px; font-weight: 800; color: #f8fafc; line-height: 1.1; }
        .pmp-kpi-lbl { font-size: 12px; font-weight: 700; color: #cbd5e1; margin-top: 2px; }
        .pmp-kpi-sub { font-size: 11px; color: #94a3b8; }
        .pmp-due-box {
          background: rgba(245, 158, 11, 0.08); border: 1px solid rgba(245, 158, 11, 0.35);
          border-radius: 12px; padding: 12px 14px;
        }
        .pmp-due-hdr { font-size: 13px; font-weight: 800; color: #fcd34d; margin-bottom: 8px; }
        .pmp-due-pills { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .pmp-due-pill {
          display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 999px;
          background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(251, 191, 36, 0.45);
          color: #fde68a; font-size: 12px; cursor: pointer;
        }
        .pmp-due-pill:hover { background: rgba(245, 158, 11, 0.25); color: #fff; }
        .pmp-due-pill--overdue { border-color: rgba(239, 68, 68, 0.6); color: #fca5a5; }
        .pmp-due-date { opacity: 0.8; font-size: 11px; }
        .pmp-due-more { font-size: 12px; color: #94a3b8; padding: 0 6px; }
        .pmp-sys-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
        .pmp-sys-tab {
          display: inline-flex; align-items: center; gap: 7px; padding: 8px 14px; border-radius: 10px;
          background: var(--bg-surface, #111d32); border: 1px solid var(--border-hairline, #1e2e4a);
          color: #cbd5e1; font-size: 13px; font-weight: 700; cursor: pointer;
        }
        .pmp-sys-tab--active {
          background: linear-gradient(135deg, #1d4ed8, #2563eb); border-color: #60a5fa; color: #fff;
        }
        .pmp-sys-badge {
          font-size: 11px; padding: 1px 7px; border-radius: 999px;
          background: rgba(16, 185, 129, 0.2); color: #6ee7b7;
        }
        .pmp-sys-badge--warn { background: rgba(239, 68, 68, 0.25); color: #fca5a5; }
        .pmp-table-card {
          background: var(--bg-surface, #111d32); border: 1px solid var(--border-hairline, #1e2e4a);
          border-radius: 14px; padding: 14px 16px;
        }
        .pmp-table-hdr {
          display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 10px; margin-bottom: 12px;
        }
        .pmp-table-title { margin: 0; font-size: 15px; font-weight: 800; color: #f8fafc; }
        .pmp-table-sub { margin: 2px 0 0; font-size: 12px; color: #94a3b8; }
        .pmp-legend { display: flex; gap: 6px; flex-wrap: wrap; }
        .pmp-lg { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 6px; }
        .pmp-lg--plan { background: rgba(59, 130, 246, 0.2); color: #93c5fd; }
        .pmp-lg--done { background: rgba(16, 185, 129, 0.22); color: #6ee7b7; }
        .pmp-lg--due { background: rgba(245, 158, 11, 0.22); color: #fcd34d; }
        .pmp-lg--overdue { background: rgba(239, 68, 68, 0.22); color: #fca5a5; }
        .pmp-table-scroll { overflow-x: auto; }
        .pmp-tbl { width: 100%; border-collapse: collapse; font-size: 12px; min-width: 780px; }
        .pmp-tbl th, .pmp-tbl td { border: 1px solid rgba(148, 163, 184, 0.16); padding: 6px 5px; text-align: center; }
        .pmp-tbl th { background: rgba(15, 23, 42, 0.85); color: #cbd5e1; font-weight: 700; }
        .col-bld { text-align: left !important; min-width: 145px; padding-left: 8px !important; }
        .col-m { min-width: 52px; }
        .col-m--now { background: rgba(37, 99, 235, 0.28) !important; color: #93c5fd !important; }
        .col-act { min-width: 60px; }
        .bld-code { font-weight: 800; color: #f8fafc; font-size: 12.5px; }
        .bld-desc { font-size: 10.5px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 170px; }
        .mc--plan { background: rgba(59, 130, 246, 0.12); }
        .mc--done { background: rgba(16, 185, 129, 0.2); }
        .mc--due { background: rgba(245, 158, 11, 0.2); }
        .mc--overdue { background: rgba(239, 68, 68, 0.18); }
        .mc--editable { cursor: pointer; }
        .mc--editable:hover { outline: 1.5px solid #60a5fa; outline-offset: -1px; }
        .mc-plan { font-size: 11px; font-weight: 700; color: #bfdbfe; line-height: 1.2; }
        .mc-act { font-size: 10.5px; font-weight: 800; color: #6ee7b7; margin-top: 2px; }
        .mc-miss { font-size: 10px; font-weight: 700; color: #fca5a5; margin-top: 2px; }
        .pmp-go-btn {
          padding: 4px 9px; border-radius: 6px; border: 1px solid rgba(96, 165, 250, 0.4);
          background: rgba(37, 99, 235, 0.2); color: #93c5fd; font-size: 11.5px; font-weight: 700; cursor: pointer;
        }
        .pmp-go-btn:hover { background: #2563eb; color: #fff; }
        .pmp-loading { padding: 30px; text-align: center; color: #94a3b8; }
        .pmp-modal-ov {
          position: fixed; inset: 0; background: rgba(2, 6, 23, 0.78); backdrop-filter: blur(4px);
          display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 1000;
        }
        .pmp-modal-box {
          width: 100%; max-width: 440px; background: #111d32; border: 1.5px solid rgba(96, 165, 250, 0.45);
          border-radius: 14px; padding: 20px; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6);
        }
        .pmp-m-cancel {
          padding: 8px 14px; border-radius: 8px; border: 1px solid #334155; background: #1e293b; color: #cbd5e1;
          font-size: 13px; font-weight: 600; cursor: pointer;
        }
        .pmp-m-save {
          padding: 8px 16px; border-radius: 8px; border: none; background: #2563eb; color: #fff;
          font-size: 13px; font-weight: 700; cursor: pointer;
        }
      `}</style>
    </div>
  );
}
