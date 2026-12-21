export const SHIFT_TYPE_META = {
  normal: { label: 'Hành chính', color: '#92400e', bg: '#fef3c7', defaultColor: '#FEF3C7' },
  on_call_night: { label: 'Trực đêm', color: '#9f1239', bg: '#fde2e7', defaultColor: '#FAD1D8' },
  on_call_noon: { label: 'Trực trưa', color: '#9d174d', bg: '#fce7f3', defaultColor: '#FDE2E7' },
  overtime: { label: 'Tăng cường', color: '#5b21b6', bg: '#ede9fe', defaultColor: '#EDE9FE' },
};

export const ROLE_LABELS = {
  admin: 'Quản trị (Admin)',
  khth: 'KHTH',
  manager: 'Quản lý khoa',
  head_nurse: 'Điều dưỡng trưởng',
  staff: 'Nhân viên',
};

export function formatDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatDateVN(value) {
  if (!value) return '—';
  if (value instanceof Date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(value.getDate())}/${pad(value.getMonth() + 1)}/${value.getFullYear()}`;
  }
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(value);
}

export function formatDateTimeVN(value, { withSeconds = false } = {}) {
  if (!value) return '—';
  const normalized = String(value).replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return String(value);
  const pad = (n) => String(n).padStart(2, '0');
  const datePart = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const timePart = withSeconds
    ? `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${datePart} ${timePart}`;
}

export function formatScheduleName(fullName, jobTitleCode, format = 'title_last_name') {
  const name = String(fullName || '').trim();
  if (format === 'full_name') return name;
  const parts = name.split(/\s+/).filter(Boolean);
  const lastName = parts[parts.length - 1] || name;
  if (format === 'last_name') return lastName;
  return `${jobTitleCode || ''} ${lastName}`.trim();
}
