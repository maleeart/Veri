'use client';

function splitHoursMinutes(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return { h: '', m: '' };
  if (raw.includes(':')) {
    const [hPart, mPart = ''] = raw.split(':');
    return {
      h: hPart.replace(/[^0-9]/g, ''),
      m: mPart.replace(/[^0-9]/g, '').slice(0, 2),
    };
  }
  if (raw.includes('.')) {
    const [hPart, mPart = ''] = raw.split('.');
    return {
      h: hPart.replace(/[^0-9]/g, ''),
      m: mPart.replace(/[^0-9]/g, '').slice(0, 2),
    };
  }
  return { h: raw.replace(/[^0-9]/g, ''), m: '' };
}

export default function GenHoursField({ label, value, onChange, hint }) {
  const { h, m } = splitHoursMinutes(value);

  const emit = (nextH, nextM) => {
    if (!nextH && !nextM) {
      onChange('');
      return;
    }
    onChange(`${nextH}:${nextM}`);
  };

  const handleHoursChange = (e) => {
    const nextH = e.target.value.replace(/[^0-9]/g, '');
    emit(nextH, m);
  };

  const handleMinutesChange = (e) => {
    let nextM = e.target.value.replace(/[^0-9]/g, '').slice(0, 2);
    if (nextM.length === 2 && Number(nextM) > 59) {
      nextM = '59';
    }
    emit(h, nextM);
  };

  const handleMinutesBlur = () => {
    if (!h && !m) return;
    let nextM = m;
    if (nextM.length === 0) nextM = '00';
    else if (nextM.length === 1) nextM = nextM.padStart(2, '0');
    else if (Number(nextM) > 59) nextM = '59';
    emit(h || '0', nextM);
  };

  return (
    <div className="field">
      <span className="field__label">
        {label}
        {hint && <span className="field__hint">{hint}</span>}
      </span>
      <div className="field__input-row">
        <input
          type="text"
          inputMode="numeric"
          className="field__input field__input--hrs"
          value={h}
          onChange={handleHoursChange}
          placeholder="ชม."
          aria-label={`${label} ชั่วโมง`}
        />
        <span className="field__colon">:</span>
        <input
          type="text"
          inputMode="numeric"
          maxLength={2}
          className="field__input field__input--min"
          value={m}
          onChange={handleMinutesChange}
          onBlur={handleMinutesBlur}
          placeholder="00"
          aria-label={`${label} นาที`}
        />
        <span className="field__unit">ชม.:น.</span>
      </div>

      <style jsx>{`
        .field {
          display: block;
        }
        .field__label {
          display: block;
          font-size: 13px;
          color: var(--ink-secondary);
          margin-bottom: 6px;
        }
        .field__hint {
          display: block;
          font-size: 11px;
          color: var(--ink-muted);
          margin-top: 2px;
        }
        .field__input-row {
          display: flex;
          align-items: center;
          background: var(--bg-input);
          border: 1px solid var(--border-hairline);
          border-radius: var(--radius-sm);
          overflow: hidden;
        }
        .field__input {
          background: transparent;
          border: none;
          color: var(--ink-primary);
          padding: 12px 8px;
          font-family: var(--font-mono);
          font-size: 16px;
          font-weight: 600;
        }
        .field__input:focus {
          outline: none;
        }
        .field__input--hrs {
          flex: 1;
          min-width: 0;
          padding-left: 12px;
          text-align: right;
        }
        .field__input--min {
          width: 44px;
          flex-shrink: 0;
          text-align: center;
        }
        .field__colon {
          font-family: var(--font-mono);
          font-size: 18px;
          font-weight: 800;
          color: var(--ink-primary);
          line-height: 1;
        }
        .field__unit {
          display: flex;
          align-items: center;
          align-self: stretch;
          padding: 0 10px;
          background: var(--bg-surface-raised);
          color: var(--ink-muted);
          font-size: 12px;
          white-space: nowrap;
        }
      `}</style>
    </div>
  );
}
