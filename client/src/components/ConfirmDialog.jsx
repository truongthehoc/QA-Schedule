import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmDialog({
  title = 'Xác nhận thao tác',
  message,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  danger = true,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    function handleKey(e) {
      if (e.key === 'Escape') onCancel();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onCancel]);

  return (
    <div className="confirm-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="confirm-box">
        <div className="confirm-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className={`confirm-icon ${danger ? 'danger' : ''}`}>
              <AlertTriangle size={18} />
            </div>
            <h3 id="confirm-title" className="confirm-title">
              {title}
            </h3>
          </div>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Đóng">
            <X size={17} />
          </button>
        </div>
        <div className="confirm-body">{message}</div>
        <div className="confirm-footer">
          <button type="button" className="btn" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`}
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
