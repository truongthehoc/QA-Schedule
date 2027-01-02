import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  ListChecks,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserMinus,
} from 'lucide-react';
import Modal from '../components/Modal.jsx';
import Pagination from '../components/Pagination.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';
import SchedulePdfExportModal from '../components/SchedulePdfExportModal.jsx';
import { formatScheduleName, isCollaboratingDoctor } from '../utils/format.js';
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

function formatShortDate(d) {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatDateVN(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

function isSlotTitleMatch(emp, slot) {
  if (emp.job_title_id === slot.job_title_id) return true;
  // Collaborating doctors ("Bác sĩ hợp tác") can also be assigned to doctor (BS) slots
  if (
    String(slot.job_title_code || '').trim().toUpperCase() === 'BS' &&
    isCollaboratingDoctor(emp.job_title_name, emp.job_title_code)
  ) {
    return true;
  }
  return false;
}

function toIntervals(startTime, endTime, isOvernight) {
  const toMin = (s) => {
    const m = String(s || '').match(/^(\d{1,2}):(\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  };
  const s = toMin(startTime);
  const e = toMin(endTime);
  if (isOvernight || e <= s) {
    return [
      [s, 1440],
      [0, e],
    ];
  }
  return [[s, e]];
}

function shiftsOverlap(slotA, slotB) {
  const intA = toIntervals(slotA.start_time, slotA.end_time, slotA.is_overnight);
  const intB = toIntervals(slotB.start_time, slotB.end_time, slotB.is_overnight);
  for (const [a1, a2] of intA) {
    for (const [b1, b2] of intB) {
      if (a1 < b2 && b1 < a2) return true;
    }
  }
  return false;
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

const DEFAULT_COL_WIDTHS = {
  specialty: 120,
  department: 145,
  jobTitle: 96,
  duty: 155,
  time: 108,
  day: 110,
};

const COL_WIDTHS_STORAGE_KEY = 'qa_schedule_col_widths_v1';

function loadColWidths() {
  try {
    const raw = localStorage.getItem(COL_WIDTHS_STORAGE_KEY);
    if (raw) return { ...DEFAULT_COL_WIDTHS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return { ...DEFAULT_COL_WIDTHS };
}

function getDescendantDepartments(rootId, departments) {
  if (!rootId) return [];
  const childrenByParent = new Map();
  departments.forEach((d) => {
    if (!d.parent_id) return;
    if (!childrenByParent.has(d.parent_id)) childrenByParent.set(d.parent_id, []);
    childrenByParent.get(d.parent_id).push(d);
  });
  childrenByParent.forEach((list) =>
    list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name, 'vi'))
  );

  const result = [];
  const visited = new Set();
  function walk(parentId, depth) {
    const list = childrenByParent.get(Number(parentId)) || [];
    list.forEach((node) => {
      if (visited.has(node.id)) return;
      visited.add(node.id);
      result.push({ ...node, depth });
      walk(node.id, depth + 1);
    });
  }
  walk(rootId, 0);
  return result;
}

const emptySlotForm = {
  department_id: '',
  job_title_id: '',
  shift_id: '',
  duty_name: '',
  slot_kind: 'staff',
  skip_conflict_check: 0,
  headcount: 1,
  sort_order: 0,
  is_active: 1,
};

const LEADERSHIP_DEPT_CODES = new Set(['LANH_DAO', 'LICH_HOP']);

function getDeptChain(deptId, deptById) {
  const chain = [];
  let current = deptById.get(Number(deptId));
  const visited = new Set();
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.push(current);
    current = current.parent_id ? deptById.get(Number(current.parent_id)) : null;
  }
  return chain;
}

export default function SchedulePage({
  user,
  permissions = [],
  leadershipDeptIds = [],
  departments,
  jobTitles,
  employees,
  shifts,
  settings,
  notify,
  onNotifyEvent,
  askConfirm,
}) {
  const [tab, setTab] = useState('grid'); // 'grid' | 'slots'
  const [slots, setSlots] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);

  // Matrix controls (default to current month)
  const initialMonth = useMemo(() => getMonthBounds(new Date()), []);
  const [fromDate, setFromDate] = useState(initialMonth.from);
  const [toDate, setToDate] = useState(initialMonth.to);
  const [filterRootDept, setFilterRootDept] = useState('');
  const [highlightQuery, setHighlightQuery] = useState('');
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [colWidths, setColWidths] = useState(() => loadColWidths());
  const [resizingKey, setResizingKey] = useState(null);

  const startResize = useCallback((colKey, minWidth, e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = colWidths[colKey] ?? DEFAULT_COL_WIDTHS[colKey];
    setResizingKey(colKey);

    function onMove(moveEvent) {
      const nextW = Math.max(minWidth, Math.round(startW + (moveEvent.clientX - startX)));
      setColWidths((prev) => {
        const updated = { ...prev, [colKey]: nextW };
        try {
          localStorage.setItem(COL_WIDTHS_STORAGE_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
    }

    function onUp() {
      setResizingKey(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    }

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [colWidths]);

  const stickyLeft = useMemo(() => {
    const specialty = 0;
    const department = specialty + colWidths.specialty;
    const jobTitle = department + colWidths.department;
    const duty = jobTitle + colWidths.jobTitle;
    const time = duty + colWidths.duty;
    return { specialty, department, jobTitle, duty, time };
  }, [colWidths]);

  // Picker drawer state
  const [activeCell, setActiveCell] = useState(null); // { dateKey, slot, slotIndex }
  const [pickerSearch, setPickerSearch] = useState('');
  const [noteText, setNoteText] = useState('');
  const [includeOtherDepts, setIncludeOtherDepts] = useState(false);
  const [savingCell, setSavingCell] = useState(false);
  const [hoverCard, setHoverCard] = useState(null);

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

  // Slots CRUD state
  const [slotPage, setSlotPage] = useState(1);
  const [slotPageSize, setSlotPageSize] = useState(10);
  const [slotSearch, setSlotSearch] = useState('');
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState(null);
  const [slotForm, setSlotForm] = useState(emptySlotForm);
  const [slotError, setSlotError] = useState('');
  const [slotSaving, setSlotSaving] = useState(false);

  const nameFormat = settings?.schedule_name_format || 'title_last_name';
  const todayKey = formatDateKey(new Date());

  const dateList = useMemo(() => buildDateList(fromDate, toDate), [fromDate, toDate]);

  const loadSlotsAndAssignments = useCallback(async () => {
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
    loadSlotsAndAssignments().catch((err) => {
      notify(err.message, 'error');
      setLoading(false);
    });
  }, [loadSlotsAndAssignments, notify]);

  const deptById = useMemo(() => new Map(departments.map((d) => [Number(d.id), d])), [departments]);

  const permissionScope = useMemo(() => {
    const isAdmin = user?.role === 'admin';
    if (isAdmin) {
      return { isAdmin: true, canManageLeadership: true, userDeptId: null, allowedDeptIds: null };
    }
    const userDeptId = user?.department_id ? Number(user.department_id) : null;
    const allowedDeptIds = new Set();
    if (userDeptId) {
      allowedDeptIds.add(userDeptId);
      getDescendantDepartments(userDeptId, departments).forEach((d) => allowedDeptIds.add(Number(d.id)));
    }
    const userChain = userDeptId ? getDeptChain(userDeptId, deptById) : [];
    const leadershipDeptSet = new Set((leadershipDeptIds || []).map((id) => Number(id)));
    const hasRolePerm = Array.isArray(permissions) && permissions.includes('schedule.manage_leadership');
    const hasDeptGrant = userChain.some((d) => leadershipDeptSet.has(Number(d.id)));
    return {
      isAdmin: false,
      canManageLeadership: hasRolePerm || hasDeptGrant,
      userDeptId,
      allowedDeptIds,
    };
  }, [user, permissions, leadershipDeptIds, departments, deptById]);

  const getDeptEditBlockReason = useCallback(
    (deptId) => {
      if (permissionScope.isAdmin) return null;
      const chain = getDeptChain(deptId, deptById);
      const isLeadershipDept = chain.some((d) =>
        LEADERSHIP_DEPT_CODES.has(String(d.code || '').toUpperCase())
      );
      if (isLeadershipDept) {
        return permissionScope.canManageLeadership
          ? null
          : 'Bạn chưa được cấp quyền xếp lịch Ban lãnh đạo & Lịch họp (cấu hình trong mục Phân quyền).';
      }
      if (!permissionScope.userDeptId) {
        return 'Tài khoản chưa được gắn khoa/phòng trực thuộc nên không thể xếp ca.';
      }
      if (!permissionScope.allowedDeptIds.has(Number(deptId))) {
        return 'Bạn chỉ được phép xếp ca cho khoa/phòng mà bạn trực thuộc.';
      }
      return null;
    },
    [permissionScope, deptById]
  );

  const canEditDept = useCallback((deptId) => !getDeptEditBlockReason(deptId), [getDeptEditBlockReason]);

  const visibleSlots = useMemo(
    () => slots.filter((s) => canEditDept(s.department_id)),
    [slots, canEditDept]
  );

  const rootDepartments = useMemo(() => {
    const map = new Map();
    visibleSlots.forEach((s) => {
      const rid = getRootDeptId(s);
      const rname = getRootDeptName(s);
      if (!map.has(rid)) map.set(rid, rname);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [visibleSlots]);

  const slotById = useMemo(() => new Map(slots.map((s) => [s.id, s])), [slots]);

  // Assignment lookup: `${dateKey}|${slotId}|${slotIndex}` -> assignment
  const assignmentMap = useMemo(() => {
    const map = new Map();
    assignments.forEach((a) => {
      map.set(`${a.work_date}|${a.schedule_slot_id}|${a.slot_index}`, a);
    });
    return map;
  }, [assignments]);

  // Conflict detection per cell
  const conflictSet = useMemo(() => {
    const conflicts = new Set();
    const byDateAndEmp = new Map();
    assignments.forEach((a) => {
      if (!a.employee_id) return;
      const slot = slotById.get(a.schedule_slot_id);
      if (!slot || slot.slot_kind === 'note' || slot.skip_conflict_check) return;
      const key = `${a.work_date}|${a.employee_id}`;
      if (!byDateAndEmp.has(key)) byDateAndEmp.set(key, []);
      byDateAndEmp.get(key).push(a);
    });
    byDateAndEmp.forEach((list) => {
      if (list.length < 2) return;
      for (let i = 0; i < list.length; i += 1) {
        const sA = slotById.get(list[i].schedule_slot_id);
        if (!sA) continue;
        for (let j = i + 1; j < list.length; j += 1) {
          const sB = slotById.get(list[j].schedule_slot_id);
          if (!sB) continue;
          if (shiftsOverlap(sA, sB)) {
            conflicts.add(`${list[i].work_date}|${list[i].schedule_slot_id}|${list[i].slot_index}`);
            conflicts.add(`${list[j].work_date}|${list[j].schedule_slot_id}|${list[j].slot_index}`);
          }
        }
      }
    });
    return conflicts;
  }, [assignments, slotById]);

  // Expand active authorized slots by headcount into matrix rows
  const matrixRows = useMemo(() => {
    const activeSlots = visibleSlots.filter((s) => {
      if (!s.is_active) return false;
      if (filterRootDept && String(getRootDeptId(s)) !== filterRootDept) return false;
      return true;
    });
    const rows = [];
    activeSlots.forEach((slot) => {
      const count = Math.max(1, Number(slot.headcount) || 1);
      for (let idx = 1; idx <= count; idx += 1) {
        rows.push({
          rowKey: `${slot.id}-${idx}`,
          slot,
          slotIndex: idx,
          isNight: slot.shift_type === 'on_call_night' || slot.shift_type === 'on_call_noon',
        });
      }
    });
    return attachRowSpans(rows);
  }, [visibleSlots, filterRootDept]);

  // Eligible employees for the currently clicked cell (STRICTLY matching job_title_id!)
  const pickerEmployees = useMemo(() => {
    if (!activeCell) return [];
    const { slot, dateKey, slotIndex } = activeCell;
    const sameDeptIds = new Set([
      slot.department_id,
      slot.parent_department_id,
      slot.grandparent_department_id,
    ].filter(Boolean));

    const q = pickerSearch.trim().toLowerCase();

    return employees
      .filter((e) => {
        if (!e.is_active) return false;
        // Job title filter (allows Bác sĩ hợp tác in BS slots)
        if (!isSlotTitleMatch(e, slot)) return false;
        if (!includeOtherDepts && !sameDeptIds.has(e.primary_department_id)) {
          return false;
        }
        if (q) {
          return [e.code, e.full_name, e.department_name].some((v) =>
            (v || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .map((e) => {
        const isLocalDept = sameDeptIds.has(e.primary_department_id);
        // Check overlap conflict with other assignments on the same date
        const conflictingAssign = slot.skip_conflict_check
          ? null
          : assignments.find((a) => {
              if (a.work_date !== dateKey || a.employee_id !== e.id) return false;
              if (a.schedule_slot_id === slot.id && a.slot_index === slotIndex) return false;
              const otherSlot = slotById.get(a.schedule_slot_id);
              if (!otherSlot || otherSlot.slot_kind === 'note' || otherSlot.skip_conflict_check) return false;
              return shiftsOverlap(slot, otherSlot);
            });
        const conflictSlot = conflictingAssign ? slotById.get(conflictingAssign.schedule_slot_id) : null;
        return {
          ...e,
          isLocalDept,
          conflictLabel: conflictSlot
            ? `Trùng giờ: ${conflictSlot.duty_name} (${conflictSlot.start_time}–${conflictSlot.end_time})`
            : null,
        };
      })
      .sort((a, b) => Number(b.isLocalDept) - Number(a.isLocalDept) || a.full_name.localeCompare(b.full_name, 'vi'));
  }, [activeCell, employees, includeOtherDepts, pickerSearch, assignments, slotById]);

  function openCell(dateKey, slot, slotIndex) {
    const blockReason = getDeptEditBlockReason(slot.department_id);
    if (blockReason) {
      notify(blockReason, 'error');
      return;
    }
    setActiveCell({ dateKey, slot, slotIndex });
    setPickerSearch('');
    const existing = assignmentMap.get(`${dateKey}|${slot.id}|${slotIndex}`);
    if (slot.slot_kind === 'note') {
      setNoteText(existing?.note || '');
      return;
    }
    // Automatically show other departments if no employee exists in the same department for this job title
    const hasLocal = employees.some(
      (e) =>
        e.is_active &&
        isSlotTitleMatch(e, slot) &&
        [slot.department_id, slot.parent_department_id, slot.grandparent_department_id].includes(
          e.primary_department_id
        )
    );
    setIncludeOtherDepts(!hasLocal);
  }

  async function saveNoteCell(nextNote) {
    if (!activeCell) return;
    setSavingCell(true);
    try {
      const trimmed = String(nextNote ?? '').trim();
      await api.saveAssignment({
        work_date: activeCell.dateKey,
        schedule_slot_id: activeCell.slot.id,
        slot_index: activeCell.slotIndex,
        employee_id: null,
        note: trimmed || null,
      });
      setActiveCell(null);
      await loadSlotsAndAssignments();
      notify(trimmed ? 'Đã lưu nội dung lịch họp.' : 'Đã xóa nội dung ô lịch.');
      onNotifyEvent?.(
        trimmed ? 'Cập nhật lịch họp' : 'Xóa nội dung lịch họp',
        `${activeCell.slot.duty_name} (${formatDateVN(activeCell.dateKey)})${trimmed ? `: ${trimmed}` : ''}`
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingCell(false);
    }
  }

  async function assignEmployee(employeeId) {
    if (!activeCell) return;
    setSavingCell(true);
    try {
      await api.saveAssignment({
        work_date: activeCell.dateKey,
        schedule_slot_id: activeCell.slot.id,
        slot_index: activeCell.slotIndex,
        employee_id: employeeId,
      });
      setActiveCell(null);
      await loadSlotsAndAssignments();
      if (employeeId) {
        const emp = employees.find((e) => e.id === employeeId);
        const empLabel = emp ? emp.full_name : 'nhân viên';
        notify('Đã cập nhật phân ca.');
        onNotifyEvent?.(
          'Cập nhật lịch làm việc',
          `${empLabel} → ${activeCell.slot.duty_name} (${formatDateVN(activeCell.dateKey)}, ${activeCell.slot.start_time}–${activeCell.slot.end_time})`
        );
      } else {
        notify('Đã bỏ phân công ô lịch.');
        onNotifyEvent?.(
          'Bỏ phân công lịch trực',
          `${activeCell.slot.duty_name} (${formatDateVN(activeCell.dateKey)}, ${activeCell.slot.start_time}–${activeCell.slot.end_time})`
        );
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingCell(false);
    }
  }

  function applyRange(bounds) {
    setFromDate(bounds.from);
    setToDate(bounds.to);
  }

  async function handleCopyPrevWeek() {
    const base = new Date(`${fromDate}T00:00:00`);
    const targetMon = getMondayOf(base);
    const prevMon = new Date(targetMon);
    prevMon.setDate(prevMon.getDate() - 7);
    const fromKey = formatDateKey(prevMon);
    const toKey = formatDateKey(targetMon);
    try {
      const res = await api.copyScheduleWeek(fromKey, toKey);
      if (res.copied > 0) {
        notify(`Đã sao chép ${res.copied} lượt phân ca từ tuần trước.`);
        onNotifyEvent?.(
          'Sao chép lịch tuần trước',
          `Đã sao chép ${res.copied} lượt phân ca sang tuần bắt đầu ${formatDateVN(toKey)}.`
        );
        await loadSlotsAndAssignments();
      } else {
        notify('Tuần trước chưa có dữ liệu phân ca để sao chép.', 'error');
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  // Slots CRUD handlers
  const [dutyMenuOpen, setDutyMenuOpen] = useState(false);

  const departmentOptions = useMemo(
    () =>
      departments
        .filter((d) => canEditDept(d.id))
        .map((d) => ({
          value: String(d.id),
          label: d.name,
          subLabel: d.parent_name ? `${d.code} · Thuộc ${d.parent_name}` : d.code,
          searchText: `${d.code} ${d.name} ${d.parent_name || ''}`,
        })),
    [departments, canEditDept]
  );

  const shiftOptions = useMemo(
    () =>
      shifts.map((sh) => ({
        value: String(sh.id),
        label: `${sh.name} (${sh.start_time}–${sh.end_time})`,
        subLabel: `${sh.code} · ${sh.department_name || 'Dùng chung toàn viện'}`,
        searchText: `${sh.code} ${sh.name} ${sh.start_time} ${sh.end_time} ${sh.department_name || ''}`,
      })),
    [shifts]
  );

  const childDepartmentOptions = useMemo(
    () => getDescendantDepartments(slotForm.department_id, departments),
    [slotForm.department_id, departments]
  );

  const filteredDutyOptions = useMemo(() => {
    const q = slotForm.duty_name.trim().toLowerCase();
    if (!q) return childDepartmentOptions;
    return childDepartmentOptions.filter((d) =>
      `${d.name} ${d.code}`.toLowerCase().includes(q)
    );
  }, [childDepartmentOptions, slotForm.duty_name]);

  const filteredSlots = useMemo(() => {
    const q = slotSearch.trim().toLowerCase();
    if (!q) return visibleSlots;
    return visibleSlots.filter((s) =>
      [s.department_name, s.parent_department_name, s.job_title_name, s.job_title_code, s.duty_name, s.shift_name].some(
        (v) => (v || '').toLowerCase().includes(q)
      )
    );
  }, [visibleSlots, slotSearch]);

  const slotTotalPages = Math.max(1, Math.ceil(filteredSlots.length / slotPageSize));
  const safeSlotPage = Math.min(slotPage, slotTotalPages);
  const pagedSlots = useMemo(
    () => filteredSlots.slice((safeSlotPage - 1) * slotPageSize, safeSlotPage * slotPageSize),
    [filteredSlots, safeSlotPage, slotPageSize]
  );

  function openCreateSlot() {
    if (!departmentOptions.length) {
      notify('Tài khoản của bạn chưa có khoa/phòng được phép cấu hình định biên.', 'error');
      return;
    }
    setEditingSlot(null);
    setSlotForm({
      ...emptySlotForm,
      department_id: departmentOptions[0]?.value || '',
      job_title_id: jobTitles[0]?.id ? String(jobTitles[0].id) : '',
      shift_id: shifts[0]?.id ? String(shifts[0].id) : '',
      sort_order: slots.length + 1,
    });
    setSlotError('');
    setSlotModalOpen(true);
  }

  function openEditSlot(slot) {
    const blockReason = getDeptEditBlockReason(slot.department_id);
    if (blockReason) {
      notify(blockReason, 'error');
      return;
    }
    setEditingSlot(slot);
    setSlotForm({
      department_id: String(slot.department_id),
      job_title_id: slot.job_title_id ? String(slot.job_title_id) : '',
      shift_id: String(slot.shift_id),
      duty_name: slot.duty_name,
      slot_kind: slot.slot_kind === 'note' ? 'note' : 'staff',
      skip_conflict_check: slot.skip_conflict_check ? 1 : 0,
      headcount: slot.headcount || 1,
      sort_order: slot.sort_order ?? 0,
      is_active: slot.is_active ? 1 : 0,
    });
    setSlotError('');
    setSlotModalOpen(true);
  }

  async function handleSlotSubmit(e) {
    e.preventDefault();
    setSlotError('');
    if (!slotForm.department_id) {
      setSlotError('Vui lòng chọn khoa/phòng.');
      return;
    }
    if (slotForm.slot_kind === 'staff' && !slotForm.job_title_id) {
      setSlotError('Vui lòng chọn chức danh yêu cầu.');
      return;
    }
    const payload = {
      ...slotForm,
      job_title_id: slotForm.slot_kind === 'note' ? null : slotForm.job_title_id,
      skip_conflict_check: slotForm.slot_kind === 'note' ? 1 : slotForm.skip_conflict_check,
    };
    setSlotSaving(true);
    try {
      if (editingSlot) {
        await api.updateScheduleSlot(editingSlot.id, payload);
        notify('Đã cập nhật định biên vị trí.');
        onNotifyEvent?.('Cập nhật định biên vị trí', `Đã sửa vị trí "${slotForm.duty_name}".`);
      } else {
        await api.createScheduleSlot(payload);
        notify('Đã thêm định biên vị trí mới.');
        onNotifyEvent?.('Thêm định biên vị trí mới', `Đã tạo vị trí "${slotForm.duty_name}".`);
      }
      setSlotModalOpen(false);
      await loadSlotsAndAssignments();
    } catch (err) {
      setSlotError(err.message);
    } finally {
      setSlotSaving(false);
    }
  }

  async function handleToggleSlot(slot) {
    const nextActive = slot.is_active ? 0 : 1;
    try {
      await api.updateScheduleSlot(slot.id, {
        department_id: slot.department_id,
        job_title_id: slot.job_title_id,
        shift_id: slot.shift_id,
        duty_name: slot.duty_name,
        slot_kind: slot.slot_kind === 'note' ? 'note' : 'staff',
        skip_conflict_check: slot.skip_conflict_check ? 1 : 0,
        headcount: slot.headcount,
        sort_order: slot.sort_order,
        is_active: nextActive,
      });
      notify(nextActive ? 'Đã kích hoạt vị trí.' : 'Đã ngưng sử dụng vị trí.');
      await loadSlotsAndAssignments();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleDeleteSlot(slot) {
    const ok = await askConfirm(`Xóa vị trí "${slot.duty_name}"?`, { title: 'Xác nhận xóa', confirmLabel: 'Xóa' });
    if (!ok) return;
    try {
      await api.deleteScheduleSlot(slot.id);
      notify('Đã xóa vị trí.');
      await loadSlotsAndAssignments();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  const canExportPdf = Array.isArray(permissions) && permissions.includes('schedule.export_pdf');

  const currentAssignedEmpId = activeCell
    ? assignmentMap.get(`${activeCell.dateKey}|${activeCell.slot.id}|${activeCell.slotIndex}`)?.employee_id || null
    : null;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Xếp lịch làm việc</h1>
          <p className="page-desc">
            Tự động lọc nhân viên theo đúng chức danh của từng vị trí và cảnh báo trùng giờ trực.
          </p>
        </div>
        {tab === 'slots' ? (
          <button type="button" className="btn btn-primary" onClick={openCreateSlot}>
            <Plus size={16} />
            Thêm vị trí định biên
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!canExportPdf}
            aria-disabled={!canExportPdf}
            title={!canExportPdf ? 'Bạn chưa được cấp quyền xuất file PDF lịch làm việc' : undefined}
            onClick={() => {
              if (!canExportPdf) return;
              if (!matrixRows.length || !dateList.length) {
                notify('Không có dữ liệu lịch để xuất PDF.', 'error');
                return;
              }
              setPdfModalOpen(true);
            }}
          >
            <FileText size={15} />
            Xuất PDF
          </button>
        )}
      </div>

      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn ${tab === 'grid' ? 'active' : ''}`}
          onClick={() => setTab('grid')}
        >
          <CalendarDays size={15} />
          Lưới xếp lịch
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'slots' ? 'active' : ''}`}
          onClick={() => setTab('slots')}
        >
          <ListChecks size={15} />
          Cấu hình định biên ({slots.length})
        </button>
      </div>

      {tab === 'grid' ? (
        <div className="panel">
          <div className="toolbar" style={{ justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-muted)' }}>
                <span>Từ ngày</span>
                <DateInputVN
                  value={fromDate}
                  max={toDate}
                  onChange={setFromDate}
                />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-muted)' }}>
                <span>Đến ngày</span>
                <DateInputVN
                  value={toDate}
                  min={fromDate}
                  onChange={setToDate}
                />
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

              <select
                className="select select-filter"
                style={{ minWidth: 160, padding: '5px 8px', fontSize: 12.5 }}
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
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="search-wrap" style={{ minWidth: 200, maxWidth: 240 }}>
                <Search size={14} className="search-icon" />
                <input
                  className="input with-icon"
                  style={{ paddingTop: 5, paddingBottom: 5, fontSize: 12.5 }}
                  value={highlightQuery}
                  onChange={(e) => setHighlightQuery(e.target.value)}
                  placeholder="Tô sáng theo tên nhân viên"
                />
              </div>
              <button type="button" className="btn btn-sm" onClick={handleCopyPrevWeek}>
                <Copy size={14} />
                Sao chép tuần trước
              </button>
            </div>
          </div>

          {conflictSet.size > 0 && (
            <div
              style={{
                padding: '8px 14px',
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 12.5,
                borderBottom: '1px solid #f3c6d0',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                fontWeight: 500,
              }}
            >
              <AlertTriangle size={15} />
              Phát hiện {conflictSet.size} ô lịch bị trùng giờ trong cùng ngày (viền đỏ).
            </div>
          )}

          {!permissionScope.isAdmin && (
            <div
              style={{
                background: '#f0f9ff',
                border: '1px solid #bae6fd',
                color: '#0c4a6e',
                padding: '9px 14px',
                borderRadius: 8,
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              <Building2 size={15} />
              <span>
                Phạm vi xếp lịch:{' '}
                <strong>
                  {permissionScope.userDeptId
                    ? deptById.get(permissionScope.userDeptId)?.name || 'Khoa trực thuộc'
                    : 'Chưa gắn khoa/phòng'}
                </strong>
                {permissionScope.canManageLeadership
                  ? ' · Có quyền xếp lịch Ban lãnh đạo & Lịch họp.'
                  : ' · Chưa được cấp quyền xếp lịch Ban lãnh đạo & Lịch họp.'}
              </span>
            </div>
          )}

          <div className="matrix-wrap">
            {loading ? (
              <div className="empty-state">Đang tải lưới lịch trực...</div>
            ) : matrixRows.length === 0 ? (
              <div className="empty-state">
                {!permissionScope.isAdmin && visibleSlots.length === 0 ? (
                  <>
                    Chưa có vị trí lịch nào thuộc phạm vi khoa/phòng được phân quyền xếp lịch của bạn.
                  </>
                ) : (
                  <>
                    Chưa có vị trí định biên nào. Chuyển sang tab <strong>Cấu hình định biên</strong> để thêm dòng lịch.
                  </>
                )}
              </div>
            ) : (
              <table
                className="matrix-table"
                style={{
                  width:
                    colWidths.specialty +
                    colWidths.department +
                    colWidths.jobTitle +
                    colWidths.duty +
                    colWidths.time +
                    dateList.length * colWidths.day,
                }}
              >
                <colgroup>
                  <col style={{ width: colWidths.specialty }} />
                  <col style={{ width: colWidths.department }} />
                  <col style={{ width: colWidths.jobTitle }} />
                  <col style={{ width: colWidths.duty }} />
                  <col style={{ width: colWidths.time }} />
                  {dateList.map((d) => (
                    <col key={`col-${d.key}`} style={{ width: colWidths.day }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th rowSpan={2} className="matrix-sticky" style={{ left: stickyLeft.specialty }}>
                      Chuyên khoa
                      <span
                        className={`col-resizer ${resizingKey === 'specialty' ? 'resizing' : ''}`}
                        onMouseDown={(e) => startResize('specialty', 80, e)}
                      />
                    </th>
                    <th rowSpan={2} className="matrix-sticky" style={{ left: stickyLeft.department }}>
                      Khoa / Phòng
                      <span
                        className={`col-resizer ${resizingKey === 'department' ? 'resizing' : ''}`}
                        onMouseDown={(e) => startResize('department', 90, e)}
                      />
                    </th>
                    <th rowSpan={2} className="matrix-sticky" style={{ left: stickyLeft.jobTitle }}>
                      Chức danh
                      <span
                        className={`col-resizer ${resizingKey === 'jobTitle' ? 'resizing' : ''}`}
                        onMouseDown={(e) => startResize('jobTitle', 68, e)}
                      />
                    </th>
                    <th rowSpan={2} className="matrix-sticky" style={{ left: stickyLeft.duty }}>
                      Nhiệm vụ / Vị trí
                      <span
                        className={`col-resizer ${resizingKey === 'duty' ? 'resizing' : ''}`}
                        onMouseDown={(e) => startResize('duty', 96, e)}
                      />
                    </th>
                    <th rowSpan={2} className="matrix-sticky" style={{ left: stickyLeft.time, borderRight: '2px solid var(--table-head-border)' }}>
                      Thời gian
                      <span
                        className={`col-resizer ${resizingKey === 'time' ? 'resizing' : ''}`}
                        onMouseDown={(e) => startResize('time', 84, e)}
                      />
                    </th>
                    {dateList.map((d) => (
                      <th
                        key={d.key}
                        className={d.isToday ? 'today-col' : d.isWeekend ? 'weekend-col' : ''}
                      >
                        {d.label}
                        <span
                          className={`col-resizer ${resizingKey === 'day' ? 'resizing' : ''}`}
                          onMouseDown={(e) => startResize('day', 82, e)}
                        />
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
                        const hasConflict = !isNoteSlot && conflictSet.has(cellKey);
                        const displayText = isNoteSlot
                          ? assign?.note || ''
                          : assign?.employee_name
                          ? formatScheduleName(assign.employee_name, assign.job_title_code, nameFormat, assign.job_title_name)
                          : '';
                        const isHighlight =
                          highlightQuery.trim() &&
                          assign &&
                          (isNoteSlot
                            ? `${assign.note || ''}`.toLowerCase()
                            : `${assign.employee_name || ''} ${displayText} ${assign.employee_code || ''}`.toLowerCase()
                          ).includes(highlightQuery.trim().toLowerCase());

                        const blockReason = getDeptEditBlockReason(slot.department_id);
                        const isLocked = Boolean(blockReason);
                        return (
                          <td
                            key={cellKey}
                            className={!isNight && dIdx % 2 === 1 ? 'day-alt' : ''}
                            style={{ padding: 2 }}
                          >
                            <button
                              type="button"
                              disabled={isLocked}
                              className={[
                                'matrix-cell-btn',
                                !displayText ? 'empty' : '',
                                hasConflict ? 'conflict' : '',
                                isHighlight ? 'highlight-match' : '',
                              ]
                                .filter(Boolean)
                                .join(' ')}
                              style={{
                                ...(isNoteSlot && displayText
                                  ? {
                                      whiteSpace: 'normal',
                                      lineHeight: 1.25,
                                      fontSize: 11.5,
                                      textAlign: 'left',
                                      padding: '4px 6px',
                                    }
                                  : {}),
                                ...(isLocked
                                  ? {
                                      opacity: displayText ? 0.78 : 0.4,
                                      cursor: 'not-allowed',
                                    }
                                  : {}),
                              }}
                              title={isLocked ? blockReason : isNoteSlot && displayText ? displayText : undefined}
                              onClick={() => openCell(d.key, slot, slotIndex)}
                              onMouseEnter={!isNoteSlot && assign?.employee_id ? (e) => showHoverCard(e, assign) : undefined}
                              onMouseLeave={!isNoteSlot && assign?.employee_id ? () => setHoverCard(null) : undefined}
                            >
                              {displayText || (isLocked ? '—' : '+')}
                            </button>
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
      ) : (
        <div className="panel">
          <div className="toolbar">
            <div className="search-wrap">
              <Search size={15} className="search-icon" />
              <input
                className="input with-icon"
                value={slotSearch}
                onChange={(e) => {
                  setSlotSearch(e.target.value);
                  setSlotPage(1);
                }}
                placeholder="Tìm khoa/phòng, chức danh, nhiệm vụ..."
              />
            </div>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 52, textAlign: 'center' }}>STT</th>
                  <th>Khoa / Phòng</th>
                  <th>Chức danh</th>
                  <th>Nhiệm vụ / Vị trí</th>
                  <th>Ca làm việc</th>
                  <th style={{ textAlign: 'center' }}>Định biên</th>
                  <th>Trạng thái</th>
                  <th style={{ width: 140, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredSlots.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="empty-state">
                      Chưa có vị trí định biên phù hợp.
                    </td>
                  </tr>
                ) : (
                  pagedSlots.map((sl, index) => {
                    const rowBlockReason = getDeptEditBlockReason(sl.department_id);
                    const rowLocked = Boolean(rowBlockReason);
                    return (
                    <tr
                      key={sl.id}
                      className={rowLocked ? '' : 'clickable-row'}
                      onClick={() => {
                        if (!rowLocked) openEditSlot(sl);
                      }}
                    >
                      <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                        {(safeSlotPage - 1) * slotPageSize + index + 1}
                      </td>
                      <td style={{ fontWeight: 600 }}>{getDeptDisplayName(sl)}</td>
                      <td>
                        {sl.slot_kind === 'note' ? (
                          <span className="badge-title" style={{ background: '#475569' }}>
                            Họp
                          </span>
                        ) : (
                          <span className="badge-title" style={{ background: sl.job_title_color || '#0F4C5C' }}>
                            {sl.job_title_code}
                          </span>
                        )}
                      </td>
                      <td>
                        <div>{sl.duty_name}</div>
                        {Boolean(sl.skip_conflict_check) && (
                          <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                            Không kiểm tra trùng giờ
                          </span>
                        )}
                      </td>
                      <td>
                        <span style={{ fontWeight: 500 }}>{sl.shift_name}</span>
                        <span style={{ color: 'var(--text-muted)', fontSize: 12, marginLeft: 6 }}>
                          ({sl.start_time}–{sl.end_time})
                        </span>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{sl.headcount} người</td>
                      <td>
                        <span className={`badge ${sl.is_active ? 'badge-active' : 'badge-inactive'}`}>
                          {sl.is_active ? 'Hoạt động' : 'Ngưng dùng'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                        <div className="row-actions" style={{ gap: 6 }}>
                          <label
                            className="switch switch-sm"
                            title={rowLocked ? rowBlockReason : sl.is_active ? 'Ngưng hoạt động' : 'Kích hoạt'}
                            aria-label={sl.is_active ? 'Ngưng hoạt động' : 'Kích hoạt'}
                          >
                            <input
                              type="checkbox"
                              disabled={rowLocked}
                              checked={Boolean(sl.is_active)}
                              onChange={() => handleToggleSlot(sl)}
                            />
                            <span className="switch-track" />
                          </label>
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={rowLocked}
                            title={rowLocked ? rowBlockReason : 'Sửa'}
                            onClick={() => openEditSlot(sl)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn danger"
                            disabled={rowLocked || sl.assignment_count > 0}
                            title={
                              rowLocked
                                ? rowBlockReason
                                : sl.assignment_count > 0
                                ? `Không thể xóa: đã có ${sl.assignment_count} lượt phân ca`
                                : 'Xóa'
                            }
                            onClick={() => handleDeleteSlot(sl)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            totalItems={filteredSlots.length}
            page={safeSlotPage}
            pageSize={slotPageSize}
            onPageChange={setSlotPage}
            onPageSizeChange={setSlotPageSize}
          />
        </div>
      )}

      {/* Employee Assignment / Meeting Note Drawer */}
      {activeCell && activeCell.slot.slot_kind === 'note' ? (
        <Modal
          title={`Nội dung · ${activeCell.slot.duty_name}`}
          onClose={() => setActiveCell(null)}
          footer={
            <>
              {noteText.trim() && (
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={savingCell}
                  onClick={() => saveNoteCell('')}
                  style={{ marginRight: 'auto' }}
                >
                  <Trash2 size={15} />
                  Xóa nội dung
                </button>
              )}
              <button type="button" className="btn" onClick={() => setActiveCell(null)}>
                Đóng
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={savingCell}
                onClick={() => saveNoteCell(noteText)}
              >
                {savingCell ? 'Đang lưu...' : 'Lưu nội dung'}
              </button>
            </>
          }
        >
          <div className="scope-preview" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div>
              Ngày: <strong>{formatDateVN(activeCell.dateKey)}</strong> · Khung giờ:{' '}
              <strong>
                {activeCell.slot.start_time}–{activeCell.slot.end_time}
              </strong>
            </div>
            <div>
              Nhóm: <strong>{getDeptDisplayName(activeCell.slot)}</strong> · Dạng ô:{' '}
              <span className="badge-title" style={{ background: '#475569' }}>
                Lịch họp / Ghi chú tự do
              </span>
            </div>
          </div>

          <div className="field">
            <label>Nội dung cuộc họp / ghi chú</label>
            <textarea
              className="input"
              rows={5}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Ví dụ: Giao ban BGĐ 8h00 · Họp Hội đồng thuốc 9h30..."
              autoFocus
              style={{ resize: 'vertical', lineHeight: 1.5 }}
            />
            <span className="field-hint">
              Ô dạng lịch họp không bắt buộc chọn nhân viên và không gây cảnh báo trùng giờ.
            </span>
          </div>
        </Modal>
      ) : activeCell ? (
        <Modal
          title={`Phân ca · ${activeCell.slot.duty_name}`}
          onClose={() => setActiveCell(null)}
          footer={
            <>
              {currentAssignedEmpId && (
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={savingCell}
                  onClick={() => assignEmployee(null)}
                  style={{ marginRight: 'auto' }}
                >
                  <UserMinus size={15} />
                  Bỏ phân công
                </button>
              )}
              <button type="button" className="btn" onClick={() => setActiveCell(null)}>
                Đóng
              </button>
            </>
          }
        >
          <div className="scope-preview" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div>
              Ngày: <strong>{formatDateVN(activeCell.dateKey)}</strong> · Khung giờ:{' '}
              <strong>
                {activeCell.slot.start_time}–{activeCell.slot.end_time}
              </strong>
            </div>
            <div>
              Khoa/Phòng: <strong>{getDeptDisplayName(activeCell.slot)}</strong> · Yêu cầu chức danh:{' '}
              <span className="badge-title" style={{ background: activeCell.slot.job_title_color }}>
                {activeCell.slot.job_title_name}
              </span>
            </div>
          </div>

          <div className="search-wrap" style={{ maxWidth: '100%' }}>
            <Search size={15} className="search-icon" />
            <input
              className="input with-icon"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder={`Tìm ${activeCell.slot.job_title_name.toLowerCase()}...`}
              autoFocus
            />
          </div>

          <div className="switch-row">
            <span style={{ fontSize: 13 }}>Hiện thêm cùng chức danh ở khoa khác</span>
            <label className="switch switch-sm">
              <input
                type="checkbox"
                checked={includeOtherDepts}
                onChange={(e) => setIncludeOtherDepts(e.target.checked)}
              />
              <span className="switch-track" />
            </label>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {pickerEmployees.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 12px' }}>
                Không có nhân viên chức danh <strong>{activeCell.slot.job_title_name}</strong> phù hợp.
              </div>
            ) : (
              pickerEmployees.map((emp) => {
                const isSelected = emp.id === currentAssignedEmpId;
                return (
                  <button
                    key={emp.id}
                    type="button"
                    disabled={savingCell}
                    className={`picker-item ${isSelected ? 'selected' : ''} ${emp.conflictLabel ? 'has-conflict' : ''}`}
                    onClick={() => assignEmployee(emp.id)}
                  >
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text)' }}>
                        {emp.full_name}
                        <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: 6, fontSize: 12 }}>
                          ({emp.code})
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {emp.department_name}
                        {!emp.isLocalDept && ' · Hỗ trợ liên khoa'}
                      </div>
                      {emp.conflictLabel && (
                        <div style={{ fontSize: 11.5, color: 'var(--danger)', fontWeight: 600, marginTop: 3 }}>
                          ⚠ {emp.conflictLabel}
                        </div>
                      )}
                    </div>
                    <span className="badge-title" style={{ background: emp.job_title_color || '#0F4C5C' }}>
                      {emp.job_title_code}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </Modal>
      ) : null}

      {/* Slot CRUD Drawer */}
      {slotModalOpen && (
        <Modal
          title={editingSlot ? 'Chỉnh sửa vị trí định biên' : 'Thêm vị trí định biên'}
          onClose={() => setSlotModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setSlotModalOpen(false)}>
                Hủy
              </button>
              <button type="submit" form="slot-form" className="btn btn-primary" disabled={slotSaving}>
                {slotSaving ? 'Đang lưu...' : 'Lưu vị trí'}
              </button>
            </>
          }
        >
          <form id="slot-form" onSubmit={handleSlotSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {slotError && <div className="error-box">{slotError}</div>}

            <div className="field">
              <label>
                Khoa / Phòng<span className="req">*</span>
              </label>
              <SearchableSelect
                options={departmentOptions}
                value={slotForm.department_id}
                placeholder="Gõ mã hoặc tên khoa/phòng"
                emptyOptionLabel=""
                allowClear={false}
                required
                onChange={(val) => {
                  const nextChildren = getDescendantDepartments(val, departments);
                  setSlotForm((prev) => ({
                    ...prev,
                    department_id: val,
                    duty_name:
                      !editingSlot && nextChildren.length === 1
                        ? nextChildren[0].name
                        : !editingSlot
                        ? ''
                        : prev.duty_name,
                  }));
                }}
              />
            </div>

            <div className="field">
              <label>Loại dòng lịch</label>
              <select
                className="select"
                value={slotForm.slot_kind}
                onChange={(e) => {
                  const nextKind = e.target.value === 'note' ? 'note' : 'staff';
                  setSlotForm((prev) => ({
                    ...prev,
                    slot_kind: nextKind,
                    job_title_id: nextKind === 'note' ? '' : prev.job_title_id || String(jobTitles[0]?.id || ''),
                    skip_conflict_check: nextKind === 'note' ? 1 : prev.skip_conflict_check,
                  }));
                }}
              >
                <option value="staff">Phân công nhân viên (theo chức danh)</option>
                <option value="note">Lịch họp / Ghi chú tự do (không bắt buộc chọn nhân viên)</option>
              </select>
            </div>

            <div className="form-grid-2">
              {slotForm.slot_kind === 'staff' ? (
                <div className="field">
                  <label>
                    Chức danh yêu cầu<span className="req">*</span>
                  </label>
                  <select
                    className="select"
                    value={slotForm.job_title_id}
                    onChange={(e) => setSlotForm({ ...slotForm, job_title_id: e.target.value })}
                    required
                  >
                    {jobTitles.map((jt) => (
                      <option key={jt.id} value={jt.id}>
                        {jt.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="field">
                  <label>Chức danh yêu cầu</label>
                  <input className="input" value="Không áp dụng (ghi chú tự do)" disabled />
                </div>
              )}
              <div className="field">
                <label>
                  Ca làm việc<span className="req">*</span>
                </label>
                <SearchableSelect
                  options={shiftOptions}
                  value={slotForm.shift_id}
                  placeholder="Gõ tên ca, mã ca hoặc khung giờ"
                  emptyOptionLabel=""
                  allowClear={false}
                  required
                  onChange={(val) => setSlotForm({ ...slotForm, shift_id: val })}
                />
              </div>
            </div>

            <div className="field">
              <label>
                Nhiệm vụ / Vị trí hiển thị<span className="req">*</span>
              </label>
              <div className="combo-wrap">
                <input
                  className="input"
                  value={slotForm.duty_name}
                  onFocus={() => setDutyMenuOpen(true)}
                  onBlur={() => window.setTimeout(() => setDutyMenuOpen(false), 150)}
                  onChange={(e) => {
                    setSlotForm({ ...slotForm, duty_name: e.target.value });
                    setDutyMenuOpen(true);
                  }}
                  placeholder={
                    childDepartmentOptions.length > 0
                      ? 'Chọn phòng con hoặc nhập tên nhiệm vụ'
                      : 'Nhập tên nhiệm vụ hoặc vị trí'
                  }
                  required
                />
                {dutyMenuOpen && childDepartmentOptions.length > 0 && (
                  <div className="combo-menu" role="listbox">
                    {filteredDutyOptions.length === 0 ? (
                      <div className="combo-empty">Không khớp phòng con — bạn vẫn có thể lưu tên tự nhập.</div>
                    ) : (
                      filteredDutyOptions.map((child) => (
                        <button
                          key={child.id}
                          type="button"
                          className={`combo-option ${slotForm.duty_name === child.name ? 'selected' : ''}`}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setSlotForm({ ...slotForm, duty_name: child.name });
                            setDutyMenuOpen(false);
                          }}
                        >
                          <div className="combo-option-title" style={{ paddingLeft: child.depth * 14 }}>
                            {child.depth > 0 ? '└ ' : ''}
                            {child.name}
                          </div>
                          <div className="combo-option-sub" style={{ paddingLeft: child.depth * 14 }}>
                            {child.code}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
              <span className="field-hint">
                {childDepartmentOptions.length > 0
                  ? `Tự động tải ${childDepartmentOptions.length} phòng/đơn vị trực thuộc. Có thể chọn nhanh hoặc gõ tên nhiệm vụ riêng.`
                  : 'Khoa/phòng này không có phòng cấp dưới, hãy nhập tên nhiệm vụ hiển thị.'}
              </span>
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label>
                  Số lượng cần phân<span className="req">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  className="input"
                  value={slotForm.headcount}
                  onChange={(e) => setSlotForm({ ...slotForm, headcount: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Thứ tự dòng</label>
                <input
                  type="number"
                  className="input"
                  value={slotForm.sort_order}
                  onChange={(e) => setSlotForm({ ...slotForm, sort_order: e.target.value })}
                />
              </div>
            </div>

            {slotForm.slot_kind === 'staff' && (
              <div className="switch-row">
                <div>
                  <div>Bỏ qua kiểm tra trùng giờ</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    Dùng cho dòng trực/ký giấy lãnh đạo khi có thể kiêm nhiệm cùng khung giờ
                  </div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={Boolean(slotForm.skip_conflict_check)}
                    onChange={(e) => setSlotForm({ ...slotForm, skip_conflict_check: e.target.checked ? 1 : 0 })}
                  />
                  <span className="switch-track" />
                </label>
              </div>
            )}

            <div className="switch-row">
              <span>Đang hoạt động</span>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={Boolean(slotForm.is_active)}
                  onChange={(e) => setSlotForm({ ...slotForm, is_active: e.target.checked ? 1 : 0 })}
                />
                <span className="switch-track" />
              </label>
            </div>
          </form>
        </Modal>
      )}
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
      <SchedulePdfExportModal
        open={pdfModalOpen && canExportPdf}
        onClose={() => setPdfModalOpen(false)}
        matrixRows={matrixRows}
        dateList={dateList}
        assignmentMap={assignmentMap}
        fromDate={fromDate}
        toDate={toDate}
        nameFormat={nameFormat}
        settings={settings}
        filterSummary={
          filterRootDept
            ? `Chuyên khoa: ${rootDepartments.find((rd) => String(rd.id) === String(filterRootDept))?.name || ''}`
            : ''
        }
        notify={notify}
      />
    </div>
  );
}
