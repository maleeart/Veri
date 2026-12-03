'use client';

import { createRoot } from 'react-dom/client';
import ElecReport from '../components/ElecReport';
import {
  REPORT_SHEET_CSS,
  FpgReport,
  ListReport,
  ExitReport,
  BuildingMeterReport,
  MeterGfnReport,
  MeterGfnYearReport,
} from '../components/InspectionReportSheets';

function waitImages(container, timeoutMs = 6000) {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (!imgs.length) return Promise.resolve();
  return Promise.race([
    Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((res) => {
          img.addEventListener('load', res, { once: true });
          img.addEventListener('error', res, { once: true });
        });
      })
    ),
    new Promise((res) => setTimeout(res, timeoutMs)),
  ]);
}

async function fetchRowElement(row, ctx) {
  if (row.kind === 'inspection') {
    const stem = row.filename || `${row.type}_${row.date}`;
    const url = row._path
      ? `/api/inspections?path=${encodeURIComponent(row._path)}`
      : `/api/inspections?filename=${encodeURIComponent(stem)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();

    const t = data.type || row.type;
    if (t === 'fpg') {
      if (!ctx.fieldMap) {
        const fmRes = await fetch('/api/field-map');
        ctx.fieldMap = fmRes.ok ? await fmRes.json() : { machines: [] };
      }
      return <FpgReport data={data} fieldMap={ctx.fieldMap} />;
    }
    if (t === 'exit') return <ExitReport data={data} />;
    if (t === 'elec') return <ElecReport data={data} />;
    return <ListReport data={data} />;
  }

  if (row.kind === 'bm') {
    const res = await fetch(`/api/building-meter-data?week=${encodeURIComponent(row.week)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return <BuildingMeterReport data={data} />;
  }

  if (row.kind === 'mgfn') {
    const res = await fetch(`/api/save-meter?month=${encodeURIComponent(row.ym)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return <MeterGfnReport yearMonth={row.ym} data={data} />;
  }

  if (row.kind === 'mgfn-year') {
    const mRes = await fetch(`/api/meter-months?year=${encodeURIComponent(row.year)}`);
    if (!mRes.ok) return null;
    const { months = [] } = await mRes.json();
    if (!months.length) return null;
    const monthsData = {};
    await Promise.all(
      months.map(async (ym) => {
        try {
          const r = await fetch(`/api/save-meter?month=${encodeURIComponent(ym)}`);
          if (r.ok) monthsData[ym] = await r.json();
        } catch {}
      })
    );
    return <MeterGfnYearReport monthsData={monthsData} />;
  }

  return null;
}

/**
 * Render filtered report row off-screen and convert to an A4 portrait PDF ArrayBuffer.
 */
export async function generateReportPdfBuffer(row, ctx = {}) {
  const element = await fetchRowElement(row, ctx);
  if (!element) return null;

  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ]);

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-12000px';
  host.style.top = '0';
  host.style.width = '210mm';
  host.style.background = '#ffffff';
  host.style.color = '#000000';
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  document.body.appendChild(host);

  let root = null;
  try {
    root = createRoot(host);
    root.render(
      <div className="rp-sheet-root" style={{ width: '210mm', background: '#ffffff', color: '#000000' }}>
        <style dangerouslySetInnerHTML={{ __html: REPORT_SHEET_CSS }} />
        {element}
      </div>
    );

    await new Promise((res) =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 140)))
    );
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
    await waitImages(host);

    const cards = Array.from(host.querySelectorAll('.a4-page, .espsib-paper'));
    const targets = cards.length > 0 ? cards : [host];

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    const pageWidthMm = 210;
    const pageHeightMm = 297;
    let firstPdfPage = true;

    for (const card of targets) {
      card.style.boxShadow = 'none';
      card.style.margin = '0';
      card.style.maxWidth = 'none';
      card.style.width = '210mm';

      const cardRect = card.getBoundingClientRect();
      if (cardRect.height <= 0 || cardRect.width <= 0) continue;

      const blocks = Array.from(card.querySelectorAll('tbody tr, .avoid-break, .appendix-card'))
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top - cardRect.top, bottom: r.bottom - cardRect.top };
        })
        .filter((b) => b.bottom > b.top)
        .sort((a, b) => a.top - b.top);

      const canvas = await html2canvas(card, {
        scale: 1.75,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff',
        windowWidth: 1200,
        scrollX: 0,
        scrollY: 0,
      });

      const pxPerMm = canvas.width / pageWidthMm;
      const imgHeightMm = canvas.height / pxPerMm;
      const cssToCanvasScale = cardRect.height > 0 ? canvas.height / cardRect.height : 1.75;

      if (imgHeightMm <= pageHeightMm + 2) {
        if (!firstPdfPage) pdf.addPage('a4', 'portrait');
        firstPdfPage = false;
        const imgData = canvas.toDataURL('image/jpeg', 0.94);
        pdf.addImage(imgData, 'JPEG', 0, 0, pageWidthMm, Math.min(imgHeightMm, pageHeightMm), undefined, 'FAST');
      } else {
        const canvasBlocks = blocks.map((b) => ({
          top: b.top * cssToCanvasScale,
          bottom: b.bottom * cssToCanvasScale,
        }));
        const topMarginMm = 10;
        const bottomMarginMm = 10;
        let curY = 0;
        let cardPage = 0;

        while (curY < canvas.height - 2) {
          const marginTopMm = cardPage === 0 ? 0 : topMarginMm;
          const usableHeightMm = pageHeightMm - marginTopMm - bottomMarginMm;
          const remainingMm = (canvas.height - curY) / pxPerMm;

          let cutEndY;
          if (remainingMm <= pageHeightMm - marginTopMm + 1.5) {
            cutEndY = canvas.height;
          } else {
            const maxEndY = curY + usableHeightMm * pxPerMm;
            let safeCut = maxEndY;
            const crossing = canvasBlocks.find((b) => b.top < maxEndY && b.bottom > maxEndY && b.top > curY + 24);
            if (crossing) {
              safeCut = crossing.top - 2;
            } else {
              const lastFitting = [...canvasBlocks].reverse().find((b) => b.bottom <= maxEndY && b.bottom > curY + 24);
              if (lastFitting) safeCut = lastFitting.bottom + 2;
            }
            if (safeCut <= curY + 24) safeCut = Math.min(canvas.height, maxEndY);
            cutEndY = Math.min(canvas.height, Math.round(safeCut));
          }

          const sliceHeight = Math.max(1, cutEndY - curY);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = sliceHeight;
          const sCtx = sliceCanvas.getContext('2d');
          sCtx.fillStyle = '#ffffff';
          sCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          sCtx.drawImage(canvas, 0, curY, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);

          if (!firstPdfPage) pdf.addPage('a4', 'portrait');
          firstPdfPage = false;

          const sliceImgData = sliceCanvas.toDataURL('image/jpeg', 0.94);
          pdf.addImage(sliceImgData, 'JPEG', 0, marginTopMm, pageWidthMm, sliceHeight / pxPerMm, undefined, 'FAST');

          curY = cutEndY;
          cardPage++;
        }
      }
    }

    return firstPdfPage ? null : pdf.output('arraybuffer');
  } finally {
    if (root) {
      try { root.unmount(); } catch {}
    }
    host.remove();
  }
}
