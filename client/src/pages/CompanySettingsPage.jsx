import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Save, Trash2 } from 'lucide-react';
import { api } from '../api.js';
import { applyFavicon, compressLogoImage, formatBytes } from '../utils/branding.js';

export default function CompanySettingsPage({ settings, onSaved, notify }) {
  const fileRef = useRef(null);
  const [companyName, setCompanyName] = useState(settings?.company_name || 'Thuận Mỹ');
  const [companyLogo, setCompanyLogo] = useState(settings?.company_logo || '');
  const [companyAddress, setCompanyAddress] = useState(settings?.company_address || '');
  const [companyTaxCode, setCompanyTaxCode] = useState(settings?.company_tax_code || '');
  const [compressInfo, setCompressInfo] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCompanyName(settings?.company_name || 'Thuận Mỹ');
    setCompanyLogo(settings?.company_logo || '');
    setCompanyAddress(settings?.company_address || '');
    setCompanyTaxCode(settings?.company_tax_code || '');
  }, [settings]);

  async function handleLogoChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await compressLogoImage(file, 512);
      setCompanyLogo(result.dataUrl);
      setCompressInfo(
        `Đã tối ưu tự động: ${formatBytes(result.originalSize)} → ${formatBytes(result.compressedSize)}`
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      e.target.value = '';
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const updated = await api.updateSettings({
        company_name: companyName.trim() || 'Thuận Mỹ',
        company_logo: companyLogo,
        company_address: companyAddress.trim(),
        company_tax_code: companyTaxCode.trim(),
      });
      if (companyLogo) applyFavicon(companyLogo);
      onSaved(updated);
      notify('Đã lưu cài đặt đơn vị & đồng bộ logo / favicon.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Cài đặt hệ thống</h1>
          <p className="page-desc">
            Thông tin đơn vị, logo hiển thị trên sidebar, trang đăng nhập và tự động đồng bộ favicon.
          </p>
        </div>
        <button type="button" className="btn btn-primary" disabled={saving} onClick={handleSave}>
          <Save size={15} />
          {saving ? 'Đang lưu...' : 'Lưu cài đặt'}
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Logo đơn vị &amp; Favicon</h2>
          </div>
          <div className="panel-body" style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
            <div
              style={{
                width: 120,
                height: 84,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {companyLogo ? (
                <img
                  src={companyLogo}
                  alt="Logo đơn vị"
                  style={{
                    maxWidth: '100%',
                    maxHeight: '100%',
                    objectFit: 'contain',
                    display: 'block',
                  }}
                />
              ) : (
                <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>Chưa tải logo</span>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleLogoChange}
                style={{ display: 'none' }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()}>
                  <ImagePlus size={15} />
                  {companyLogo ? 'Đổi logo' : 'Tải logo lên'}
                </button>
                {companyLogo && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => {
                      setCompanyLogo('');
                      setCompressInfo('');
                    }}
                  >
                    <Trash2 size={15} />
                    Gỡ logo
                  </button>
                )}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Không giới hạn dung lượng ảnh — hệ thống tự nén thông minh, hiển thị không khung viền và tự cập nhật favicon.
              </div>
              {compressInfo && (
                <div style={{ fontSize: 12.5, color: 'var(--success)', fontWeight: 600 }}>
                  {compressInfo}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Thông tin công ty / bệnh viện</h2>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-grid-2">
              <div className="field">
                <label>
                  Tên công ty<span className="req">*</span>
                </label>
                <input
                  className="input"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Nhập tên công ty hoặc bệnh viện"
                  required
                />
              </div>
              <div className="field">
                <label>Mã số thuế</label>
                <input
                  className="input"
                  value={companyTaxCode}
                  onChange={(e) => setCompanyTaxCode(e.target.value)}
                  placeholder="Nhập mã số thuế"
                />
              </div>
            </div>
            <div className="field">
              <label>Địa chỉ</label>
              <input
                className="input"
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                placeholder="Nhập địa chỉ đơn vị"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
