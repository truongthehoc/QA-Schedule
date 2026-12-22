export const DEFAULT_PRIMARY_COLOR = '#0c4453';
export const DEFAULT_SECONDARY_COLOR = '#dfeef1';

export function isValidHexColor(hex) {
  return /^#[0-9a-fA-F]{6}$/.test(String(hex || '').trim());
}

function hexToRgb(hex) {
  const clean = String(hex || '').trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r, g, b) {
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function mixHex(baseHex, targetHex, ratio) {
  const a = hexToRgb(baseHex);
  const b = hexToRgb(targetHex);
  if (!a || !b) return baseHex;
  const t = Math.max(0, Math.min(1, ratio));
  return rgbToHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t
  );
}

export function suggestSecondaryColors(primaryHex) {
  const base = isValidHexColor(primaryHex) ? primaryHex : DEFAULT_PRIMARY_COLOR;
  return [
    { label: 'Rất nhạt', hex: mixHex(base, '#ffffff', 0.90) },
    { label: 'Nhạt chuẩn', hex: mixHex(base, '#ffffff', 0.85) },
    { label: 'Dịu mắt', hex: mixHex(base, '#eef2f6', 0.82) },
    { label: 'Nổi nhẹ', hex: mixHex(base, '#ffffff', 0.78) },
  ];
}

export function applyThemeColors(primaryHex, secondaryHex, bgHex = '') {
  const primary = isValidHexColor(primaryHex) ? primaryHex.toLowerCase() : DEFAULT_PRIMARY_COLOR;
  const secondary = isValidHexColor(secondaryHex)
    ? secondaryHex.toLowerCase()
    : mixHex(primary, '#ffffff', 0.85);
  const hover = mixHex(primary, '#000000', 0.25);

  // Subtle surface & border palette harmonized with the selected brand color
  const bg = isValidHexColor(bgHex) ? bgHex.toLowerCase() : mixHex(primary, '#f6f7f8', 0.93);
  const surfaceSubtle = mixHex(primary, '#fafbfc', 0.96);
  const border = mixHex(primary, '#dfe3e7', 0.86);
  const borderStrong = mixHex(primary, '#c5cbd2', 0.76);
  const tableHeadBg = mixHex(secondary, '#ffffff', 0.12);
  const tableHeadBorder = mixHex(primary, '#d2d6dc', 0.64);
  const tabBarBg = mixHex(primary, '#f0f2f4', 0.90);

  const root = document.documentElement;
  root.style.setProperty('--primary', primary);
  root.style.setProperty('--primary-hover', hover);
  root.style.setProperty('--primary-soft', secondary);
  root.style.setProperty('--bg', bg);
  root.style.setProperty('--surface-subtle', surfaceSubtle);
  root.style.setProperty('--border', border);
  root.style.setProperty('--border-strong', borderStrong);
  root.style.setProperty('--table-head-bg', tableHeadBg);
  root.style.setProperty('--table-head-border', tableHeadBorder);
  root.style.setProperty('--tab-bar-bg', tabBarBg);
}

export function applyFavicon(dataUrl) {
  if (!dataUrl) return;
  let link = document.querySelector("link[rel~='icon']");
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = dataUrl;
}

export function applyDocumentTitle(companyName, appName, seoTitle = '') {
  const explicit = String(seoTitle || '').trim();
  if (explicit) {
    document.title = explicit;
    return;
  }
  const parts = [companyName, appName].filter((s) => String(s || '').trim());
  if (parts.length) {
    document.title = parts.join(' — ');
  }
}

function setMetaTag(selector, attrName, attrValue, content) {
  let el = document.querySelector(selector);
  if (!content) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function applySeoMeta(settings = {}) {
  const fallbackTitle = [settings.company_name, settings.app_name].filter((s) => String(s || '').trim()).join(' — ');
  const title = String(settings.seo_title || '').trim() || fallbackTitle;
  if (title) document.title = title;
  setMetaTag('meta[name="description"]', 'name', 'description', String(settings.seo_description || '').trim());
  setMetaTag('meta[name="keywords"]', 'name', 'keywords', String(settings.seo_keywords || '').trim());
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', title);
  setMetaTag('meta[property="og:description"]', 'property', 'og:description', String(settings.seo_description || '').trim());
  setMetaTag('meta[property="og:image"]', 'property', 'og:image', String(settings.seo_og_image || '').trim());
}

export function compressLogoImage(file, maxDimension = 512) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Vui lòng chọn file hình ảnh hợp lệ.'));
      return;
    }

    // Keep SVG crisp without rasterizing
    if (file.type === 'image/svg+xml') {
      const reader = new FileReader();
      reader.onload = () => resolve({ dataUrl: String(reader.result), originalSize: file.size, compressedSize: file.size });
      reader.onerror = () => reject(new Error('Không đọc được file SVG.'));
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được file hình ảnh.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Không thể giải mã hình ảnh.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        // Prefer WebP (preserves transparency + tiny size), fallback to PNG
        let dataUrl = canvas.toDataURL('image/webp', 0.86);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/png');
        }
        // If still large, step down quality/resolution once
        if (dataUrl.length > 260000 && dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/webp', 0.72);
        }

        const approxBytes = Math.round((dataUrl.length * 3) / 4);
        resolve({
          dataUrl,
          originalSize: file.size,
          compressedSize: approxBytes,
          width,
          height,
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}
