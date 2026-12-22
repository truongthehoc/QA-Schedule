USE `qa_schedule`;

-- Chức danh chuẩn hóa dựa trên mẫu lịch Thuận Mỹ
INSERT IGNORE INTO `job_titles` (`code`, `name`, `color`, `sort_order`) VALUES
  ('BS',   'Bác sĩ',                 '#0F4C5C', 1),
  ('DD',   'Điều dưỡng',             '#2B6CB0', 2),
  ('HS',   'Hộ sinh',                '#9D174D', 3),
  ('KTV',  'Kỹ thuật viên Y',        '#0F766E', 4),
  ('CNXN', 'Cử nhân Xét nghiệm',     '#6B21A8', 5),
  ('BSHT', 'Bác sĩ hợp tác',         '#0E7490', 6);

-- Khoa / Phòng cấp 1 (Chuyên khoa / Hệ)
INSERT IGNORE INTO `departments` (`id`, `code`, `name`, `parent_id`, `sort_order`, `description`) VALUES
  (1,  'NGOAI',   'Ngoại khoa',            NULL, 1, 'Khối chuyên khoa Ngoại tổng hợp'),
  (2,  'GMHS',    'GMHS',                  NULL, 2, 'Gây mê hồi sức'),
  (3,  'SAN',     'Sản khoa',              NULL, 3, 'Khối Sản phụ khoa'),
  (4,  'CLS',     'Cận lâm sàng',          NULL, 4, 'Xét nghiệm & Chẩn đoán hình ảnh'),
  (5,  'NHI',     'Nhi khoa',              NULL, 5, 'Nhi khoa & Sơ sinh'),
  (6,  'NOI',     'Nội khoa',              NULL, 6, 'Hệ Nội khoa'),
  (7,  'CAPCUU',   'Khoa Cấp cứu',              NULL, 7, 'Cấp cứu 24/7'),
  (8,  'LANH_DAO', 'Trực và ký giấy LĐ',        NULL, -2, 'Lịch làm việc, ký giấy và trực lãnh đạo'),
  (9,  'LICH_HOP', 'LỊCH HỌP',                  NULL, -1, 'Lịch họp Sáng / Chiều dạng ghi chú tự do'),
  (10, 'KHTH',     'Phòng Kế hoạch Tổng hợp',   NULL, 10, 'Đơn vị quản lý lịch trực Ban lãnh đạo và Lịch họp');

-- Khoa / Phòng cấp 2 (Đơn vị thuộc Chuyên khoa)
INSERT IGNORE INTO `departments` (`id`, `code`, `name`, `parent_id`, `sort_order`) VALUES
  (10, 'PK_NGOAI',     'PK Ngoại khoa',       1, 1),
  (11, 'KHOA_NGOAI',   'Khoa Ngoại',          1, 2),
  (20, 'KHOA_GMHS',    'Gây mê hồi sức',      2, 1),
  (30, 'PK_SAN',       'PK Sản',              3, 1),
  (31, 'KHOA_SAN',     'Khoa Sản',            3, 2),
  (32, 'KHOA_SAN_VIP', 'Khoa Sản VIP',        3, 3),
  (40, 'KHOA_XN',      'Khoa Xét nghiệm',     4, 1),
  (41, 'KHOA_CDHA',    'Chẩn đoán hình ảnh',  4, 2),
  (50, 'PK_NHI_SS',    'PK Nhi; Sơ sinh',     5, 1),
  (60, 'PK_NOI',       'PK Nội khoa',         6, 1),
  (61, 'PK_TMH',       'PK Tai Mũi Họng',     6, 2),
  (62, 'PK_DALIEU',    'PK Da liễu',          6, 3),
  (63, 'KHOA_NOI',     'Khoa Nội',            6, 4);

-- Phòng / Bàn làm việc cấp 3
INSERT IGNORE INTO `departments` (`id`, `code`, `name`, `parent_id`, `sort_order`) VALUES
  (301, 'P_SAN_015',   'PK Sản 015',      30, 1),
  (302, 'P_SAN_016',   'PK Sản 016',      30, 2),
  (411, 'P_SA_26',     'Siêu âm 26',      41, 1),
  (412, 'P_SA_27',     'Siêu âm 27',      41, 2),
  (413, 'P_SA_028',    'Siêu âm 028',     41, 3),
  (414, 'P_SA_DANHOI', 'Siêu âm Đàn hồi', 41, 4),
  (601, 'P_VIP_004',   'PK. VIP 004',     60, 1),
  (602, 'P_NOI_101',   'PK.101',          60, 2),
  (603, 'P_NOI_102',   'PK.102',          60, 3),
  (604, 'P_NOI_103',   'PK.103',          60, 4),
  (611, 'P_TMH_112',   'PK. TMH 112',     61, 1),
  (621, 'P_DL_118',    'PK Da liễu 118',  62, 1);

-- Nhân viên mẫu
INSERT IGNORE INTO `employees` (`id`, `code`, `full_name`, `short_name`, `job_title_id`, `primary_department_id`, `phone`, `email`) VALUES
  (1,  'NV001', 'Nguyễn Thành Công', 'BS Công',   1, 7,  '0901234001', 'cong.nt@thuanmy.vn'),
  (2,  'NV002', 'Trần Minh Hải',     'BS Hải',    1, 40, '0901234002', 'hai.tm@thuanmy.vn'),
  (3,  'NV003', 'Lê Quốc Bảo',       'BS Bảo',    1, 11, '0901234003', 'bao.lq@thuanmy.vn'),
  (4,  'NV004', 'Phạm Thu Hà',       'BS Hà',     1, 31, '0901234004', 'ha.pt@thuanmy.vn'),
  (5,  'NV005', 'Võ Ngọc Lan',       'BS Lan',    1, 50, '0901234005', 'lan.vn@thuanmy.vn'),
  (6,  'NV006', 'Đặng Hoàng Nam',    'BS Nam',    1, 63, '0901234006', 'nam.dh@thuanmy.vn'),
  (7,  'NV007', 'Bùi Thảo Vy',       'ĐD Vy',     2, 7,  '0901234007', 'vy.bt@thuanmy.vn'),
  (8,  'NV008', 'Huỳnh Gia Linh',    'ĐD Linh',   2, 11, '0901234008', 'linh.hg@thuanmy.vn'),
  (9,  'NV009', 'Ngô Thị Mai',       'HS Mai',    3, 31, '0901234009', 'mai.nt@thuanmy.vn'),
  (10, 'NV010', 'Đỗ Văn Tuấn',       'KTV Tuấn',  4, 40, '0901234010', 'tuan.dv@thuanmy.vn'),
  (11, 'NV011', 'Trịnh Mỹ Duyên',    'CNXN Duyên',5, 40, '0901234011', 'duyen.tm@thuanmy.vn'),
  (12, 'NV012', 'Phan Quang Huy',    'BS Huy',    1, 41, '0901234012', 'huy.pq@thuanmy.vn');

-- Nhân viên mẫu chức danh Bác sĩ hợp tác
INSERT IGNORE INTO `employees` (`id`, `code`, `full_name`, `short_name`, `job_title_id`, `primary_department_id`, `phone`, `email`)
SELECT 13, 'NV013', 'Nguyễn Minh Khôi', 'BS Khôi (HT)', jt.id, 11, '0901234013', 'khoi.nm@thuanmy.vn'
FROM `job_titles` jt WHERE jt.code = 'BSHT'
UNION ALL
SELECT 14, 'NV014', 'Trần Quốc Hưng',   'BS Hưng (HT)', jt.id, 31, '0901234014', 'hung.tq@thuanmy.vn'
FROM `job_titles` jt WHERE jt.code = 'BSHT';

-- Tài khoản mẫu được khởi tạo bởi src/initDb.js (mật khẩu mặc định: Admin@123)
