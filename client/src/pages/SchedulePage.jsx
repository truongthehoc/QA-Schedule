import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  FileText,
  ListChecks,
  Lock,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Send,
  Trash2,
  UserMinus,
  XCircle,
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
  const canManage =
    user?.role === 'admin' ||
    (Array.isArray(permissions) &&
      (permissions.includes('schedule.manage') || permissions.includes('schedule.manage_leadership')));
  const canApprove =
    user?.role === 'admin' || (Array.isArray(permissions) && permissions.includes('schedule.approve'));

  const [tab, setTab] = useState(() => (!canManage && canApprove ? 'approvals' : 'grid')); // 'grid' | 'approvals' | 'slots'
  const [slots, setSlots] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [pendingGroups, setPendingGroups] = useState([]);
  const [activePeriod, setActivePeriod] = useState(null);
  const [latestPeriod, setLatestPeriod] = useState(null);
  const [editRequests, setEditRequests] = useState([]);
  const [editReqModal, setEditReqModal] = useState(null); // null or { work_date, schedule_slot_id, slot_index, assignment_id, duty_name, employee_name, department_id }
  const [editReqReason, setEditReqReason] = useState('');
  const [editReqBusy, setEditReqBusy] = useState(false);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [rejectModal, setRejectModal] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [expandedApprovalDeptId, setExpandedApprovalDeptId] = useState(null);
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
    const [slotRows, assignRows, pendingRows, periodInfo, editReqRows] = await Promise.all([
      api.listScheduleSlots(),
      api.listAssignments(startKey, endKey),
      canApprove ? api.listPendingApprovals({ start: startKey, end: endKey }).catch(() => []) : Promise.resolve([]),
      api.getActiveSchedulePeriod().catch(() => ({ activePeriod: null, latestPeriod: null })),
      api.listEditRequests().catch(() => []),
    ]);
    setSlots(slotRows);
    setAssignments(assignRows);
    setPendingGroups(Array.isArray(pendingRows) ? pendingRows : []);
    setActivePeriod(periodInfo?.activePeriod || null);
    setLatestPeriod(periodInfo?.latestPeriod || null);
    setEditRequests(Array.isArray(editReqRows) ? editReqRows : []);
    setLoading(false);
  }, [dateList, canApprove]);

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
    const existing = assignmentMap.get(`${dateKey}|${slot.id}|${slotIndex}`);
    if (existing?.approval_status === 'pending') {
      notify('Lịch đang chờ duyệt (đã gửi duyệt) nên không thể chỉnh sửa.', 'error');
      return;
    }
    if (existing?.approval_status === 'approved') {
      setEditReqReason('');
      setEditReqModal({
        assignment_id: existing.id || null,
        work_date: dateKey,
        schedule_slot_id: slot.id,
        slot_index: slotIndex,
        department_id: slot.department_id,
        duty_name: slot.duty_name,
        employee_name: existing.employee_name || existing.note || '',
      });
      return;
    }
    setActiveCell({ dateKey, slot, slotIndex });
    setPickerSearch('');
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
        const skipNote = res.skipped > 0 ? ` (bỏ qua ${res.skipped} ô đang chờ duyệt / đã duyệt)` : '';
        notify(`Đã sao chép ${res.copied} lượt phân ca từ tuần trước${skipNote}.`);
        onNotifyEvent?.(
          'Sao chép lịch tuần trước',
          `Đã sao chép ${res.copied} lượt phân ca sang tuần bắt đầu ${formatDateVN(toKey)}${skipNote}.`
        );
        await loadSlotsAndAssignments();
      } else if (res.skipped > 0) {
        notify(`Không có ô nào được sao chép vì ${res.skipped} ô đích đang chờ duyệt hoặc đã duyệt.`, 'error');
      } else {
        notify('Tuần trước chưa có dữ liệu phân ca để sao chép.', 'error');
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  const approvalStats = useMemo(() => {
    let draft = 0;
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    matrixRows.forEach(({ slot, slotIndex }) => {
      dateList.forEach((d) => {
        const assign = assignmentMap.get(`${d.key}|${slot.id}|${slotIndex}`);
        if (!assign) return;
        const st = assign.approval_status || 'approved';
        if (st === 'draft') draft += 1;
        else if (st === 'pending') pending += 1;
        else if (st === 'rejected') rejected += 1;
        else approved += 1;
      });
    });
    return { draft, pending, approved, rejected, submittable: draft + rejected };
  }, [matrixRows, dateList, assignmentMap]);

  const totalPendingCount = useMemo(
    () => pendingGroups.reduce((sum, g) => sum + Number(g.count || 0), 0),
    [pendingGroups]
  );

  const pendingEditRequests = useMemo(
    () => editRequests.filter((r) => r.status === 'pending'),
    [editRequests]
  );

  const scheduledDaysInPeriod = useMemo(() => {
    const startKey = activePeriod?.start_date || dateList[0]?.key || '';
    const endKey = activePeriod?.end_date || dateList[dateList.length - 1]?.key || '';
    if (!startKey || !endKey) return 0;
    const distinct = new Set();
    const visibleSlotIds = new Set(
      visibleSlots
        .filter((s) => !filterRootDept || String(getRootDeptId(s)) === String(filterRootDept))
        .map((s) => s.id)
    );
    assignments.forEach((a) => {
      if (!visibleSlotIds.has(a.schedule_slot_id)) return;
      if (a.work_date >= startKey && a.work_date <= endKey) {
        distinct.add(a.work_date);
      }
    });
    return distinct.size;
  }, [activePeriod, dateList, visibleSlots, filterRootDept, assignments]);

  const minDaysRequired = Number(activePeriod?.min_scheduled_days) || 0;
  const isPeriodOpen = Boolean(activePeriod);
  const meetsMinDays = minDaysRequired === 0 || scheduledDaysInPeriod >= minDaysRequired;
  const canSubmitByPeriod = isPeriodOpen && meetsMinDays;

  async function handleSubmitEditRequest(e) {
    e.preventDefault();
    if (!editReqModal) return;
    const cleanReason = editReqReason.trim();
    if (!cleanReason) {
      notify('Vui lòng nhập lý do cần chỉnh sửa lịch.', 'error');
      return;
    }
    setEditReqBusy(true);
    try {
      await api.createEditRequest({
        period_id: activePeriod?.id || latestPeriod?.id || null,
        department_id: editReqModal.department_id || (filterRootDept ? Number(filterRootDept) : permissionScope.userDeptId || null),
        assignment_id: editReqModal.assignment_id || null,
        work_date: editReqModal.work_date || null,
        schedule_slot_id: editReqModal.schedule_slot_id || null,
        slot_index: editReqModal.slot_index || null,
        reason: cleanReason,
      });
      setEditReqModal(null);
      setEditReqReason('');
      await loadSlotsAndAssignments();
      notify('Đã gửi yêu cầu chỉnh sửa lịch đến bộ phận duyệt.');
      onNotifyEvent?.('Yêu cầu chỉnh sửa lịch', cleanReason);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setEditReqBusy(false);
    }
  }

  async function handleApproveEditRequest(reqItem) {
    const ok = await askConfirm(
      `Cho phép chỉnh sửa lịch theo yêu cầu của ${reqItem.requested_by_name || 'người dùng'}?\nCác ô lịch liên quan sẽ được mở khóa về trạng thái Nháp.`,
      { title: 'Xác nhận cho phép chỉnh sửa', confirmLabel: 'Cho phép', danger: false }
    );
    if (!ok) return;
    setApprovalBusy(true);
    try {
      const res = await api.approveEditRequest(reqItem.id);
      await loadSlotsAndAssignments();
      notify(`Đã chấp nhận yêu cầu và mở khóa ${res.unlocked || 0} ô lịch.`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setApprovalBusy(false);
    }
  }

  async function handleRejectEditRequest(reqItem) {
    const ok = await askConfirm(
      `Từ chối yêu cầu chỉnh sửa lịch của ${reqItem.requested_by_name || 'người dùng'}?`,
      { title: 'Xác nhận từ chối', confirmLabel: 'Từ chối', danger: true }
    );
    if (!ok) return;
    setApprovalBusy(true);
    try {
      await api.rejectEditRequest(reqItem.id);
      await loadSlotsAndAssignments();
      notify('Đã từ chối yêu cầu chỉnh sửa lịch.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setApprovalBusy(false);
    }
  }

  async function handleSubmitSchedule() {
    if (!dateList.length) return;
    if (!isPeriodOpen) {
      notify('Hiện không có kỳ xếp lịch nào đang mở. Bạn chỉ có thể lưu lịch nháp.', 'error');
      return;
    }
    if (!meetsMinDays) {
      notify(`Cần xếp lịch tối thiểu ${minDaysRequired} ngày trong kỳ (hiện mới có ${scheduledDaysInPeriod}/${minDaysRequired} ngày).`, 'error');
      return;
    }
    if (approvalStats.submittable === 0) {
      notify('Không có lịch nháp hoặc bị từ chối nào để gửi duyệt.', 'error');
      return;
    }
    const startKey = dateList[0].key;
    const endKey = dateList[dateList.length - 1].key;
    const scopeLabel = filterRootDept
      ? rootDepartments.find((rd) => String(rd.id) === String(filterRootDept))?.name || 'chuyên khoa đang lọc'
      : 'phạm vi khoa/phòng của bạn';
    const ok = await askConfirm(
      `Gửi duyệt ${approvalStats.submittable} lượt phân ca (${scopeLabel}) từ ${formatDateVN(startKey)} đến ${formatDateVN(endKey)}?\nSau khi gửi, KHTH / nhóm có quyền duyệt sẽ xem xét trước khi hiển thị lên lịch làm việc chung.`,
      { title: 'Xác nhận gửi duyệt lịch', confirmLabel: 'Gửi duyệt', danger: false }
    );
    if (!ok) return;
    setApprovalBusy(true);
    try {
      const res = await api.submitSchedule({
        start: startKey,
        end: endKey,
        department_id: filterRootDept ? Number(filterRootDept) : null,
      });
      await loadSlotsAndAssignments();
      notify(`Đã gửi duyệt ${res.updated} lượt phân ca.`);
      onNotifyEvent?.(
        'Gửi duyệt lịch làm việc',
        `Đã gửi duyệt ${res.updated} lượt phân ca (${formatDateVN(startKey)}–${formatDateVN(endKey)}).`
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setApprovalBusy(false);
    }
  }

  async function handleApproveSchedule({ department_id = null, department_name = null, start = null, end = null, count = null } = {}) {
    if (!dateList.length) return;
    const startKey = start || dateList[0].key;
    const endKey = end || dateList[dateList.length - 1].key;
    const label = department_name ? `của ${department_name}` : 'đang chờ duyệt';
    const ok = await askConfirm(
      `Duyệt${count ? ` ${count}` : ''} lượt phân ca ${label} (${formatDateVN(startKey)}–${formatDateVN(endKey)})?\nSau khi duyệt, lịch sẽ hiển thị ngay trên Lịch làm việc chung.`,
      { title: 'Xác nhận duyệt lịch', confirmLabel: 'Duyệt lịch', danger: false }
    );
    if (!ok) return;
    setApprovalBusy(true);
    try {
      const res = await api.approveSchedule({
        start: startKey,
        end: endKey,
        department_id,
      });
      await loadSlotsAndAssignments();
      notify(`Đã duyệt ${res.updated} lượt phân ca. Lịch đã được đăng lên lịch làm việc chung.`);
      onNotifyEvent?.(
        'Duyệt lịch làm việc',
        `Đã duyệt ${res.updated} lượt phân ca ${label} (${formatDateVN(startKey)}–${formatDateVN(endKey)}).`
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setApprovalBusy(false);
    }
  }

  async function handleConfirmReject(e) {
    e.preventDefault();
    if (!rejectModal) return;
    setApprovalBusy(true);
    try {
      const res = await api.rejectSchedule({
        start: rejectModal.start,
        end: rejectModal.end,
        department_id: rejectModal.department_id,
        reason: rejectReason,
      });
      const deptLabel = rejectModal.department_name || 'khoa/phòng';
      setRejectModal(null);
      setRejectReason('');
      await loadSlotsAndAssignments();
      notify(`Đã từ chối ${res.updated} lượt phân ca của ${deptLabel}.`);
      onNotifyEvent?.(
        'Từ chối duyệt lịch',
        `Đã trả về ${res.updated} lượt phân ca của ${deptLabel}${rejectReason.trim() ? `: ${rejectReason.trim()}` : ''}`
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setApprovalBusy(false);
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
        {canManage && (
          <button
            type="button"
            className={`tab-btn ${tab === 'grid' ? 'active' : ''}`}
            onClick={() => setTab('grid')}
          >
            <CalendarDays size={15} />
            Lưới xếp lịch
          </button>
        )}
        {canApprove && (
          <button
            type="button"
            className={`tab-btn ${tab === 'approvals' ? 'active' : ''}`}
            onClick={() => setTab('approvals')}
          >
            <CheckCircle2 size={15} />
            Duyệt lịch
            {(totalPendingCount + pendingEditRequests.length) > 0 && (
              <span
                style={{
                  marginLeft: 6,
                  padding: '1px 7px',
                  borderRadius: 999,
                  background: '#2563eb',
                  color: '#fff',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {totalPendingCount + pendingEditRequests.length}
              </span>
            )}
          </button>
        )}
        {canManage && (
          <button
            type="button"
            className={`tab-btn ${tab === 'slots' ? 'active' : ''}`}
            onClick={() => setTab('slots')}
          >
            <ListChecks size={15} />
            Cấu hình định biên ({slots.length})
          </button>
        )}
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

          <div
            style={{
              padding: '10px 14px',
              background: !isPeriodOpen ? '#fffbeb' : meetsMinDays ? '#f0fdf4' : '#fff7ed',
              borderBottom: `1px solid ${!isPeriodOpen ? '#fde68a' : meetsMinDays ? '#bbf7d0' : '#fed7aa'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              fontSize: 12.5,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Lock size={14} color={!isPeriodOpen ? '#b45309' : meetsMinDays ? '#166534' : '#c2410c'} />
              {!isPeriodOpen ? (
                <span style={{ color: '#92400e' }}>
                  <strong>Không có kỳ xếp lịch nào đang mở</strong> — Bạn chỉ có thể xếp và lưu lịch <strong>Nháp</strong>. Không thể gửi duyệt.
                </span>
              ) : (
                <span style={{ color: meetsMinDays ? '#166534' : '#9a3412' }}>
                  Kỳ đang mở: <strong>{activePeriod.name}</strong> ({formatDateVN(activePeriod.start_date)} → {formatDateVN(activePeriod.end_date)})
                  {minDaysRequired > 0 && (
                    <>
                      {' · '}Đã xếp: <strong>{scheduledDaysInPeriod}/{minDaysRequired} ngày tối thiểu</strong>
                      {!meetsMinDays && ' — Chưa đủ ngày tối thiểu để gửi duyệt!'}
                    </>
                  )}
                  {activePeriod.announcement ? ` · ${activePeriod.announcement}` : ''}
                </span>
              )}
            </div>

            {approvalStats.approved > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setEditReqReason('');
                  setEditReqModal({
                    department_id: filterRootDept ? Number(filterRootDept) : permissionScope.userDeptId || null,
                    department_name: filterRootDept
                      ? rootDepartments.find((rd) => String(rd.id) === String(filterRootDept))?.name || null
                      : null,
                  });
                }}
              >
                <Pencil size={13} />
                Yêu cầu chỉnh sửa lịch đã duyệt
              </button>
            )}
          </div>

          <div
            style={{
              padding: '9px 14px',
              background: '#f8fafc',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              fontSize: 12.5,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: '#fef3c7',
                  color: '#92400e',
                  fontWeight: 600,
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#d97706' }} />
                Nháp: {approvalStats.draft}
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: '#dbeafe',
                  color: '#1e40af',
                  fontWeight: 600,
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#2563eb' }} />
                Chờ duyệt: {approvalStats.pending}
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: '#dcfce7',
                  color: '#166534',
                  fontWeight: 600,
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#16a34a' }} />
                Đã duyệt: {approvalStats.approved}
              </span>
              {approvalStats.rejected > 0 && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '3px 9px',
                    borderRadius: 999,
                    background: '#fee2e2',
                    color: '#991b1b',
                    fontWeight: 600,
                  }}
                >
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#dc2626' }} />
                  Từ chối: {approvalStats.rejected}
                </span>
              )}
              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                Chỉ lịch <strong>Đã duyệt</strong> mới hiển thị trên Lịch làm việc chung.
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={approvalBusy || approvalStats.submittable === 0 || !canSubmitByPeriod}
                onClick={handleSubmitSchedule}
                title={
                  !isPeriodOpen
                    ? 'Hiện không có kỳ xếp lịch nào đang mở — chỉ được xếp lịch nháp'
                    : !meetsMinDays
                    ? `Cần xếp tối thiểu ${minDaysRequired} ngày trong kỳ (hiện có ${scheduledDaysInPeriod}/${minDaysRequired} ngày)`
                    : approvalStats.submittable === 0
                    ? 'Không có lịch nháp hoặc bị từ chối trong khoảng ngày này'
                    : 'Gửi duyệt các ô lịch nháp/bị từ chối trong phạm vi đang xem'
                }
              >
                <Send size={13} />
                Gửi duyệt ({approvalStats.submittable})
              </button>
              {canApprove && approvalStats.pending > 0 && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={approvalBusy}
                    onClick={() =>
                      handleApproveSchedule({
                        department_id: filterRootDept ? Number(filterRootDept) : null,
                        department_name: filterRootDept
                          ? rootDepartments.find((rd) => String(rd.id) === String(filterRootDept))?.name || null
                          : null,
                        count: approvalStats.pending,
                      })
                    }
                    style={{
                      background: '#16a34a',
                      color: '#fff',
                      borderColor: '#16a34a',
                    }}
                  >
                    <CheckCircle2 size={13} />
                    Duyệt ({approvalStats.pending})
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={approvalBusy}
                    onClick={() => {
                      setRejectReason('');
                      setRejectModal({
                        department_id: filterRootDept ? Number(filterRootDept) : null,
                        department_name: filterRootDept
                          ? rootDepartments.find((rd) => String(rd.id) === String(filterRootDept))?.name || 'chuyên khoa đang lọc'
                          : 'tất cả khoa đang lọc',
                        start: dateList[0]?.key || fromDate,
                        end: dateList[dateList.length - 1]?.key || toDate,
                        count: approvalStats.pending,
                      });
                    }}
                  >
                    <XCircle size={13} />
                    Từ chối
                  </button>
                </>
              )}
            </div>
          </div>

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
                        const status = assign ? assign.approval_status || 'approved' : null;
                        const isStatusLocked = status === 'pending' || status === 'approved';
                        const isCellDisabled = isLocked || status === 'pending';
                        const statusColor =
                          status === 'draft'
                            ? '#d97706'
                            : status === 'pending'
                            ? '#2563eb'
                            : status === 'rejected'
                            ? '#dc2626'
                            : status === 'approved'
                            ? '#16a34a'
                            : null;
                        const statusLabel =
                          status === 'draft'
                            ? 'Nháp (chưa gửi duyệt) — Có thể chỉnh sửa'
                            : status === 'pending'
                            ? 'Đã gửi duyệt / Chờ duyệt — Không thể chỉnh sửa'
                            : status === 'rejected'
                            ? `Bị từ chối${assign?.reject_reason ? `: ${assign.reject_reason}` : ''} — Chỉnh sửa để gửi duyệt lại`
                            : status === 'approved'
                            ? 'Đã duyệt — Bấm để gửi yêu cầu chỉnh sửa'
                            : '';
                        const cellTitle = isLocked
                          ? blockReason
                          : [isNoteSlot && displayText ? displayText : '', statusLabel].filter(Boolean).join(' · ') || undefined;
                        return (
                          <td
                            key={cellKey}
                            className={!isNight && dIdx % 2 === 1 ? 'day-alt' : ''}
                            style={{ padding: 2 }}
                          >
                            <button
                              type="button"
                              disabled={isCellDisabled}
                              className={[
                                'matrix-cell-btn',
                                !displayText ? 'empty' : '',
                                hasConflict ? 'conflict' : '',
                                isHighlight ? 'highlight-match' : '',
                              ]
                                .filter(Boolean)
                                .join(' ')}
                              style={{
                                position: 'relative',
                                ...(isNoteSlot && displayText
                                  ? {
                                      whiteSpace: 'normal',
                                      lineHeight: 1.25,
                                      fontSize: 11.5,
                                      textAlign: 'left',
                                      padding: '4px 6px',
                                    }
                                  : {}),
                                ...(status === 'draft' && !hasConflict
                                  ? { boxShadow: 'inset 0 0 0 1px #fcd34d', background: '#fffbeb' }
                                  : status === 'pending' && !hasConflict
                                  ? { boxShadow: 'inset 0 0 0 1px #93c5fd', background: '#eff6ff', cursor: 'not-allowed' }
                                  : status === 'rejected' && !hasConflict
                                  ? { boxShadow: 'inset 0 0 0 1px #fca5a5', background: '#fef2f2' }
                                  : status === 'approved' && !hasConflict
                                  ? { cursor: 'pointer' }
                                  : {}),
                                ...(isLocked
                                  ? {
                                      opacity: displayText ? 0.78 : 0.4,
                                      cursor: 'not-allowed',
                                    }
                                  : {}),
                              }}
                              title={cellTitle}
                              onClick={() => openCell(d.key, slot, slotIndex)}
                              onMouseEnter={!isNoteSlot && assign?.employee_id ? (e) => showHoverCard(e, assign) : undefined}
                              onMouseLeave={!isNoteSlot && assign?.employee_id ? () => setHoverCard(null) : undefined}
                            >
                              {displayText || (isLocked ? '—' : '+')}
                              {statusColor && displayText && (
                                isStatusLocked ? (
                                  <Lock
                                    size={9}
                                    aria-hidden="true"
                                    style={{
                                      position: 'absolute',
                                      top: 3,
                                      right: 3,
                                      color: statusColor,
                                    }}
                                  />
                                ) : (
                                  <span
                                    aria-hidden="true"
                                    style={{
                                      position: 'absolute',
                                      top: 3,
                                      right: 3,
                                      width: 6,
                                      height: 6,
                                      borderRadius: '50%',
                                      background: statusColor,
                                    }}
                                  />
                                )
                              )}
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
      ) : tab === 'approvals' ? (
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
              <button type="button" className="btn btn-sm" onClick={() => applyRange(getWeekBounds(new Date(), -1))}>
                <ChevronLeft size={14} />
                Tuần trước
              </button>
              <button type="button" className="btn btn-sm" onClick={() => applyRange(getWeekBounds(new Date(), 0))}>
                Tuần hiện tại
              </button>
              <button type="button" className="btn btn-sm" onClick={() => applyRange(getWeekBounds(new Date(), 1))}>
                Tuần tiếp theo
                <ChevronRight size={14} />
              </button>
            </div>
            {pendingGroups.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={approvalBusy}
                onClick={() => handleApproveSchedule({ count: totalPendingCount })}
                style={{ background: '#16a34a', color: '#fff', borderColor: '#16a34a' }}
              >
                <CheckCircle2 size={14} />
                Duyệt tất cả ({totalPendingCount})
              </button>
            )}
          </div>

          {loading ? (
            <div className="empty-state">Đang tải danh sách lịch chờ duyệt...</div>
          ) : pendingGroups.length === 0 ? (
            <div className="empty-state">
              <CheckCircle2 size={30} color="#16a34a" style={{ marginBottom: 8 }} />
              <div style={{ fontWeight: 600, color: 'var(--text)' }}>Không có lịch nào đang chờ duyệt</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                Khi các khoa/phòng xếp lịch xong và bấm <strong>Gửi duyệt</strong>, yêu cầu sẽ hiển thị tại đây.
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14 }}>
              {pendingGroups.map((group) => {
                const expanded = expandedApprovalDeptId === group.root_department_id;
                return (
                  <div
                    key={group.root_department_id}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                      overflow: 'hidden',
                      background: '#fff',
                    }}
                  >
                    <div
                      style={{
                        padding: '12px 16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                        background: '#f8fafc',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>
                            {group.root_department_name}
                          </span>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 9px',
                              borderRadius: 999,
                              background: '#dbeafe',
                              color: '#1e40af',
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          >
                            <Clock size={12} />
                            {group.count} lượt chờ duyệt
                          </span>
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                          Khoảng ngày: <strong>{formatDateVN(group.min_date)}</strong> → <strong>{formatDateVN(group.max_date)}</strong>
                          {' · '}Người gửi: <strong>{group.submitted_by_name}</strong>
                          {group.submitted_at ? ` · ${new Date(group.submitted_at).toLocaleString('vi-VN')}` : ''}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setExpandedApprovalDeptId(expanded ? null : group.root_department_id)
                          }
                        >
                          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          {expanded ? 'Thu gọn' : 'Xem chi tiết'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={approvalBusy}
                          onClick={() => {
                            setRejectReason('');
                            setRejectModal({
                              department_id: group.root_department_id,
                              department_name: group.root_department_name,
                              start: group.min_date,
                              end: group.max_date,
                              count: group.count,
                            });
                          }}
                        >
                          <XCircle size={14} />
                          Từ chối
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={approvalBusy}
                          onClick={() =>
                            handleApproveSchedule({
                              department_id: group.root_department_id,
                              department_name: group.root_department_name,
                              start: group.min_date,
                              end: group.max_date,
                              count: group.count,
                            })
                          }
                          style={{ background: '#16a34a', color: '#fff', borderColor: '#16a34a' }}
                        >
                          <CheckCircle2 size={14} />
                          Duyệt
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="table-scroll" style={{ borderTop: '1px solid var(--border)' }}>
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th style={{ width: 105 }}>Ngày</th>
                              <th>Khoa / Phòng</th>
                              <th>Nhiệm vụ / Vị trí</th>
                              <th style={{ width: 120 }}>Khung giờ</th>
                              <th>Nhân viên / Nội dung</th>
                            </tr>
                          </thead>
                          <tbody>
                            {group.items.map((item) => (
                              <tr key={`${item.id}-${item.work_date}-${item.schedule_slot_id}-${item.slot_index}`}>
                                <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}>
                                  {formatDateVN(item.work_date)}
                                </td>
                                <td>{item.department_name}</td>
                                <td>
                                  {item.duty_name}
                                  {item.slot_index > 1 ? ` #${item.slot_index}` : ''}
                                </td>
                                <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                                  {item.start_time}–{item.end_time}
                                </td>
                                <td>
                                  {item.slot_kind === 'note' ? (
                                    <span>{item.note || '—'}</span>
                                  ) : (
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                      {item.job_title_code && (
                                        <span
                                          className="badge-title"
                                          style={{ background: item.job_title_color || '#0F4C5C' }}
                                        >
                                          {item.job_title_code}
                                        </span>
                                      )}
                                      <span style={{ fontWeight: 600 }}>{item.employee_name || '—'}</span>
                                      {item.employee_code && (
                                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                          ({item.employee_code})
                                        </span>
                                      )}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Edit Requests Section */}
          <div style={{ borderTop: '1px solid var(--border)', padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <Pencil size={16} color="var(--primary)" />
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                Yêu cầu chỉnh sửa lịch đã duyệt ({pendingEditRequests.length} chờ xử lý)
              </h3>
            </div>
            {pendingEditRequests.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '8px 0' }}>
                Không có yêu cầu chỉnh sửa lịch nào đang chờ xử lý.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {pendingEditRequests.map((reqItem) => (
                  <div
                    key={`edit-req-${reqItem.id}`}
                    style={{
                      border: '1px solid #fde68a',
                      background: '#fffbeb',
                      borderRadius: 10,
                      padding: '12px 14px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: '1 1 300px' }}>
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: '#92400e' }}>
                        {reqItem.department_name || 'Khoa/Phòng'}
                        {reqItem.work_date ? ` · Ngày ${formatDateVN(reqItem.work_date)}` : ' · Yêu cầu toàn khoa / kỳ'}
                        {reqItem.duty_name ? ` · ${reqItem.duty_name}` : ''}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text)', marginTop: 4 }}>
                        <strong>Lý do:</strong> {reqItem.reason}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                        Người gửi: <strong>{reqItem.requested_by_name || '—'}</strong>
                        {reqItem.requested_at ? ` · ${new Date(reqItem.requested_at).toLocaleString('vi-VN')}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={approvalBusy}
                        onClick={() => handleRejectEditRequest(reqItem)}
                      >
                        <XCircle size={13} />
                        Từ chối
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={approvalBusy}
                        onClick={() => handleApproveEditRequest(reqItem)}
                        style={{ background: '#16a34a', color: '#fff', borderColor: '#16a34a' }}
                      >
                        <CheckCircle2 size={13} />
                        Cho phép sửa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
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
      {rejectModal && (
        <Modal
          title={`Từ chối duyệt lịch · ${rejectModal.department_name || ''}`}
          onClose={() => {
            if (!approvalBusy) setRejectModal(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn"
                disabled={approvalBusy}
                onClick={() => setRejectModal(null)}
              >
                Hủy
              </button>
              <button
                type="submit"
                form="reject-schedule-form"
                className="btn btn-danger"
                disabled={approvalBusy}
              >
                <XCircle size={15} />
                {approvalBusy ? 'Đang xử lý...' : 'Xác nhận từ chối'}
              </button>
            </>
          }
        >
          <form id="reject-schedule-form" onSubmit={handleConfirmReject}>
            <div className="scope-preview" style={{ marginBottom: 12 }}>
              Từ chối <strong>{rejectModal.count}</strong> lượt phân ca từ{' '}
              <strong>{formatDateVN(rejectModal.start)}</strong> đến{' '}
              <strong>{formatDateVN(rejectModal.end)}</strong>. Lịch sẽ được trả về để khoa/phòng chỉnh sửa và gửi duyệt lại.
            </div>
            <div className="field">
              <label>Lý do từ chối (tùy chọn)</label>
              <textarea
                className="input"
                rows={4}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Ví dụ: Thiếu bác sĩ trực đêm ngày thứ 7, vui lòng bổ sung..."
                maxLength={250}
                autoFocus
                style={{ resize: 'vertical', lineHeight: 1.5 }}
              />
            </div>
          </form>
        </Modal>
      )}
      {editReqModal && (
        <Modal
          title="Gửi yêu cầu chỉnh sửa lịch đã duyệt"
          onClose={() => {
            if (!editReqBusy) setEditReqModal(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn"
                disabled={editReqBusy}
                onClick={() => setEditReqModal(null)}
              >
                Hủy
              </button>
              <button
                type="submit"
                form="edit-request-form"
                className="btn btn-primary"
                disabled={editReqBusy}
              >
                <Send size={14} />
                {editReqBusy ? 'Đang gửi...' : 'Gửi yêu cầu chỉnh sửa'}
              </button>
            </>
          }
        >
          <form id="edit-request-form" onSubmit={handleSubmitEditRequest}>
            <div className="scope-preview" style={{ marginBottom: 12 }}>
              {editReqModal.work_date ? (
                <>
                  Vị trí: <strong>{editReqModal.duty_name || 'Ca trực'}</strong> · Ngày{' '}
                  <strong>{formatDateVN(editReqModal.work_date)}</strong>
                  {editReqModal.employee_name ? (
                    <>
                      {' · '}Hiện tại: <strong>{editReqModal.employee_name}</strong>
                    </>
                  ) : null}
                </>
              ) : (
                <>
                  Phạm vi: <strong>{editReqModal.department_name || 'Toàn bộ lịch đã duyệt của khoa/phòng'}</strong>
                  {activePeriod ? ` · Kỳ: ${activePeriod.name}` : latestPeriod ? ` · Kỳ gần nhất: ${latestPeriod.name}` : ''}
                </>
              )}
              <div style={{ marginTop: 4, fontSize: 12.5, color: 'var(--text-muted)' }}>
                Yêu cầu sẽ được gửi đến bộ phận có quyền duyệt. Sau khi được chấp thuận, ô lịch sẽ mở khóa về trạng thái <strong>Nháp</strong> để bạn chỉnh sửa và gửi duyệt lại.
              </div>
            </div>
            <div className="field">
              <label>Lý do cần chỉnh sửa *</label>
              <textarea
                className="input"
                rows={4}
                value={editReqReason}
                onChange={(e) => setEditReqReason(e.target.value)}
                placeholder="Ví dụ: Bác sĩ đổi lịch trực đột xuất, cần điều chỉnh người thay thế..."
                maxLength={500}
                required
                autoFocus
                style={{ resize: 'vertical', lineHeight: 1.5 }}
              />
            </div>
          </form>
        </Modal>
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
