import { useRef, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Upload, XCircle } from 'lucide-react';
import Modal from './Modal.jsx';
import { api } from '../api.js';

export async function downloadEmployeeTemplate(jobTitles = [], departments = []) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const templateRows = [
    {
      'Mã nhân viên *': 'NV100',
      'Họ và tên *': 'Nguyễn Văn An',
      'Chức danh (Mã hoặc Tên) *': jobTitles[0]?.code || 'BS',
      'Khoa/Phòng (Mã hoặc Tên) *': departments[0]?.code || '',
      'Số điện thoại': '',
      Email: '',
      'Trạng thái (1=Đang làm, 0=Tạm nghỉ)': 1,
    },
  ];
  const wsData = XLSX.utils.json_to_sheet(templateRows);
  wsData['!cols'] = [{ wch: 16 }, { wch: 26 }, { wch: 26 }, { wch: 26 }, { wch: 16 }, { wch: 24 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsData, 'NhanVien');

  const maxLen = Math.max(jobTitles.length, departments.length, 1);
  const refRows = Array.from({ length: maxLen }, (_, i) => ({
    'Mã chức danh': jobTitles[i]?.code || '',
    'Tên chức danh': jobTitles[i]?.name || '',
    '': '',
    'Mã khoa/phòng': departments[i]?.code || '',
    'Tên khoa/phòng': departments[i]?.name || '',
  }));
  const wsRef = XLSX.utils.json_to_sheet(refRows);
  wsRef['!cols'] = [{ wch: 16 }, { wch: 24 }, { wch: 4 }, { wch: 18 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsRef, 'DanhMucThamKhao');

  XLSX.writeFile(wb, 'mau_import_nhan_vien.xlsx');
}

function normalizeHeader(key) {
  return String(key || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]/g, '');
}

function parseRows(sheetRows) {
  return sheetRows
    .map((raw, idx) => {
      const n = {};
      Object.entries(raw).forEach(([k, v]) => {
        n[normalizeHeader(k)] = v;
      });
      const code = n.manhanvien ?? n.manv ?? n.code ?? n.ma ?? '';
      const full_name = n.hovaten ?? n.hoten ?? n.fullname ?? n.ten ?? '';
      const job_title =
        n.chucdanhmahoacten ?? n.chucdanh ?? n.machucdanh ?? n.jobtitle ?? '';
      const department =
        n.khoaphongmahoacten ?? n.khoaphong ?? n.makhoaphong ?? n.department ?? '';
      const phone = n.sodienthoai ?? n.sdt ?? n.phone ?? '';
      const email = n.email ?? '';
      const is_active =
        n.trangthai1danglam0tamnghi ?? n.trangthai ?? n.isactive ?? 1;

      return {
        rowNumber: idx + 2,
        code: String(code || '').trim().toUpperCase(),
        full_name: String(full_name || '').trim(),
        job_title: String(job_title || '').trim(),
        department: String(department || '').trim(),
        phone: String(phone || '').trim(),
        email: String(email || '').trim(),
        is_active: is_active === '' ? 1 : is_active,
      };
    })
    .filter((r) => r.code || r.full_name || r.job_title || r.department);
}

export default function EmployeeImportDrawer({ jobTitles, departments, onClose, onImported, notify }) {
  const fileRef = useRef(null);
  const [fileName, setFileName] = useState('');
  const [previewRows, setPreviewRows] = useState([]);
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setResult(null);
    setFileName(file.name);

    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json(ws, { defval: '' });
      const parsed = parseRows(json);
      if (!parsed.length) {
        setPreviewRows([]);
        setError('File không có dòng dữ liệu hợp lệ. Vui lòng kiểm tra lại đúng template.');
        return;
      }
      setPreviewRows(parsed);
    } catch {
      setPreviewRows([]);
      setError('Không đọc được file. Vui lòng chọn file .xlsx, .xls hoặc .csv hợp lệ.');
    }
  }

  async function handleImport() {
    if (!previewRows.length) return;
    setError('');
    setImporting(true);
    try {
      const res = await api.importEmployees(previewRows);
      setResult(res);
      const added = res.inserted?.length || 0;
      const skipped = res.skipped?.length || 0;
      const failed = res.errors?.length || 0;

      if (added > 0) {
        await onImported();
        if (failed === 0) {
          const skipNote = skipped > 0 ? ` (bỏ qua ${skipped} mã trùng)` : '';
          notify(`Đã import thành công ${added} nhân viên${skipNote}.`);
          onClose();
          return;
        }
        notify(`Đã thêm ${added} nhân viên, có ${failed} dòng lỗi.`, 'error');
      } else {
        notify('Không có nhân viên mới nào được thêm.', 'error');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <Modal
      title="Import Nhân viên từ Excel"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Đóng
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!previewRows.length || importing}
            onClick={handleImport}
          >
            <Upload size={15} />
            {importing ? 'Đang import...' : `Xác nhận import (${previewRows.length})`}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '12px 14px',
            borderRadius: 'var(--radius-sm)',
            background: '#e2eff2',
            border: '1px solid #9cc2cb',
            color: 'var(--primary-hover)',
            fontSize: 13,
          }}
        >
          <span style={{ fontWeight: 500 }}>
            Tải file mẫu để nhập đúng cấu trúc cột (kèm danh mục mã chức danh &amp; khoa/phòng).
          </span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => downloadEmployeeTemplate(jobTitles, departments)}
          >
            <Download size={14} />
            Tải template
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          style={{
            border: '1.5px dashed var(--border-strong)',
            borderRadius: 'var(--radius)',
            padding: '22px 16px',
            background: 'var(--surface-subtle)',
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
            color: 'var(--text-muted)',
          }}
        >
          <FileSpreadsheet size={24} color="var(--primary)" />
          <span style={{ fontWeight: 600, color: 'var(--text)' }}>
            {fileName || 'Chọn file Excel (.xlsx, .xls, .csv)'}
          </span>
          <span style={{ fontSize: 12 }}>Hệ thống tự bỏ qua mã nhân viên đã tồn tại</span>
        </button>

        {error && (
          <div className="error-box" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <XCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div
            style={{
              padding: '11px 12px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--success-soft)',
              border: '1px solid #99f6e4',
              fontSize: 13,
              color: 'var(--success)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <CheckCircle2 size={16} />
              Hoàn tất: thêm {result.inserted?.length || 0} · bỏ qua {result.skipped?.length || 0} · lỗi {result.errors?.length || 0}
            </div>
            {result.errors?.length > 0 && (
              <div style={{ color: 'var(--danger)', fontSize: 12 }}>
                {result.errors.map((e, i) => (
                  <div key={i}>
                    Dòng {e.rowNumber} ({e.code || 'trống'}): {e.message}
                  </div>
                ))}
              </div>
            )}
            {result.skipped?.length > 0 && (
              <div style={{ color: 'var(--amber)', fontSize: 12 }}>
                Đã bỏ qua mã trùng: {result.skipped.map((s) => s.code).join(', ')}
              </div>
            )}
          </div>
        )}

        {previewRows.length > 0 && (
          <div className="panel">
            <div className="panel-header" style={{ padding: '9px 12px' }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>Xem trước dữ liệu ({previewRows.length} dòng)</span>
            </div>
            <div className="table-scroll" style={{ maxHeight: 280, overflowY: 'auto' }}>
              <table className="data-table" style={{ fontSize: 12.5 }}>
                <thead>
                  <tr>
                    <th style={{ width: 44, textAlign: 'center' }}>STT</th>
                    <th>Mã NV</th>
                    <th>Họ tên</th>
                    <th>Chức danh</th>
                    <th>Khoa/Phòng</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((row, idx) => (
                    <tr key={`${row.rowNumber}-${row.code}`}>
                      <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{idx + 1}</td>
                      <td>
                        <span className="code-pill">{row.code || '—'}</span>
                      </td>
                      <td>{row.full_name || <span style={{ color: 'var(--danger)' }}>Thiếu tên</span>}</td>
                      <td>{row.job_title || '—'}</td>
                      <td>{row.department || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
