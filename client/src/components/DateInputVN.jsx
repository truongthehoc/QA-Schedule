import { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';

function isoToVn(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function vnToIso(vn) {
  const m = String(vn || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export default function DateInputVN({ value, onChange, min, max, style }) {
  const pickerRef = useRef(null);
  const [text, setText] = useState(() => isoToVn(value));

  useEffect(() => {
    setText(isoToVn(value));
  }, [value]);

  function openPicker() {
    if (!pickerRef.current) return;
    if (typeof pickerRef.current.showPicker === 'function') {
      pickerRef.current.showPicker();
    } else {
      pickerRef.current.click();
    }
  }

  return (
    <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', ...style }}>
      <input
        type="text"
        className="input"
        style={{ width: 124, padding: '5px 30px 5px 9px', fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}
        value={text}
        placeholder="dd/mm/yyyy"
        maxLength={10}
        onChange={(e) => {
          const val = e.target.value;
          setText(val);
          const iso = vnToIso(val);
          if (iso) {
            if (min && iso < min) return;
            if (max && iso > max) return;
            onChange(iso);
          }
        }}
        onBlur={() => {
          const iso = vnToIso(text);
          if (!iso) {
            setText(isoToVn(value));
          }
        }}
      />
      <input
        ref={pickerRef}
        type="date"
        value={value || ''}
        min={min}
        max={max}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          if (e.target.value) onChange(e.target.value);
        }}
        style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          width: 28,
          height: '100%',
          opacity: 0,
          pointerEvents: 'none',
        }}
      />
      <button
        type="button"
        onClick={openPicker}
        aria-label="Chọn ngày"
        style={{
          position: 'absolute',
          right: 4,
          width: 24,
          height: 24,
          border: 0,
          background: 'transparent',
          color: 'var(--text-muted)',
          display: 'grid',
          placeItems: 'center',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        <Calendar size={14} />
      </button>
    </div>
  );
}
