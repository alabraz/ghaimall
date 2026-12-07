import QRCode from 'qrcode';
import {
  DEFAULT_SITE_CONFIG,
  formatBaghdadDateTime,
  formatIqd,
  getPickupCourierMessage,
  ORDER_STATUS_LABELS_AR,
  type OrderStatus,
} from './domainRules.ts';

export interface ReceiptOrderPayload {
  orderNumber: string;
  invoiceNumber?: string | null;
  status?: string;
  paymentStatus?: string;
  serviceMode?: string;
  urgencyTier?: string;
  urgencyFeeIqd?: number;
  expectedReadyAt?: string | Date | null;
  pickupCourierStatus?: string | null;
  pickupConfirmedByName?: string | null;
  assignedCourierName?: string | null;
  subtotalIqd: number;
  discountIqd?: number;
  deliveryFeeIqd?: number;
  totalIqd: number;
  paidIqd?: number;
  remainingIqd?: number;
  estimatedLoyaltyPoints?: number;
  createdAt: string | Date;
}

export interface ReceiptCustomerInfo {
  fullName: string;
  primaryPhone: string;
}

export interface ReceiptApartmentInfo {
  buildingCode?: string | null;
  floorNumber?: number | null;
  apartmentNumber?: string | null;
}

export interface ReceiptLineItem {
  itemNameAr: string;
  itemNameEn?: string | null;
  quantity: number;
  unitPriceIqd: number;
  lineTotalIqd: number;
}

export function buildFullOrderWhatsAppMessage(params: {
  order: ReceiptOrderPayload;
  customer?: ReceiptCustomerInfo | null;
  apartment?: ReceiptApartmentInfo | null;
  items: ReceiptLineItem[];
}): string {
  const { order, customer, apartment, items } = params;
  const isUrgent = order.urgencyTier === 'express_24h';
  const turnaroundLabel = isUrgent ? 'مستعجل (خلال 24 ساعة)' : 'قياسي (خلال 48 ساعة)';
  const readyLabel = order.expectedReadyAt
    ? formatBaghdadDateTime(order.expectedReadyAt, 'ar')
    : turnaroundLabel;

  const lines: string[] = [
    `مرحباً ${customer?.fullName || 'عميلنا الكريم'}،`,
    `رقم الهاتف: ${customer?.primaryPhone || '—'}`,
  ];

  if (apartment?.buildingCode) {
    lines.push(
      `العنوان: مجمع دار السلام — بناية ${apartment.buildingCode} — الطابق ${apartment.floorNumber ?? '—'} — شقة ${apartment.apartmentNumber ?? '—'}`,
    );
  } else {
    lines.push('العنوان: مجمع دار السلام السكني');
  }

  lines.push('');
  lines.push(`رقم الطلب: ${order.orderNumber}`);
  if (order.invoiceNumber) {
    lines.push(`رقم الفاتورة: ${order.invoiceNumber}`);
  }
  if (order.status) {
    const stAr = ORDER_STATUS_LABELS_AR[order.status as OrderStatus] || order.status;
    lines.push(`حالة الطلب: ${stAr}`);
  }
  const courierNote = getPickupCourierMessage(
    order.pickupCourierStatus,
    order.pickupConfirmedByName || order.assignedCourierName,
    'ar',
    order.serviceMode,
  );
  lines.push(`حالة المندوب: ${courierNote}`);
  lines.push(`موعد التسليم / الجاهزية: ${turnaroundLabel} (${readyLabel})`);

  lines.push('');
  lines.push('تفاصيل الطلب:');
  for (const item of items) {
    lines.push(
      `• ${item.itemNameAr} × ${item.quantity} = ${formatIqd(item.lineTotalIqd, 'ar')}`,
    );
  }

  lines.push('');
  lines.push(`المجموع الفرعي: ${formatIqd(order.subtotalIqd, 'ar')}`);
  if ((order.deliveryFeeIqd ?? 0) > 0) {
    lines.push(`رسوم التوصيل: ${formatIqd(order.deliveryFeeIqd ?? 0, 'ar')}`);
  }
  if ((order.urgencyFeeIqd ?? 0) > 0) {
    lines.push(`رسوم الاستعجال (24 ساعة): ${formatIqd(order.urgencyFeeIqd ?? 0, 'ar')}`);
  }
  if ((order.discountIqd ?? 0) > 0) {
    lines.push(`الخصم: -${formatIqd(order.discountIqd ?? 0, 'ar')}`);
  }
  lines.push(`السعر الإجمالي: ${formatIqd(order.totalIqd, 'ar')}`);
  if ((order.paidIqd ?? 0) > 0) {
    lines.push(`المدفوع: ${formatIqd(order.paidIqd ?? 0, 'ar')}`);
  }
  if (typeof order.remainingIqd === 'number') {
    lines.push(`المتبقي: ${formatIqd(order.remainingIqd, 'ar')}`);
  }

  lines.push('');
  lines.push('غيمة');
  return lines.join('\n');
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function downloadReceiptAsPng(params: {
  order: ReceiptOrderPayload;
  customer?: ReceiptCustomerInfo | null;
  apartment?: ReceiptApartmentInfo | null;
  items: ReceiptLineItem[];
  trackUrl: string;
  brandNameAr?: string;
  supportPhone?: string;
  logoUrl?: string;
}): Promise<void> {
  const { order, customer, apartment, items, trackUrl } = params;
  const brandName = params.brandNameAr || DEFAULT_SITE_CONFIG.brandNameAr;
  const supportPhone = params.supportPhone || DEFAULT_SITE_CONFIG.supportPhone;
  const logoSrc =
    params.logoUrl ||
    '/assets/aistudio/WhatsApp_Image_2026-12-07_at_3.25.30_AM_44534b72.jpeg';

  const width = 920;
  const rowHeight = 46;
  const headerH = 160;
  const bannerH = 54;
  const infoH = 150;
  const tableHeaderH = 44;
  const itemsH = Math.max(1, items.length) * rowHeight + 16;
  const footerH = 310;
  const height = headerH + bannerH + infoH + tableHeaderH + itemsH + footerH;

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  ctx.scale(scale, scale);

  // Page backdrop
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Top accent bar
  ctx.fillStyle = '#1D4ED8';
  ctx.fillRect(0, 0, width, 10);

  // Outer card frame
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 24, 24, width - 48, height - 48, 18);
  ctx.stroke();

  const logoImg = await loadImageSafe(logoSrc);

  // Right side (RTL top): Logo + Brand
  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, width - 156, 46, 106, 82, 12);
    ctx.clip();
    ctx.drawImage(logoImg, width - 156, 46, 106, 82);
    ctx.restore();
  } else {
    ctx.fillStyle = '#1D4ED8';
    drawRoundedRect(ctx, width - 122, 48, 72, 72, 14);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('غ', width - 86, 96);
  }

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 28px Cairo, sans-serif';
  ctx.fillText(`${brandName} — وصل طلب رسمي`, width - 178, 78);

  ctx.fillStyle = '#475569';
  ctx.font = '15px Cairo, sans-serif';
  ctx.fillText(`بغداد — مجمع دار السلام السكني | ${supportPhone}`, width - 178, 108);

  // Left side: Order # & Dates
  ctx.textAlign = 'left';
  ctx.direction = 'ltr';
  ctx.fillStyle = '#1D4ED8';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(order.orderNumber, 50, 74);

  ctx.fillStyle = '#475569';
  ctx.font = '13px Cairo, sans-serif';
  if (order.invoiceNumber) {
    ctx.fillText(`Invoice: ${order.invoiceNumber}`, 50, 98);
  }
  ctx.fillText(formatBaghdadDateTime(order.createdAt, 'ar'), 50, 122);

  // Divider
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(48, headerH - 6);
  ctx.lineTo(width - 48, headerH - 6);
  ctx.stroke();

  // Courier Pickup Status Banner
  const courierPicked =
    order.pickupCourierStatus === 'picked_up' || order.pickupCourierStatus === 'handed_to_ghayma';
  ctx.fillStyle = courierPicked ? '#ECFDF5' : '#EFF6FF';
  drawRoundedRect(ctx, 48, headerH + 6, width - 96, 40, 10);
  ctx.fill();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = courierPicked ? '#065F46' : '#1E40AF';
  ctx.font = 'bold 13px Cairo, sans-serif';
  ctx.fillText(
    getPickupCourierMessage(
      order.pickupCourierStatus,
      order.pickupConfirmedByName || order.assignedCourierName,
      'ar',
      order.serviceMode,
    ),
    width - 66,
    headerH + 31,
  );

  // Info box
  const infoTop = headerH + bannerH;
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRect(ctx, 48, infoTop + 6, width - 96, infoH - 22, 14);
  ctx.fill();

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748B';
  ctx.font = 'bold 13px Cairo, sans-serif';
  ctx.fillText('بيانات العميل والشقة', width - 70, infoTop + 34);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 18px Cairo, sans-serif';
  ctx.fillText(customer?.fullName || '—', width - 70, infoTop + 62);

  ctx.fillStyle = '#334155';
  ctx.font = '15px Cairo, sans-serif';
  ctx.fillText(`الهاتف: ${customer?.primaryPhone || '—'}`, width - 70, infoTop + 88);

  const addrText = apartment?.buildingCode
    ? `مجمع دار السلام · بناية ${apartment.buildingCode} · الطابق ${apartment.floorNumber ?? '—'} · شقة ${apartment.apartmentNumber ?? '—'}`
    : 'استلام مباشر في الفرع';
  ctx.fillText(addrText, width - 70, infoTop + 112);

  // Turnaround Box (left column inside info box)
  const isUrgent = order.urgencyTier === 'express_24h';
  ctx.textAlign = 'left';
  ctx.fillStyle = isUrgent ? '#B45309' : '#1D4ED8';
  ctx.font = 'bold 15px Cairo, sans-serif';
  ctx.fillText(
    isUrgent ? 'طلب مستعجل (تجهيز خلال 24 ساعة)' : 'موعد التسليم القياسي (بعد 48 ساعة)',
    70,
    infoTop + 40,
  );
  if (order.expectedReadyAt) {
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 14px Cairo, sans-serif';
    ctx.fillText(
      `الجاهزية المتوقعة: ${formatBaghdadDateTime(order.expectedReadyAt, 'ar')}`,
      70,
      infoTop + 68,
    );
  }
  ctx.fillStyle = '#475569';
  ctx.font = '14px Cairo, sans-serif';
  ctx.fillText(`حالة الدفع: ${order.paymentStatus || 'Unpaid'}`, 70, infoTop + 96);

  // Table header
  const tableTop = infoTop + infoH + 4;
  ctx.fillStyle = '#0F172A';
  drawRoundedRect(ctx, 48, tableTop, width - 96, 38, 8);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 14px Cairo, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('القطعة / الخدمة', width - 70, tableTop + 24);
  ctx.textAlign = 'center';
  ctx.fillText('الكمية', 380, tableTop + 24);
  ctx.fillText('سعر الوحدة', 250, tableTop + 24);
  ctx.textAlign = 'left';
  ctx.fillText('المجموع', 70, tableTop + 24);

  // Table rows
  let rowY = tableTop + 48;
  items.forEach((item, idx) => {
    if (idx % 2 === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(48, rowY - 4, width - 96, rowHeight - 6);
    }
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 15px Cairo, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(item.itemNameAr, width - 70, rowY + 24);

    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(item.quantity), 380, rowY + 24);
    ctx.font = '14px Cairo, sans-serif';
    ctx.fillText(formatIqd(item.unitPriceIqd, 'ar'), 250, rowY + 24);

    ctx.textAlign = 'left';
    ctx.font = 'bold 15px Cairo, sans-serif';
    ctx.fillText(formatIqd(item.lineTotalIqd, 'ar'), 70, rowY + 24);

    rowY += rowHeight;
  });

  // Bottom section: QR on right, Totals on left
  const summaryTop = rowY + 20;
  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(48, summaryTop - 10);
  ctx.lineTo(width - 48, summaryTop - 10);
  ctx.stroke();

  // Render QR onto offscreen canvas
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, trackUrl, {
    width: 148,
    margin: 1,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
  ctx.drawImage(qrCanvas, width - 202, summaryTop + 8, 148, 148);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 12px Cairo, sans-serif';
  ctx.fillText('امسح QR لتتبع الطلب', width - 128, summaryTop + 174);

  // Totals Column (left side)
  const totalsXRight = 450;
  const totalsXLeft = 68;
  let totY = summaryTop + 26;
  const drawTotalRow = (label: string, val: string, bold = false, color = '#334155') => {
    ctx.fillStyle = color;
    ctx.font = bold ? 'bold 19px Cairo, sans-serif' : '15px Cairo, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(label, totalsXRight, totY);
    ctx.textAlign = 'left';
    ctx.fillText(val, totalsXLeft, totY);
    totY += bold ? 32 : 26;
  };

  drawTotalRow('المجموع الفرعي:', formatIqd(order.subtotalIqd, 'ar'));
  if ((order.deliveryFeeIqd ?? 0) > 0) {
    drawTotalRow('رسوم التوصيل:', formatIqd(order.deliveryFeeIqd ?? 0, 'ar'));
  }
  if ((order.urgencyFeeIqd ?? 0) > 0) {
    drawTotalRow('رسوم الاستعجال (24 ساعة):', formatIqd(order.urgencyFeeIqd ?? 0, 'ar'), false, '#B45309');
  }
  if ((order.discountIqd ?? 0) > 0) {
    drawTotalRow('الخصم:', `-${formatIqd(order.discountIqd ?? 0, 'ar')}`, false, '#047857');
  }
  drawTotalRow('الإجمالي المستحق:', formatIqd(order.totalIqd, 'ar'), true, '#1D4ED8');
  drawTotalRow('المدفوع (المبلغ الواصل):', formatIqd(order.paidIqd ?? 0, 'ar'), false, '#047857');
  drawTotalRow('المتبقي على الطلب:', formatIqd(order.remainingIqd ?? order.totalIqd, 'ar'), true, '#B45309');
  if (order.estimatedLoyaltyPoints && order.estimatedLoyaltyPoints > 0) {
    drawTotalRow('نقاط الولاء المتوقعة:', `+${order.estimatedLoyaltyPoints} نقطة`, false, '#0F766E');
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = '13px Cairo, sans-serif';
  ctx.fillText(
    'شكراً لاختياركم غيمة لوندري — غيمة | عناية فائقة بملابسكم في مجمع دار السلام',
    width / 2,
    height - 46,
  );

  // Trigger download
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `ghaima-receipt-${order.orderNumber}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
