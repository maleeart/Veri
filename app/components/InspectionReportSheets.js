'use client';

import { getBuildingLabel } from '../lib/buildings';

const v = (val, unit = '') => {
  if (val === undefined || val === null || val === '') return '–';
  return unit ? `${val} ${unit}` : String(val);
};

const SIGN_LABEL = { exit: 'Exit', up: 'ชี้ขึ้น', right: 'ชี้ขวา', left: 'ชี้ซ้าย', double: 'สองด้าน' };

const THAI_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function thaiMonthYear(yearMonth) {
  const [y, m] = String(yearMonth || '').split('-').map(Number);
  if (!y || !m) return yearMonth || '';
  return `${THAI_MONTHS[m - 1] || ''} ${y + 543}`;
}

export const REPORT_SHEET_CSS = `
  .rp-sheet-root *, .rp-sheet-root *::before, .rp-sheet-root *::after { box-sizing: border-box; }
  .rp-sheet-root {
    font-family: 'Sarabun', 'Noto Sans Thai', sans-serif;
    color: #000;
    background: #fff;
  }
  .rp-sheet-root .a4-page {
    width: 210mm;
    max-width: 100%;
    box-sizing: border-box;
    background: #fff;
    padding: 14mm 15mm;
    color: #000;
  }
  .rp-sheet-root .form-header {
    display: flex; justify-content: space-between; align-items: center;
    border-bottom: 2.5px solid #000; padding-bottom: 6pt; margin-bottom: 8pt; gap: 8pt;
  }
  .rp-sheet-root .form-header-logo { height: 48pt; width: auto; object-fit: contain; flex-shrink: 0; }
  .rp-sheet-root .form-header-center { flex: 1; display: flex; flex-direction: column; gap: 2pt; text-align: center; }
  .rp-sheet-root .form-org { font-size: 8pt; color: #000; font-weight: 600; }
  .rp-sheet-root .form-title { font-size: 14pt; color: #000; font-weight: 900; line-height: 1.2; }
  .rp-sheet-root .form-sub { font-size: 9pt; color: #000; }
  .rp-sheet-root .form-header-right { text-align: right; line-height: 1.8; flex-shrink: 0; }
  .rp-sheet-root .form-date-label { font-size: 8pt; color: #000; }
  .rp-sheet-root .form-date-val { font-size: 12pt; color: #000; font-weight: 800; }

  .rp-sheet-root .info-table { width: 100%; border-collapse: collapse; margin-bottom: 8pt; font-size: 9pt; color: #000; }
  .rp-sheet-root .info-table td { border: 1px solid #333; padding: 3pt 6pt; vertical-align: middle; }
  .rp-sheet-root .info-table .lbl { background: #e8e8e8; font-weight: 700; color: #000; white-space: nowrap; }

  .rp-sheet-root .sec-hd {
    background: #1a1a2e; color: #fff;
    font-size: 9.5pt; font-weight: 700;
    padding: 3pt 8pt; margin: 8pt 0 0; letter-spacing: 0.03em;
  }

  .rp-sheet-root .r-tbl { width: 100%; border-collapse: collapse; font-size: 8.5pt; color: #000; }
  .rp-sheet-root .r-tbl th, .rp-sheet-root .r-tbl td {
    border: 1px solid #444; padding: 3pt 5pt; vertical-align: middle; line-height: 1.4;
  }
  .rp-sheet-root .r-tbl th { background: #e0e0e0; font-weight: 700; text-align: center; color: #000; }
  .rp-sheet-root .r-tbl td.c { text-align: center; }
  .rp-sheet-root .r-tbl td.r { text-align: right; font-variant-numeric: tabular-nums; }

  .rp-sheet-root .pass { color: #14532d; font-weight: 700; }
  .rp-sheet-root .fail { color: #7f1d1d; font-weight: 700; }
  .rp-sheet-root .norm { color: #14532d; font-weight: 700; }
  .rp-sheet-root .abno { color: #7f1d1d; font-weight: 700; }
  .rp-sheet-root .na { color: #000; }

  .rp-sheet-root .concl-box {
    border: 1px solid #444; padding: 5pt 8pt; min-height: 26pt;
    font-size: 9pt; color: #000; white-space: pre-wrap; line-height: 1.6; margin-bottom: 6pt;
  }
  .rp-sheet-root .sig-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10pt; margin-top: 6pt; }
  .rp-sheet-root .sig-box { border: 1px solid #444; padding: 5pt 8pt; text-align: center; }
  .rp-sheet-root .sig-box-lbl { font-size: 8pt; color: #000; font-weight: 600; margin-bottom: 2pt; }
  .rp-sheet-root .sig-img { height: 48pt; max-width: 100%; object-fit: contain; display: block; margin: 0 auto; }
  .rp-sheet-root .sig-blank { height: 48pt; width: 68%; margin: 0 auto; }
  .rp-sheet-root .sig-line { border-top: 1.5px solid #000; width: 80%; margin: 4pt auto 3pt; }
  .rp-sheet-root .sig-name { font-size: 9.5pt; color: #000; font-weight: 700; }
  .rp-sheet-root .sig-role { font-size: 8pt; color: #000; }
  .rp-sheet-root .sig-date { font-size: 8pt; color: #000; margin-top: 2pt; }

  .rp-sheet-root .photo-header {
    border-bottom: 2px solid #000; padding-bottom: 5pt; margin-bottom: 10pt;
    display: flex; justify-content: space-between; align-items: baseline;
  }
  .rp-sheet-root .photo-header-title { font-size: 12pt; font-weight: 900; color: #000; }
  .rp-sheet-root .photo-header-sub { font-size: 9pt; color: #000; }
  .rp-sheet-root .photo-grid {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 8pt; align-items: start;
  }
  .rp-sheet-root .photo-cell { display: flex; flex-direction: column; gap: 3pt; }
  .rp-sheet-root .photo-cell img {
    width: 100%; aspect-ratio: 4/3; object-fit: cover; border: 1px solid #555; border-radius: 2pt; display: block;
  }
  .rp-sheet-root .photo-caption {
    font-size: 7.5pt; color: #000; text-align: center; background: #f0f0f0;
    border: 1px solid #ccc; padding: 2pt 4pt; border-radius: 1pt;
  }

  .rp-sheet-root .meter-tbl {
    width: 100%; border-collapse: collapse; font-size: 6.5pt; color: #000; table-layout: fixed;
  }
  .rp-sheet-root .meter-tbl th, .rp-sheet-root .meter-tbl td {
    border: 1px solid #333; padding: 2pt 2pt; text-align: center; vertical-align: middle; line-height: 1.25;
  }
  .rp-sheet-root .meter-tbl th { background: #e2e8f0; font-weight: 700; }
  .rp-sheet-root .meter-tbl tr.wknd td { background: #e2f0d9; }
  .rp-sheet-root .meter-tbl tr.hol td { background: #dce6f1; font-weight: 700; }
  .rp-sheet-root .meter-tbl td.diff { color: #0000cc; font-weight: 700; }
`;

function MRow({ a, av, au, b, bv, bu }) {
  const fmtVal = (x) => (x !== undefined && x !== null && x !== '' ? x : '–');
  return (
    <tr>
      <td>{a}</td>
      <td className="r">{fmtVal(av)}</td>
      <td className="c">{au}</td>
      <td>{b}</td>
      <td className="r">{b ? fmtVal(bv) : ''}</td>
      <td className="c">{bu}</td>
    </tr>
  );
}

export function FpgReport({ data, fieldMap }) {
  return (
    <>
      {(fieldMap?.machines || []).map((machine, mIdx) => {
        const rec = data.records?.[machine.id];
        if (!rec) return null;

        const isGen = machine.type === 'generator';
        const tpl = isGen ? fieldMap.generator_template : fieldMap.fire_pump_template;
        const preVisualItems = tpl.sheet_visual_fields.checklist_0_items || [];
        const preRunItems = tpl.sheet_data_fields.checklist_1_items || [];
        const g = rec.generalData || {};
        const readings = rec.readings || {};
        const testRun = rec.testRun || {};
        const afterRun = rec.afterRun || {};
        const jp = readings.jockeyPump || {};
        const el = readings.electrical || {};
        const inspDate = rec.inspectionDate || data.date;
        const hasPhotos = machine.image_files?.length > 0;

        return (
          <div key={machine.id}>
            <div className={`a4-page${mIdx > 0 ? ' page-break' : ''}`}>
              <div className="form-header">
                <img src="/assets/shared/egat-logo.jpg" alt="EGAT" className="form-header-logo" />
                <div className="form-header-center">
                  <span className="form-org">การไฟฟ้าฝ่ายผลิตแห่งประเทศไทย · สำนักงานไทรน้อย</span>
                  <span className="form-title">{machine.label_th || machine.label}</span>
                  <span className="form-sub">{machine.label} · {machine.location_default}</span>
                </div>
                <div className="form-header-right">
                  <div className="form-date-label">วันที่ตรวจสอบ</div>
                  <div className="form-date-val">{inspDate}</div>
                </div>
              </div>

              <table className="info-table">
                <tbody>
                  <tr>
                    <td className="lbl">Model</td><td>{machine.model_default}</td>
                    <td className="lbl">Serial No.</td><td>{machine.serial_default}</td>
                    <td className="lbl">ผู้ผลิต</td><td>{machine.mfg_default}</td>
                  </tr>
                  <tr>
                    {!isGen ? (
                      <><td className="lbl">น้ำมัน ก่อน/หลัง</td><td>{v(g.fuelBefore)} / {v(afterRun.fuelAfter)} L</td></>
                    ) : (
                      <><td className="lbl">จำนวนครั้งทำงาน</td><td>{v(g.runCount)} ครั้ง</td></>
                    )}
                    <td className="lbl">ชั่วโมง ก่อน/หลัง</td>
                    <td>{v(g.runningHoursBefore)} / {v(afterRun.runningHoursAfter)} Hrs</td>
                    <td className="lbl">เวลาเดินเครื่อง</td>
                    <td>{v(g.runDurationMins)} นาที</td>
                  </tr>
                </tbody>
              </table>

              <div className="avoid-break">
                <div className="sec-hd">0. ตรวจสอบก่อนเข้าใช้งาน (Pre-Visual Checklist)</div>
                <table className="r-tbl">
                  <thead>
                    <tr>
                      <th style={{ width: '4%' }}>#</th>
                      <th style={{ textAlign: 'left' }}>รายการ</th>
                      <th style={{ width: '13%' }}>ผลการตรวจ</th>
                      <th style={{ width: '24%' }}>หมายเหตุ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preVisualItems.map((item, i) => {
                      const e = (rec.preVisual || [])[i] || {};
                      return (
                        <tr key={i}>
                          <td className="c">{i + 1}</td>
                          <td>{item.text}</td>
                          <td className="c">
                            {e.result === 'pass' && <span className="pass">✓ ผ่าน</span>}
                            {e.result === 'fail' && <span className="fail">✗ ไม่ผ่าน</span>}
                            {!e.result && <span className="na">–</span>}
                          </td>
                          <td>{e.note || ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="avoid-break">
                <div className="sec-hd">1. ตรวจสภาพก่อนเดินเครื่อง (Pre-Run Checklist)</div>
                <table className="r-tbl">
                  <thead>
                    <tr>
                      <th style={{ width: '4%' }}>#</th>
                      <th style={{ textAlign: 'left' }}>รายการ</th>
                      <th style={{ width: '13%' }}>ผลการตรวจ</th>
                      <th style={{ width: '24%' }}>หมายเหตุ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preRunItems.map((item, i) => {
                      const e = (rec.preRunVisual || [])[i] || {};
                      return (
                        <tr key={i}>
                          <td className="c">{i + 1}</td>
                          <td>{item.text}</td>
                          <td className="c">
                            {e.result === 'normal' && <span className="norm">✓ ปกติ</span>}
                            {e.result === 'abnormal' && <span className="abno">✗ ผิดปกติ</span>}
                            {e.result === 'na' && <span className="na">ไม่มี</span>}
                            {!e.result && <span className="na">–</span>}
                          </td>
                          <td>{e.note || ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="avoid-break">
                <div className="sec-hd">2. ค่าที่บันทึกได้ระหว่าง Test-Run</div>
                <table className="r-tbl">
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', width: '38%' }}>รายการ</th>
                      <th style={{ width: '12%' }}>ค่า</th>
                      <th style={{ width: '8%' }}>หน่วย</th>
                      <th style={{ textAlign: 'left', width: '30%' }}>รายการ</th>
                      <th style={{ width: '12%' }}>ค่า</th>
                      <th style={{ width: '8%' }}>หน่วย</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isGen ? (
                      <>
                        <MRow a="แรงดันแบตเตอรี่" av={readings.batteryVoltage} au="V" b="ความเร็วรอบ" bv={testRun.rpm} bu="RPM" />
                        <MRow a="V Off-Load L1-N" av={el.offload_L1N} au="V" b="แรงดันน้ำมันเครื่อง" bv={testRun.oilPressure} bu="Psi" />
                        <MRow a="V Off-Load L2-N" av={el.offload_L2N} au="V" b="อุณหภูมิน้ำหล่อเย็น" bv={testRun.coolantTemp} bu="°C" />
                        <MRow a="V Off-Load L3-N" av={el.offload_L3N} au="V" b="แรงดันชาร์จแบต" bv={testRun.chargeVoltage} bu="V" />
                        <MRow a="V Off-Load L1-L2" av={el.offload_L1L2} au="V" b="ความถี่ไฟฟ้า" bv={testRun.frequency} bu="Hz" />
                        <MRow a="V Off-Load L2-L3" av={el.offload_L2L3} au="V" b="แรงดันน้ำในระบบ" bv={testRun.systemPressure} bu="Psi" />
                        <MRow a="V Off-Load L1-L3" av={el.offload_L1L3} au="V" b="อัตราสิ้นเปลืองเชื้อเพลิง" bv={testRun.fuelConsumption} bu="L" />
                        <MRow a="กระแส L1" av={el.current_L1} au="A" b="" bv="" bu="" />
                        <MRow a="กระแส L2" av={el.current_L2} au="A" b="" bv="" bu="" />
                        <MRow a="กระแส L3" av={el.current_L3} au="A" b="" bv="" bu="" />
                      </>
                    ) : (
                      <>
                        <MRow a="แรงดันน้ำในระบบ" av={readings.waterPressure} au="Psi" b="ความเร็วรอบ" bv={testRun.rpm} bu="RPM" />
                        <MRow a="แรงดันแบตเตอรี่ #1" av={readings.battery1Voltage} au="V" b="แรงดันน้ำมันเครื่อง" bv={testRun.oilPressure} bu="Psi" />
                        <MRow a="แรงดันแบตเตอรี่ #2" av={readings.battery2Voltage} au="V" b="แรงดันน้ำระบาย" bv={testRun.coolingPressure} bu="Psi" />
                        <MRow a="Jockey V L1-L2" av={jp.voltageL1L2} au="V" b="อุณหภูมิน้ำหล่อเย็น" bv={testRun.coolantTemp} bu="°C" />
                        <MRow a="Jockey V L2-L3" av={jp.voltageL2L3} au="V" b="แรงดันน้ำในระบบ (ขณะเดิน)" bv={testRun.systemPressure} bu="Psi" />
                        <MRow a="Jockey V L1-L3" av={jp.voltageL1L3} au="V" b="อัตราสิ้นเปลืองเชื้อเพลิง" bv={testRun.fuelConsumption} bu="L" />
                        <MRow a="Jockey A L1" av={jp.currentL1} au="A" b="" bv="" bu="" />
                        <MRow a="Jockey A L2" av={jp.currentL2} au="A" b="" bv="" bu="" />
                        <MRow a="Jockey A L3" av={jp.currentL3} au="A" b="" bv="" bu="" />
                      </>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="avoid-break" style={{ marginTop: '8pt' }}>
                <div className="sec-hd">3. สรุปผลและลงชื่อผู้ตรวจสอบ</div>
                {afterRun.comment && (
                  <div className="concl-box" style={{ borderBottom: 'none', marginBottom: 0 }}>
                    <strong style={{ fontSize: '8pt' }}>หมายเหตุ / Remarks:</strong><br />{afterRun.comment}
                  </div>
                )}
                <div className="concl-box">
                  <strong style={{ fontSize: '8pt' }}>สรุปผล / Conclusion:</strong><br />
                  {afterRun.conclusionText || '–'}
                </div>
                <div className="sig-row">
                  <div className="sig-box">
                    <div className="sig-box-lbl">ลายเซ็นผู้ตรวจสอบ / Inspector Signature</div>
                    {afterRun.inspectorSignature
                      ? <img src={afterRun.inspectorSignature} alt="ลายเซ็นผู้ตรวจ" className="sig-img" />
                      : <div className="sig-blank" />
                    }
                    <div className="sig-line" />
                    <div className="sig-name">{v(afterRun.inspectedBy)}</div>
                    <div className="sig-role">ผู้ตรวจสอบ / Inspector</div>
                    <div className="sig-date">วันที่ {inspDate}</div>
                  </div>
                  <div className="sig-box">
                    <div className="sig-box-lbl">ลายเซ็นผู้อนุมัติ / Approver Signature</div>
                    <img
                      src="/assets/shared/signature-approver.png"
                      alt="ลายเซ็นผู้อนุมัติ"
                      className="sig-img"
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    />
                    <div className="sig-line" />
                    <div className="sig-name">ตวงเพชร ชัยยานนท์</div>
                    <div className="sig-role">ผู้อนุมัติ / Approver</div>
                    <div className="sig-date">วันที่ {inspDate}</div>
                  </div>
                </div>
              </div>
            </div>

            {hasPhotos && (
              <div className="a4-page page-break">
                <div className="photo-header">
                  <div>
                    <div className="photo-header-title">รูปภาพประกอบ — {machine.label_th || machine.label}</div>
                    <div className="photo-header-sub">{machine.label} · {machine.location_default} · วันที่ {inspDate}</div>
                  </div>
                  <div style={{ fontSize: '8pt', color: '#000', textAlign: 'right' }}>
                    การไฟฟ้าฝ่ายผลิตแห่งประเทศไทย · สำนักงานไทรน้อย
                  </div>
                </div>
                <div className="photo-grid">
                  {machine.image_files.map((f, idx) => (
                    <div key={f} className="photo-cell">
                      <img
                        src={`/${machine.image_dir}/${f}`}
                        alt={`รูปที่ ${idx + 1}`}
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                      <div className="photo-caption">รูปที่ {idx + 1}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

export function ListReport({ data }) {
  const { general = {}, devices = [] } = data.records || {};
  const isEmer = data.type === 'emergency';
  const title = isEmer ? 'รายงานตรวจสอบไฟฉุกเฉิน (Emergency Light)' : 'รายงานตรวจสอบ Smoke Detector';
  const passCount = devices.filter((d) =>
    isEmer ? d.lightCondition === 'pass' : d.externalCondition === 'normal'
  ).length;

  return (
    <div className="a4-page">
      <div className="form-header">
        <img src="/assets/shared/egat-logo.jpg" alt="EGAT" className="form-header-logo" />
        <div className="form-header-center">
          <span className="form-org">การไฟฟ้าฝ่ายผลิตแห่งประเทศไทย · สำนักงานไทรน้อย</span>
          <span className="form-title">{title}</span>
        </div>
        <div className="form-header-right">
          <div className="form-date-label">วันที่ตรวจสอบ</div>
          <div className="form-date-val">{general.inspectionDate || data.date}</div>
        </div>
      </div>

      <table className="info-table" style={{ marginBottom: '8pt' }}>
        <tbody>
          <tr>
            <td className="lbl">ผู้ตรวจสอบ</td><td>{general.inspector || '–'}</td>
            <td className="lbl">อาคาร</td><td>{getBuildingLabel(general.building) || '–'}</td>
            <td className="lbl">ชั้น / โซน</td><td>{general.floor || '–'}</td>
          </tr>
          <tr>
            <td className="lbl">Model</td><td>{general.model || '–'}</td>
            <td className="lbl">Serial No.</td><td>{general.serial || '–'}</td>
            <td className="lbl">ผู้ผลิต</td><td>{general.mfg || '–'}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ display: 'flex', gap: '8pt', marginBottom: '8pt', fontSize: '9pt' }}>
        <span style={{ border: '1px solid #14532d', borderRadius: '4pt', padding: '3pt 10pt', color: '#14532d', fontWeight: 700 }}>
          ปกติ / ผ่าน: {passCount} จุด
        </span>
        {devices.length - passCount > 0 && (
          <span style={{ border: '1px solid #7f1d1d', borderRadius: '4pt', padding: '3pt 10pt', color: '#7f1d1d', fontWeight: 700 }}>
            ไม่ผ่าน: {devices.length - passCount} จุด
          </span>
        )}
        <span style={{ border: '1px solid #444', borderRadius: '4pt', padding: '3pt 10pt', color: '#000' }}>
          รวม: {devices.length} จุด
        </span>
      </div>

      {isEmer ? (
        <table className="r-tbl">
          <thead>
            <tr>
              <th style={{ width: '5%' }}>#</th>
              <th style={{ width: '14%' }}>รหัส / ID</th>
              <th style={{ textAlign: 'left' }}>ตำแหน่งติดตั้ง</th>
              <th style={{ width: '11%' }}>สภาพโคม</th>
              <th style={{ width: '11%' }}>ไฟสถานะ</th>
              <th style={{ width: '11%' }}>ผล Test</th>
              <th style={{ width: '18%' }}>หมายเหตุ</th>
            </tr>
          </thead>
          <tbody>
            {devices.map((d, i) => (
              <tr key={i}>
                <td className="c">{i + 1}</td>
                <td className="c">{d.id || '–'}</td>
                <td>{d.location || '–'}</td>
                <td className="c">{d.lightCondition === 'pass' ? <span className="pass">✓ ผ่าน</span> : <span className="fail">✗ ไม่ผ่าน</span>}</td>
                <td className="c">{d.statusLight === 'normal' ? <span className="norm">ปกติ</span> : <span className="abno">ผิดปกติ</span>}</td>
                <td className="c">{d.testResult === 'on' ? <span className="pass">ติด</span> : <span className="fail">ดับ</span>}</td>
                <td>{d.remarks || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="r-tbl">
          <thead>
            <tr>
              <th style={{ width: '5%' }}>#</th>
              <th style={{ width: '16%' }}>Zone / Address</th>
              <th style={{ textAlign: 'left' }}>ตำแหน่งติดตั้ง</th>
              <th style={{ width: '13%' }}>สภาพภายนอก</th>
              <th style={{ width: '13%' }}>ทำความสะอาด</th>
              <th style={{ width: '13%' }}>สภาพการทำงาน</th>
              <th style={{ width: '16%' }}>หมายเหตุ</th>
            </tr>
          </thead>
          <tbody>
            {devices.map((d, i) => (
              <tr key={i}>
                <td className="c">{i + 1}</td>
                <td className="c">{d.zone || '–'}</td>
                <td>{d.location || '–'}</td>
                <td className="c">{d.externalCondition === 'normal' ? <span className="norm">ปกติ</span> : <span className="abno">สกปรก</span>}</td>
                <td className="c">{d.cleaned === 'yes' ? <span className="pass">✓ ทำแล้ว</span> : <span className="fail">ไม่ทำ</span>}</td>
                <td className="c">{d.workingCondition === 'normal' ? <span className="norm">ปกติ</span> : <span className="abno">ไม่ทำงาน</span>}</td>
                <td>{d.remarks || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function ExitReport({ data }) {
  const { general = {}, devices = [] } = data.records || {};
  const passCount = devices.filter((d) => d.letterLight === 'normal').length;
  return (
    <div className="a4-page">
      <div className="form-header">
        <img src="/assets/shared/egat-logo.jpg" alt="EGAT" className="form-header-logo" />
        <div className="form-header-center">
          <span className="form-org">การไฟฟ้าฝ่ายผลิตแห่งประเทศไทย · สำนักงานไทรน้อย</span>
          <span className="form-title">รายงานตรวจสอบป้ายทางออกฉุกเฉิน (Exit Sign)</span>
        </div>
        <div className="form-header-right">
          <div className="form-date-label">วันที่ตรวจสอบ</div>
          <div className="form-date-val">{general.inspectionDate || data.date}</div>
        </div>
      </div>
      <table className="info-table" style={{ marginBottom: '8pt' }}>
        <tbody>
          <tr>
            <td className="lbl">ผู้ตรวจสอบ</td><td>{general.inspector || '–'}</td>
            <td className="lbl">อาคาร</td><td>{getBuildingLabel(general.building) || '–'}</td>
            <td className="lbl">ชั้น / โซน</td><td>{general.floor || '–'}</td>
          </tr>
          <tr>
            <td className="lbl">Model</td><td>{general.model || '–'}</td>
            <td className="lbl">Serial No.</td><td>{general.serial || '–'}</td>
            <td className="lbl">ผู้ผลิต</td><td>{general.mfg || '–'}</td>
          </tr>
        </tbody>
      </table>
      <div style={{ display: 'flex', gap: '8pt', marginBottom: '8pt', fontSize: '9pt' }}>
        <span style={{ border: '1px solid #14532d', borderRadius: '4pt', padding: '3pt 10pt', color: '#14532d', fontWeight: 700 }}>ปกติ: {passCount} จุด</span>
        {devices.length - passCount > 0 && (
          <span style={{ border: '1px solid #7f1d1d', borderRadius: '4pt', padding: '3pt 10pt', color: '#7f1d1d', fontWeight: 700 }}>ผิดปกติ: {devices.length - passCount} จุด</span>
        )}
        <span style={{ border: '1px solid #444', borderRadius: '4pt', padding: '3pt 10pt', color: '#000' }}>รวม: {devices.length} จุด</span>
      </div>
      <table className="r-tbl">
        <thead>
          <tr>
            <th style={{ width: '5%' }}>#</th>
            <th style={{ width: '12%' }}>รหัส / ID</th>
            <th style={{ textAlign: 'left' }}>ตำแหน่งติดตั้ง</th>
            <th style={{ width: '12%' }}>รูปแบบ</th>
            <th style={{ width: '11%' }}>ไฟตัวหนังสือ</th>
            <th style={{ width: '11%' }}>ไฟสถานะ</th>
            <th style={{ width: '16%' }}>หมายเหตุ</th>
          </tr>
        </thead>
        <tbody>
          {devices.map((d, i) => (
            <tr key={i}>
              <td className="c">{i + 1}</td>
              <td className="c">{d.id || '–'}</td>
              <td>{d.location || '–'}</td>
              <td className="c">{SIGN_LABEL[d.signType] || '–'}</td>
              <td className="c">{d.letterLight === 'normal' ? <span className="norm">ปกติ</span> : <span className="abno">ผิดปกติ</span>}</td>
              <td className="c">{d.statusLight === 'normal' ? <span className="norm">ปกติ</span> : <span className="abno">ผิดปกติ</span>}</td>
              <td>{d.remarks || ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BuildingMeterReport({ data }) {
  return (
    <div className="a4-page">
      <div className="form-header">
        <div className="form-header-center">
          <span className="form-org">การไฟฟ้าฝ่ายผลิตแห่งประเทศไทย · สำนักงานไทรน้อย</span>
          <span className="form-title">บันทึกการจดหน่วยมิเตอร์ไฟฟ้า</span>
          <span className="form-sub">สัปดาห์ {data.week}</span>
        </div>
        <div className="form-header-right">
          <div className="form-date-label">วันที่จด</div>
          <div className="form-date-val">{data.date || '–'}</div>
        </div>
      </div>

      <div style={{ fontSize: '9pt', marginBottom: '6pt', color: '#000' }}>
        ผู้จดบันทึก: <strong>{data.reader || '–'}</strong>
      </div>

      <table className="r-tbl">
        <thead>
          <tr>
            <th style={{ width: '6%' }}>ลำดับ</th>
            <th style={{ width: '16%' }}>หน่วย (Unit)</th>
            <th style={{ textAlign: 'left' }}>ชื่อมิเตอร์</th>
            <th style={{ width: '18%' }}>ค่าที่จด</th>
            <th style={{ width: '14%' }}>ผู้จด</th>
            <th style={{ width: '16%' }}>วันที่</th>
          </tr>
        </thead>
        <tbody>
          {(data.records || []).map((r) => (
            <tr key={r.no}>
              <td className="c">{r.no}</td>
              <td className="c">{r.unit || '–'}</td>
              <td>{r.name || '–'}</td>
              <td className="r" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.val || '–'}</td>
              <td className="c" style={{ fontSize: '8pt' }}>{r.reader || '–'}</td>
              <td className="c" style={{ fontSize: '8pt' }}>{r.date || '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MeterGfnReport({ yearMonth, data }) {
  const [y, m] = String(yearMonth || '').split('-').map(Number);
  const totalDays = y && m ? new Date(y, m, 0).getDate() : 0;
  const days = data?.days || {};

  let prev10 = null;
  let prev11 = null;
  let prev12 = null;
  let sum10 = 0;
  let sum11 = 0;
  let sum12 = 0;

  const fmt = (val) => (val === undefined || val === null || val === '' ? '–' : val);

  const dayRows = [];
  for (let d = 1; d <= totalDays; d++) {
    const dayStr = pad2(d);
    const dow = new Date(y, m - 1, d).getDay();
    const isWeekend = dow === 0 || dow === 6;
    const entry = days[dayStr];

    let diff10 = null;
    let diff11 = null;
    let diff12 = null;

    if (!isWeekend && !entry?.holiday && entry) {
      if (entry.m10 != null && prev10 != null) {
        diff10 = Math.round((entry.m10 - prev10) * 100) / 100;
        sum10 += diff10;
      }
      if (entry.m11 != null && prev11 != null) {
        diff11 = Math.round((entry.m11 - prev11) * 100) / 100;
        sum11 += diff11;
      }
      if (entry.m12 != null && prev12 != null) {
        diff12 = Math.round((entry.m12 - prev12) * 100) / 100;
        sum12 += diff12;
      }
      if (entry.m10 != null) prev10 = entry.m10;
      if (entry.m11 != null) prev11 = entry.m11;
      if (entry.m12 != null) prev12 = entry.m12;
    }

    dayRows.push({ d, dow, isWeekend, entry, diff10, diff11, diff12 });
  }

  return (
    <div className="a4-page" style={{ padding: '10mm 10mm' }}>
      <div className="form-header" style={{ marginBottom: '6pt', paddingBottom: '4pt' }}>
        <div className="form-header-center">
          <span className="form-org">การไฟฟ้าฝ่ายผลิตแห่งประเทศไทย · สำนักงานไทรน้อย</span>
          <span className="form-title" style={{ fontSize: '12.5pt' }}>DAILY CHECK ELECTRICAL MAIN METER TPDL (Meter กฟน.)</span>
          <span className="form-sub" style={{ fontSize: '8pt' }}>ELSTER - KWH &amp; KVAH MEA No. MEA-140005423 · ประเภท TOU 4.2.2</span>
        </div>
        <div className="form-header-right">
          <div className="form-date-label">ประจำเดือน</div>
          <div className="form-date-val" style={{ fontSize: '11pt' }}>{thaiMonthYear(yearMonth)}</div>
        </div>
      </div>

      <table className="meter-tbl">
        <thead>
          <tr>
            <th rowSpan={3} style={{ width: '7.5%' }}>วัน</th>
            <th rowSpan={3} style={{ width: '4%' }}>วันที่</th>
            <th rowSpan={3} style={{ width: '5.5%' }}>เวลา</th>
            <th colSpan={6}>Electrical Consumption (X 1,000)</th>
            <th colSpan={3}>Previous Consumption</th>
            <th colSpan={2}>Max Demand</th>
            <th colSpan={2}>Reactive</th>
          </tr>
          <tr>
            <th colSpan={2}>kWh (10)</th>
            <th colSpan={2}>On Peak (11)</th>
            <th colSpan={2}>Off Peak (12)</th>
            <th>kWh (20)</th>
            <th>On (21)</th>
            <th>Off (22)</th>
            <th>On (31)</th>
            <th>Off (32)</th>
            <th>kVarh (60)</th>
            <th>kVar (61)</th>
          </tr>
          <tr>
            <th>Data</th><th>Q&apos;TY</th>
            <th>Data</th><th>Q&apos;TY</th>
            <th>Data</th><th>Q&apos;TY</th>
            <th>Prev</th><th>Prev</th><th>Prev</th>
            <th>kW</th><th>kW</th>
            <th>kVarh</th><th>kVar</th>
          </tr>
        </thead>
        <tbody>
          {dayRows.map(({ d, dow, isWeekend, entry, diff10, diff11, diff12 }) => {
            if (isWeekend) {
              return (
                <tr key={d} className="wknd">
                  <td>{THAI_DAYS[dow]}</td>
                  <td>{d}</td>
                  <td colSpan={14}>– วันหยุดเสาร์–อาทิตย์ –</td>
                </tr>
              );
            }
            if (entry?.holiday) {
              return (
                <tr key={d} className="hol">
                  <td>{THAI_DAYS[dow]}</td>
                  <td>{d}</td>
                  <td colSpan={14}>{entry.holiday}</td>
                </tr>
              );
            }
            return (
              <tr key={d}>
                <td>{THAI_DAYS[dow]}</td>
                <td>{d}</td>
                <td>{entry?.time || '–'}</td>
                <td>{fmt(entry?.m10)}</td>
                <td className="diff">{diff10 != null ? diff10.toFixed(2) : '–'}</td>
                <td>{fmt(entry?.m11)}</td>
                <td className="diff">{diff11 != null ? diff11.toFixed(2) : '–'}</td>
                <td>{fmt(entry?.m12)}</td>
                <td className="diff">{diff12 != null ? diff12.toFixed(2) : '–'}</td>
                <td>{fmt(entry?.m20)}</td>
                <td>{fmt(entry?.m21)}</td>
                <td>{fmt(entry?.m22)}</td>
                <td>{fmt(entry?.m31)}</td>
                <td>{fmt(entry?.m32)}</td>
                <td>{fmt(entry?.m60)}</td>
                <td>{fmt(entry?.m61)}</td>
              </tr>
            );
          })}
          <tr style={{ background: '#f1f5f9', fontWeight: 700 }}>
            <td colSpan={3}>รวมหน่วยใช้ประจำเดือน (×1,000)</td>
            <td colSpan={2} className="diff">{sum10.toFixed(2)} kWh</td>
            <td colSpan={2} className="diff">{sum11.toFixed(2)} kWh</td>
            <td colSpan={2} className="diff">{sum12.toFixed(2)} kWh</td>
            <td colSpan={7}></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function MeterGfnYearReport({ monthsData }) {
  const entries = Object.entries(monthsData || {}).sort(([a], [b]) => a.localeCompare(b));
  return (
    <>
      {entries.map(([ym, mData]) => (
        <MeterGfnReport key={ym} yearMonth={ym} data={mData} />
      ))}
    </>
  );
}
