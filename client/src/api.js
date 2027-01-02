import {
  initialDepartments,
  initialEmployees,
  initialJobTitles,
  initialShifts,
  initialUsers,
} from './mockData.js';

const TOKEN_KEY = 'qa_schedule_token';
const DEMO_KEY = 'qa_schedule_demo_mode';
const DEMO_DB_KEY = 'qa_schedule_demo_db_v1';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function isDemoMode() {
  return localStorage.getItem(DEMO_KEY) === '1';
}

export function setDemoMode(enabled) {
  if (enabled) {
    localStorage.setItem(DEMO_KEY, '1');
    if (!localStorage.getItem(DEMO_DB_KEY)) {
      localStorage.setItem(
        DEMO_DB_KEY,
        JSON.stringify({
          departments: initialDepartments,
          jobTitles: initialJobTitles,
          employees: initialEmployees,
          users: initialUsers,
        })
      );
    }
  } else {
    localStorage.removeItem(DEMO_KEY);
  }
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

function readDemoDb() {
  try {
    const raw = localStorage.getItem(DEMO_DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.shifts)) parsed.shifts = initialShifts;
      return parsed;
    }
  } catch {
    // ignore
  }
  const fresh = {
    departments: initialDepartments,
    jobTitles: initialJobTitles,
    employees: initialEmployees,
    users: initialUsers,
    shifts: initialShifts,
  };
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(fresh));
  return fresh;
}

function calcShiftMeta(startTime, endTime) {
  const toMin = (s) => {
    const m = String(s || '').match(/^(\d{1,2}):(\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  };
  const s = toMin(startTime);
  const e = toMin(endTime);
  const is_overnight = e <= s ? 1 : 0;
  const duration_minutes = is_overnight ? 1440 - s + e : e - s;
  return { is_overnight, duration_minutes };
}

function enrichShifts(db) {
  return (db.shifts || [])
    .map((s) => {
      const dept = s.department_id ? db.departments.find((d) => d.id === s.department_id) : null;
      return {
        ...s,
        department_name: dept?.name || null,
        department_code: dept?.code || null,
        slot_count: 0,
      };
    })
    .sort((a, b) => Number(Boolean(a.department_id)) - Number(Boolean(b.department_id)) || (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.start_time.localeCompare(b.start_time));
}

function saveDemoDb(db) {
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
}

function nextId(list) {
  return list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
}

async function request(path, options = {}) {
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status >= 500 && !data.message) {
      throw new Error(
        'Chưa kết nối được máy chủ API (cổng 3004) hoặc MySQL. Vui lòng bật backend/MySQL, hoặc bấm "Dùng thử dữ liệu mẫu (không cần MySQL)" bên dưới để test ngay.'
      );
    }
    throw new Error(data.message || `Lỗi kết nối (${res.status})`);
  }
  return data;
}

function enrichDepartments(db) {
  return db.departments
    .map((d) => ({
      ...d,
      parent_name: db.departments.find((p) => p.id === d.parent_id)?.name || null,
      child_count: db.departments.filter((c) => c.parent_id === d.id).length,
      employee_count: db.employees.filter((e) => e.primary_department_id === d.id).length,
      user_count: db.users.filter((u) => {
        const emp = u.employee_id ? db.employees.find((e) => e.id === u.employee_id) : null;
        return emp?.primary_department_id === d.id;
      }).length,
    }))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name, 'vi'));
}

function enrichJobTitles(db) {
  return db.jobTitles
    .map((jt) => ({
      ...jt,
      employee_count: db.employees.filter((e) => e.job_title_id === jt.id).length,
    }))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

function enrichEmployees(db) {
  return db.employees
    .map((e) => {
      const jt = db.jobTitles.find((j) => j.id === e.job_title_id);
      const dept = db.departments.find((d) => d.id === e.primary_department_id);
      const user = db.users.find((u) => u.employee_id === e.id);
      return {
        ...e,
        job_title_code: jt?.code || '',
        job_title_name: jt?.name || '',
        job_title_color: jt?.color || '#0F4C5C',
        department_name: dept?.name || '',
        user_id: user?.id || null,
        username: user?.username || null,
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}

function enrichUsers(db) {
  return db.users
    .map((u) => {
      const emp = db.employees.find((e) => e.id === u.employee_id);
      const dept = emp ? db.departments.find((d) => d.id === emp.primary_department_id) : null;
      return {
        ...u,
        employee_code: emp?.code || null,
        employee_name: emp?.full_name || null,
        department_id: dept?.id || null,
        department_name: dept?.name || null,
      };
    })
    .sort((a, b) => a.role.localeCompare(b.role) || a.username.localeCompare(b.username));
}

export const api = {
  async setupStatus() {
    return request('/setup/status');
  },
  async testMysql(payload) {
    return request('/setup/test', { method: 'POST', body: JSON.stringify(payload) });
  },
  async initMysql(payload) {
    return request('/setup/init', { method: 'POST', body: JSON.stringify(payload) });
  },

  async register(username, password, full_name) {
    const data = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, full_name }),
    });
    setDemoMode(false);
    setToken(data.token);
    return data.user;
  },

  async login(username, password) {
    const data = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setDemoMode(false);
    setToken(data.token);
    return data.user;
  },

  async me() {
    if (isDemoMode()) {
      return {
        id: 1,
        username: 'admin',
        full_name: 'Quản trị hệ thống',
        role: 'admin',
        department_name: 'Toàn viện',
      };
    }
    return request('/auth/me');
  },

  async updateProfile(payload) {
    if (isDemoMode()) {
      return {
        id: 1,
        username: 'admin',
        full_name: payload.full_name?.trim() || 'Quản trị hệ thống',
        role: 'admin',
        department_name: 'Toàn viện',
      };
    }
    return request('/auth/profile', { method: 'PUT', body: JSON.stringify(payload) });
  },

  logout() {
    setToken(null);
    setDemoMode(false);
  },

  // Departments
  async listDepartments() {
    if (isDemoMode()) return enrichDepartments(readDemoDb());
    return request('/departments');
  },
  async createDepartment(payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const code = payload.code.trim().toUpperCase();
      if (db.departments.some((d) => d.code === code)) throw new Error('Mã khoa/phòng đã tồn tại.');
      const item = { ...payload, id: nextId(db.departments), code, parent_id: payload.parent_id ? Number(payload.parent_id) : null, is_active: payload.is_active ? 1 : 0 };
      db.departments.push(item);
      saveDemoDb(db);
      return item;
    }
    return request('/departments', { method: 'POST', body: JSON.stringify(payload) });
  },
  async updateDepartment(id, payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const code = payload.code.trim().toUpperCase();
      if (db.departments.some((d) => d.code === code && d.id !== id)) throw new Error('Mã khoa/phòng đã tồn tại.');
      if (payload.parent_id && Number(payload.parent_id) === id) throw new Error('Khoa/phòng không thể là cấp trên của chính nó.');
      const idx = db.departments.findIndex((d) => d.id === id);
      if (idx === -1) throw new Error('Không tìm thấy khoa/phòng.');
      db.departments[idx] = { ...db.departments[idx], ...payload, code, parent_id: payload.parent_id ? Number(payload.parent_id) : null, is_active: payload.is_active ? 1 : 0 };
      saveDemoDb(db);
      return db.departments[idx];
    }
    return request(`/departments/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  async deleteDepartment(id) {
    if (isDemoMode()) {
      const db = readDemoDb();
      if (db.departments.some((d) => d.parent_id === id) || db.employees.some((e) => e.primary_department_id === id)) {
        throw new Error('Không thể xóa vì đang có phòng cấp dưới hoặc nhân viên thuộc khoa/phòng này.');
      }
      db.departments = db.departments.filter((d) => d.id !== id);
      saveDemoDb(db);
      return { message: 'Đã xóa khoa/phòng.' };
    }
    return request(`/departments/${id}`, { method: 'DELETE' });
  },
  async importDepartments(items) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const codeToId = new Map(db.departments.map((d) => [String(d.code).toUpperCase(), d.id]));
      const inserted = [];
      const skipped = [];
      const errors = [];

      let pending = items
        .map((raw, idx) => ({
          rowNumber: raw.rowNumber || idx + 2,
          code: String(raw.code || '').trim().toUpperCase(),
          name: String(raw.name || '').trim(),
          parent_code: String(raw.parent_code || '').trim().toUpperCase(),
          sort_order: Number(raw.sort_order) || 0,
          description: raw.description ? String(raw.description).trim() : '',
          is_active:
            raw.is_active === 0 ||
            raw.is_active === '0' ||
            raw.is_active === false ||
            String(raw.is_active || '').toLowerCase() === 'ngưng'
              ? 0
              : 1,
        }))
        .filter((row) => {
          if (!row.code || !row.name) {
            errors.push({ rowNumber: row.rowNumber, code: row.code, message: 'Thiếu mã hoặc tên khoa/phòng.' });
            return false;
          }
          if (codeToId.has(row.code)) {
            skipped.push({ rowNumber: row.rowNumber, code: row.code, name: row.name, message: 'Mã đã tồn tại.' });
            return false;
          }
          return true;
        });

      let progressed = true;
      while (pending.length > 0 && progressed) {
        progressed = false;
        const nextPending = [];
        for (const row of pending) {
          if (row.parent_code && !codeToId.has(row.parent_code)) {
            nextPending.push(row);
            continue;
          }
          const id = nextId(db.departments);
          db.departments.push({
            id,
            code: row.code,
            name: row.name,
            parent_id: row.parent_code ? codeToId.get(row.parent_code) : null,
            sort_order: row.sort_order,
            description: row.description,
            is_active: row.is_active,
          });
          codeToId.set(row.code, id);
          inserted.push({ rowNumber: row.rowNumber, code: row.code, name: row.name });
          progressed = true;
        }
        pending = nextPending;
      }

      for (const row of pending) {
        errors.push({
          rowNumber: row.rowNumber,
          code: row.code,
          message: `Không tìm thấy mã cấp trên "${row.parent_code}".`,
        });
      }

      saveDemoDb(db);
      return { inserted, skipped, errors };
    }
    return request('/departments/import', { method: 'POST', body: JSON.stringify({ items }) });
  },

  // Job Titles
  async listJobTitles() {
    if (isDemoMode()) return enrichJobTitles(readDemoDb());
    return request('/job-titles');
  },
  async createJobTitle(payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const code = payload.code.trim().toUpperCase();
      if (db.jobTitles.some((j) => j.code === code)) throw new Error('Mã chức danh đã tồn tại.');
      const item = { ...payload, id: nextId(db.jobTitles), code, is_active: payload.is_active ? 1 : 0 };
      db.jobTitles.push(item);
      saveDemoDb(db);
      return item;
    }
    return request('/job-titles', { method: 'POST', body: JSON.stringify(payload) });
  },
  async updateJobTitle(id, payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const code = payload.code.trim().toUpperCase();
      if (db.jobTitles.some((j) => j.code === code && j.id !== id)) throw new Error('Mã chức danh đã tồn tại.');
      const idx = db.jobTitles.findIndex((j) => j.id === id);
      if (idx === -1) throw new Error('Không tìm thấy chức danh.');
      db.jobTitles[idx] = { ...db.jobTitles[idx], ...payload, code, is_active: payload.is_active ? 1 : 0 };
      saveDemoDb(db);
      return db.jobTitles[idx];
    }
    return request(`/job-titles/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  async deleteJobTitle(id) {
    if (isDemoMode()) {
      const db = readDemoDb();
      if (db.employees.some((e) => e.job_title_id === id)) {
        throw new Error('Không thể xóa vì đang có nhân viên mang chức danh này.');
      }
      db.jobTitles = db.jobTitles.filter((j) => j.id !== id);
      saveDemoDb(db);
      return { message: 'Đã xóa chức danh.' };
    }
    return request(`/job-titles/${id}`, { method: 'DELETE' });
  },

  async getPublicSettings() {
    if (isDemoMode()) {
      return api.getSettings();
    }
    return request('/settings/public');
  },
  async getSettings() {
    const defaults = {
      schedule_name_format: 'title_last_name',
      app_name: 'Hệ thống Xếp lịch',
      developer_name: '',
      company_name: 'Thuận Mỹ',
      company_logo: '',
      company_address: '',
      company_tax_code: '',
    };
    if (isDemoMode()) {
      try {
        const raw = localStorage.getItem('qa_schedule_demo_settings');
        if (raw) return { ...defaults, ...JSON.parse(raw) };
      } catch {
        // ignore
      }
      return defaults;
    }
    const data = await request('/settings');
    return { ...defaults, ...data };
  },
  async updateSettings(payload) {
    if (isDemoMode()) {
      const current = await api.getSettings();
      const next = { ...current, ...payload };
      localStorage.setItem('qa_schedule_demo_settings', JSON.stringify(next));
      return next;
    }
    return request('/settings', { method: 'PUT', body: JSON.stringify(payload) });
  },

  // Employees
  async listEmployees(params = {}) {
    if (isDemoMode()) {
      let list = enrichEmployees(readDemoDb());
      if (params.q?.trim()) {
        const q = params.q.trim().toLowerCase();
        list = list.filter((e) =>
          [e.code, e.full_name, e.short_name, e.phone].some((v) => v?.toLowerCase().includes(q))
        );
      }
      if (params.job_title_id) list = list.filter((e) => e.job_title_id === Number(params.job_title_id));
      if (params.department_id) list = list.filter((e) => e.primary_department_id === Number(params.department_id));
      return list;
    }
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== '' && v !== null && v !== undefined) qs.set(k, v);
    });
    return request(`/employees${qs.toString() ? `?${qs}` : ''}`);
  },
  async createEmployee(payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const code = payload.code.trim().toUpperCase();
      if (db.employees.some((e) => e.code === code)) throw new Error('Mã nhân viên đã tồn tại.');
      const item = {
        ...payload,
        id: nextId(db.employees),
        code,
        job_title_id: Number(payload.job_title_id),
        primary_department_id: Number(payload.primary_department_id),
        is_active: payload.is_active ? 1 : 0,
      };
      db.employees.push(item);
      saveDemoDb(db);
      return item;
    }
    return request('/employees', { method: 'POST', body: JSON.stringify(payload) });
  },
  async updateEmployee(id, payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const code = payload.code.trim().toUpperCase();
      if (db.employees.some((e) => e.code === code && e.id !== id)) throw new Error('Mã nhân viên đã tồn tại.');
      const idx = db.employees.findIndex((e) => e.id === id);
      if (idx === -1) throw new Error('Không tìm thấy nhân viên.');
      db.employees[idx] = {
        ...db.employees[idx],
        ...payload,
        code,
        job_title_id: Number(payload.job_title_id),
        primary_department_id: Number(payload.primary_department_id),
        is_active: payload.is_active ? 1 : 0,
      };
      saveDemoDb(db);
      return db.employees[idx];
    }
    return request(`/employees/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  async deleteEmployee(id) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const linked = db.users.find((u) => u.employee_id === id);
      if (linked) {
        throw new Error(`Không thể xóa vì nhân viên đang liên kết với tài khoản "${linked.username}".`);
      }
      db.employees = db.employees.filter((e) => e.id !== id);
      saveDemoDb(db);
      return { message: 'Đã xóa nhân viên.' };
    }
    return request(`/employees/${id}`, { method: 'DELETE' });
  },
  async importEmployees(items) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const existingCodes = new Set(db.employees.map((e) => String(e.code).toUpperCase()));
      const titleByCode = new Map(db.jobTitles.map((t) => [String(t.code).toUpperCase(), t.id]));
      const titleByName = new Map(db.jobTitles.map((t) => [String(t.name).trim().toLowerCase(), t.id]));
      const deptByCode = new Map(db.departments.map((d) => [String(d.code).toUpperCase(), d.id]));
      const deptByName = new Map(db.departments.map((d) => [String(d.name).trim().toLowerCase(), d.id]));

      const inserted = [];
      const skipped = [];
      const errors = [];

      items.forEach((raw, idx) => {
        const rowNumber = raw.rowNumber || idx + 2;
        const code = String(raw.code || '').trim().toUpperCase();
        const fullName = String(raw.full_name || '').trim();
        const titleKey = String(raw.job_title || '').trim();
        const deptKey = String(raw.department || '').trim();
        const isActive =
          raw.is_active === 0 ||
          raw.is_active === '0' ||
          raw.is_active === false ||
          String(raw.is_active || '').toLowerCase() === 'ngưng' ||
          String(raw.is_active || '').toLowerCase() === 'tạm nghỉ'
            ? 0
            : 1;

        if (!code || !fullName || !titleKey || !deptKey) {
          errors.push({ rowNumber, code, message: 'Thiếu mã NV, họ tên, chức danh hoặc khoa/phòng.' });
          return;
        }
        if (existingCodes.has(code)) {
          skipped.push({ rowNumber, code, full_name: fullName, message: 'Mã nhân viên đã tồn tại.' });
          return;
        }
        const jobTitleId =
          titleByCode.get(titleKey.toUpperCase()) || titleByName.get(titleKey.toLowerCase());
        if (!jobTitleId) {
          errors.push({ rowNumber, code, message: `Không tìm thấy chức danh "${titleKey}".` });
          return;
        }
        const departmentId =
          deptByCode.get(deptKey.toUpperCase()) || deptByName.get(deptKey.toLowerCase());
        if (!departmentId) {
          errors.push({ rowNumber, code, message: `Không tìm thấy khoa/phòng "${deptKey}".` });
          return;
        }
        db.employees.push({
          id: nextId(db.employees),
          code,
          full_name: fullName,
          short_name: '',
          job_title_id: jobTitleId,
          primary_department_id: departmentId,
          phone: raw.phone ? String(raw.phone).trim() : '',
          email: raw.email ? String(raw.email).trim() : '',
          is_active: isActive,
        });
        existingCodes.add(code);
        inserted.push({ rowNumber, code, full_name: fullName });
      });

      saveDemoDb(db);
      return { inserted, skipped, errors };
    }
    return request('/employees/import', { method: 'POST', body: JSON.stringify({ items }) });
  },

  // Users
  async listUsers() {
    if (isDemoMode()) return enrichUsers(readDemoDb());
    return request('/users');
  },
  async createUser(payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const username = payload.username.trim().toLowerCase();
      if (db.users.some((u) => u.username === username)) throw new Error('Tên đăng nhập đã tồn tại.');
      const empId = payload.employee_id ? Number(payload.employee_id) : null;
      if (empId && db.users.some((u) => u.employee_id === empId)) throw new Error('Nhân viên này đã được liên kết với tài khoản khác.');
      const emp = empId ? db.employees.find((e) => e.id === empId) : null;
      const item = {
        id: nextId(db.users),
        username,
        full_name: payload.full_name.trim(),
        role: payload.role,
        employee_id: empId,
        department_id: emp?.primary_department_id || null,
        is_active: payload.is_active ? 1 : 0,
        last_login_at: null,
      };
      db.users.push(item);
      saveDemoDb(db);
      return item;
    }
    return request('/users', { method: 'POST', body: JSON.stringify(payload) });
  },
  async updateUser(id, payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const idx = db.users.findIndex((u) => u.id === id);
      if (idx === -1) throw new Error('Không tìm thấy người dùng.');
      const empId = payload.employee_id ? Number(payload.employee_id) : null;
      if (empId && db.users.some((u) => u.employee_id === empId && u.id !== id)) throw new Error('Nhân viên này đã được liên kết với tài khoản khác.');
      const emp = empId ? db.employees.find((e) => e.id === empId) : null;
      db.users[idx] = {
        ...db.users[idx],
        full_name: payload.full_name.trim(),
        role: payload.role,
        employee_id: empId,
        department_id: emp?.primary_department_id || null,
        is_active: payload.is_active ? 1 : 0,
      };
      saveDemoDb(db);
      return db.users[idx];
    }
    return request(`/users/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  async deleteUser(id) {
    if (isDemoMode()) {
      if (id === 1) throw new Error('Bạn không thể tự xóa tài khoản đang đăng nhập.');
      const db = readDemoDb();
      db.users = db.users.filter((u) => u.id !== id);
      saveDemoDb(db);
      return { message: 'Đã xóa người dùng.' };
    }
    return request(`/users/${id}`, { method: 'DELETE' });
  },

  // Shifts
  async listShifts() {
    if (isDemoMode()) return enrichShifts(readDemoDb());
    return request('/shifts');
  },
  async createShift(payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const code = payload.code.trim().toUpperCase();
      if (db.shifts.some((s) => s.code === code)) throw new Error('Mã ca làm việc đã tồn tại.');
      const meta = calcShiftMeta(payload.start_time, payload.end_time);
      const item = {
        ...payload,
        ...meta,
        id: nextId(db.shifts),
        code,
        department_id: payload.department_id ? Number(payload.department_id) : null,
        sort_order: Number(payload.sort_order) || 0,
        is_active: payload.is_active ? 1 : 0,
      };
      db.shifts.push(item);
      saveDemoDb(db);
      return item;
    }
    return request('/shifts', { method: 'POST', body: JSON.stringify(payload) });
  },
  async updateShift(id, payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const code = payload.code.trim().toUpperCase();
      if (db.shifts.some((s) => s.code === code && s.id !== id)) throw new Error('Mã ca làm việc đã tồn tại.');
      const idx = db.shifts.findIndex((s) => s.id === id);
      if (idx === -1) throw new Error('Không tìm thấy ca làm việc.');
      const meta = calcShiftMeta(payload.start_time, payload.end_time);
      db.shifts[idx] = {
        ...db.shifts[idx],
        ...payload,
        ...meta,
        code,
        department_id: payload.department_id ? Number(payload.department_id) : null,
        sort_order: Number(payload.sort_order) || 0,
        is_active: payload.is_active ? 1 : 0,
      };
      saveDemoDb(db);
      return db.shifts[idx];
    }
    return request(`/shifts/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  async deleteShift(id) {
    if (isDemoMode()) {
      const db = readDemoDb();
      db.shifts = db.shifts.filter((s) => s.id !== id);
      saveDemoDb(db);
      return { message: 'Đã xóa ca làm việc.' };
    }
    return request(`/shifts/${id}`, { method: 'DELETE' });
  },

  // Schedule Slots & Assignments
  async listScheduleSlots() {
    if (isDemoMode()) {
      const db = readDemoDb();
      const slots = db.scheduleSlots || [];
      const assigns = db.assignments || [];
      return slots
        .map((sl) => {
          const d = db.departments.find((x) => x.id === sl.department_id);
          const p = d?.parent_id ? db.departments.find((x) => x.id === d.parent_id) : null;
          const gp = p?.parent_id ? db.departments.find((x) => x.id === p.parent_id) : null;
          const jt = db.jobTitles.find((x) => x.id === sl.job_title_id);
          const sh = (db.shifts || []).find((x) => x.id === sl.shift_id);
          return {
            ...sl,
            department_name: d?.name || '',
            department_code: d?.code || '',
            parent_department_id: p?.id || null,
            parent_department_name: p?.name || null,
            grandparent_department_id: gp?.id || null,
            grandparent_department_name: gp?.name || null,
            job_title_code: jt?.code || '',
            job_title_name: jt?.name || '',
            job_title_color: jt?.color || '#0F4C5C',
            shift_code: sh?.code || '',
            shift_name: sh?.name || '',
            start_time: sh?.start_time || '',
            end_time: sh?.end_time || '',
            is_overnight: sh?.is_overnight || 0,
            shift_type: sh?.shift_type || 'normal',
            shift_color: sh?.color || '#FEF3C7',
            assignment_count: assigns.filter((a) => a.schedule_slot_id === sl.id).length,
          };
        })
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id);
    }
    return request('/schedule/slots');
  },
  async createScheduleSlot(payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      if (!Array.isArray(db.scheduleSlots)) db.scheduleSlots = [];
      const item = {
        id: nextId(db.scheduleSlots),
        department_id: Number(payload.department_id),
        job_title_id: Number(payload.job_title_id),
        shift_id: Number(payload.shift_id),
        duty_name: payload.duty_name.trim(),
        headcount: Math.max(1, Number(payload.headcount) || 1),
        sort_order: Number(payload.sort_order) || 0,
        is_active: payload.is_active ? 1 : 0,
      };
      db.scheduleSlots.push(item);
      saveDemoDb(db);
      return item;
    }
    return request('/schedule/slots', { method: 'POST', body: JSON.stringify(payload) });
  },
  async updateScheduleSlot(id, payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      if (!Array.isArray(db.scheduleSlots)) db.scheduleSlots = [];
      const idx = db.scheduleSlots.findIndex((s) => s.id === id);
      if (idx === -1) throw new Error('Không tìm thấy vị trí phân ca.');
      db.scheduleSlots[idx] = {
        ...db.scheduleSlots[idx],
        department_id: Number(payload.department_id),
        job_title_id: Number(payload.job_title_id),
        shift_id: Number(payload.shift_id),
        duty_name: payload.duty_name.trim(),
        headcount: Math.max(1, Number(payload.headcount) || 1),
        sort_order: Number(payload.sort_order) || 0,
        is_active: payload.is_active ? 1 : 0,
      };
      saveDemoDb(db);
      return db.scheduleSlots[idx];
    }
    return request(`/schedule/slots/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  async deleteScheduleSlot(id) {
    if (isDemoMode()) {
      const db = readDemoDb();
      if ((db.assignments || []).some((a) => a.schedule_slot_id === id)) {
        throw new Error('Không thể xóa vì vị trí này đã có dữ liệu phân ca.');
      }
      db.scheduleSlots = (db.scheduleSlots || []).filter((s) => s.id !== id);
      saveDemoDb(db);
      return { message: 'Đã xóa vị trí phân ca.' };
    }
    return request(`/schedule/slots/${id}`, { method: 'DELETE' });
  },
  async listAssignments(start, end, { approvedOnly = false } = {}) {
    if (isDemoMode()) {
      const db = readDemoDb();
      return (db.assignments || [])
        .filter((a) => a.work_date >= start && a.work_date <= end)
        .filter((a) => !approvedOnly || (a.approval_status || 'approved') === 'approved')
        .map((a) => {
          const emp = db.employees.find((e) => e.id === a.employee_id);
          const jt = emp ? db.jobTitles.find((j) => j.id === emp.job_title_id) : null;
          const dept = emp ? db.departments.find((d) => d.id === emp.primary_department_id) : null;
          return {
            ...a,
            approval_status: a.approval_status || 'approved',
            employee_name: emp?.full_name || '',
            employee_code: emp?.code || '',
            employee_phone: emp?.phone || '',
            employee_email: emp?.email || '',
            employee_department_name: dept?.name || '',
            job_title_code: jt?.code || '',
            job_title_name: jt?.name || '',
            job_title_color: jt?.color || '#0F4C5C',
          };
        });
    }
    const qs = new URLSearchParams({ start, end });
    if (approvedOnly) qs.set('approved_only', '1');
    return request(`/schedule/assignments?${qs.toString()}`);
  },
  async saveAssignment(payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      if (!Array.isArray(db.assignments)) db.assignments = [];
      const idx = Math.max(1, Number(payload.slot_index) || 1);
      const existing = db.assignments.find(
        (a) =>
          a.work_date === payload.work_date &&
          a.schedule_slot_id === Number(payload.schedule_slot_id) &&
          a.slot_index === idx
      );
      if (existing && (existing.approval_status === 'pending' || existing.approval_status === 'approved')) {
        throw new Error(
          existing.approval_status === 'pending'
            ? 'Lịch đang chờ duyệt (đã gửi duyệt) nên không thể chỉnh sửa hoặc xóa.'
            : 'Lịch đã được duyệt nên không thể chỉnh sửa hoặc xóa.'
        );
      }
      db.assignments = db.assignments.filter(
        (a) =>
          !(
            a.work_date === payload.work_date &&
            a.schedule_slot_id === Number(payload.schedule_slot_id) &&
            a.slot_index === idx
          )
      );
      if (payload.employee_id || payload.note) {
        db.assignments.push({
          id: nextId(db.assignments),
          work_date: payload.work_date,
          schedule_slot_id: Number(payload.schedule_slot_id),
          slot_index: idx,
          employee_id: payload.employee_id ? Number(payload.employee_id) : null,
          note: payload.note || null,
          approval_status: 'draft',
          submitted_by: null,
          submitted_at: null,
          approved_by: null,
          approved_at: null,
          reject_reason: null,
        });
      }
      saveDemoDb(db);
      return { ok: true, approval_status: 'draft' };
    }
    return request('/schedule/assignments', { method: 'PUT', body: JSON.stringify(payload) });
  },
  async listPendingApprovals({ start, end } = {}) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const deptById = new Map((db.departments || []).map((d) => [Number(d.id), d]));
      const getRootId = (deptId) => {
        let cur = deptById.get(Number(deptId));
        const seen = new Set();
        while (cur && cur.parent_id && !seen.has(cur.id)) {
          seen.add(cur.id);
          const p = deptById.get(Number(cur.parent_id));
          if (!p) break;
          cur = p;
        }
        return cur ? Number(cur.id) : Number(deptId);
      };
      const pending = (db.assignments || []).filter(
        (a) => a.approval_status === 'pending' && (!start || a.work_date >= start) && (!end || a.work_date <= end)
      );
      const groups = new Map();
      pending.forEach((a) => {
        const sl = (db.scheduleSlots || []).find((s) => s.id === a.schedule_slot_id);
        if (!sl) return;
        const sh = (db.shifts || []).find((s) => s.id === sl.shift_id);
        const emp = (db.employees || []).find((e) => e.id === a.employee_id);
        const jt = emp ? (db.jobTitles || []).find((j) => j.id === emp.job_title_id) : null;
        const d = deptById.get(Number(sl.department_id));
        const rootId = getRootId(sl.department_id);
        const root = deptById.get(rootId);
        if (!groups.has(rootId)) {
          groups.set(rootId, {
            root_department_id: rootId,
            root_department_name: root?.name || d?.name || '—',
            count: 0,
            min_date: a.work_date,
            max_date: a.work_date,
            submitted_by_name: 'Demo User',
            submitted_at: a.submitted_at || new Date().toISOString(),
            items: [],
          });
        }
        const g = groups.get(rootId);
        g.count += 1;
        if (a.work_date < g.min_date) g.min_date = a.work_date;
        if (a.work_date > g.max_date) g.max_date = a.work_date;
        g.items.push({
          ...a,
          department_id: sl.department_id,
          department_name: d?.name || '',
          duty_name: sl.duty_name,
          slot_kind: sl.slot_kind || 'staff',
          start_time: sh?.start_time || '',
          end_time: sh?.end_time || '',
          employee_name: emp?.full_name || '',
          employee_code: emp?.code || '',
          job_title_code: jt?.code || '',
          job_title_color: jt?.color || '#0F4C5C',
        });
      });
      return Array.from(groups.values());
    }
    const qs = new URLSearchParams();
    if (start) qs.set('start', start);
    if (end) qs.set('end', end);
    return request(`/schedule/approvals${qs.toString() ? `?${qs}` : ''}`);
  },
  async submitSchedule({ start, end, department_id = null }) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const deptById = new Map((db.departments || []).map((d) => [Number(d.id), d]));
      const getRootId = (deptId) => {
        let cur = deptById.get(Number(deptId));
        const seen = new Set();
        while (cur && cur.parent_id && !seen.has(cur.id)) {
          seen.add(cur.id);
          const p = deptById.get(Number(cur.parent_id));
          if (!p) break;
          cur = p;
        }
        return cur ? Number(cur.id) : Number(deptId);
      };
      let updated = 0;
      const nowIso = new Date().toISOString();
      db.assignments = (db.assignments || []).map((a) => {
        if (a.work_date < start || a.work_date > end) return a;
        if (!['draft', 'rejected'].includes(a.approval_status || 'draft')) return a;
        const sl = (db.scheduleSlots || []).find((s) => s.id === a.schedule_slot_id);
        if (department_id && sl && getRootId(sl.department_id) !== Number(department_id)) return a;
        updated += 1;
        return { ...a, approval_status: 'pending', submitted_at: nowIso, reject_reason: null };
      });
      saveDemoDb(db);
      return { updated };
    }
    return request('/schedule/submit', { method: 'POST', body: JSON.stringify({ start, end, department_id }) });
  },
  async approveSchedule({ start, end, department_id = null }) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const deptById = new Map((db.departments || []).map((d) => [Number(d.id), d]));
      const getRootId = (deptId) => {
        let cur = deptById.get(Number(deptId));
        const seen = new Set();
        while (cur && cur.parent_id && !seen.has(cur.id)) {
          seen.add(cur.id);
          const p = deptById.get(Number(cur.parent_id));
          if (!p) break;
          cur = p;
        }
        return cur ? Number(cur.id) : Number(deptId);
      };
      let updated = 0;
      const nowIso = new Date().toISOString();
      db.assignments = (db.assignments || []).map((a) => {
        if (a.work_date < start || a.work_date > end) return a;
        if (a.approval_status !== 'pending') return a;
        const sl = (db.scheduleSlots || []).find((s) => s.id === a.schedule_slot_id);
        if (department_id && sl && getRootId(sl.department_id) !== Number(department_id)) return a;
        updated += 1;
        return { ...a, approval_status: 'approved', approved_at: nowIso, reject_reason: null };
      });
      saveDemoDb(db);
      return { updated };
    }
    return request('/schedule/approve', { method: 'POST', body: JSON.stringify({ start, end, department_id }) });
  },
  async rejectSchedule({ start, end, department_id = null, reason = '' }) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const deptById = new Map((db.departments || []).map((d) => [Number(d.id), d]));
      const getRootId = (deptId) => {
        let cur = deptById.get(Number(deptId));
        const seen = new Set();
        while (cur && cur.parent_id && !seen.has(cur.id)) {
          seen.add(cur.id);
          const p = deptById.get(Number(cur.parent_id));
          if (!p) break;
          cur = p;
        }
        return cur ? Number(cur.id) : Number(deptId);
      };
      let updated = 0;
      const nowIso = new Date().toISOString();
      db.assignments = (db.assignments || []).map((a) => {
        if (a.work_date < start || a.work_date > end) return a;
        if (a.approval_status !== 'pending') return a;
        const sl = (db.scheduleSlots || []).find((s) => s.id === a.schedule_slot_id);
        if (department_id && sl && getRootId(sl.department_id) !== Number(department_id)) return a;
        updated += 1;
        return { ...a, approval_status: 'rejected', approved_at: nowIso, reject_reason: reason?.trim() || null };
      });
      saveDemoDb(db);
      return { updated };
    }
    return request('/schedule/reject', { method: 'POST', body: JSON.stringify({ start, end, department_id, reason }) });
  },
  // Schedule Periods & Edit Requests
  async listSchedulePeriods() {
    if (isDemoMode()) {
      const db = readDemoDb();
      const now = new Date();
      let changed = false;
      const list = (db.schedulePeriods || []).map((p) => {
        if (p.mode === 'auto') {
          let nextStatus = p.status;
          if (p.close_at && now >= new Date(p.close_at)) nextStatus = 'closed';
          else if (p.open_at && now >= new Date(p.open_at)) nextStatus = 'open';
          else if (p.open_at && now < new Date(p.open_at)) nextStatus = 'draft';
          if (nextStatus !== p.status) {
            changed = true;
            return { ...p, status: nextStatus };
          }
        }
        return p;
      });
      if (changed) {
        db.schedulePeriods = list;
        saveDemoDb(db);
      }
      return list.sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)) || b.id - a.id);
    }
    return request('/schedule-periods');
  },
  async getActiveSchedulePeriod() {
    if (isDemoMode()) {
      const list = await api.listSchedulePeriods();
      const activePeriod = list.find((p) => p.status === 'open') || null;
      return { activePeriod, latestPeriod: list[0] || null };
    }
    return request('/schedule-periods/active');
  },
  async createSchedulePeriod(payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      if (!Array.isArray(db.schedulePeriods)) db.schedulePeriods = [];
      const item = {
        ...payload,
        id: nextId(db.schedulePeriods),
        min_scheduled_days: Math.max(0, Number(payload.min_scheduled_days) || 0),
        notify_all: Boolean(payload.notify_all),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      db.schedulePeriods.push(item);
      if (item.notify_all && item.status === 'open') {
        if (!Array.isArray(db.systemNotifications)) db.systemNotifications = [];
        db.systemNotifications.unshift({
          id: Date.now(),
          title: `Đã mở kỳ xếp lịch: ${item.name}`,
          message: item.announcement || `Kỳ xếp lịch (${item.start_date} → ${item.end_date}) đã mở.`,
          type: 'period_open',
          created_at: new Date().toISOString(),
        });
      }
      saveDemoDb(db);
      return item;
    }
    return request('/schedule-periods', { method: 'POST', body: JSON.stringify(payload) });
  },
  async updateSchedulePeriod(id, payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      if (!Array.isArray(db.schedulePeriods)) db.schedulePeriods = [];
      const idx = db.schedulePeriods.findIndex((p) => p.id === Number(id));
      if (idx === -1) throw new Error('Không tìm thấy kỳ xếp lịch.');
      db.schedulePeriods[idx] = {
        ...db.schedulePeriods[idx],
        ...payload,
        min_scheduled_days: Math.max(0, Number(payload.min_scheduled_days) || 0),
        notify_all: Boolean(payload.notify_all),
        updated_at: new Date().toISOString(),
      };
      saveDemoDb(db);
      return db.schedulePeriods[idx];
    }
    return request(`/schedule-periods/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  async openSchedulePeriod(id) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const idx = (db.schedulePeriods || []).findIndex((p) => p.id === Number(id));
      if (idx === -1) throw new Error('Không tìm thấy kỳ xếp lịch.');
      db.schedulePeriods[idx].status = 'open';
      db.schedulePeriods[idx].mode = 'manual';
      if (db.schedulePeriods[idx].notify_all) {
        if (!Array.isArray(db.systemNotifications)) db.systemNotifications = [];
        db.systemNotifications.unshift({
          id: Date.now(),
          title: `Đã mở kỳ xếp lịch: ${db.schedulePeriods[idx].name}`,
          message: db.schedulePeriods[idx].announcement || 'Kỳ xếp lịch đã được mở.',
          type: 'period_open',
          created_at: new Date().toISOString(),
        });
      }
      saveDemoDb(db);
      return { ok: true, status: 'open' };
    }
    return request(`/schedule-periods/${id}/open`, { method: 'POST' });
  },
  async closeSchedulePeriod(id) {
    if (isDemoMode()) {
      const db = readDemoDb();
      const idx = (db.schedulePeriods || []).findIndex((p) => p.id === Number(id));
      if (idx === -1) throw new Error('Không tìm thấy kỳ xếp lịch.');
      db.schedulePeriods[idx].status = 'closed';
      db.schedulePeriods[idx].mode = 'manual';
      if (db.schedulePeriods[idx].notify_all) {
        if (!Array.isArray(db.systemNotifications)) db.systemNotifications = [];
        db.systemNotifications.unshift({
          id: Date.now(),
          title: `Đã đóng kỳ xếp lịch: ${db.schedulePeriods[idx].name}`,
          message: db.schedulePeriods[idx].announcement || 'Kỳ xếp lịch đã đóng.',
          type: 'period_close',
          created_at: new Date().toISOString(),
        });
      }
      saveDemoDb(db);
      return { ok: true, status: 'closed' };
    }
    return request(`/schedule-periods/${id}/close`, { method: 'POST' });
  },
  async deleteSchedulePeriod(id) {
    if (isDemoMode()) {
      const db = readDemoDb();
      db.schedulePeriods = (db.schedulePeriods || []).filter((p) => p.id !== Number(id));
      saveDemoDb(db);
      return { message: 'Đã xóa kỳ xếp lịch.' };
    }
    return request(`/schedule-periods/${id}`, { method: 'DELETE' });
  },
  async listSystemNotifications() {
    if (isDemoMode()) {
      const db = readDemoDb();
      return (db.systemNotifications || []).slice(0, 30);
    }
    return request('/schedule-periods/notifications');
  },
  async listEditRequests() {
    if (isDemoMode()) {
      const db = readDemoDb();
      return (db.editRequests || []).map((r) => {
        const d = (db.departments || []).find((x) => x.id === r.department_id);
        const sl = (db.scheduleSlots || []).find((x) => x.id === r.schedule_slot_id);
        return {
          ...r,
          department_name: d?.name || '',
          duty_name: sl?.duty_name || '',
          requested_by_name: 'Demo User',
        };
      });
    }
    return request('/schedule-periods/edit-requests');
  },
  async createEditRequest(payload) {
    if (isDemoMode()) {
      const db = readDemoDb();
      if (!Array.isArray(db.editRequests)) db.editRequests = [];
      const item = {
        ...payload,
        id: nextId(db.editRequests),
        status: 'pending',
        requested_at: new Date().toISOString(),
      };
      db.editRequests.unshift(item);
      saveDemoDb(db);
      return item;
    }
    return request('/schedule-periods/edit-requests', { method: 'POST', body: JSON.stringify(payload) });
  },
  async approveEditRequest(id, review_note = '') {
    if (isDemoMode()) {
      const db = readDemoDb();
      const reqItem = (db.editRequests || []).find((r) => r.id === Number(id));
      if (!reqItem) throw new Error('Không tìm thấy yêu cầu.');
      reqItem.status = 'approved';
      reqItem.review_note = review_note || null;
      reqItem.reviewed_at = new Date().toISOString();
      let unlocked = 0;
      db.assignments = (db.assignments || []).map((a) => {
        if (reqItem.schedule_slot_id && reqItem.work_date) {
          if (a.schedule_slot_id === Number(reqItem.schedule_slot_id) && a.work_date === reqItem.work_date && a.slot_index === (reqItem.slot_index || 1)) {
            unlocked += 1;
            return { ...a, approval_status: 'draft', approved_at: null };
          }
        } else if (['approved', 'pending'].includes(a.approval_status)) {
          unlocked += 1;
          return { ...a, approval_status: 'draft', approved_at: null };
        }
        return a;
      });
      saveDemoDb(db);
      return { ok: true, unlocked };
    }
    return request(`/schedule-periods/edit-requests/${id}/approve`, { method: 'POST', body: JSON.stringify({ review_note }) });
  },
  async rejectEditRequest(id, review_note = '') {
    if (isDemoMode()) {
      const db = readDemoDb();
      const reqItem = (db.editRequests || []).find((r) => r.id === Number(id));
      if (!reqItem) throw new Error('Không tìm thấy yêu cầu.');
      reqItem.status = 'rejected';
      reqItem.review_note = review_note || null;
      reqItem.reviewed_at = new Date().toISOString();
      saveDemoDb(db);
      return { ok: true };
    }
    return request(`/schedule-periods/edit-requests/${id}/reject`, { method: 'POST', body: JSON.stringify({ review_note }) });
  },

  async getMyPermissions() {
    if (isDemoMode()) {
      const defaultAdminPerms = [
        'overview.view', 'schedule.view', 'schedule.manage', 'schedule.approve', 'schedule_periods.manage', 'schedule.manage_leadership',
        'schedule.export_pdf', 'schedule.export_excel', 'slots.manage',
        'departments.manage', 'job_titles.manage', 'employees.manage',
        'shifts.manage', 'users.manage', 'roles.manage', 'settings.manage',
      ];
      let perms = defaultAdminPerms;
      let leadershipDepartmentIds = [];
      try {
        const saved = localStorage.getItem('qa_schedule_demo_perms');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.admin && typeof parsed.admin === 'object') {
            perms = defaultAdminPerms.filter((key) =>
              key in parsed.admin ? Boolean(parsed.admin[key]) : true
            );
          }
        }
        const savedDepts = localStorage.getItem('qa_schedule_demo_leadership_depts');
        if (savedDepts) {
          const parsedDepts = JSON.parse(savedDepts);
          if (Array.isArray(parsedDepts)) leadershipDepartmentIds = parsedDepts.map(Number);
        }
      } catch {
        // ignore
      }
      return {
        role: 'admin',
        permissions: perms,
        leadershipDepartmentIds,
      };
    }
    return request('/permissions/me');
  },
  async getPermissionsMatrix() {
    if (isDemoMode()) {
      const roles = [
        { key: 'admin', label: 'Quản trị', desc: 'Toàn quyền quản trị hệ thống' },
        { key: 'khth', label: 'KHTH', desc: 'Kế hoạch tổng hợp — điều phối lịch toàn viện' },
        { key: 'manager', label: 'Quản lý khoa', desc: 'Quản lý lịch & nhân sự trong khoa' },
        { key: 'head_nurse', label: 'Điều dưỡng trưởng', desc: 'Điều phối lịch trực điều dưỡng/nhân sự' },
        { key: 'staff', label: 'Nhân viên', desc: 'Quyền mặc định thấp nhất khi tự đăng ký' },
      ];
      const catalog = [
        { key: 'overview.view', group: 'Vận hành', label: 'Xem Tổng quan hệ thống' },
        { key: 'schedule.view', group: 'Vận hành', label: 'Xem Lịch làm việc toàn viện' },
        { key: 'schedule.manage', group: 'Vận hành', label: 'Xếp / chỉnh sửa Lịch trực' },
        { key: 'schedule.approve', group: 'Vận hành', label: 'Duyệt lịch làm việc' },
        { key: 'schedule_periods.manage', group: 'Vận hành', label: 'Mở / đóng & Quản lý kỳ xếp lịch' },
        { key: 'schedule.manage_leadership', group: 'Vận hành', label: 'Xếp lịch Ban lãnh đạo & Lịch họp' },
        { key: 'schedule.export_pdf', group: 'Vận hành', label: 'Xuất file lịch làm việc (PDF)' },
        { key: 'schedule.export_excel', group: 'Vận hành', label: 'Xuất file lịch làm việc (Excel)' },
        { key: 'slots.manage', group: 'Vận hành', label: 'Cấu hình Định biên vị trí' },
        { key: 'departments.manage', group: 'Danh mục tổ chức & nhân sự', label: 'Quản lý Khoa / Phòng & Import' },
        { key: 'job_titles.manage', group: 'Danh mục tổ chức & nhân sự', label: 'Quản lý Chức danh' },
        { key: 'employees.manage', group: 'Danh mục tổ chức & nhân sự', label: 'Quản lý Nhân viên & Import' },
        { key: 'shifts.manage', group: 'Thiết lập lịch', label: 'Quản lý Ca làm việc' },
        { key: 'users.manage', group: 'Hệ thống', label: 'Quản lý Người dùng & đổi vai trò' },
        { key: 'roles.manage', group: 'Hệ thống', label: 'Cấu hình Phân quyền vai trò' },
        { key: 'settings.manage', group: 'Hệ thống', label: 'Quản lý Cấu hình hệ thống' },
      ];
      const defaults = {
        admin: catalog.map((c) => c.key),
        khth: ['overview.view', 'schedule.view', 'schedule.manage', 'schedule.approve', 'schedule_periods.manage', 'schedule.manage_leadership', 'slots.manage', 'departments.manage', 'job_titles.manage', 'employees.manage', 'shifts.manage'],
        manager: ['overview.view', 'schedule.view', 'schedule.manage', 'slots.manage', 'departments.manage', 'employees.manage', 'shifts.manage'],
        head_nurse: ['overview.view', 'schedule.view', 'schedule.manage'],
        staff: ['overview.view', 'schedule.view'],
      };
      let savedMatrix = null;
      let leadershipDepartmentIds = [];
      try {
        const saved = localStorage.getItem('qa_schedule_demo_perms');
        if (saved) savedMatrix = JSON.parse(saved);
        const savedDepts = localStorage.getItem('qa_schedule_demo_leadership_depts');
        if (savedDepts) {
          const parsedDepts = JSON.parse(savedDepts);
          if (Array.isArray(parsedDepts)) leadershipDepartmentIds = parsedDepts.map(Number);
        }
      } catch {
        // ignore
      }
      const matrix = {};
      roles.forEach((r) => {
        const set = new Set(defaults[r.key] || []);
        matrix[r.key] = {};
        catalog.forEach((c) => {
          const savedRole = savedMatrix?.[r.key];
          matrix[r.key][c.key] =
            savedRole && c.key in savedRole ? Boolean(savedRole[c.key]) : set.has(c.key);
        });
      });
      matrix.admin['roles.manage'] = true;
      matrix.admin['users.manage'] = true;
      return { roles, catalog, matrix, leadershipDepartmentIds };
    }
    return request('/permissions');
  },
  async savePermissionsMatrix(matrix, leadershipDepartmentIds = null) {
    if (isDemoMode()) {
      localStorage.setItem('qa_schedule_demo_perms', JSON.stringify(matrix));
      if (Array.isArray(leadershipDepartmentIds)) {
        localStorage.setItem('qa_schedule_demo_leadership_depts', JSON.stringify(leadershipDepartmentIds));
      }
      return { ok: true, message: 'Đã lưu phân quyền vai trò và phòng ban.' };
    }
    return request('/permissions', {
      method: 'PUT',
      body: JSON.stringify({ matrix, leadershipDepartmentIds }),
    });
  },

  // Audit logs
  async listAuditLogs(params = {}) {
    if (isDemoMode()) return [];
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== '' && v !== null && v !== undefined) qs.set(k, v);
    });
    return request(`/audit-logs${qs.toString() ? `?${qs}` : ''}`);
  },

  // Backup & Restore
  async getBackups() {
    if (isDemoMode()) {
      return {
        config: { auto_enabled: false, frequency: 'daily', time: '02:00' },
        backups: [],
        maxBackups: 3,
      };
    }
    return request('/backup');
  },
  async saveBackupConfig(payload) {
    if (isDemoMode()) return { config: payload };
    return request('/backup/config', { method: 'PUT', body: JSON.stringify(payload) });
  },
  async createBackup() {
    if (isDemoMode()) throw new Error('Chức năng sao lưu chỉ hoạt động khi kết nối MySQL.');
    return request('/backup/create', { method: 'POST' });
  },
  async restoreBackup(filename) {
    if (isDemoMode()) throw new Error('Chức năng khôi phục chỉ hoạt động khi kết nối MySQL.');
    return request(`/backup/restore/${encodeURIComponent(filename)}`, { method: 'POST' });
  },
  async restoreBackupUpload(snapshot) {
    if (isDemoMode()) throw new Error('Chức năng khôi phục chỉ hoạt động khi kết nối MySQL.');
    return request('/backup/restore-upload', { method: 'POST', body: JSON.stringify({ snapshot }) });
  },
  async deleteBackup(filename) {
    if (isDemoMode()) throw new Error('Chức năng xóa sao lưu chỉ hoạt động khi kết nối MySQL.');
    return request(`/backup/${encodeURIComponent(filename)}`, { method: 'DELETE' });
  },
  async downloadBackup(filename) {
    const token = getToken();
    const res = await fetch(`/api/backup/download/${encodeURIComponent(filename)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Không tải được file sao lưu.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async copyScheduleWeek(from_start, to_start) {
    if (isDemoMode()) {
      const db = readDemoDb();
      if (!Array.isArray(db.assignments)) db.assignments = [];
      const fromDate = new Date(`${from_start}T00:00:00`);
      const toDate = new Date(`${to_start}T00:00:00`);
      const fmt = (d) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const fromEnd = new Date(fromDate);
      fromEnd.setDate(fromEnd.getDate() + 6);
      const sources = db.assignments.filter((a) => a.work_date >= fmt(fromDate) && a.work_date <= fmt(fromEnd));
      let copied = 0;
      let skipped = 0;
      sources.forEach((row) => {
        const src = new Date(`${row.work_date}T00:00:00`);
        const offset = Math.round((src - fromDate) / 86400000);
        const target = new Date(toDate);
        target.setDate(target.getDate() + offset);
        const targetStr = fmt(target);
        const existingTarget = db.assignments.find(
          (a) =>
            a.work_date === targetStr &&
            a.schedule_slot_id === row.schedule_slot_id &&
            a.slot_index === row.slot_index
        );
        if (existingTarget && ['pending', 'approved'].includes(existingTarget.approval_status)) {
          skipped += 1;
          return;
        }
        db.assignments = db.assignments.filter(
          (a) =>
            !(
              a.work_date === targetStr &&
              a.schedule_slot_id === row.schedule_slot_id &&
              a.slot_index === row.slot_index
            )
        );
        db.assignments.push({
          id: nextId(db.assignments),
          work_date: targetStr,
          schedule_slot_id: row.schedule_slot_id,
          slot_index: row.slot_index,
          employee_id: row.employee_id,
          note: row.note,
          approval_status: 'draft',
          submitted_by: null,
          submitted_at: null,
          approved_by: null,
          approved_at: null,
          reject_reason: null,
        });
        copied += 1;
      });
      saveDemoDb(db);
      return { copied, skipped };
    }
    return request('/schedule/copy-week', { method: 'POST', body: JSON.stringify({ from_start, to_start }) });
  },
};
