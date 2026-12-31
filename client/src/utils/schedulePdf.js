import { formatDateTimeVN, formatDateVN, formatScheduleName } from './format.js';
import { DEFAULT_PRIMARY_COLOR, DEFAULT_SECONDARY_COLOR, isValidHexColor, mixHex } from './branding.js';

const FONT_FAMILY = 'LiberationSans';
const FONT_FILES = [
  { url: '/fonts/LiberationSans-Regular.ttf', vfsName: 'LiberationSans-Regular.ttf', style: 'normal' },
  { url: '/fonts/LiberationSans-Bold.ttf', vfsName: 'LiberationSans-Bold.ttf', style: 'bold' },
  { url: '/fonts/LiberationSans-Italic.ttf', vfsName: 'LiberationSans-Italic.ttf', style: 'italic' },
];

let cachedFontBase64 = null;

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function loadFontBase64Map() {
  if (cachedFontBase64) return cachedFontBase64;
  const entries = await Promise.all(
    FONT_FILES.map(async (f) => {
      const res = await fetch(f.url);
      if (!res.ok) {
        throw new Error(`Không thể tải font tiếng Việt (${f.vfsName}).`);
      }
      const buf = await res.arrayBuffer();
      return [f.vfsName, arrayBufferToBase64(buf)];
    })
  );
  cachedFontBase64 = Object.fromEntries(entries);
  return cachedFontBase64;
}

async function registerVietnameseFonts(doc) {
  const fontMap = await loadFontBase64Map();
  FONT_FILES.forEach((f) => {
    doc.addFileToVFS(f.vfsName, fontMap[f.vfsName]);
    doc.addFont(f.vfsName, FONT_FAMILY, f.style);
  });
  doc.setFont(FONT_FAMILY, 'normal');
}

function hexToRgbTuple(hex, fallback = [12, 68, 83]) {
  const clean = String(hex || '').trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function prepareLogoPng(logoSource) {
  return new Promise((resolve) => {
    const src = String(logoSource || '').trim();
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      try {
        const natW = img.naturalWidth || img.width || 240;
        const natH = img.naturalHeight || img.height || 120;
        const maxSide = 600;
        const ratio = Math.min(1, maxSide / Math.max(natW, natH));
        const targetW = Math.max(1, Math.round(natW * ratio));
        const targetH = Math.max(1, Math.round(natH * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/png');
        resolve({ dataUrl, width: natW, height: natH });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function getRootDeptName(slot) {
  return slot.grandparent_department_name || slot.parent_department_name || slot.department_name || '';
}

function getDeptDisplayName(slot) {
  if (slot.grandparent_department_id) {
    return slot.parent_department_name || '';
  }
  return slot.department_name || '';
}

export function extractScheduleYearLabel(fromDate, toDate) {
  const m1 = String(fromDate || '').match(/^(\d{4})-/);
  const m2 = String(toDate || '').match(/^(\d{4})-/);
  const y1 = m1 ? m1[1] : '';
  const y2 = m2 ? m2[1] : '';
  if (y1 && y2 && y1 !== y2) return `${y1} - ${y2}`;
  return y1 || y2 || String(new Date().getFullYear());
}

export function buildDefaultSchedulePdfTitle(fromDate, toDate) {
  const yearLabel = extractScheduleYearLabel(fromDate, toDate);
  return `Lịch làm việc và trực khối chuyên môn, hỗ trợ năm ${yearLabel}`;
}

export function buildSchedulePdfTimeRange(fromDate, toDate) {
  return `Thời gian: Từ ${formatDateVN(fromDate)} đến ${formatDateVN(toDate)}`;
}

function chunkDates(dateList, mode, paperSize) {
  if (!Array.isArray(dateList) || dateList.length === 0) return [];
  if (mode === 'all') return [dateList];
  let perPage = 7;
  if (mode === '7') {
    perPage = 7;
  } else if (mode === '14') {
    perPage = 14;
  } else {
    // auto
    const threshold = paperSize === 'a3' ? 16 : 10;
    if (dateList.length <= threshold) return [dateList];
    perPage = paperSize === 'a3' ? 14 : 7;
  }
  const chunks = [];
  for (let i = 0; i < dateList.length; i += perPage) {
    chunks.push(dateList.slice(i, i + perPage));
  }
  return chunks;
}

function shortWeekdayLabel(weekday, compact) {
  if (!compact) return weekday;
  if (weekday === 'Chủ nhật') return 'CN';
  return weekday.replace('Thứ ', 'T');
}

function computeColumnLayout(pageWidth, marginX, dayCount, paperSize) {
  const usableWidth = pageWidth - marginX * 2;
  const isA3 = paperSize === 'a3';
  const compactDays = isA3 ? dayCount > 16 : dayCount > 10;
  const ultraCompact = isA3 ? dayCount > 24 : dayCount > 16;

  let fixed;
  if (isA3) {
    if (ultraCompact) {
      fixed = { specialty: 22, department: 26, jobTitle: 11, duty: 28, time: 17 };
    } else if (compactDays) {
      fixed = { specialty: 26, department: 30, jobTitle: 13, duty: 32, time: 19 };
    } else {
      fixed = { specialty: 30, department: 35, jobTitle: 15, duty: 38, time: 22 };
    }
  } else if (ultraCompact) {
    fixed = { specialty: 17, department: 19, jobTitle: 9.5, duty: 21, time: 14.5 };
  } else if (compactDays) {
    fixed = { specialty: 20, department: 23, jobTitle: 11, duty: 25, time: 16.5 };
  } else {
    fixed = { specialty: 24, department: 28, jobTitle: 12.5, duty: 30, time: 18.5 };
  }

  const fixedSum = fixed.specialty + fixed.department + fixed.jobTitle + fixed.duty + fixed.time;
  const dayWidth = Math.max(6, (usableWidth - fixedSum) / Math.max(1, dayCount));

  let bodyFontSize = isA3 ? 8.2 : 7.6;
  let headFontSize = isA3 ? 8.0 : 7.4;
  let cellPadding = isA3 ? 1.7 : 1.5;

  if (ultraCompact) {
    bodyFontSize = isA3 ? 6.0 : 5.2;
    headFontSize = isA3 ? 6.0 : 5.2;
    cellPadding = 0.8;
  } else if (compactDays) {
    bodyFontSize = isA3 ? 7.0 : 6.4;
    headFontSize = isA3 ? 6.9 : 6.3;
    cellPadding = 1.1;
  }

  const columnStyles = {
    0: { cellWidth: fixed.specialty, halign: 'left', valign: 'middle', fontStyle: 'bold' },
    1: { cellWidth: fixed.department, halign: 'left', valign: 'middle', fontStyle: 'bold' },
    2: { cellWidth: fixed.jobTitle, halign: 'center', valign: 'middle', fontStyle: 'bold' },
    3: { cellWidth: fixed.duty, halign: 'left', valign: 'middle' },
    4: { cellWidth: fixed.time, halign: 'center', valign: 'middle' },
  };
  for (let i = 0; i < dayCount; i += 1) {
    columnStyles[5 + i] = { cellWidth: dayWidth, halign: 'center', valign: 'middle' };
  }

  return {
    columnStyles,
    bodyFontSize,
    headFontSize,
    cellPadding,
    compactWeekday: dayWidth < 13.5,
  };
}

function measureHeaderHeight(doc, {
  pageWidth,
  marginX,
  marginTop,
  paperSize,
  titleText,
  timeRangeText,
  filterSummary,
  chunkLabel,
  companyName,
  companyAddress,
  logo,
}) {
  const isA3 = paperSize === 'a3';
  const maxLogoW = isA3 ? 38 : 32;
  const maxLogoH = isA3 ? 16 : 13.5;

  let logoBox = null;
  if (logo) {
    const scale = Math.min(maxLogoW / logo.width, maxLogoH / logo.height);
    logoBox = {
      w: logo.width * scale,
      h: logo.height * scale,
    };
  }

  const leftBlockMaxW = isA3 ? 72 : 54;
  const compFontSize = isA3 ? 9 : 8;
  const addrFontSize = isA3 ? 7.5 : 6.8;

  let compLines = [];
  let addrLines = [];
  let maxTextW = 0;

  if (companyName) {
    doc.setFont(FONT_FAMILY, 'bold');
    doc.setFontSize(compFontSize);
    compLines = doc.splitTextToSize(companyName.toUpperCase(), leftBlockMaxW);
    compLines.forEach((line) => {
      maxTextW = Math.max(maxTextW, doc.getTextWidth(line));
    });
    if (companyAddress) {
      doc.setFont(FONT_FAMILY, 'normal');
      doc.setFontSize(addrFontSize);
      addrLines = doc.splitTextToSize(companyAddress, leftBlockMaxW).slice(0, 2);
      addrLines.forEach((line) => {
        maxTextW = Math.max(maxTextW, doc.getTextWidth(line));
      });
    }
  }

  const leftStackW = Math.min(leftBlockMaxW, Math.max(logoBox ? logoBox.w : 0, maxTextW));
  const leftCenterX = marginX + leftStackW / 2;

  let leftCursorY = marginTop;
  let compStartY = marginTop + 4;
  let addrStartY = marginTop + 4;

  if (logoBox) {
    leftCursorY += logoBox.h;
  }
  if (compLines.length) {
    compStartY = logoBox ? leftCursorY + 3.2 : marginTop + 4;
    leftCursorY = compStartY + (compLines.length - 1) * 3.4 + 1.2;
    if (addrLines.length) {
      addrStartY = leftCursorY + 2.4;
      leftCursorY = addrStartY + (addrLines.length - 1) * 3.0 + 1.0;
    }
  }

  const sideReserve = leftStackW > 0 ? leftStackW + 6 : 0;
  const titleMaxW = Math.max(115, pageWidth - 2 * (marginX + Math.min(sideReserve, isA3 ? 76 : 58)));

  const titleFontSize = isA3 ? 15.5 : 13;
  doc.setFont(FONT_FAMILY, 'bold');
  doc.setFontSize(titleFontSize);
  const titleLines = doc.splitTextToSize(titleText, titleMaxW);
  const titleLineH = titleFontSize * 0.43;

  const subParts = [filterSummary, chunkLabel].filter(Boolean);
  const centerBlockH =
    titleLines.length * titleLineH +
    4.6 +
    (subParts.length ? 4.2 : 0);

  const leftBlockH = Math.max(0, leftCursorY - marginTop);
  const contentH = Math.max(centerBlockH, leftBlockH);
  const centerTopOffset = Math.max(0, (contentH - centerBlockH) / 2);
  const titleY = marginTop + centerTopOffset + titleLineH * 0.85;
  const dividerY = marginTop + contentH + 2.4;

  return {
    logoBox,
    leftStackW,
    leftCenterX,
    compLines,
    compFontSize,
    compStartY,
    addrLines,
    addrFontSize,
    addrStartY,
    titleLines,
    titleFontSize,
    titleLineH,
    titleY,
    subParts,
    dividerY,
    tableStartY: dividerY + 2.8,
  };
}

function drawPageHeader(doc, layout, {
  pageWidth,
  marginX,
  marginTop,
  paperSize,
  timeRangeText,
  logo,
  primaryRgb,
}) {
  const isA3 = paperSize === 'a3';
  const centerX = pageWidth / 2;

  // Top-left: Logo stacked directly above company name & address
  if (logo && layout.logoBox) {
    const logoX = layout.leftCenterX - layout.logoBox.w / 2;
    const logoY = marginTop;
    doc.addImage(logo.dataUrl, 'PNG', logoX, logoY, layout.logoBox.w, layout.logoBox.h, undefined, 'FAST');
  }

  const headerTextRgb = [25, 0, 114]; // #190072

  if (layout.compLines.length) {
    doc.setFont(FONT_FAMILY, 'bold');
    doc.setFontSize(layout.compFontSize);
    doc.setTextColor(headerTextRgb[0], headerTextRgb[1], headerTextRgb[2]);
    doc.text(layout.compLines, layout.leftCenterX, layout.compStartY, { align: 'center' });

    if (layout.addrLines.length) {
      doc.setFont(FONT_FAMILY, 'normal');
      doc.setFontSize(layout.addrFontSize);
      doc.setTextColor(100, 116, 139);
      doc.text(layout.addrLines, layout.leftCenterX, layout.addrStartY, { align: 'center' });
    }
  }

  // Center: Main title
  doc.setFont(FONT_FAMILY, 'bold');
  doc.setFontSize(layout.titleFontSize);
  doc.setTextColor(headerTextRgb[0], headerTextRgb[1], headerTextRgb[2]);
  doc.text(layout.titleLines, centerX, layout.titleY, { align: 'center' });

  // Center: Time range ("Thời gian: Từ ... đến ...")
  const timeY = layout.titleY + (layout.titleLines.length - 1) * layout.titleLineH + 5.2;
  doc.setFont(FONT_FAMILY, 'italic');
  doc.setFontSize(isA3 ? 10.5 : 9.4);
  doc.setTextColor(30, 41, 59);
  doc.text(timeRangeText, centerX, timeY, { align: 'center' });

  // Optional filter / chunk subtitle
  if (layout.subParts.length) {
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setFontSize(isA3 ? 8.5 : 7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(layout.subParts.join('   ·   '), centerX, timeY + 4.3, { align: 'center' });
  }

  // Accent divider line
  doc.setDrawColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
  doc.setLineWidth(0.45);
  doc.line(marginX, layout.dividerY, pageWidth - marginX, layout.dividerY);
}

/**
 * Generates and downloads (or previews) a vector PDF of the work & duty schedule.
 */
export async function exportSchedulePdf({
  matrixRows,
  dateList,
  assignmentMap,
  fromDate,
  toDate,
  nameFormat = 'title_last_name',
  settings = {},
  title,
  uppercaseTitle = false,
  paperSize = 'a4', // 'a4' | 'a3'
  daysPerPage = 'auto', // 'auto' | '7' | '14' | 'all'
  filterSummary = '',
  customLogo = '',
  mode = 'download', // 'download' | 'preview'
}) {
  if (!Array.isArray(matrixRows) || !matrixRows.length || !Array.isArray(dateList) || !dateList.length) {
    throw new Error('Không có dữ liệu lịch để xuất PDF.');
  }

  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableModule.default || autoTableModule.autoTable || autoTableModule;

  const normalizedPaper = paperSize === 'a3' ? 'a3' : 'a4';
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: normalizedPaper,
    compress: true,
  });

  await registerVietnameseFonts(doc);

  const primaryHex = isValidHexColor(settings?.theme_primary_color)
    ? settings.theme_primary_color
    : DEFAULT_PRIMARY_COLOR;
  const secondaryHex = isValidHexColor(settings?.theme_secondary_color)
    ? settings.theme_secondary_color
    : DEFAULT_SECONDARY_COLOR;
  const headBgHex = mixHex(secondaryHex, '#ffffff', 0.12);
  const headTextHex = mixHex(primaryHex, '#000000', 0.2);

  const primaryRgb = hexToRgbTuple(primaryHex, [12, 68, 83]);
  const headBgRgb = hexToRgbTuple(headBgHex, [223, 238, 241]);
  const headTextRgb = hexToRgbTuple(headTextHex, [12, 68, 83]);
  const weekendHeadBgRgb = [253, 232, 236];
  const weekendHeadTextRgb = [159, 18, 57];
  const nightRowBgRgb = [253, 240, 243];
  const nightStickyBgRgb = [251, 231, 236];
  const dayAltBgRgb = [255, 253, 244];
  const rootBgRgb = [248, 250, 252];

  const logoSource = customLogo || settings?.company_logo || '';
  const logo = await prepareLogoPng(logoSource);

  const rawTitle = String(title || '').trim() || buildDefaultSchedulePdfTitle(fromDate, toDate);
  const titleText = uppercaseTitle ? rawTitle.toLocaleUpperCase('vi-VN') : rawTitle;
  const timeRangeText = buildSchedulePdfTimeRange(fromDate, toDate);
  const companyName = String(settings?.company_name || '').trim();
  const companyAddress = String(settings?.company_address || '').trim();

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;
  const marginTop = 8;
  const marginBottom = 10;

  const chunks = chunkDates(dateList, daysPerPage, normalizedPaper);
  const exportedAt = formatDateTimeVN(new Date());

  chunks.forEach((chunkDays, chunkIdx) => {
    if (chunkIdx > 0) {
      doc.addPage(normalizedPaper, 'landscape');
    }

    const chunkLabel =
      chunks.length > 1
        ? `Phần ${chunkIdx + 1}/${chunks.length} (${formatDateVN(chunkDays[0].key)} – ${formatDateVN(chunkDays[chunkDays.length - 1].key)})`
        : '';

    const headerLayout = measureHeaderHeight(doc, {
      pageWidth,
      marginX,
      marginTop,
      paperSize: normalizedPaper,
      titleText,
      timeRangeText,
      filterSummary,
      chunkLabel,
      companyName,
      companyAddress,
      logo,
    });

    const colLayout = computeColumnLayout(pageWidth, marginX, chunkDays.length, normalizedPaper);

    // 2-row table header matching the web schedule matrix
    const headRow1 = [
      { content: 'Chuyên khoa', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Khoa / Phòng', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Chức danh', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Nhiệm vụ / Vị trí', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'Thời gian', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      ...chunkDays.map((d) => ({
        content: d.label,
        styles: d.isWeekend
          ? { fillColor: weekendHeadBgRgb, textColor: weekendHeadTextRgb, halign: 'center' }
          : { halign: 'center' },
      })),
    ];

    const headRow2 = chunkDays.map((d) => ({
      content: shortWeekdayLabel(d.weekday, colLayout.compactWeekday),
      styles: d.isWeekend
        ? { fillColor: weekendHeadBgRgb, textColor: weekendHeadTextRgb, fontStyle: 'normal', halign: 'center' }
        : { fontStyle: 'normal', halign: 'center' },
    }));

    const rowMetaList = [];
    const body = matrixRows.map((row) => {
      const { slot, slotIndex, isNight, rootSpan, deptSpan, timeSpan, isGroupStart, isDeptStart, isDutyStart } = row;
      rowMetaList.push({ isNight, isGroupStart, isDeptStart, isDutyStart });

      const cells = [];

      if (rootSpan > 0) {
        cells.push({
          content: getRootDeptName(slot),
          rowSpan: rootSpan,
          styles: {
            fillColor: rootBgRgb,
            textColor: [15, 23, 42],
            fontStyle: 'bold',
            valign: 'middle',
          },
        });
      }

      if (deptSpan > 0) {
        cells.push({
          content: getDeptDisplayName(slot),
          rowSpan: deptSpan,
          styles: {
            fillColor: [255, 255, 255],
            textColor: [15, 23, 42],
            fontStyle: 'bold',
            valign: 'middle',
          },
        });
      }

      const isNoteSlot = slot.slot_kind === 'note';
      const titleCode = isNoteSlot ? 'Họp' : slot.job_title_code || '';
      const titleColorRgb = isNoteSlot
        ? [71, 85, 105]
        : hexToRgbTuple(slot.job_title_color, primaryRgb);

      cells.push({
        content: titleCode,
        styles: {
          fillColor: isNight ? nightStickyBgRgb : [255, 255, 255],
          textColor: titleColorRgb,
          fontStyle: 'bold',
          halign: 'center',
        },
      });

      const dutyLabel = slot.headcount > 1 ? `${slot.duty_name} #${slotIndex}` : slot.duty_name;
      cells.push({
        content: dutyLabel || '',
        styles: {
          fillColor: isNight ? nightStickyBgRgb : [255, 255, 255],
          textColor: [15, 23, 42],
          halign: 'left',
        },
      });

      if (timeSpan > 0) {
        const is24h = slot.start_time && slot.start_time === slot.end_time;
        const timeText = is24h
          ? `${slot.start_time}–${slot.end_time}\n(24h)`
          : `${slot.start_time || ''}–${slot.end_time || ''}`;
        cells.push({
          content: timeText,
          rowSpan: timeSpan,
          styles: {
            fillColor: isNight ? nightStickyBgRgb : [255, 255, 255],
            textColor: [15, 23, 42],
            fontStyle: is24h ? 'bold' : 'normal',
            halign: 'center',
            valign: 'middle',
          },
        });
      }

      chunkDays.forEach((d, dIdx) => {
        const cellKey = `${d.key}|${slot.id}|${slotIndex}`;
        const assign = assignmentMap.get(cellKey);
        const displayText = isNoteSlot
          ? assign?.note || ''
          : assign?.employee_name
          ? formatScheduleName(assign.employee_name, assign.job_title_code, nameFormat, assign.job_title_name)
          : '';

        const cellBg = isNight ? nightRowBgRgb : dIdx % 2 === 1 ? dayAltBgRgb : [255, 255, 255];

        cells.push({
          content: displayText,
          styles: {
            fillColor: cellBg,
            textColor: [15, 23, 42],
            halign: isNoteSlot && displayText ? 'left' : 'center',
            fontStyle: 'normal',
          },
        });
      });

      return cells;
    });

    autoTable(doc, {
      head: [headRow1, headRow2],
      body,
      startY: headerLayout.tableStartY,
      margin: {
        top: headerLayout.tableStartY,
        left: marginX,
        right: marginX,
        bottom: marginBottom,
      },
      theme: 'grid',
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: {
        font: FONT_FAMILY,
        fontSize: colLayout.bodyFontSize,
        cellPadding: colLayout.cellPadding,
        lineColor: [203, 213, 225],
        lineWidth: 0.15,
        textColor: [15, 23, 42],
        overflow: 'linebreak',
      },
      headStyles: {
        font: FONT_FAMILY,
        fontStyle: 'bold',
        fontSize: colLayout.headFontSize,
        fillColor: headBgRgb,
        textColor: headTextRgb,
        lineColor: [185, 212, 219],
        lineWidth: 0.18,
        cellPadding: { top: colLayout.cellPadding + 0.3, bottom: colLayout.cellPadding + 0.3, left: 1, right: 1 },
      },
      columnStyles: colLayout.columnStyles,
      didDrawPage: () => {
        drawPageHeader(doc, headerLayout, {
          pageWidth,
          marginX,
          marginTop,
          paperSize: normalizedPaper,
          timeRangeText,
          companyName,
          companyAddress,
          logo,
          primaryRgb,
        });
      },
      didDrawCell: (data) => {
        const { cell, column, row, section } = data;

        // Stronger vertical separator after "Thời gian" column (index 4)
        if (column.index === 4) {
          doc.setDrawColor(120, 144, 156);
          doc.setLineWidth(0.32);
          doc.line(cell.x + cell.width, cell.y, cell.x + cell.width, cell.y + cell.height);
        }

        if (section === 'body') {
          const meta = rowMetaList[row.index];
          if (!meta) return;

          if (meta.isGroupStart) {
            doc.setDrawColor(71, 85, 105);
            doc.setLineWidth(0.38);
            doc.line(cell.x, cell.y, cell.x + cell.width, cell.y);
          } else if (meta.isDeptStart && column.index >= 1) {
            doc.setDrawColor(100, 116, 139);
            doc.setLineWidth(0.28);
            doc.line(cell.x, cell.y, cell.x + cell.width, cell.y);
          } else if (meta.isDutyStart && column.index >= 2) {
            doc.setDrawColor(100, 116, 139);
            doc.setLineWidth(0.22);
            doc.setLineDashPattern([1.2, 1.0], 0);
            doc.line(cell.x, cell.y, cell.x + cell.width, cell.y);
            doc.setLineDashPattern([], 0);
          }
        }
      },
    });
  });

  // Draw clean page footers (with total page count) on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont(FONT_FAMILY, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const footerY = pageHeight - 4.5;
    const leftFooter = companyName
      ? `${companyName}  ·  Ngày xuất: ${exportedAt}`
      : `Ngày xuất: ${exportedAt}`;
    doc.text(leftFooter, marginX, footerY);
    doc.text(`Trang ${p} / ${totalPages}`, pageWidth - marginX, footerY, { align: 'right' });
  }

  const filename = `lich_lam_viec_${fromDate}_${toDate}.pdf`;

  if (mode === 'preview') {
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return { filename, totalPages, previewUrl: url };
  }

  doc.save(filename);
  return { filename, totalPages };
}
