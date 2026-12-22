export const initialJobTitles = [
  { id: 1, code: 'BS', name: 'Bác sĩ', color: '#0F4C5C', sort_order: 1, is_active: 1 },
  { id: 2, code: 'DD', name: 'Điều dưỡng', color: '#2B6CB0', sort_order: 2, is_active: 1 },
  { id: 3, code: 'HS', name: 'Hộ sinh', color: '#9D174D', sort_order: 3, is_active: 1 },
  { id: 4, code: 'KTV', name: 'Kỹ thuật viên Y', color: '#0F766E', sort_order: 4, is_active: 1 },
  { id: 5, code: 'CNXN', name: 'Cử nhân Xét nghiệm', color: '#6B21A8', sort_order: 5, is_active: 1 },
  { id: 6, code: 'BSHT', name: 'Bác sĩ hợp tác', color: '#0E7490', sort_order: 6, is_active: 1 },
];

export const initialDepartments = [
  { id: 1, code: 'NGOAI', name: 'Ngoại khoa', parent_id: null, sort_order: 1, description: 'Khối chuyên khoa Ngoại tổng hợp', is_active: 1 },
  { id: 2, code: 'GMHS', name: 'GMHS', parent_id: null, sort_order: 2, description: 'Gây mê hồi sức', is_active: 1 },
  { id: 3, code: 'SAN', name: 'Sản khoa', parent_id: null, sort_order: 3, description: 'Khối Sản phụ khoa', is_active: 1 },
  { id: 4, code: 'CLS', name: 'Cận lâm sàng', parent_id: null, sort_order: 4, description: 'Xét nghiệm & Chẩn đoán hình ảnh', is_active: 1 },
  { id: 5, code: 'NHI', name: 'Nhi khoa', parent_id: null, sort_order: 5, description: 'Nhi khoa & Sơ sinh', is_active: 1 },
  { id: 6, code: 'NOI', name: 'Nội khoa', parent_id: null, sort_order: 6, description: 'Hệ Nội khoa', is_active: 1 },
  { id: 7, code: 'CAPCUU', name: 'Khoa Cấp cứu', parent_id: null, sort_order: 7, description: 'Cấp cứu 24/7', is_active: 1 },

  { id: 10, code: 'PK_NGOAI', name: 'PK Ngoại khoa', parent_id: 1, sort_order: 1, description: '', is_active: 1 },
  { id: 11, code: 'KHOA_NGOAI', name: 'Khoa Ngoại', parent_id: 1, sort_order: 2, description: '', is_active: 1 },
  { id: 20, code: 'KHOA_GMHS', name: 'Gây mê hồi sức', parent_id: 2, sort_order: 1, description: '', is_active: 1 },
  { id: 30, code: 'PK_SAN', name: 'PK Sản', parent_id: 3, sort_order: 1, description: '', is_active: 1 },
  { id: 31, code: 'KHOA_SAN', name: 'Khoa Sản', parent_id: 3, sort_order: 2, description: '', is_active: 1 },
  { id: 32, code: 'KHOA_SAN_VIP', name: 'Khoa Sản VIP', parent_id: 3, sort_order: 3, description: '', is_active: 1 },
  { id: 40, code: 'KHOA_XN', name: 'Khoa Xét nghiệm', parent_id: 4, sort_order: 1, description: '', is_active: 1 },
  { id: 41, code: 'KHOA_CDHA', name: 'Chẩn đoán hình ảnh', parent_id: 4, sort_order: 2, description: '', is_active: 1 },
  { id: 50, code: 'PK_NHI_SS', name: 'PK Nhi; Sơ sinh', parent_id: 5, sort_order: 1, description: '', is_active: 1 },
  { id: 60, code: 'PK_NOI', name: 'PK Nội khoa', parent_id: 6, sort_order: 1, description: '', is_active: 1 },
  { id: 61, code: 'PK_TMH', name: 'PK Tai Mũi Họng', parent_id: 6, sort_order: 2, description: '', is_active: 1 },
  { id: 62, code: 'PK_DALIEU', name: 'PK Da liễu', parent_id: 6, sort_order: 3, description: '', is_active: 1 },
  { id: 63, code: 'KHOA_NOI', name: 'Khoa Nội', parent_id: 6, sort_order: 4, description: '', is_active: 1 },

  { id: 301, code: 'P_SAN_015', name: 'PK Sản 015', parent_id: 30, sort_order: 1, description: '', is_active: 1 },
  { id: 302, code: 'P_SAN_016', name: 'PK Sản 016', parent_id: 30, sort_order: 2, description: '', is_active: 1 },
  { id: 411, code: 'P_SA_26', name: 'Siêu âm 26', parent_id: 41, sort_order: 1, description: '', is_active: 1 },
  { id: 412, code: 'P_SA_27', name: 'Siêu âm 27', parent_id: 41, sort_order: 2, description: '', is_active: 1 },
  { id: 413, code: 'P_SA_028', name: 'Siêu âm 028', parent_id: 41, sort_order: 3, description: '', is_active: 1 },
  { id: 414, code: 'P_SA_DANHOI', name: 'Siêu âm Đàn hồi', parent_id: 41, sort_order: 4, description: '', is_active: 1 },
  { id: 601, code: 'P_VIP_004', name: 'PK. VIP 004', parent_id: 60, sort_order: 1, description: '', is_active: 1 },
  { id: 602, code: 'P_NOI_101', name: 'PK.101', parent_id: 60, sort_order: 2, description: '', is_active: 1 },
  { id: 603, code: 'P_NOI_102', name: 'PK.102', parent_id: 60, sort_order: 3, description: '', is_active: 1 },
  { id: 604, code: 'P_NOI_103', name: 'PK.103', parent_id: 60, sort_order: 4, description: '', is_active: 1 },
  { id: 611, code: 'P_TMH_112', name: 'PK. TMH 112', parent_id: 61, sort_order: 1, description: '', is_active: 1 },
  { id: 621, code: 'P_DL_118', name: 'PK Da liễu 118', parent_id: 62, sort_order: 1, description: '', is_active: 1 },
];

export const initialEmployees = [
  { id: 1, code: 'NV001', full_name: 'Nguyễn Thành Công', short_name: 'BS Công', job_title_id: 1, primary_department_id: 7, phone: '0901234001', email: 'cong.nt@thuanmy.vn', is_active: 1 },
  { id: 2, code: 'NV002', full_name: 'Trần Minh Hải', short_name: 'BS Hải', job_title_id: 1, primary_department_id: 40, phone: '0901234002', email: 'hai.tm@thuanmy.vn', is_active: 1 },
  { id: 3, code: 'NV003', full_name: 'Lê Quốc Bảo', short_name: 'BS Bảo', job_title_id: 1, primary_department_id: 11, phone: '0901234003', email: 'bao.lq@thuanmy.vn', is_active: 1 },
  { id: 4, code: 'NV004', full_name: 'Phạm Thu Hà', short_name: 'BS Hà', job_title_id: 1, primary_department_id: 31, phone: '0901234004', email: 'ha.pt@thuanmy.vn', is_active: 1 },
  { id: 5, code: 'NV005', full_name: 'Võ Ngọc Lan', short_name: 'BS Lan', job_title_id: 1, primary_department_id: 50, phone: '0901234005', email: 'lan.vn@thuanmy.vn', is_active: 1 },
  { id: 6, code: 'NV006', full_name: 'Đặng Hoàng Nam', short_name: 'BS Nam', job_title_id: 1, primary_department_id: 63, phone: '0901234006', email: 'nam.dh@thuanmy.vn', is_active: 1 },
  { id: 7, code: 'NV007', full_name: 'Bùi Thảo Vy', short_name: 'ĐD Vy', job_title_id: 2, primary_department_id: 7, phone: '0901234007', email: 'vy.bt@thuanmy.vn', is_active: 1 },
  { id: 8, code: 'NV008', full_name: 'Huỳnh Gia Linh', short_name: 'ĐD Linh', job_title_id: 2, primary_department_id: 11, phone: '0901234008', email: 'linh.hg@thuanmy.vn', is_active: 1 },
  { id: 9, code: 'NV009', full_name: 'Ngô Thị Mai', short_name: 'HS Mai', job_title_id: 3, primary_department_id: 31, phone: '0901234009', email: 'mai.nt@thuanmy.vn', is_active: 1 },
  { id: 10, code: 'NV010', full_name: 'Đỗ Văn Tuấn', short_name: 'KTV Tuấn', job_title_id: 4, primary_department_id: 40, phone: '0901234010', email: 'tuan.dv@thuanmy.vn', is_active: 1 },
  { id: 11, code: 'NV011', full_name: 'Trịnh Mỹ Duyên', short_name: 'CNXN Duyên', job_title_id: 5, primary_department_id: 40, phone: '0901234011', email: 'duyen.tm@thuanmy.vn', is_active: 1 },
  { id: 12, code: 'NV012', full_name: 'Phan Quang Huy', short_name: 'BS Huy', job_title_id: 1, primary_department_id: 41, phone: '0901234012', email: 'huy.pq@thuanmy.vn', is_active: 1 },
  { id: 13, code: 'NV013', full_name: 'Nguyễn Minh Khôi', short_name: 'BS Khôi (HT)', job_title_id: 6, primary_department_id: 11, phone: '0901234013', email: 'khoi.nm@thuanmy.vn', is_active: 1 },
  { id: 14, code: 'NV014', full_name: 'Trần Quốc Hưng', short_name: 'BS Hưng (HT)', job_title_id: 6, primary_department_id: 31, phone: '0901234014', email: 'hung.tq@thuanmy.vn', is_active: 1 },
];

export const initialUsers = [
  { id: 1, username: 'admin', full_name: 'Quản trị hệ thống', role: 'admin', employee_id: null, department_id: null, is_active: 1, last_login_at: '2026-12-21 08:30' },
  { id: 2, username: 'ql_ngoai', full_name: 'Lê Quốc Bảo', role: 'manager', employee_id: 3, department_id: 1, is_active: 1, last_login_at: '2026-12-20 14:12' },
  { id: 3, username: 'ql_capcuu', full_name: 'Nguyễn Thành Công', role: 'manager', employee_id: 1, department_id: 7, is_active: 1, last_login_at: '2026-12-21 07:05' },
  { id: 4, username: 'dd_vy', full_name: 'Bùi Thảo Vy', role: 'staff', employee_id: 7, department_id: 7, is_active: 1, last_login_at: null },
];

export const initialShifts = [
  { id: 1, code: 'HC_NGAY', name: 'Hành chính cả ngày', start_time: '07:00', end_time: '16:00', is_overnight: 0, duration_minutes: 540, shift_type: 'normal', color: '#FEF3C7', department_id: null, sort_order: 1, note: 'Ca hành chính tiêu chuẩn', is_active: 1 },
  { id: 2, code: 'HC_SANG', name: 'Hành chính sáng', start_time: '07:00', end_time: '11:30', is_overnight: 0, duration_minutes: 270, shift_type: 'normal', color: '#FFFBEB', department_id: null, sort_order: 2, note: '', is_active: 1 },
  { id: 3, code: 'HC_SANG_DAI', name: 'Hành chính sáng (12h30)', start_time: '07:00', end_time: '12:30', is_overnight: 0, duration_minutes: 330, shift_type: 'normal', color: '#FFFBEB', department_id: null, sort_order: 3, note: 'Phòng khám Ngoại', is_active: 1 },
  { id: 4, code: 'HC_CHIEU', name: 'Hành chính chiều', start_time: '12:30', end_time: '16:00', is_overnight: 0, duration_minutes: 210, shift_type: 'normal', color: '#FEF9C3', department_id: null, sort_order: 4, note: '', is_active: 1 },
  { id: 5, code: 'TRUC_TRUA', name: 'Trực trưa', start_time: '11:30', end_time: '12:30', is_overnight: 0, duration_minutes: 60, shift_type: 'on_call_noon', color: '#FDE2E7', department_id: null, sort_order: 5, note: '', is_active: 1 },
  { id: 6, code: 'TRUC_DEM', name: 'Trực đêm', start_time: '16:00', end_time: '07:00', is_overnight: 1, duration_minutes: 900, shift_type: 'on_call_night', color: '#FAD1D8', department_id: null, sort_order: 6, note: 'Ca trực qua đêm', is_active: 1 },
  { id: 7, code: 'VIP_SOM', name: 'Khám sớm VIP', start_time: '06:00', end_time: '07:00', is_overnight: 0, duration_minutes: 60, shift_type: 'overtime', color: '#E0F2FE', department_id: 601, sort_order: 7, note: 'Ca riêng PK. VIP 004', is_active: 1 },
  { id: 8, code: 'VIP_TRUA', name: 'Khám thông trưa VIP', start_time: '11:30', end_time: '16:00', is_overnight: 0, duration_minutes: 270, shift_type: 'normal', color: '#FEF3C7', department_id: 601, sort_order: 8, note: 'Ca riêng PK. VIP 004', is_active: 1 },
  { id: 9, code: 'VIP_TOI', name: 'Khám ngoài giờ VIP', start_time: '16:00', end_time: '19:00', is_overnight: 0, duration_minutes: 180, shift_type: 'overtime', color: '#EDE9FE', department_id: 601, sort_order: 9, note: 'Ca riêng PK. VIP 004', is_active: 1 },
  { id: 10, code: 'XN_16_19', name: 'Xét nghiệm ngoài giờ', start_time: '16:00', end_time: '19:00', is_overnight: 0, duration_minutes: 180, shift_type: 'overtime', color: '#EDE9FE', department_id: 40, sort_order: 10, note: 'Ca riêng Khoa Xét nghiệm', is_active: 1 },
];
