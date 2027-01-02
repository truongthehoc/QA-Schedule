import { useMemo, useState } from 'react';
import {
  BadgeCheck,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  Clock,
  HelpCircle,
  KeyRound,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';

const WORKFLOW_STEPS = [
  {
    step: 1,
    title: 'Khoa / Phòng',
    desc: 'Thiết lập cây tổ chức 3 cấp (Chuyên khoa → Khoa/Đơn vị → Phòng/Bàn).',
    icon: Building2,
    target: 'departments',
  },
  {
    step: 2,
    title: 'Chức danh',
    desc: 'Chuẩn hóa mã chức danh (BS, ĐD, HS, KTV, CNXN...) và màu hiển thị.',
    icon: BadgeCheck,
    target: 'job-titles',
  },
  {
    step: 3,
    title: 'Nhân viên',
    desc: 'Thêm hoặc Import Excel nhân sự gắn đúng chức danh và khoa trực thuộc.',
    icon: Users,
    target: 'employees',
  },
  {
    step: 4,
    title: 'Ca làm việc',
    desc: 'Khai báo giờ bắt đầu/kết thúc, loại ca (HC, trực đêm, trưa, ngoài giờ).',
    icon: Clock,
    target: 'shifts',
  },
  {
    step: 5,
    title: 'Định biên & Xếp lịch',
    desc: 'Tạo vị trí trực/lịch họp, sau đó phân công nhân sự hoặc ghi chú cuộc họp.',
    icon: CalendarClock,
    target: 'schedule',
  },
  {
    step: 6,
    title: 'Xem & Xuất Excel',
    desc: 'Tra cứu lịch toàn viện, lọc theo khoa/chức danh và tải file Excel.',
    icon: CalendarRange,
    target: 'public-schedule',
  },
];

const GUIDE_SECTIONS = [
  {
    id: 'master-data',
    title: '1. Thêm & quản lý danh mục nền tảng',
    icon: Building2,
    summary: 'Cần chuẩn bị đầy đủ Khoa/Phòng, Chức danh và Nhân viên trước khi cấu hình định biên xếp lịch.',
    blocks: [
      {
        heading: 'Khoa / Phòng (Cấu trúc cây 3 cấp)',
        items: [
          'Vào menu Khoa / Phòng → bấm Thêm khoa / phòng.',
          'Nhập Mã (viết liền in hoa, không dấu, VD: KHOA_XN, PK_NGOAI, P_VIP_004), Tên hiển thị và chọn Cấp trên nếu là khoa/phòng con.',
          'Cấp 1 (Chuyên khoa/Hệ) dùng để gộp cột bên trái trên lưới lịch; Cấp 2 là Khoa/Đơn vị; Cấp 3 là Phòng khám/Bàn làm việc.',
          'Hỗ trợ Import nhanh từ Excel bằng nút Import Excel — hệ thống tự chèn cấp cha trước cấp con.',
          'Lưu ý không xóa được khoa/phòng đang có phòng con, nhân viên hoặc vị trí định biên đang tham chiếu.',
        ],
      },
      {
        heading: 'Chức danh',
        items: [
          'Vào menu Chức danh → bấm Thêm chức danh.',
          'Nhập Mã chức danh ngắn (BS, DD, HS, KTV, CNXN...), Tên đầy đủ và Màu nền badge để dễ phân biệt trên bảng lịch.',
          'Khi xếp ca ở dòng nhân viên, hệ thống lọc đúng danh sách nhân viên mang chức danh yêu cầu của dòng đó.',
        ],
      },
      {
        heading: 'Nhân viên',
        items: [
          'Vào menu Nhân viên → Thêm nhân viên hoặc Import Excel hàng loạt.',
          'Điền Mã NV, Họ và tên, Tên ngắn (hiển thị gọn trên ô lịch, VD: BS Công), Chức danh, Khoa trực thuộc, Số điện thoại và Email.',
          'Số điện thoại & Email sẽ hiển thị ngay khi rê chuột vào tên nhân viên trên bảng lịch.',
          'Để nhân viên tạm nghỉ việc không xuất hiện khi xếp ca mới, tắt công tắc Đang hoạt động thay vì xóa dữ liệu lịch sử.',
        ],
      },
    ],
  },
  {
    id: 'shifts',
    title: '2. Thiết lập Ca làm việc',
    icon: Clock,
    summary: 'Ca làm việc định nghĩa khung giờ chuẩn, loại ca và phạm vi dùng chung hay dùng riêng theo khoa.',
    blocks: [
      {
        heading: 'Cách tạo ca mới',
        items: [
          'Vào menu Ca làm việc → bấm Thêm ca làm việc.',
          'Nhập Mã ca (VD: HC_NGAY, TRUC_DEM, XN_16_19), Tên ca, Giờ bắt đầu và Giờ kết thúc (định dạng 24h HH:mm).',
          'Ca qua đêm: nếu Giờ kết thúc nhỏ hơn hoặc bằng Giờ bắt đầu (VD: 16:00 → 07:00), hệ thống tự đánh dấu Ca qua đêm và tính đúng tổng số phút.',
          'Chọn Loại ca: Hành chính (normal), Trực đêm (on_call_night — nền hồng nhạt), Trực trưa (on_call_noon), Ngoài giờ (overtime).',
          'Phạm vi áp dụng: để trống Khoa/Phòng nếu là ca dùng chung toàn viện; chọn Khoa/Phòng cụ thể nếu chỉ áp dụng riêng (VD: ca khám sớm VIP, xét nghiệm 16h–19h).',
        ],
      },
    ],
  },
  {
    id: 'schedule',
    title: '3. Cấu hình Định biên & Xếp lịch làm việc',
    icon: CalendarClock,
    summary: 'Màn hình Xếp lịch làm việc gồm 2 tab: Lưới phân ca và Cấu hình định biên vị trí.',
    blocks: [
      {
        heading: 'Tab Cấu hình định biên (tạo các dòng trên bảng lịch)',
        items: [
          'Chuyển sang tab Cấu hình định biên → bấm Thêm vị trí.',
          'Chọn Khoa / Phòng (chỉ hiển thị các khoa bạn có quyền xếp lịch).',
          'Chọn Loại dòng lịch:',
          '  • Phân công nhân viên (theo chức danh): bắt buộc chọn Chức danh yêu cầu và khi bấm ô sẽ mở danh sách chọn nhân viên.',
          '  • Lịch họp / Ghi chú tự do: không cần chọn chức danh; khi bấm ô sẽ mở ô nhập nội dung cuộc họp (VD: "Giao ban BGĐ 8h00").',
          'Chọn Ca làm việc, Nhiệm vụ / Vị trí hiển thị, Số lượng cần phân (headcount > 1 sẽ tự tách thành #1, #2...) và Thứ tự dòng.',
          'Công tắc Bỏ qua kiểm tra trùng giờ: nên bật cho các dòng lãnh đạo/ký giấy có thể kiêm nhiệm cùng khung giờ với ca khác.',
        ],
      },
      {
        heading: 'Tab Lưới xếp lịch (phân ca hàng ngày)',
        items: [
          'Chọn khoảng ngày cần xếp (có nút chọn nhanh Tuần này, Tuần sau, Tháng này).',
          'Kéo cạnh phải tiêu đề cột để thay đổi độ rộng cột; kích thước sẽ được tự lưu trên trình duyệt.',
          'Bấm vào ô trống (+) hoặc ô đã phân để gán nhân viên hoặc đổi người / bấm Bỏ phân công để xóa.',
          'Trong cửa sổ chọn nhân viên: mặc định ưu tiên cùng khoa; bật "Hiện thêm cùng chức danh ở khoa khác" nếu cần điều động hỗ trợ liên khoa.',
          'Cảnh báo trùng giờ: các ô bị trùng khung giờ của cùng 1 nhân viên trong ngày sẽ có viền đỏ (trừ dòng ghi chú hoặc dòng bật bỏ qua trùng giờ).',
          'Nút Sao chép tuần trước: sao chép nhanh toàn bộ phân ca của tuần liền trước sang tuần hiện tại (chỉ sao chép các dòng bạn có quyền).',
          'Các ô liền kề cùng khoa và chung khung giờ sẽ tự gộp ô ở cột Thời gian cho gọn giống biểu mẫu Excel.',
        ],
      },
      {
        heading: 'Lịch Ban lãnh đạo & Lịch họp',
        items: [
          'Hai nhóm "Trực và ký giấy LĐ" và "LỊCH HỌP" được đặt cố định trên cùng của bảng lịch.',
          'Trực và ký giấy LĐ gồm 6 dòng: Lịch làm việc GM, MD, Trưởng phòng KHTH (07:00–16:00), Trực Lãnh Đạo, Trực Trưởng tua, Điều dưỡng trưởng tua (16:00–07:00).',
          'LỊCH HỌP gồm 2 dòng ghi chú tự do: Sáng (07:00–11:30) và Chiều (12:30–16:00). Bấm trực tiếp vào ô để nhập/sửa nội dung họp.',
        ],
      },
    ],
  },
  {
    id: 'public-schedule',
    title: '4. Xem Lịch làm việc toàn viện & Xuất Excel',
    icon: CalendarRange,
    summary: 'Màn hình Lịch làm việc là chế độ chỉ xem dành cho toàn bộ nhân sự.',
    blocks: [
      {
        heading: 'Tra cứu & lọc nhanh',
        items: [
          'Khác với màn hình Xếp lịch (chỉ hiển thị phần khoa được phân quyền), màn hình Lịch làm việc hiển thị toàn bộ các khoa/phòng trong viện.',
          'Lọc theo Khoảng ngày, Chuyên khoa, Chức danh hoặc gõ tên/mã nhân viên vào ô tìm kiếm để tô vàng nổi bật.',
          'Bật tùy chọn chỉ hiện dòng khớp tìm kiếm nếu muốn xem nhanh lịch cá nhân trong tháng.',
          'Rê chuột vào ô phân công nhân viên để xem nhanh Phòng ban, Số điện thoại và Email liên hệ.',
        ],
      },
      {
        heading: 'Xuất file PDF & Excel',
        items: [
          'Sau khi chọn khoảng ngày và bộ lọc mong muốn, bấm nút Xuất PDF hoặc Xuất Excel (nút chỉ được kích hoạt khi vai trò của bạn đã được cấp quyền schedule.export_pdf / schedule.export_excel trong danh mục Phân quyền).',
          'File xuất ra bao gồm đầy đủ Chuyên khoa, Khoa/Phòng, Chức danh, Nhiệm vụ/Vị trí, Thời gian và từng ngày (kể cả nội dung LỊCH HỌP).',
        ],
      },
    ],
  },
  {
    id: 'permissions',
    title: '5. Phân quyền theo vai trò & phạm vi khoa/phòng',
    icon: KeyRound,
    summary: 'Quản trị viên kiểm soát chi tiết ai được xem/xếp lịch khoa nào và ai được xếp lịch Ban lãnh đạo.',
    blocks: [
      {
        heading: 'Nguyên tắc phạm vi khoa trực thuộc',
        items: [
          'Quản trị (admin): toàn quyền xem, cấu hình và xếp lịch toàn bộ các khoa/phòng và Ban lãnh đạo.',
          'Các vai trò khác (KHTH, Quản lý khoa, Điều dưỡng trưởng, Nhân viên...): thuộc khoa/phòng nào chỉ nhìn thấy và xếp ca được cho đúng khoa đó (cùng các phòng/đơn vị con của khoa).',
          'Tài khoản chưa được gắn khoa/phòng trực thuộc (qua hồ sơ nhân viên hoặc tài khoản) sẽ không xếp được lịch khoa.',
        ],
      },
      {
        heading: 'Cấp quyền xếp lịch Ban lãnh đạo & Lịch họp (linh hoạt)',
        items: [
          'Vào menu Phân quyền.',
          'Cách 1 — Theo vai trò: bật công tắc quyền schedule.manage_leadership ("Xếp lịch Ban lãnh đạo & Lịch họp") cho bất kỳ nhóm vai trò nào trong ma trận.',
          'Cách 2 — Theo phòng ban: ở khung "Phòng ban được phép xếp lịch Ban lãnh đạo & Lịch họp" bên dưới, bật công tắc cho phòng ban bất kỳ (VD: KHTH, Hành chính Tổng hợp...).',
          'Bấm Lưu phân quyền — thay đổi có hiệu lực ngay sau khi người dùng tải lại trang.',
        ],
      },
    ],
  },
  {
    id: 'system',
    title: '6. Quản lý người dùng, cài đặt & sao lưu',
    icon: ShieldCheck,
    summary: 'Các chức năng quản trị giúp hệ thống vận hành an toàn và ổn định.',
    blocks: [
      {
        heading: 'Tài khoản & liên kết nhân sự',
        items: [
          'Vào menu Người dùng để tạo tài khoản, khóa/mở khóa, đặt lại mật khẩu và đổi vai trò.',
          'Nên liên kết tài khoản với đúng Nhân viên (hoặc chọn đúng Khoa/Phòng phụ trách) để hệ thống tự áp dụng chính xác phạm vi xếp lịch.',
          'Tài khoản tự đăng ký ngoài màn hình đăng nhập luôn nhận vai trò mặc định thấp nhất (Nhân viên).',
        ],
      },
      {
        heading: 'Cấu hình hiển thị & thương hiệu',
        items: [
          'Cấu hình hệ thống: chọn kiểu hiển thị tên trên lưới lịch (Chức danh + Tên, Họ tên đầy đủ, Chỉ tên).',
          'Cài đặt hệ thống: cập nhật tên bệnh viện/đơn vị, tên ứng dụng, logo và favicon.',
        ],
      },
      {
        heading: 'Nhật ký & Sao lưu dữ liệu',
        items: [
          'Nhật ký hệ thống ghi nhận lại các thao tác quan trọng để tra cứu khi cần đối soát.',
          'Sao lưu & Khôi phục: nên tạo bản sao lưu định kỳ trước khi thực hiện thay đổi lớn về danh mục hoặc phân quyền.',
        ],
      },
    ],
  },
];

const FAQ_ITEMS = [
  {
    q: 'Vì sao tôi vào Xếp lịch làm việc nhưng không thấy các khoa khác?',
    a: 'Hệ thống áp dụng quy tắc "thuộc khoa nào chỉ xếp ca được cho khoa đó". Để xem lịch toàn viện, bạn chuyển sang mục Lịch làm việc.',
  },
  {
    q: 'Làm sao để cấp thêm quyền xếp lịch Ban lãnh đạo cho một phòng ban hoặc vai trò khác?',
    a: 'Tài khoản Quản trị vào mục Phân quyền → bật quyền "Xếp lịch Ban lãnh đạo & Lịch họp" cho vai trò mong muốn, hoặc bật phòng ban trong khung danh sách phòng ban bên dưới → bấm Lưu phân quyền.',
  },
  {
    q: 'Vì sao tôi không thấy nhân viên cần chọn khi bấm vào 1 ô lịch?',
    a: 'Kiểm tra 3 điều kiện: (1) nhân viên có đúng Chức danh yêu cầu của dòng lịch hay chưa, (2) nhân viên đang ở trạng thái Hoạt động hay không, (3) nếu nhân viên thuộc khoa khác thì bật công tắc "Hiện thêm cùng chức danh ở khoa khác".',
  },
  {
    q: 'Vì sao ô lịch họp không có nút chọn nhân viên?',
    a: 'Nhóm LỊCH HỌP dùng loại dòng "Lịch họp / Ghi chú tự do" nên bạn chỉ cần gõ nội dung cuộc họp (VD: "Giao ban BGĐ 8h") và bấm Lưu nội dung.',
  },
  {
    q: 'Tôi có xóa được ca làm việc hoặc vị trí định biên đã có dữ liệu phân ca không?',
    a: 'Không. Để bảo toàn dữ liệu lịch sử, hệ thống chặn xóa khi đang có bản ghi tham chiếu. Thay vào đó bạn hãy tắt công tắc Đang hoạt động để ẩn khỏi lịch mới.',
  },
];

export default function UserGuidePage({ onNavigate }) {
  const [query, setQuery] = useState('');

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GUIDE_SECTIONS;
    return GUIDE_SECTIONS.map((section) => {
      const sectionMatch = `${section.title} ${section.summary}`.toLowerCase().includes(q);
      if (sectionMatch) return section;
      const blocks = section.blocks.filter(
        (b) =>
          b.heading.toLowerCase().includes(q) ||
          b.items.some((item) => item.toLowerCase().includes(q))
      );
      return blocks.length ? { ...section, blocks } : null;
    }).filter(Boolean);
  }, [query]);

  const filteredFaqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter((f) => `${f.q} ${f.a}`.toLowerCase().includes(q));
  }, [query]);

  function scrollToSection(id) {
    const el = document.getElementById(`guide-${id}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookOpen size={22} color="var(--primary)" />
            Hướng dẫn vận hành hệ thống
          </h1>
          <p className="page-desc">
            Tài liệu chi tiết quy trình thêm danh mục, thiết lập ca làm việc, xếp lịch trực, lịch lãnh đạo / lịch họp và phân quyền.
          </p>
        </div>
        <div className="search-wrap" style={{ minWidth: 280 }}>
          <Search size={15} className="search-icon" />
          <input
            className="input with-icon"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm hướng dẫn (VD: trùng giờ, KHTH, Excel...)"
          />
        </div>
      </div>

      {/* Quick Workflow */}
      <div className="panel" style={{ padding: 16, marginBottom: 16 }}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 7 }}>
          <CheckCircle2 size={16} color="var(--primary)" />
          Quy trình triển khai chuẩn (6 bước)
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 10,
          }}
        >
          {WORKFLOW_STEPS.map((ws) => {
            const Icon = ws.icon;
            return (
              <button
                key={ws.step}
                type="button"
                onClick={() => onNavigate?.(ws.target)}
                style={{
                  textAlign: 'left',
                  padding: '12px 13px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: '#fafcfd',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: 'var(--primary)',
                      background: 'var(--primary-soft)',
                      padding: '2px 7px',
                      borderRadius: 999,
                    }}
                  >
                    Bước {ws.step}
                  </span>
                  <Icon size={15} color="var(--text-muted)" />
                </div>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text)' }}>{ws.title}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>{ws.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Section jump pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {GUIDE_SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            className="btn"
            style={{ fontSize: 12.5, padding: '6px 11px' }}
            onClick={() => scrollToSection(s.id)}
          >
            {s.title}
          </button>
        ))}
        <button
          type="button"
          className="btn"
          style={{ fontSize: 12.5, padding: '6px 11px' }}
          onClick={() => scrollToSection('faq')}
        >
          Câu hỏi thường gặp
        </button>
      </div>

      {/* Detailed sections */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {filteredSections.length === 0 && filteredFaqs.length === 0 ? (
          <div className="panel">
            <div className="empty-state">Không tìm thấy nội dung hướng dẫn khớp với "{query}".</div>
          </div>
        ) : (
          filteredSections.map((section) => {
            const Icon = section.icon;
            return (
              <section
                key={section.id}
                id={`guide-${section.id}`}
                className="panel"
                style={{ padding: '16px 20px', scrollMarginTop: 18 }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 9,
                      background: 'var(--primary-soft)',
                      color: 'var(--primary)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={17} />
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: 'var(--text)' }}>
                      {section.title}
                    </h2>
                    <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                      {section.summary}
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {section.blocks.map((block) => (
                    <div
                      key={block.heading}
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: 8,
                        padding: '12px 15px',
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text)', marginBottom: 6 }}>
                        {block.heading}
                      </div>
                      <ul
                        style={{
                          margin: 0,
                          paddingLeft: 18,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                          fontSize: 13,
                          lineHeight: 1.5,
                          color: '#334155',
                        }}
                      >
                        {block.items.map((item, idx) => (
                          <li key={idx} style={{ listStyle: item.trim().startsWith('•') ? 'none' : undefined }}>
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            );
          })
        )}

        {/* FAQ */}
        {filteredFaqs.length > 0 && (
          <section
            id="guide-faq"
            className="panel"
            style={{ padding: '16px 20px', scrollMarginTop: 18 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <HelpCircle size={18} color="var(--primary)" />
              <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>Câu hỏi thường gặp (FAQ)</h2>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filteredFaqs.map((faq, idx) => (
                <div
                  key={idx}
                  style={{
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    padding: '12px 15px',
                    borderRadius: 8,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text)', marginBottom: 3 }}>
                    {faq.q}
                  </div>
                  <div style={{ fontSize: 13, color: '#475569', lineHeight: 1.5 }}>{faq.a}</div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
