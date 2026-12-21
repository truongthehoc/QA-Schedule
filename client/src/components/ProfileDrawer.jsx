import { useState } from 'react';
import Modal from './Modal.jsx';
import { api } from '../api.js';

export default function ProfileDrawer({ user, roleLabel, onClose, onUpdated, notify }) {
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!fullName.trim()) {
      setError('Họ tên hiển thị là bắt buộc.');
      return;
    }
    if (newPassword || confirmPassword) {
      if (newPassword.length < 6) {
        setError('Mật khẩu mới cần tối thiểu 6 ký tự.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('Mật khẩu mới nhập lại chưa khớp.');
        return;
      }
    }

    setSaving(true);
    try {
      const updated = await api.updateProfile({
        full_name: fullName.trim(),
        current_password: currentPassword,
        new_password: newPassword,
      });
      onUpdated(updated);
      notify(newPassword ? 'Đã cập nhật thông tin & mật khẩu.' : 'Đã cập nhật thông tin tài khoản.');
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Thông tin tài khoản"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Đóng
          </button>
          <button type="submit" form="profile-form" className="btn btn-primary" disabled={saving}>
            {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
        </>
      }
    >
      <form id="profile-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {error && <div className="error-box">{error}</div>}

        <div className="scope-preview" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div>
            Tên đăng nhập: <strong>{user.username}</strong>
          </div>
          <div>
            Vai trò: <strong>{roleLabel}</strong> · Phạm vi:{' '}
            <strong>{user.department_name || (user.role === 'admin' ? 'Toàn viện' : '—')}</strong>
          </div>
        </div>

        <div className="field">
          <label>
            Họ tên hiển thị<span className="req">*</span>
          </label>
          <input
            className="input"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nhập họ tên hiển thị"
            required
          />
        </div>

        <div
          style={{
            borderTop: '1px solid var(--border)',
            paddingTop: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text)' }}>
            Đổi mật khẩu (bỏ trống nếu giữ nguyên)
          </div>

          <div className="field">
            <label>Mật khẩu hiện tại</label>
            <input
              type="password"
              className="input"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Nhập mật khẩu hiện tại"
            />
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label>Mật khẩu mới</label>
              <input
                type="password"
                className="input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nhập mật khẩu mới"
              />
            </div>
            <div className="field">
              <label>Nhập lại mật khẩu mới</label>
              <input
                type="password"
                className="input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu mới"
              />
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}
