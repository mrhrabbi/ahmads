import { jsPDF } from 'jspdf';
import { formatDisplayLoginId, type DeliveryOrder, type DeliveryOrderItem, type Language } from '../types';

const PAGE_W = 1240;
const PAGE_H = 1754; // Exact A4 aspect ratio (1 : 1.4145)
const MARGIN = 68;
const CONTENT_W = PAGE_W - MARGIN * 2;

function loadLogoImage(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = '/ahmads-logo-v2.png';
  });
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}...`;
}

function sanitizeFileSegment(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

async function renderOrderA4Canvases(
  order: DeliveryOrder,
  items: DeliveryOrderItem[],
  lang: Language,
): Promise<HTMLCanvasElement[]> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  const logoImg = await loadLogoImage();
  const isBn = lang === 'bn';
  const fontBody =
    isBn
      ? '"SolaimanLipi", "DM Sans", sans-serif'
      : '"DM Sans", "Plus Jakarta Sans", sans-serif';
  const fontDisplay =
    isBn
      ? '"SolaimanLipi", "Plus Jakarta Sans", sans-serif'
      : '"Plus Jakarta Sans", "DM Sans", sans-serif';
  const fontMono = '"IBM Plex Mono", monospace';

  const sortedItems = [...items].sort((a, b) => {
    const catCmp = a.categoryName.localeCompare(b.categoryName);
    if (catCmp !== 0) return catCmp;
    return a.sku.localeCompare(b.sku);
  });

  // Build rows with category subheaders so output mirrors category-wise selection
  type RenderRow =
    | { kind: 'category'; categoryName: string }
    | { kind: 'item'; index: number; item: DeliveryOrderItem };

  const rows: RenderRow[] = [];
  let lastCat = '';
  let seq = 0;
  for (const item of sortedItems) {
    if (item.categoryName !== lastCat) {
      lastCat = item.categoryName;
      rows.push({ kind: 'category', categoryName: item.categoryName });
    }
    seq += 1;
    rows.push({ kind: 'item', index: seq, item });
  }

  const ROW_H = 44;
  const CAT_H = 38;
  const HEADER_BLOCK_H = 365;
  const TABLE_HEAD_H = 44;
  const FOOTER_BLOCK_H = 195;
  const FIRST_PAGE_TABLE_MAX_Y = PAGE_H - MARGIN - FOOTER_BLOCK_H;

  // Paginate rows cleanly
  const pages: RenderRow[][] = [];
  let currentPage: RenderRow[] = [];
  let yCursor = MARGIN + HEADER_BLOCK_H + TABLE_HEAD_H;

  for (const row of rows) {
    const h = row.kind === 'category' ? CAT_H : ROW_H;
    if (yCursor + h > FIRST_PAGE_TABLE_MAX_Y && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      yCursor = MARGIN + 150 + TABLE_HEAD_H;
    }
    currentPage.push(row);
    yCursor += h;
  }
  if (currentPage.length === 0 || pages.length === 0) {
    pages.push(currentPage);
  } else if (pages[pages.length - 1] !== currentPage) {
    pages.push(currentPage);
  }

  const totalPages = pages.length;
  const canvases: HTMLCanvasElement[] = [];

  for (let pIdx = 0; pIdx < totalPages; pIdx++) {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    // White A4 sheet
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    let y = MARGIN;

    if (pIdx === 0) {
      // Top Logo & Document Title
      if (logoImg) {
        const targetH = 54;
        const targetW = (logoImg.width / logoImg.height) * targetH;
        ctx.drawImage(logoImg, MARGIN, y, targetW, targetH);
      } else {
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 28px ${fontDisplay}`;
        ctx.fillText("Ahmad's Warehouse", MARGIN, y + 36);
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 28px ${fontDisplay}`;
      ctx.fillText(isBn ? 'ডেলিভারি অর্ডার' : 'DELIVERY ORDER', PAGE_W - MARGIN, y + 26);

      ctx.fillStyle = '#475569';
      ctx.font = `600 16px ${fontMono}`;
      ctx.fillText(`${order.orderNo}  ·  ${order.dateKey}`, PAGE_W - MARGIN, y + 52);
      ctx.textAlign = 'left';

      y += 78;
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(MARGIN, y);
      ctx.lineTo(PAGE_W - MARGIN, y);
      ctx.stroke();

      y += 28;

      // Outlet & Team Info Box
      const boxH = 195;
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.fillRect(MARGIN, y, CONTENT_W, boxH);
      ctx.strokeRect(MARGIN, y, CONTENT_W, boxH);

      const leftX = MARGIN + 24;
      const rightX = MARGIN + CONTENT_W / 2 + 16;

      ctx.fillStyle = '#64748B';
      ctx.font = `600 13px ${fontBody}`;
      ctx.fillText(isBn ? 'আউটলেট' : 'OUTLET', leftX, y + 30);

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 26px ${fontDisplay}`;
      ctx.fillText(fitText(ctx, order.outletName, CONTENT_W / 2 - 40), leftX, y + 62);

      ctx.fillStyle = '#64748B';
      ctx.font = `600 13px ${fontBody}`;
      ctx.fillText(isBn ? 'দায়িত্বপ্রাপ্ত ইউজার (Assigned)' : 'ASSIGNED USER', leftX, y + 104);

      ctx.fillStyle = '#0F172A';
      ctx.font = `600 17px ${fontBody}`;
      ctx.fillText(
        fitText(
          ctx,
          `${order.assignedName} (${formatDisplayLoginId(order.assignedEmail)})`,
          CONTENT_W / 2 - 40,
        ),
        leftX,
        y + 130,
      );

      if (order.note) {
        ctx.fillStyle = '#475569';
        ctx.font = `400 14px ${fontBody}`;
        ctx.fillText(
          fitText(ctx, `${isBn ? 'নোট:' : 'Note:'} ${order.note}`, CONTENT_W - 48),
          leftX,
          y + 168,
        );
      }

      // Right Column Audit Info
      ctx.fillStyle = '#64748B';
      ctx.font = `600 13px ${fontBody}`;
      ctx.fillText(isBn ? 'অর্ডার তৈরি করেছেন' : 'CREATED BY', rightX, y + 30);

      ctx.fillStyle = '#0F172A';
      ctx.font = `600 16px ${fontBody}`;
      ctx.fillText(
        fitText(
          ctx,
          `${order.createdByName} (${formatDisplayLoginId(order.createdByEmail)})`,
          CONTENT_W / 2 - 40,
        ),
        rightX,
        y + 56,
      );

      ctx.fillStyle = '#64748B';
      ctx.font = `600 13px ${fontBody}`;
      ctx.fillText(isBn ? 'সর্বশেষ আপডেট করেছেন' : 'LAST UPDATED BY', rightX, y + 104);

      ctx.fillStyle = '#0F172A';
      ctx.font = `600 16px ${fontBody}`;
      ctx.fillText(
        fitText(
          ctx,
          `${order.updatedByName} (${formatDisplayLoginId(order.updatedByEmail)})`,
          CONTENT_W / 2 - 40,
        ),
        rightX,
        y + 130,
      );

      y += boxH + 28;
    } else {
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 20px ${fontDisplay}`;
      ctx.fillText(`${order.outletName} — ${order.orderNo}`, MARGIN, y + 26);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#64748B';
      ctx.font = `500 15px ${fontMono}`;
      ctx.fillText(`${order.dateKey} · Page ${pIdx + 1}/${totalPages}`, PAGE_W - MARGIN, y + 26);
      ctx.textAlign = 'left';
      y += 60;
    }

    // Table Header
    const colNoX = MARGIN + 16;
    const colSkuX = MARGIN + 70;
    const colNameX = MARGIN + 195;
    const colCatX = PAGE_W - MARGIN - 310;
    const colQtyRightX = PAGE_W - MARGIN - 20;

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(MARGIN, y, CONTENT_W, TABLE_HEAD_H);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 14px ${fontBody}`;
    ctx.fillText('#', colNoX, y + 28);
    ctx.fillText('SKU', colSkuX, y + 28);
    ctx.fillText(isBn ? 'পণ্যের নাম' : 'ITEM NAME', colNameX, y + 28);
    ctx.fillText(isBn ? 'ক্যাটাগরি' : 'CATEGORY', colCatX, y + 28);
    ctx.textAlign = 'right';
    ctx.fillText(isBn ? 'পরিমাণ' : 'QTY', colQtyRightX, y + 28);
    ctx.textAlign = 'left';

    y += TABLE_HEAD_H;

    // Rows
    for (const row of pages[pIdx]) {
      if (row.kind === 'category') {
        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(MARGIN, y, CONTENT_W, CAT_H);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(MARGIN, y + CAT_H);
        ctx.lineTo(PAGE_W - MARGIN, y + CAT_H);
        ctx.stroke();

        ctx.fillStyle = '#1E293B';
        ctx.font = `700 14px ${fontDisplay}`;
        ctx.fillText(row.categoryName.toUpperCase(), colNoX, y + 24);
        y += CAT_H;
      } else {
        const it = row.item;
        ctx.fillStyle = row.index % 2 === 0 ? '#FAFAF9' : '#FFFFFF';
        ctx.fillRect(MARGIN, y, CONTENT_W, ROW_H);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(MARGIN, y + ROW_H);
        ctx.lineTo(PAGE_W - MARGIN, y + ROW_H);
        ctx.stroke();

        ctx.fillStyle = '#64748B';
        ctx.font = `500 14px ${fontMono}`;
        ctx.fillText(String(row.index), colNoX, y + 27);

        ctx.fillStyle = '#334155';
        ctx.font = `600 14px ${fontMono}`;
        ctx.fillText(fitText(ctx, it.sku, 115), colSkuX, y + 27);

        ctx.fillStyle = '#0F172A';
        ctx.font = `600 15px ${fontBody}`;
        const label = it.isAddOn ? `${it.productName} [Add-on]` : it.productName;
        ctx.fillText(fitText(ctx, label, colCatX - colNameX - 18), colNameX, y + 27);

        ctx.fillStyle = '#475569';
        ctx.font = `400 14px ${fontBody}`;
        ctx.fillText(fitText(ctx, it.categoryName, 145), colCatX, y + 27);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 16px ${fontMono}`;
        ctx.fillText(`${it.quantity} ${it.unit}`, colQtyRightX, y + 27);
        ctx.textAlign = 'left';

        y += ROW_H;
      }
    }

    // Outer table border
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MARGIN, pIdx === 0 ? MARGIN + 301 : MARGIN + 60, CONTENT_W, y - (pIdx === 0 ? MARGIN + 301 : MARGIN + 60));

    // Footer on last page (or page marker on intermediate pages)
    const footerY = PAGE_H - MARGIN - 140;
    if (pIdx === totalPages - 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(MARGIN, footerY, CONTENT_W, 48);
      ctx.strokeStyle = '#CBD5E1';
      ctx.strokeRect(MARGIN, footerY, CONTENT_W, 48);

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 16px ${fontDisplay}`;
      ctx.fillText(
        isBn
          ? `মোট আইটেম: ${items.length}`
          : `Total Items: ${items.length}`,
        MARGIN + 20,
        footerY + 30,
      );

      ctx.textAlign = 'right';
      ctx.font = `700 18px ${fontMono}`;
      ctx.fillText(
        isBn ? `মোট পরিমাণ: ${order.totalQty}` : `TOTAL QTY: ${order.totalQty}`,
        PAGE_W - MARGIN - 20,
        footerY + 30,
      );
      ctx.textAlign = 'left';

      // Signature blocks
      const sigY = footerY + 115;
      const sigW = (CONTENT_W - 80) / 3;
      const sigLabels = isBn
        ? ['প্রস্তুতকারক (Warehouse)', 'ডেলিভারি দায়িত্বপ্রাপ্ত', 'আউটলেট গ্রহণকারী']
        : ['Prepared By (Warehouse)', 'Assigned / Driver', 'Received By (Outlet)'];

      for (let s = 0; s < 3; s++) {
        const sx = MARGIN + s * (sigW + 40);
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(sx, sigY);
        ctx.lineTo(sx + sigW, sigY);
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.font = `500 13px ${fontBody}`;
        ctx.fillText(sigLabels[s], sx, sigY + 20);
      }
    }

    ctx.fillStyle = '#94A3B8';
    ctx.font = `400 12px ${fontMono}`;
    ctx.textAlign = 'right';
    ctx.fillText(
      `Ahmads Warehouse · ${order.orderNo} · Page ${pIdx + 1} of ${totalPages}`,
      PAGE_W - MARGIN,
      PAGE_H - 28,
    );
    ctx.textAlign = 'left';

    canvases.push(canvas);
  }

  return canvases;
}

export async function downloadOrderAsImage(
  order: DeliveryOrder,
  items: DeliveryOrderItem[],
  lang: Language,
): Promise<void> {
  const canvases = await renderOrderA4Canvases(order, items, lang);
  const baseName = `Ahmads-${sanitizeFileSegment(order.outletName)}-${order.orderNo}`;

  for (let i = 0; i < canvases.length; i++) {
    const dataUrl = canvases[i].toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = canvases.length > 1 ? `${baseName}-p${i + 1}.png` : `${baseName}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

export async function downloadOrderAsPdf(
  order: DeliveryOrder,
  items: DeliveryOrderItem[],
  lang: Language,
): Promise<void> {
  const canvases = await renderOrderA4Canvases(order, items, lang);
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  canvases.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage('a4', 'portrait');
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const fileName = `Ahmads-${sanitizeFileSegment(order.outletName)}-${order.orderNo}.pdf`;
  pdf.save(fileName);
}

export interface ArchiveReportRow {
  dateKey: string;
  outletName: string;
  sku: string;
  productName: string;
  categoryName: string;
  unit: string;
  quantity: number;
  userName: string;
  refNo: string;
}

async function renderArchiveA4Canvases(params: {
  title: string;
  subtitle: string;
  rows: ArchiveReportRow[];
  lang: Language;
}): Promise<HTMLCanvasElement[]> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  const logoImg = await loadLogoImage();
  const isBn = params.lang === 'bn';
  const fontBody = isBn
    ? '"SolaimanLipi", "DM Sans", sans-serif'
    : '"DM Sans", "Plus Jakarta Sans", sans-serif';
  const fontDisplay = isBn
    ? '"SolaimanLipi", "Plus Jakarta Sans", sans-serif'
    : '"Plus Jakarta Sans", "DM Sans", sans-serif';
  const fontMono = '"IBM Plex Mono", monospace';

  const ROW_H = 40;
  const HEADER_BLOCK_H = 260;
  const TABLE_HEAD_H = 42;
  const FOOTER_BLOCK_H = 110;
  const FIRST_PAGE_MAX_Y = PAGE_H - MARGIN - FOOTER_BLOCK_H;

  const pages: ArchiveReportRow[][] = [];
  let current: ArchiveReportRow[] = [];
  let yCursor = MARGIN + HEADER_BLOCK_H + TABLE_HEAD_H;

  for (const row of params.rows) {
    if (yCursor + ROW_H > FIRST_PAGE_MAX_Y && current.length > 0) {
      pages.push(current);
      current = [];
      yCursor = MARGIN + 145 + TABLE_HEAD_H;
    }
    current.push(row);
    yCursor += ROW_H;
  }
  if (current.length > 0 || pages.length === 0) {
    pages.push(current);
  }

  const totalUnits = params.rows.reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);
  const uniqueOutlets = new Set(params.rows.map((r) => r.outletName).filter(Boolean)).size;
  const totalPages = pages.length;
  const canvases: HTMLCanvasElement[] = [];

  for (let pIdx = 0; pIdx < totalPages; pIdx++) {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    let y = MARGIN;

    if (logoImg) {
      const ratio = logoImg.width / Math.max(1, logoImg.height);
      const logoH = 56;
      const logoW = Math.min(240, Math.round(logoH * ratio));
      ctx.drawImage(logoImg, MARGIN, y, logoW, logoH);
    } else {
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 24px ${fontDisplay}`;
      ctx.fillText('AHMADS WAREHOUSE', MARGIN, y + 36);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 26px ${fontDisplay}`;
    ctx.fillText(params.title.toUpperCase(), PAGE_W - MARGIN, y + 26);

    ctx.fillStyle = '#475569';
    ctx.font = `500 16px ${fontMono}`;
    ctx.fillText(params.subtitle, PAGE_W - MARGIN, y + 52);
    ctx.textAlign = 'left';

    y += 78;
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN, y);
    ctx.lineTo(PAGE_W - MARGIN, y);
    ctx.stroke();

    y += 22;

    if (pIdx === 0) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(MARGIN, y, CONTENT_W, 86);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(MARGIN, y, CONTENT_W, 86);

      const statW = CONTENT_W / 3;
      const stats = [
        { label: isBn ? 'মোট রেকর্ড' : 'LINE ITEMS', val: String(params.rows.length) },
        { label: isBn ? 'মোট আউটলেট' : 'OUTLETS', val: String(uniqueOutlets) },
        { label: isBn ? 'মোট ডেলিভারি পরিমাণ' : 'TOTAL UNITS', val: totalUnits.toLocaleString() },
      ];
      stats.forEach((st, idx) => {
        const sx = MARGIN + 22 + idx * statW;
        ctx.fillStyle = '#64748B';
        ctx.font = `700 13px ${fontDisplay}`;
        ctx.fillText(st.label, sx, y + 28);
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 26px ${fontMono}`;
        ctx.fillText(st.val, sx, y + 64);
      });

      y += 110;
    } else {
      ctx.fillStyle = '#64748B';
      ctx.font = `600 15px ${fontBody}`;
      ctx.fillText(`${params.title} — ${params.subtitle} (${pIdx + 1}/${totalPages})`, MARGIN, y + 20);
      y += 38;
    }

    // Table header
    const colDate = MARGIN + 10;
    const colOutlet = MARGIN + 135;
    const colSku = MARGIN + 330;
    const colName = MARGIN + 445;
    const colUser = MARGIN + 820;
    const colQty = PAGE_W - MARGIN - 14;

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(MARGIN, y, CONTENT_W, TABLE_HEAD_H);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 13px ${fontDisplay}`;
    ctx.fillText(isBn ? 'তারিখ' : 'DATE', colDate, y + 26);
    ctx.fillText(isBn ? 'আউটলেট' : 'OUTLET', colOutlet, y + 26);
    ctx.fillText('SKU', colSku, y + 26);
    ctx.fillText(isBn ? 'পণ্য' : 'ITEM', colName, y + 26);
    ctx.fillText(isBn ? 'ইউজার' : 'USER', colUser, y + 26);
    ctx.textAlign = 'right';
    ctx.fillText(isBn ? 'পরিমাণ' : 'QTY', colQty, y + 26);
    ctx.textAlign = 'left';

    y += TABLE_HEAD_H;

    const pageRows = pages[pIdx] || [];
    for (let i = 0; i < pageRows.length; i++) {
      const r = pageRows[i];
      if (i % 2 === 1) {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(MARGIN, y, CONTENT_W, ROW_H);
      }

      ctx.fillStyle = '#475569';
      ctx.font = `500 14px ${fontMono}`;
      ctx.fillText(r.dateKey, colDate, y + 26);

      ctx.fillStyle = '#0F172A';
      ctx.font = `600 14px ${fontBody}`;
      ctx.fillText(fitText(ctx, r.outletName || '—', 180), colOutlet, y + 26);

      ctx.fillStyle = '#475569';
      ctx.font = `600 14px ${fontMono}`;
      ctx.fillText(fitText(ctx, r.sku || '—', 105), colSku, y + 26);

      ctx.fillStyle = '#0F172A';
      ctx.font = `500 14px ${fontBody}`;
      ctx.fillText(fitText(ctx, r.productName, 360), colName, y + 26);

      ctx.fillStyle = '#475569';
      ctx.font = `500 13px ${fontBody}`;
      ctx.fillText(fitText(ctx, r.userName || '—', 150), colUser, y + 26);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 15px ${fontMono}`;
      ctx.fillText(`${r.quantity} ${r.unit}`, colQty, y + 26);
      ctx.textAlign = 'left';

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN, y + ROW_H);
      ctx.lineTo(PAGE_W - MARGIN, y + ROW_H);
      ctx.stroke();

      y += ROW_H;
    }

    if (pIdx === totalPages - 1) {
      ctx.fillStyle = '#F1F5F9';
      ctx.fillRect(MARGIN, y, CONTENT_W, 48);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(MARGIN, y, CONTENT_W, 48);

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 16px ${fontDisplay}`;
      ctx.fillText(
        `${isBn ? 'মোট আইটেম' : 'TOTAL ITEMS'}: ${params.rows.length}`,
        MARGIN + 18,
        y + 30,
      );
      ctx.textAlign = 'right';
      ctx.font = `700 18px ${fontMono}`;
      ctx.fillText(
        `${isBn ? 'মোট পরিমাণ' : 'TOTAL QTY'}: ${totalUnits.toLocaleString()}`,
        PAGE_W - MARGIN - 18,
        y + 30,
      );
      ctx.textAlign = 'left';
    }

    ctx.fillStyle = '#94A3B8';
    ctx.font = `500 13px ${fontMono}`;
    ctx.textAlign = 'right';
    ctx.fillText(
      `Page ${pIdx + 1} of ${totalPages} · Generated ${new Date().toLocaleString()}`,
      PAGE_W - MARGIN,
      PAGE_H - 28,
    );
    ctx.textAlign = 'left';

    canvases.push(canvas);
  }

  return canvases;
}

export async function downloadArchiveReportAsImage(params: {
  title: string;
  subtitle: string;
  rows: ArchiveReportRow[];
  fileNameBase: string;
  lang: Language;
}): Promise<void> {
  const canvases = await renderArchiveA4Canvases(params);
  const safeBase = sanitizeFileSegment(params.fileNameBase) || 'Ahmads-Archive';
  for (let i = 0; i < canvases.length; i++) {
    const dataUrl = canvases[i].toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = canvases.length > 1 ? `${safeBase}-p${i + 1}.png` : `${safeBase}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

export async function downloadArchiveReportAsPdf(params: {
  title: string;
  subtitle: string;
  rows: ArchiveReportRow[];
  fileNameBase: string;
  lang: Language;
}): Promise<void> {
  const canvases = await renderArchiveA4Canvases(params);
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  canvases.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage('a4', 'portrait');
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const safeBase = sanitizeFileSegment(params.fileNameBase) || 'Ahmads-Archive';
  pdf.save(`${safeBase}.pdf`);
}

