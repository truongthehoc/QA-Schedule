import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Phone } from 'lucide-react';
import Pagination from '../components/Pagination.jsx';
import { api } from '../api.js';

function formatDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateVN(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function formatScheduleName(fullName, jobTitleCode, format = 'title_last_name') {
  const name = String(fullName || '').trim();
  if (format === 'full_name') return name;
  const parts = name.split(/\s+/).filter(Boolean);
  const lastName = parts[parts.length - 1] || name;
  if (format === 'last_name') return lastName;
  return `${jobTitleCode || ''} ${lastName}`.trim();
}

const SHIFT_TYPE_META = {
  normal: { label: 'Hành chính', color: '#d97706', bg: '#fef3c7' },
  on_call_night: { label: 'Trực đêm', color: '#be123c', bg: '#fde2e7' },
  on_call_noon: { label: 'Trực trưa', color: '#9d174d', bg: '#fce7f3' },
  overtime: { label: 'Tăng cường', color: '#6d28d9', bg: '#ede9fe' },
};

export default function OverviewPage({ settings, onNavigate }) {
  const [slots, setSlots] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [workPage, setWorkPage] = useState(1);
  const [workPageSize, setWorkPageSize] = useState(5);
  const [dutyPage, setDutyPage] = useState(1);
  const [dutyPageSize, setDutyPageSize] = useState(5);

  const now = useMemo(() => new Date(), []);
  const todayKey = formatDateKey(now);
  const monthStart = formatDateKey(new Date(now.getFullYear(), now.getMonth(), 1));
  const monthEnd = formatDateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthLabel = `Tháng ${now.getMonth() + 1}/${now.getFullYear()}`;
  const nameFormat = settings?.schedule_name_format || 'title_last_name';

  useEffect(() => {
    let active = true;
    Promise.all([
      api.listScheduleSlots().catch(() => []),
      api.listAssignments(monthStart, monthEnd).catch(() => []),
    ])
      .then(([slotRows, assignRows]) => {
        if (!active) return;
        setSlots(slotRows || []);
        setAssignments(assignRows || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [monthStart, monthEnd]);

  const todayAssignments = useMemo(() => {
    const slotMap = new Map(slots.map((s) => [s.id, s]));
    return assignments
      .filter((a) => a.work_date === todayKey)
      .map((a) => {
        const slot = slotMap.get(a.schedule_slot_id);
        return {
          ...a,
          duty_name: slot?.duty_name || '—',
          start_time: slot?.start_time || '',
          end_time: slot?.end_time || '',
          shift_type: slot?.shift_type || 'normal',
          department_name: slot?.parent_department_name || slot?.department_name || '',
        };
      })
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [assignments, slots, todayKey]);

  const todayOnCallAssignments = useMemo(
    () =>
      todayAssignments.filter(
        (a) => a.shift_type === 'on_call_night' || a.shift_type === 'on_call_noon'
      ),
    [todayAssignments]
  );

  const safeWorkPage = Math.min(workPage, Math.max(1, Math.ceil(todayAssignments.length / workPageSize)));
  const pagedWork = useMemo(
    () => todayAssignments.slice((safeWorkPage - 1) * workPageSize, safeWorkPage * workPageSize),
    [todayAssignments, safeWorkPage, workPageSize]
  );

  const safeDutyPage = Math.min(dutyPage, Math.max(1, Math.ceil(todayOnCallAssignments.length / dutyPageSize)));
  const pagedDuty = useMemo(
    () => todayOnCallAssignments.slice((safeDutyPage - 1) * dutyPageSize, safeDutyPage * dutyPageSize),
    [todayOnCallAssignments, safeDutyPage, dutyPageSize]
  );

  const coverageList = useMemo(() => {
    const activeSlots = slots.filter((s) => s.is_active);
    const bySpecialty = new Map();

    activeSlots.forEach((s) => {
      const rootName = s.grandparent_department_name || s.parent_department_name || s.department_name;
      if (!bySpecialty.has(rootName)) {
        bySpecialty.set(rootName, { name: rootName, slotIds: new Set(), positions: 0, filled: 0 });
      }
      const bucket = bySpecialty.get(rootName);
      bucket.slotIds.add(s.id);
      bucket.positions += Math.max(1, Number(s.headcount) || 1);
    });

    assignments.forEach((a) => {
      bySpecialty.forEach((bucket) => {
        if (bucket.slotIds.has(a.schedule_slot_id)) {
          bucket.filled += 1;
        }
      });
    });

    return Array.from(bySpecialty.values())
      .map((b) => {
        const capacity = b.positions * daysInMonth;
        return {
          name: b.name,
          positions: b.positions,
          filled: b.filled,
          capacity,
          pct: capacity ? Math.min(100, Math.round((b.filled / capacity) * 100)) : 0,
        };
      })
      .sort((a, b) => b.pct - a.pct || b.filled - a.filled);
  }, [slots, assignments, daysInMonth]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Tổng quan</h1>
          <p className="page-desc">
            Theo dõi nhanh lịch làm việc, danh sách trực hôm nay và tiến độ xếp lịch {monthLabel}.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => onNavigate('public-schedule')}>
          Xem lịch làm việc
          <ArrowRight size={15} />
        </button>
      </div>

      {/* Row 1: Today's Work Schedule | Today's On-call Duty List */}
      <div className="overview-grid" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 16 }}>
        <div className="panel">
          <div className="panel-header" style={{ background: '#e6f2f4', borderBottomColor: '#b9d4db' }}>
            <h2 className="panel-title" style={{ color: 'var(--primary-hover)' }}>
              Lịch làm việc hôm nay ({formatDateVN(now)})
            </h2>
            <span className="badge badge-active">{todayAssignments.length} lượt</span>
          </div>
          {loading ? (
            <div className="empty-state" style={{ padding: '26px 16px' }}>Đang tải dữ liệu...</div>
          ) : todayAssignments.length === 0 ? (
            <div className="empty-state" style={{ padding: '26px 16px' }}>
              Hôm nay chưa có lịch làm việc nào.
            </div>
          ) : (
            <>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 48, textAlign: 'center' }}>STT</th>
                      <th>Nhân viên</th>
                      <th>Vị trí / Khoa</th>
                      <th>Loại ca</th>
                      <th>Khung giờ</th>
                      <th>Liên hệ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedWork.map((a, idx) => {
                      const typeMeta = SHIFT_TYPE_META[a.shift_type] || SHIFT_TYPE_META.normal;
                      return (
                        <tr key={a.id}>
                          <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                            {(safeWorkPage - 1) * workPageSize + idx + 1}
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                              <span className="badge-title" style={{ background: a.job_title_color || '#0F4C5C' }}>
                                {a.job_title_code}
                              </span>
                              <span style={{ fontWeight: 600 }}>
                                {formatScheduleName(a.employee_name, a.job_title_code, nameFormat)}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 500 }}>{a.duty_name}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{a.department_name}</div>
                          </td>
                          <td>
                            <span className="badge" style={{ background: typeMeta.bg, color: typeMeta.color }}>
                              {typeMeta.label}
                            </span>
                          </td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                            {a.start_time}–{a.end_time}
                          </td>
                          <td style={{ color: 'var(--primary)', fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                            {a.employee_phone ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Phone size={12} />
                                {a.employee_phone}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                totalItems={todayAssignments.length}
                page={safeWorkPage}
                pageSize={workPageSize}
                pageSizes={[5, 10, 20]}
                onPageChange={setWorkPage}
                onPageSizeChange={setWorkPageSize}
              />
            </>
          )}
        </div>

        <div className="panel">
          <div className="panel-header" style={{ background: '#fdf2f4' }}>
            <h2 className="panel-title" style={{ color: '#9f1239' }}>
              Danh sách trực hôm nay ({formatDateVN(now)})
            </h2>
            <span className="badge" style={{ background: '#fde2e7', color: '#9f1239', fontWeight: 700 }}>
              {todayOnCallAssignments.length} lượt trực
            </span>
          </div>
          {loading ? (
            <div className="empty-state" style={{ padding: '26px 16px' }}>Đang tải dữ liệu...</div>
          ) : todayOnCallAssignments.length === 0 ? (
            <div className="empty-state" style={{ padding: '26px 16px' }}>
              Hôm nay chưa có phân công ca trực (Trực đêm / Trực trưa).
            </div>
          ) : (
            <>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 48, textAlign: 'center' }}>STT</th>
                      <th>Nhân viên</th>
                      <th>Vị trí / Khoa</th>
                      <th>Loại trực</th>
                      <th>Khung giờ</th>
                      <th>Liên hệ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedDuty.map((a, idx) => {
                      const typeMeta = SHIFT_TYPE_META[a.shift_type] || SHIFT_TYPE_META.on_call_night;
                      return (
                        <tr key={`oncall-${a.id}`}>
                          <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                            {(safeDutyPage - 1) * dutyPageSize + idx + 1}
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                              <span className="badge-title" style={{ background: a.job_title_color || '#0F4C5C' }}>
                                {a.job_title_code}
                              </span>
                              <span style={{ fontWeight: 600 }}>
                                {formatScheduleName(a.employee_name, a.job_title_code, nameFormat)}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 500 }}>{a.duty_name}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{a.department_name}</div>
                          </td>
                          <td>
                            <span className="badge" style={{ background: typeMeta.bg, color: typeMeta.color }}>
                              {typeMeta.label}
                            </span>
                          </td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                            {a.start_time}–{a.end_time}
                          </td>
                          <td style={{ color: 'var(--primary)', fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                            {a.employee_phone ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Phone size={12} />
                                {a.employee_phone}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                totalItems={todayOnCallAssignments.length}
                page={safeDutyPage}
                pageSize={dutyPageSize}
                pageSizes={[5, 10, 20]}
                onPageChange={setDutyPage}
                onPageSizeChange={setDutyPageSize}
              />
            </>
          )}
        </div>
      </div>

      {/* Row 2: Monthly Scheduling Progress by Specialty */}
      <div className="panel">
        <div className="panel-header" style={{ background: '#e2eff2', borderBottomColor: '#a8cad2' }}>
          <h2 className="panel-title" style={{ color: 'var(--primary-hover)' }}>
            Tiến độ xếp lịch theo chuyên khoa trong {monthLabel}
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigate('schedule')}
            style={{
              background: '#15803d',
              borderColor: '#15803d',
              color: '#fff',
              fontWeight: 600,
            }}
          >
            Xếp lịch làm
          </button>
        </div>
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {loading ? (
            <div className="empty-state" style={{ padding: '20px 0' }}>Đang tổng hợp dữ liệu...</div>
          ) : coverageList.length === 0 ? (
            <div className="empty-state" style={{ padding: '20px 0' }}>
              Chưa có định biên vị trí để tính tiến độ xếp lịch.
            </div>
          ) : (
            coverageList.map((item) => (
              <div key={item.name}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                    {item.name}
                    <span style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: 12, marginLeft: 8 }}>
                      {item.positions} vị trí/ngày
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    <strong style={{ color: 'var(--text)' }}>{item.filled}</strong> / {item.capacity} lượt ({item.pct}%)
                  </div>
                </div>
                <div style={{ height: 9, background: '#edf2f4', borderRadius: 99, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${item.pct}%`,
                      height: '100%',
                      background: item.pct >= 80 ? '#0f766e' : item.pct >= 40 ? '#0f4c5c' : '#38bdf8',
                      borderRadius: 99,
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
