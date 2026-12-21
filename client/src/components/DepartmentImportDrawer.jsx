import { useRef, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Upload, XCircle } from 'lucide-react';
import Modal from './Modal.jsx';
import { api } from '../api.js';

export async function downloadDepartmentTemplate(existingDepartments = []) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const templateRows = [
    {
      'Mã khoa/phòng *': 'TIM_MACH',
      'Tên khoa/phòng *': 'Khoa Tim mạch',
      'Mã cấp trên': 'NOI',
      'Thứ tự': 10,
      'Ghi chú': '',
      'Trạng thái (1=Hoạt động, 0=Ngưng)': 1,
    },
    {
      'Mã khoa/phòng *': 'P_TM_201',
      'Tên khoa/phòng *': 'Phòng khám Tim mạch 201',
      'Mã cấp trên': 'TIM_MACH',
      'Thứ tự': 1,
      'Ghi chú': '',
      'Trạng thái (1=Hoạt động, 0=Ngưng)': 1,
    },
  ];
  const wsData = XLSX.utils.json_to_sheet(templateRows);
  wsData['!cols'] = [{ wch: 20 }, { wch: 30 }, { wch: 18 }, { wch: 10 }, { wch: 24 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsData, 'KhoaPhong');

  const refRows = existingDepartments.map((d, i) => ({
    STT: i + 1,
    'Mã khoa/phòng': d.code,
    'Tên khoa/phòng': d.name,
    'Mã cấp trên': existingDepartments.find((p) => p.id === d.parent_id)?.code || '',
  }));
  const wsRef = XLSX.utils.json_to_sheet(
    refRows.length
      ? refRows
      : [{ STT: 1, 'Mã khoa/phòng': '', 'Tên khoa/phòng': '', 'Mã cấp trên': '' }]
  );
  wsRef['!cols'] = [{ wch: 6 }, { wch: 20 }, { wch: 30 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsRef, 'DanhSachHienCo');

  XLSX.writeFile(wb, 'mau_import_khoa_phong.xlsx');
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
      const normalized = {};
      Object.entries(raw).forEach(([k, v]) => {
        normalized[normalizeHeader(k)] = v;
      });
      const code = normalized.makhoaphong ?? normalized.code ?? normalized.ma ?? '';
      const name = normalized.tenkhoaphong ?? normalized.name ?? normalized.ten ?? '';
      const parent_code = normalized.macaptren ?? normalized.parentcode ?? normalized.captren ?? '';
      const sort_order = normalized.thutu ?? normalized.sortorder ?? 0;
      const description = normalized.ghichu ?? normalized.description ?? normalized.mota ?? '';
      const is_active =
        normalized.trangthai1hoatdong0ngung ?? normalized.trangthai ?? normalized.isactive ?? 1;

      return {
        rowNumber: idx + 2,
        code: String(code || '').trim().toUpperCase(),
        name: String(name || '').trim(),
        parent_code: String(parent_code || '').trim().toUpperCase(),
        sort_order: Number(sort_order) || 0,
        description: String(description || '').trim(),
        is_active: is_active === '' ? 1 : is_active,
      };
    })
    .filter((r) => r.code || r.name || r.parent_code);
}

export default function DepartmentImportDrawer({ departments, onClose, onImported, notify }) {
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
      const firstSheet = wb.SheetNames[0];
      const ws = wb.Sheets[firstSheet];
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
      const res = await api.importDepartments(previewRows);
      setResult(res);
      const added = res.inserted?.length || 0;
      const skipped = res.skipped?.length || 0;
      const failed = res.errors?.length || 0;

      if (added > 0) {
        await onImported();
        if (failed === 0) {
          const skipNote = skipped > 0 ? ` (bỏ qua ${skipped} mã trùng)` : '';
          notify(`Đã import thành công ${added} khoa/phòng${skipNote}.`);
          onClose();
          return;
        }
        notify(`Đã thêm ${added} khoa/phòng, có ${failed} dòng lỗi.`, 'error');
      } else {
        notify('Không có khoa/phòng mới nào được thêm.', 'error');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <Modal
      title="Import Khoa / Phòng từ Excel"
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
            Tải file mẫu để nhập đúng cấu trúc cột (hỗ trợ cả phân cấp cha–con).
          </span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => downloadDepartmentTemplate(departments)}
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
          <span style={{ fontSize: 12 }}>Hệ thống tự bỏ qua mã đã tồn tại và tạo cấp cha trước cấp con</span>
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
                    <th>Mã</th>
                    <th>Tên khoa/phòng</th>
                    <th>Cấp trên</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRows.map((row, idx) => (
                    <tr key={`${row.rowNumber}-${row.code}`}>
                      <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{idx + 1}</td>
                      <td>
                        <span className="code-pill">{row.code || '—'}</span>
                      </td>
                      <td>{row.name || <span style={{ color: 'var(--danger)' }}>Thiếu tên</span>}</td>
                      <td style={{ color: 'var(--text-muted)' }}>{row.parent_code || 'Cấp 1'}</td>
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
