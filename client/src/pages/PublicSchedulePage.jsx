import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Download,
  Mail,
  Phone,
  Search,
} from 'lucide-react';
import DateInputVN from '../components/DateInputVN.jsx';
import { api } from '../api.js';

const WEEKDAY_VN = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

function formatDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getMondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function getMonthBounds(date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return { from: formatDateKey(first), to: formatDateKey(last) };
}

function getWeekBounds(date, weekOffset = 0) {
  const mon = getMondayOf(date);
  mon.setDate(mon.getDate() + weekOffset * 7);
  const sun = new Date(mon);
  sun.setDate(sun.getDate() + 6);
  return { from: formatDateKey(mon), to: formatDateKey(sun) };
}

function formatShortDate(d) {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function buildDateList(fromKey, toKey) {
  if (!fromKey || !toKey) return [];
  const start = new Date(`${fromKey}T00:00:00`);
  const end = new Date(`${toKey}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [];

  const todayKey = formatDateKey(new Date());
  const arr = [];
  const cursor = new Date(start);
  let guard = 0;
  while (cursor <= end && guard < 62) {
    const key = formatDateKey(cursor);
    arr.push({
      date: new Date(cursor),
      key,
      label: formatShortDate(cursor),
      weekday: WEEKDAY_VN[cursor.getDay()],
      isWeekend: cursor.getDay() === 0 || cursor.getDay() === 6,
      isToday: key === todayKey,
    });
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }
  return arr;
}

function formatScheduleName(fullName, jobTitleCode, format = 'title_last_name') {
  const name = String(fullName || '').trim();
  if (format === 'full_name') return name;
  const parts = name.split(/\s+/).filter(Boolean);
  const lastName = parts[parts.length - 1] || name;
  if (format === 'last_name') return lastName;
  return `${jobTitleCode || ''} ${lastName}`.trim();
}

function getRootDeptName(slot) {
  return slot.grandparent_department_name || slot.parent_department_name || slot.department_name;
}

function getRootDeptId(slot) {
  return slot.grandparent_department_id || slot.parent_department_id || slot.department_id;
}

function getDeptDisplayName(slot) {
  if (slot.grandparent_department_id) {
    return slot.parent_department_name;
  }
  return slot.department_name;
}

function attachRowSpans(rows) {
  const result = rows.map((r) => ({
    ...r,
    rootSpan: 0,
    deptSpan: 0,
    timeSpan: 0,
    isGroupStart: false,
    isDeptStart: false,
    isDutyStart: false,
  }));
  let i = 0;
  while (i < result.length) {
    const root = getRootDeptName(result[i].slot);
    if (i > 0) result[i].isGroupStart = true;
    let j = i + 1;
    while (j < result.length && getRootDeptName(result[j].slot) === root) j += 1;
    result[i].rootSpan = j - i;

    let k = i;
    while (k < j) {
      const dept = getDeptDisplayName(result[k].slot);
      if (k > i) result[k].isDeptStart = true;
      let m = k + 1;
      while (m < j && getDeptDisplayName(result[m].slot) === dept) m += 1;
      result[k].deptSpan = m - k;

      let prevDuty = String(result[k].slot.duty_name || '').trim().toLowerCase();
      for (let dIdx = k + 1; dIdx < m; dIdx += 1) {
        const curDuty = String(result[dIdx].slot.duty_name || '').trim().toLowerCase();
        if (curDuty !== prevDuty) {
          result[dIdx].isDutyStart = true;
          prevDuty = curDuty;
        }
      }

      let t = k;
      while (t < m) {
        const timeKey = `${result[t].slot.start_time}-${result[t].slot.end_time}`;
        let u = t + 1;
        while (u < m && `${result[u].slot.start_time}-${result[u].slot.end_time}` === timeKey) u += 1;
        result[t].timeSpan = u - t;
        t = u;
      }
      k = m;
    }
    i = j;
  }
  return result;
}

const DEFAULT_COL_WIDTHS = {
  specialty: 120,
  department: 145,
  jobTitle: 96,
  duty: 155,
  time: 108,
  day: 110,
};

export default function PublicSchedulePage({ jobTitles, settings, notify }) {
  const [slots, setSlots] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);

  const initialMonth = useMemo(() => getMonthBounds(new Date()), []);
  const [fromDate, setFromDate] = useState(initialMonth.from);
  const [toDate, setToDate] = useState(initialMonth.to);
  const [filterRootDept, setFilterRootDept] = useState('');
  const [filterTitle, setFilterTitle] = useState('');
  const [searchEmp, setSearchEmp] = useState('');
  const [onlyMatchedRows, setOnlyMatchedRows] = useState(false);
  const [hoverCard, setHoverCard] = useState(null); // { assign, x, y }

  function showHoverCard(e, assign) {
    if (!assign || !assign.employee_id) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cardWidth = 260;
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - cardWidth / 2), window.innerWidth - cardWidth - 12);
    const placeAbove = rect.top > 140;
    setHoverCard({
      assign,
      left,
      top: placeAbove ? rect.top - 8 : rect.bottom + 8,
      placeAbove,
    });
  }

  const nameFormat = settings?.schedule_name_format || 'title_last_name';
  const dateList = useMemo(() => buildDateList(fromDate, toDate), [fromDate, toDate]);

  const loadData = useCallback(async () => {
    if (!dateList.length) return;
    const startKey = dateList[0].key;
    const endKey = dateList[dateList.length - 1].key;
    const [slotRows, assignRows] = await Promise.all([
      api.listScheduleSlots(),
      api.listAssignments(startKey, endKey),
    ]);
    setSlots(slotRows);
    setAssignments(assignRows);
    setLoading(false);
  }, [dateList]);

  useEffect(() => {
    loadData().catch((err) => {
      notify(err.message, 'error');
      setLoading(false);
    });
  }, [loadData, notify]);

  const rootDepartments = useMemo(() => {
    const map = new Map();
    slots.forEach((s) => {
      const rid = getRootDeptId(s);
      const rname = getRootDeptName(s);
      if (!map.has(rid)) map.set(rid, rname);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [slots]);

  const assignmentMap = useMemo(() => {
    const map = new Map();
    assignments.forEach((a) => {
      map.set(`${a.work_date}|${a.schedule_slot_id}|${a.slot_index}`, a);
    });
    return map;
  }, [assignments]);

  const matrixRows = useMemo(() => {
    const q = searchEmp.trim().toLowerCase();
    const activeSlots = slots.filter((s) => {
      if (!s.is_active) return false;
      if (filterRootDept && String(getRootDeptId(s)) !== filterRootDept) return false;
      if (filterTitle && String(s.job_title_id) !== filterTitle) return false;
      return true;
    });

    const rows = [];
    activeSlots.forEach((slot) => {
      const count = Math.max(1, Number(slot.headcount) || 1);
      for (let idx = 1; idx <= count; idx += 1) {
        if (onlyMatchedRows && q) {
          const hasMatch = dateList.some((d) => {
            const assign = assignmentMap.get(`${d.key}|${slot.id}|${idx}`);
            if (!assign) return false;
            if (slot.slot_kind === 'note') {
              return String(assign.note || '').toLowerCase().includes(q);
            }
            const display = formatScheduleName(assign.employee_name, assign.job_title_code, nameFormat);
            return `${assign.employee_name || ''} ${display} ${assign.employee_code || ''}`.toLowerCase().includes(q);
          });
          if (!hasMatch) continue;
        }
        rows.push({
          rowKey: `${slot.id}-${idx}`,
          slot,
          slotIndex: idx,
          isNight: slot.shift_type === 'on_call_night' || slot.shift_type === 'on_call_noon',
        });
      }
    });
    return attachRowSpans(rows);
  }, [slots, filterRootDept, filterTitle, onlyMatchedRows, searchEmp, dateList, assignmentMap, nameFormat]);

  const stats = useMemo(() => {
    const totalCells = matrixRows.length * dateList.length;
    let filled = 0;
    matrixRows.forEach(({ slot, slotIndex }) => {
      dateList.forEach((d) => {
        if (assignmentMap.has(`${d.key}|${slot.id}|${slotIndex}`)) filled += 1;
      });
    });
    return {
      positions: matrixRows.length,
      filled,
      empty: Math.max(0, totalCells - filled),
    };
  }, [matrixRows, dateList, assignmentMap]);

  function applyRange(bounds) {
    setFromDate(bounds.from);
    setToDate(bounds.to);
  }

  async function handleExportExcel() {
    if (!matrixRows.length || !dateList.length) {
      notify('Không có dữ liệu lịch để xuất.', 'error');
      return;
    }
    const XLSX = await import('xlsx');
    const rows = matrixRows.map(({ slot, slotIndex }) => {
      const obj = {
        'Chuyên khoa': getRootDeptName(slot),
        'Khoa / Phòng': getDeptDisplayName(slot),
        'Chức danh': slot.slot_kind === 'note' ? 'Họp' : slot.job_title_code,
        'Nhiệm vụ / Vị trí': slot.headcount > 1 ? `${slot.duty_name} #${slotIndex}` : slot.duty_name,
        'Thời gian': slot.start_time === slot.end_time
          ? `${slot.start_time}–${slot.end_time} (24h)`
          : `${slot.start_time}–${slot.end_time}`,
      };
      dateList.forEach((d) => {
        const assign = assignmentMap.get(`${d.key}|${slot.id}|${slotIndex}`);
        obj[`${d.label} (${d.weekday})`] =
          slot.slot_kind === 'note'
            ? assign?.note || ''
            : assign?.employee_name
            ? formatScheduleName(assign.employee_name, assign.job_title_code, nameFormat)
            : '';
      });
      return obj;
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 16 },
      { wch: 20 },
      { wch: 10 },
      { wch: 22 },
      { wch: 14 },
      ...dateList.map(() => ({ wch: 16 })),
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'LichLamViec');
    XLSX.writeFile(wb, `lich_lam_viec_${fromDate}_${toDate}.xlsx`);
    notify('Đã xuất file Excel lịch làm việc.');
  }

  const stickyLeft = {
    specialty: 0,
    department: DEFAULT_COL_WIDTHS.specialty,
    jobTitle: DEFAULT_COL_WIDTHS.specialty + DEFAULT_COL_WIDTHS.department,
    duty: DEFAULT_COL_WIDTHS.specialty + DEFAULT_COL_WIDTHS.department + DEFAULT_COL_WIDTHS.jobTitle,
    time:
      DEFAULT_COL_WIDTHS.specialty +
      DEFAULT_COL_WIDTHS.department +
      DEFAULT_COL_WIDTHS.jobTitle +
      DEFAULT_COL_WIDTHS.duty,
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Lịch làm việc</h1>
          <p className="page-desc">
            Lịch làm việc &amp; trực toàn viện công khai (chế độ chỉ xem dành cho tất cả người dùng).
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={handleExportExcel}>
          <Download size={15} />
          Xuất Excel
        </button>
      </div>

      {/* Summary bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          marginBottom: 14,
          flexWrap: 'wrap',
          fontSize: 13,
          color: 'var(--text-muted)',
        }}
      >
        <span className="badge badge-role-admin" style={{ fontSize: 12.5, padding: '4px 10px' }}>
          <CalendarRange size={13} />
          {stats.positions} dòng vị trí trực
        </span>
        <span className="badge badge-active" style={{ fontSize: 12.5, padding: '4px 10px' }}>
          Đã phân công: {stats.filled} lượt
        </span>
        <span className="badge badge-inactive" style={{ fontSize: 12.5, padding: '4px 10px' }}>
          Chưa phân: {stats.empty} ô
        </span>
      </div>

      <div className="panel">
        <div className="toolbar" style={{ justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-muted)' }}>
              <span>Từ ngày</span>
              <DateInputVN value={fromDate} max={toDate} onChange={setFromDate} />
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-muted)' }}>
              <span>Đến ngày</span>
              <DateInputVN value={toDate} min={fromDate} onChange={setToDate} />
            </label>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => applyRange(getWeekBounds(new Date(), -1))}
            >
              <ChevronLeft size={14} />
              Tuần trước
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => applyRange(getWeekBounds(new Date(), 0))}
            >
              Tuần hiện tại
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => applyRange(getWeekBounds(new Date(), 1))}
            >
              Tuần tiếp theo
              <ChevronRight size={14} />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <select
              className="select select-filter"
              style={{ minWidth: 155, padding: '5px 8px', fontSize: 12.5 }}
              value={filterRootDept}
              onChange={(e) => setFilterRootDept(e.target.value)}
            >
              <option value="">Tất cả chuyên khoa</option>
              {rootDepartments.map((rd) => (
                <option key={rd.id} value={rd.id}>
                  {rd.name}
                </option>
              ))}
            </select>
            <select
              className="select select-filter"
              style={{ minWidth: 140, padding: '5px 8px', fontSize: 12.5 }}
              value={filterTitle}
              onChange={(e) => setFilterTitle(e.target.value)}
            >
              <option value="">Tất cả chức danh</option>
              {jobTitles.map((jt) => (
                <option key={jt.id} value={jt.id}>
                  {jt.name}
                </option>
              ))}
            </select>
            <div className="search-wrap" style={{ minWidth: 190, maxWidth: 230 }}>
              <Search size={14} className="search-icon" />
              <input
                className="input with-icon"
                style={{ paddingTop: 5, paddingBottom: 5, fontSize: 12.5 }}
                value={searchEmp}
                onChange={(e) => setSearchEmp(e.target.value)}
                placeholder="Tìm tên nhân viên"
              />
            </div>
            <label className="checkbox-row" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              <input
                type="checkbox"
                checked={onlyMatchedRows}
                onChange={(e) => setOnlyMatchedRows(e.target.checked)}
              />
              Chỉ dòng khớp
            </label>
          </div>
        </div>

        <div className="matrix-wrap" style={{ maxHeight: 'calc(100vh - 265px)' }}>
          {loading ? (
            <div className="empty-state">Đang tải lịch làm việc...</div>
          ) : matrixRows.length === 0 ? (
            <div className="empty-state">Không có lịch làm việc phù hợp bộ lọc.</div>
          ) : (
            <table
              className="matrix-table"
              style={{
                width:
                  DEFAULT_COL_WIDTHS.specialty +
                  DEFAULT_COL_WIDTHS.department +
                  DEFAULT_COL_WIDTHS.jobTitle +
                  DEFAULT_COL_WIDTHS.duty +
                  DEFAULT_COL_WIDTHS.time +
                  dateList.length * DEFAULT_COL_WIDTHS.day,
              }}
            >
              <colgroup>
                <col style={{ width: DEFAULT_COL_WIDTHS.specialty }} />
                <col style={{ width: DEFAULT_COL_WIDTHS.department }} />
                <col style={{ width: DEFAULT_COL_WIDTHS.jobTitle }} />
                <col style={{ width: DEFAULT_COL_WIDTHS.duty }} />
                <col style={{ width: DEFAULT_COL_WIDTHS.time }} />
                {dateList.map((d) => (
                  <col key={`pub-col-${d.key}`} style={{ width: DEFAULT_COL_WIDTHS.day }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th rowSpan={2} className="matrix-sticky" style={{ left: stickyLeft.specialty }}>
                    Chuyên khoa
                  </th>
                  <th rowSpan={2} className="matrix-sticky" style={{ left: stickyLeft.department }}>
                    Khoa / Phòng
                  </th>
                  <th rowSpan={2} className="matrix-sticky" style={{ left: stickyLeft.jobTitle }}>
                    Chức danh
                  </th>
                  <th rowSpan={2} className="matrix-sticky" style={{ left: stickyLeft.duty }}>
                    Nhiệm vụ / Vị trí
                  </th>
                  <th
                    rowSpan={2}
                    className="matrix-sticky"
                    style={{ left: stickyLeft.time, borderRight: '2px solid var(--table-head-border)' }}
                  >
                    Thời gian
                  </th>
                  {dateList.map((d) => (
                    <th
                      key={d.key}
                      className={d.isToday ? 'today-col' : d.isWeekend ? 'weekend-col' : ''}
                    >
                      {d.label}
                    </th>
                  ))}
                </tr>
                <tr>
                  {dateList.map((d) => (
                    <th
                      key={`${d.key}-wd`}
                      className={d.isToday ? 'today-col' : d.isWeekend ? 'weekend-col' : ''}
                    >
                      {d.weekday}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrixRows.map(({ rowKey, slot, slotIndex, isNight, rootSpan, deptSpan, timeSpan, isGroupStart, isDeptStart, isDutyStart }) => (
                  <tr
                    key={rowKey}
                    className={[
                      isNight ? 'matrix-row-night' : 'matrix-row-day',
                      isGroupStart ? 'matrix-group-start' : '',
                      isDeptStart ? 'matrix-dept-start' : '',
                      isDutyStart ? 'matrix-duty-start' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    {rootSpan > 0 && (
                      <td
                        rowSpan={rootSpan}
                        className="matrix-sticky matrix-sticky-root"
                        style={{
                          left: stickyLeft.specialty,
                          verticalAlign: 'middle',
                          whiteSpace: 'normal',
                          lineHeight: 1.35,
                        }}
                        title={getRootDeptName(slot)}
                      >
                        {getRootDeptName(slot)}
                      </td>
                    )}
                    {deptSpan > 0 && (
                      <td
                        rowSpan={deptSpan}
                        className="matrix-sticky matrix-sticky-dept"
                        style={{
                          left: stickyLeft.department,
                          verticalAlign: 'middle',
                          whiteSpace: 'normal',
                          lineHeight: 1.35,
                        }}
                        title={getDeptDisplayName(slot)}
                      >
                        {getDeptDisplayName(slot)}
                      </td>
                    )}
                    <td className="matrix-sticky" style={{ left: stickyLeft.jobTitle, textAlign: 'center' }}>
                      {slot.slot_kind === 'note' ? (
                        <span className="badge-title" style={{ background: '#475569' }}>
                          Họp
                        </span>
                      ) : (
                        <span className="badge-title" style={{ background: slot.job_title_color || '#0F4C5C' }}>
                          {slot.job_title_code}
                        </span>
                      )}
                    </td>
                    <td className="matrix-sticky" style={{ left: stickyLeft.duty }} title={slot.duty_name}>
                      {slot.duty_name}
                      {slot.headcount > 1 && (
                        <span style={{ color: 'var(--text-muted)', fontSize: 11, marginLeft: 4 }}>
                          #{slotIndex}
                        </span>
                      )}
                    </td>
                    {timeSpan > 0 && (
                      <td
                        rowSpan={timeSpan}
                        className="matrix-sticky"
                        style={{
                          left: stickyLeft.time,
                          textAlign: 'center',
                          verticalAlign: 'middle',
                          fontVariantNumeric: 'tabular-nums',
                          borderRight: '2px solid var(--table-head-border)',
                        }}
                      >
                        {slot.start_time}–{slot.end_time}
                        {slot.start_time === slot.end_time && (
                          <div style={{ fontWeight: 700, fontSize: 11.5, color: 'var(--text)' }}>
                            (24h)
                          </div>
                        )}
                      </td>
                    )}

                    {dateList.map((d, dIdx) => {
                      const cellKey = `${d.key}|${slot.id}|${slotIndex}`;
                      const assign = assignmentMap.get(cellKey);
                      const isNoteSlot = slot.slot_kind === 'note';
                      const displayText = isNoteSlot
                        ? assign?.note || ''
                        : assign?.employee_name
                        ? formatScheduleName(assign.employee_name, assign.job_title_code, nameFormat)
                        : '';
                      const isMatch =
                        searchEmp.trim() &&
                        assign &&
                        (isNoteSlot
                          ? String(assign.note || '').toLowerCase()
                          : `${assign.employee_name || ''} ${displayText} ${assign.employee_code || ''}`.toLowerCase()
                        ).includes(searchEmp.trim().toLowerCase());

                      return (
                        <td
                          key={cellKey}
                          className={!isNight && dIdx % 2 === 1 ? 'day-alt' : ''}
                          style={{
                            textAlign: isNoteSlot && displayText ? 'left' : 'center',
                            whiteSpace: isNoteSlot && displayText ? 'normal' : undefined,
                            lineHeight: isNoteSlot && displayText ? 1.25 : undefined,
                            fontSize: isNoteSlot && displayText ? 11.5 : undefined,
                            padding: isNoteSlot && displayText ? '4px 6px' : undefined,
                            fontWeight: isMatch ? 700 : displayText ? 500 : 400,
                            background: isMatch ? '#fef08a' : undefined,
                            color: isMatch ? '#713f12' : displayText ? 'var(--text)' : '#cbd5e1',
                            cursor: assign ? 'default' : undefined,
                          }}
                          title={isNoteSlot && displayText ? displayText : undefined}
                          onMouseEnter={!isNoteSlot && assign?.employee_id ? (e) => showHoverCard(e, assign) : undefined}
                          onMouseLeave={!isNoteSlot && assign?.employee_id ? () => setHoverCard(null) : undefined}
                        >
                          {displayText || '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {hoverCard && (
        <div
          className="emp-hover-card"
          style={{
            left: hoverCard.left,
            top: hoverCard.top,
            transform: hoverCard.placeAbove ? 'translateY(-100%)' : 'none',
          }}
        >
          <div className="emp-hover-head">
            <div className="emp-hover-name">{hoverCard.assign.employee_name}</div>
            <span
              className="badge-title"
              style={{ background: hoverCard.assign.job_title_color || '#0F4C5C' }}
            >
              {hoverCard.assign.job_title_code}
            </span>
          </div>
          {hoverCard.assign.employee_department_name && (
            <div className="emp-hover-row">
              <Building2 size={13} />
              <span>{hoverCard.assign.employee_department_name}</span>
            </div>
          )}
          <div className="emp-hover-row">
            <Phone size={13} />
            <span className={hoverCard.assign.employee_phone ? 'emp-hover-phone' : ''}>
              {hoverCard.assign.employee_phone || 'Chưa cập nhật SĐT'}
            </span>
          </div>
          {hoverCard.assign.employee_email && (
            <div className="emp-hover-row">
              <Mail size={13} />
              <span>{hoverCard.assign.employee_email}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
