import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

export default function SearchableSelect({
  options = [],
  value = '',
  onChange,
  placeholder = 'Tìm kiếm...',
  emptyOptionLabel = '— Không liên kết —',
  required = false,
  allowClear = true,
}) {
  const containerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = useMemo(
    () => options.find((opt) => String(opt.value) === String(value)) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) =>
      `${opt.label} ${opt.searchText || ''}`.toLowerCase().includes(q)
    );
  }, [options, query]);

  useEffect(() => {
    function handleOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setQuery('');
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  function handleSelect(val) {
    onChange(val);
    setOpen(false);
    setQuery('');
  }

  return (
    <div className="combo-wrap" ref={containerRef}>
      <div className="combo-input-wrap">
        <input
          type="text"
          className="input combo-input"
          style={!allowClear ? { paddingRight: 34 } : undefined}
          required={required && !value}
          value={open ? query : selected?.label || ''}
          placeholder={selected && open ? selected.label : placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
        />
        <div className="combo-actions">
          {allowClear && value && (
            <button
              type="button"
              className="combo-icon-btn"
              onClick={() => handleSelect('')}
              aria-label="Bỏ chọn"
              title="Bỏ chọn"
            >
              <X size={14} />
            </button>
          )}
          <button
            type="button"
            className="combo-icon-btn"
            onClick={() => setOpen((prev) => !prev)}
            aria-label="Mở danh sách"
          >
            <ChevronDown size={15} />
          </button>
        </div>
      </div>

      {open && (
        <div className="combo-menu" role="listbox">
          {emptyOptionLabel && (
            <button
              type="button"
              className={`combo-option ${!value ? 'selected' : ''}`}
              onClick={() => handleSelect('')}
            >
              {emptyOptionLabel}
            </button>
          )}
          {filtered.length === 0 ? (
            <div className="combo-empty">Không tìm thấy kết quả phù hợp.</div>
          ) : (
            filtered.map((opt) => {
              const isSelected = String(opt.value) === String(value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`combo-option ${isSelected ? 'selected' : ''}`}
                  onClick={() => handleSelect(String(opt.value))}
                >
                  <div className="combo-option-title">{opt.label}</div>
                  {opt.subLabel && <div className="combo-option-sub">{opt.subLabel}</div>}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
