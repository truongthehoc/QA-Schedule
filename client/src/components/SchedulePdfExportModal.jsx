import { useEffect, useRef, useState } from 'react';
import { Eye, FileDown, ImagePlus, Loader2, RotateCcw } from 'lucide-react';
import Modal from './Modal.jsx';
import { compressLogoImage } from '../utils/branding.js';
import {
  buildDefaultSchedulePdfTitle,
  buildSchedulePdfTimeRange,
  exportSchedulePdf,
} from '../utils/schedulePdf.js';

export default function SchedulePdfExportModal({
  open,
  onClose,
  matrixRows,
  dateList,
  assignmentMap,
  fromDate,
  toDate,
  nameFormat,
  settings,
  filterSummary = '',
  notify,
}) {
  const fileRef = useRef(null);
  const defaultTitle = buildDefaultSchedulePdfTitle(fromDate, toDate);
  const timeRangeText = buildSchedulePdfTimeRange(fromDate, toDate);

  const [title, setTitle] = useState(defaultTitle);
  const [uppercaseTitle, setUppercaseTitle] = useState(false);
  const [paperSize, setPaperSize] = useState('a4');
  const [daysPerPage, setDaysPerPage] = useState('auto');
  const [customLogo, setCustomLogo] = useState('');
  const [exportingMode, setExportingMode] = useState(null); // 'download' | 'preview' | null

  useEffect(() => {
    if (open) {
      setTitle(buildDefaultSchedulePdfTitle(fromDate, toDate));
    }
  }, [open, fromDate, toDate]);

  if (!open) return null;

  const activeLogo = customLogo || settings?.company_logo || '';
  const previewTitle = (title.trim() || defaultTitle);
  const renderedPreviewTitle = uppercaseTitle ? previewTitle.toLocaleUpperCase('vi-VN') : previewTitle;
  const companyName = String(settings?.company_name || '').trim();
  const companyAddress = String(settings?.company_address || '').trim();

  async function handlePickCustomLogo(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await compressLogoImage(file, 600);
      setCustomLogo(result.dataUrl);
    } catch (err) {
      notify?.(err.message || 'Không đọc được file logo.', 'error');
    } finally {
      e.target.value = '';
    }
  }

  async function handleExport(mode) {
    if (!matrixRows?.length || !dateList?.length) {
      notify?.('Không có dữ liệu lịch để xuất PDF.', 'error');
      return;
    }
    setExportingMode(mode);
    try {
      const res = await exportSchedulePdf({
        matrixRows,
        dateList,
        assignmentMap,
        fromDate,
        toDate,
        nameFormat,
        settings,
        title: title.trim() || defaultTitle,
        uppercaseTitle,
        paperSize,
        daysPerPage,
        filterSummary,
        customLogo,
        mode,
      });
      if (mode === 'preview') {
        notify?.(`Đã mở xem trước PDF (${res.totalPages} trang).`);
      } else {
        notify?.(`Đã xuất file PDF "${res.filename}" (${res.totalPages} trang).`);
        onClose();
      }
    } catch (err) {
      notify?.(err.message || 'Xuất PDF thất bại.', 'error');
    } finally {
      setExportingMode(null);
    }
  }

  const autoChunkHint =
    paperSize === 'a3'
      ? dateList.length > 16
        ? `Tự động chia 14 ngày / trang (${Math.ceil(dateList.length / 14)} phần)`
        : `Hiển thị đủ ${dateList.length} ngày trên 1 chiều ngang`
      : dateList.length > 10
      ? `Tự động chia 7 ngày / trang (${Math.ceil(dateList.length / 7)} phần)`
      : `Hiển thị đủ ${dateList.length} ngày trên 1 chiều ngang`;

  return (
    <Modal
      title="Xuất file PDF lịch làm việc"
      onClose={exportingMode ? () => {} : onClose}
      footer={
        <>
          <button
            type="button"
            className="btn"
            disabled={Boolean(exportingMode)}
            onClick={onClose}
          >
            Đóng
          </button>
          <button
            type="button"
            className="btn"
            disabled={Boolean(exportingMode)}
            onClick={() => handleExport('preview')}
          >
            {exportingMode === 'preview' ? <Loader2 size={15} className="spin" /> : <Eye size={15} />}
            Xem trước PDF
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={Boolean(exportingMode)}
            onClick={() => handleExport('download')}
          >
            {exportingMode === 'download' ? <Loader2 size={15} className="spin" /> : <FileDown size={15} />}
            Tải file PDF
          </button>
        </>
      }
    >
      {/* Live PDF Header Preview */}
      <div className="pdf-header-preview">
        <div className="pdf-preview-top">
          <div className="pdf-preview-left">
            {activeLogo ? (
              <img src={activeLogo} alt="Logo đơn vị" className="pdf-preview-logo" />
            ) : (
              <div className="pdf-preview-logo-empty">Chưa có logo</div>
            )}
            {companyName && <div className="pdf-preview-company">{companyName.toUpperCase()}</div>}
            {companyAddress && <div className="pdf-preview-address">{companyAddress}</div>}
          </div>

          <div className="pdf-preview-center">
            <div className="pdf-preview-title">{renderedPreviewTitle}</div>
            <div className="pdf-preview-time">{timeRangeText}</div>
            {filterSummary && <div className="pdf-preview-filter">{filterSummary}</div>}
          </div>

          <div className="pdf-preview-right" aria-hidden="true" />
        </div>
        <div className="pdf-preview-rule" />
        <div className="pdf-preview-meta">
          <span>{matrixRows.length} dòng vị trí</span>
          <span>·</span>
          <span>{dateList.length} ngày</span>
          <span>·</span>
          <span>Khổ {paperSize.toUpperCase()} ngang</span>
        </div>
      </div>

      {/* Title input */}
      <div className="field">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <label htmlFor="pdf-title-input">Tiêu đề lịch</label>
          {title !== defaultTitle && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: '2px 8px', fontSize: 11.5 }}
              onClick={() => setTitle(defaultTitle)}
            >
              <RotateCcw size={12} />
              Mặc định
            </button>
          )}
        </div>
        <input
          id="pdf-title-input"
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={defaultTitle}
        />
        <label className="checkbox-row" style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
          <input
            type="checkbox"
            checked={uppercaseTitle}
            onChange={(e) => setUppercaseTitle(e.target.checked)}
          />
          In hoa toàn bộ tiêu đề (CHỮ IN HOA)
        </label>
      </div>

      {/* Time range display */}
      <div className="field">
        <label>Khoảng thời gian xuất</label>
        <div
          style={{
            padding: '8px 11px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            fontSize: 13,
            color: 'var(--text)',
            fontWeight: 500,
          }}
        >
          {timeRangeText}
        </div>
        <span className="field-hint">
          Tự động lấy theo khoảng Từ ngày – Đến ngày đang chọn trên bảng lịch.
        </span>
      </div>

      {/* Paper size & pagination */}
      <div className="form-grid-2">
        <div className="field">
          <label htmlFor="pdf-paper-size">Khổ giấy</label>
          <select
            id="pdf-paper-size"
            className="select"
            value={paperSize}
            onChange={(e) => setPaperSize(e.target.value)}
          >
            <option value="a4">A4 ngang (297 × 210 mm)</option>
            <option value="a3">A3 ngang (420 × 297 mm)</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="pdf-days-per-page">Bố cục cột ngày</label>
          <select
            id="pdf-days-per-page"
            className="select"
            value={daysPerPage}
            onChange={(e) => setDaysPerPage(e.target.value)}
          >
            <option value="auto">Tự động (Khuyên dùng)</option>
            <option value="7">7 ngày / trang (theo tuần)</option>
            <option value="14">14 ngày / trang</option>
            <option value="all">Gộp tất cả trên 1 chiều ngang</option>
          </select>
        </div>
      </div>

      {daysPerPage === 'auto' && (
        <div className="field-hint" style={{ marginTop: -8 }}>
          Chế độ tự động: {autoChunkHint}.
        </div>
      )}

      {/* Logo controls */}
      <div className="field">
        <label>Logo góc trên bên trái (phía trên tên đơn vị)</label>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={handlePickCustomLogo}
          style={{ display: 'none' }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus size={14} />
            {activeLogo ? 'Chọn logo riêng cho lần xuất này' : 'Tải logo tạm cho file PDF'}
          </button>
          {customLogo && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setCustomLogo('')}
            >
              <RotateCcw size={13} />
              Dùng logo hệ thống
            </button>
          )}
        </div>
        <span className="field-hint">
          {settings?.company_logo
            ? 'Mặc định dùng logo đơn vị đã cấu hình trong mục Cài đặt hệ thống.'
            : 'Chưa cấu hình logo trong Cài đặt hệ thống — bạn có thể tải logo tạm tại đây hoặc cập nhật trong Cài đặt hệ thống.'}
        </span>
      </div>
    </Modal>
  );
}
