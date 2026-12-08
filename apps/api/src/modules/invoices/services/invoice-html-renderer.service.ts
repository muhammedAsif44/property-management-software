import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { Prisma, TemplateStatus } from '@prisma/client';
import { computeBalanceDue, totalPaid as sumPaid } from '../../payments/balance.util';

export interface CompiledInvoiceResult {
  previewHtml: string;
  bookingId: string;
  isAgency: boolean;
}

/** Conditional section names usable in templates as {{#NAME}}...{{/NAME}} or {{^NAME}}...{{/NAME}}. */
export const INVOICE_CONDITIONS = [
  'IF_GST_ENABLED',
  'IF_AGENCY_MODE',
  'IF_GUEST_MODE',
  'IF_CANCELLATION',
  'IF_BALANCE_DUE',
  'IF_HAS_AGENCY',
  'IF_HAS_EXTRAS',
] as const;
export type InvoiceCondition = (typeof INVOICE_CONDITIONS)[number];

/** Every plain placeholder, with what it prints. Served to the template editor's placeholder list. */
export const INVOICE_PLACEHOLDERS: { key: string; description: string }[] = [
  { key: '{{invoice_title}}', description: 'Invoice, Agency invoice or Cancellation invoice' },
  { key: '{{invoice_number}}', description: 'Invoice number' },
  { key: '{{created_at}}', description: 'Date the invoice was made' },
  { key: '{{property_name}}', description: 'Property name' },
  { key: '{{property_address}}', description: 'Property address' },
  { key: '{{guest_name}}', description: 'Guest name' },
  { key: '{{guest_email}}', description: 'Guest email' },
  { key: '{{guest_phone}}', description: 'Guest phone' },
  { key: '{{booking_id}}', description: 'Booking reference' },
  { key: '{{room_type}}', description: 'Room type' },
  { key: '{{check_in_date}}', description: 'Check-in date' },
  { key: '{{check_out_date}}', description: 'Check-out date' },
  { key: '{{nights}}', description: 'Number of nights' },
  { key: '{{base_amount}}', description: 'Stay amount before GST' },
  { key: '{{gst_rate}}', description: 'GST rate' },
  { key: '{{gst_amount}}', description: 'GST amount' },
  { key: '{{extra_charges_rows}}', description: 'One table row per extra charge (minibar, food, laundry). Use inside a table body.' },
  { key: '{{extra_charges_total}}', description: 'Sum of extra charges' },
  { key: '{{total_amount}}', description: 'Total including GST and extra charges' },
  { key: '{{advance_paid}}', description: 'Advance paid at booking' },
  { key: '{{total_paid}}', description: 'Advance plus all payments, minus refunds' },
  { key: '{{balance_due}}', description: 'Amount still owed' },
  { key: '{{agency_name}}', description: 'Agency name' },
  { key: '{{tac_rate}}', description: 'Agency commission rate' },
  { key: '{{tac_amount}}', description: 'Agency commission amount' },
  { key: '{{net_to_property}}', description: 'Stay amount minus agency commission' },
  { key: '{{refund_amount}}', description: 'Refunded on cancellation' },
  { key: '{{forfeited_amount}}', description: 'Kept by the property on cancellation' },
  { key: '{{cancellation_reason}}', description: 'Reason given for cancelling' },
  { key: '{{terms}}', description: 'Terms and conditions from property settings' },
];

export type InvoiceRenderMode = 'GUEST' | 'AGENCY' | 'CANCELLATION';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Built-in template: covers guest, agency and cancellation invoices through conditional sections. */
const DEFAULT_TEMPLATE_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>{{invoice_title}}</title>
  <style>
    body { font-family: 'Helvetica Neue', Arial, sans-serif; padding: 40px; color: #1e293b; margin: 0; font-size: 13px; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0B6E4F; padding-bottom: 14px; }
    .header h1 { color: #0B6E4F; margin: 0; font-size: 26px; }
    .muted { color: #64748b; }
    .details { margin: 22px 0; line-height: 1.6; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    th { background: #f8fafc; text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; }
    td { padding: 10px 12px; border-bottom: 1px solid #f1f5f9; }
    td.num, th.num { text-align: right; }
    .total td { font-weight: bold; color: #0B6E4F; }
    .due td { font-weight: bold; color: #b91c1c; }
    .terms { margin-top: 28px; font-size: 11px; color: #64748b; white-space: pre-line; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>{{invoice_title}}</h1>
      <div class="muted">{{property_name}}, {{property_address}}</div>
    </div>
    <div class="muted">{{invoice_number}}<br/>{{created_at}}</div>
  </div>

  <div class="details">
    {{#IF_AGENCY_MODE}}<p><strong>Billed to agency:</strong> {{agency_name}}</p>{{/IF_AGENCY_MODE}}
    <p><strong>Guest:</strong> {{guest_name}} {{^IF_AGENCY_MODE}}&middot; {{guest_phone}} &middot; {{guest_email}}{{/IF_AGENCY_MODE}}</p>
    <p><strong>Stay:</strong> {{check_in_date}} to {{check_out_date}} ({{nights}} nights, {{room_type}})</p>
    {{#IF_CANCELLATION}}<p><strong>Cancelled.</strong> {{cancellation_reason}}</p>{{/IF_CANCELLATION}}
  </div>

  <table>
    <thead><tr><th>Description</th><th class="num">Amount</th></tr></thead>
    <tbody>
      <tr><td>Accommodation ({{room_type}}, {{nights}} nights)</td><td class="num">{{base_amount}}</td></tr>
      {{#IF_GST_ENABLED}}<tr><td>GST at {{gst_rate}}</td><td class="num">{{gst_amount}}</td></tr>{{/IF_GST_ENABLED}}
      {{#IF_HAS_EXTRAS}}{{extra_charges_rows}}{{/IF_HAS_EXTRAS}}
      <tr class="total"><td>Total</td><td class="num">{{total_amount}}</td></tr>

      {{#IF_AGENCY_MODE}}
      <tr><td>Agency commission ({{tac_rate}})</td><td class="num">{{tac_amount}}</td></tr>
      <tr class="total"><td>Net payable to property</td><td class="num">{{net_to_property}}</td></tr>
      {{/IF_AGENCY_MODE}}

      {{#IF_GUEST_MODE}}
      <tr><td>Paid so far</td><td class="num">{{total_paid}}</td></tr>
      {{#IF_BALANCE_DUE}}<tr class="due"><td>Balance due</td><td class="num">{{balance_due}}</td></tr>{{/IF_BALANCE_DUE}}
      {{/IF_GUEST_MODE}}

      {{#IF_CANCELLATION}}
      <tr><td>Advance paid</td><td class="num">{{advance_paid}}</td></tr>
      <tr><td>Refunded to guest</td><td class="num">{{refund_amount}}</td></tr>
      <tr class="due"><td>Kept by property</td><td class="num">{{forfeited_amount}}</td></tr>
      {{/IF_CANCELLATION}}
    </tbody>
  </table>

  <div class="terms">{{terms}}</div>
</body>
</html>`;

@Injectable()
export class InvoiceHtmlRendererService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Replace template placeholders with booking data.
   *
   * Conditional sections (Mustache-style, may be nested with different names):
   *   {{#IF_GST_ENABLED}} ... {{/IF_GST_ENABLED}}   shown only when the flag is true
   *   {{^IF_GST_ENABLED}} ... {{/IF_GST_ENABLED}}   shown only when the flag is false
   * Flags: see INVOICE_CONDITIONS. All values are HTML-escaped before insertion.
   */
  public compilePlaceholders(templateHtml: string, data: any, flags: Partial<Record<InvoiceCondition, boolean>> = {}): string {
    let compiled = templateHtml;

    // 1. Conditional blocks first, so placeholders inside removed blocks are never evaluated.
    for (const name of INVOICE_CONDITIONS) {
      const on = !!flags[name];
      const show = new RegExp(`\\{\\{#${name}\\}\\}([\\s\\S]*?)\\{\\{/${name}\\}\\}`, 'g');
      const hide = new RegExp(`\\{\\{\\^${name}\\}\\}([\\s\\S]*?)\\{\\{/${name}\\}\\}`, 'g');
      compiled = compiled.replace(show, (_m, inner) => (on ? inner : ''));
      compiled = compiled.replace(hide, (_m, inner) => (on ? '' : inner));
    }

    const money = (n?: number | null) => `₹${(n ?? 0).toFixed(2)}`;
    const replacements: Record<string, string> = {
      '{{invoice_title}}': data.invoiceTitle || 'Invoice',
      '{{guest_name}}': data.guestName || 'Valued Guest',
      '{{guest_email}}': data.guestEmail || '',
      '{{guest_phone}}': data.guestPhone || '',
      '{{property_name}}': data.propertyName || 'Orvyn PMS',
      '{{property_address}}': data.propertyAddress || '',
      '{{invoice_number}}': data.invoiceNumber || 'INV-PREVIEW',
      '{{booking_id}}': data.bookingId || '',
      '{{room_type}}': data.roomTypeName || '',
      '{{check_in_date}}': data.checkInDate || '',
      '{{check_out_date}}': data.checkOutDate || '',
      '{{nights}}': String(data.nights ?? ''),
      '{{base_amount}}': money(data.baseAmount),
      '{{gst_rate}}': data.gstRate != null ? `${data.gstRate}%` : '',
      '{{gst_amount}}': money(data.gstAmount),
      '{{advance_paid}}': money(data.advancePaid),
      '{{total_amount}}': money(data.totalAmount),
      '{{total_paid}}': money(data.totalPaid),
      '{{balance_due}}': money(data.balanceDue),
      '{{agency_name}}': data.agencyName || 'N/A',
      '{{tac_rate}}': data.tacRate != null ? `${data.tacRate}%` : '',
      '{{tac_amount}}': money(data.tacAmount),
      '{{net_to_property}}': money(data.netToProperty),
      '{{refund_amount}}': money(data.refundAmount),
      '{{forfeited_amount}}': money(data.forfeitedAmount),
      '{{cancellation_reason}}': data.cancellationReason || '',
      '{{terms}}': data.terms || '',
      '{{created_at}}': new Date().toLocaleDateString('en-IN'),
      '{{extra_charges_total}}': money(data.extraChargesTotal),
    };

    // 2. Plain placeholders. Escaped: guest-entered text must not inject markup into the PDF page.
    for (const [key, val] of Object.entries(replacements)) {
      compiled = compiled.replaceAll(key, escapeHtml(val));
    }

    // 3. Extra charge rows: markup built here, every guest-entered value escaped.
    const extraRows = ((data.extraCharges ?? []) as { description: string; quantity: number; amount: number }[])
      .map(
        (c) =>
          `<tr><td>${escapeHtml(c.description)}${c.quantity > 1 ? ` x ${c.quantity}` : ''}</td><td class="num">${escapeHtml(money(c.amount))}</td></tr>`,
      )
      .join('');
    compiled = compiled.replaceAll('{{extra_charges_rows}}', extraRows);

    return compiled;
  }

  /**
   * Generate compiled HTML for a booking and optional template ID
   */
  async renderInvoiceHtml(
    bookingId: string,
    templateId?: string,
    invoiceNumberOverride?: string,
    isAgency = false,
    mode?: InvoiceRenderMode,
  ): Promise<CompiledInvoiceResult> {
    const renderMode: InvoiceRenderMode = mode ?? (isAgency ? 'AGENCY' : 'GUEST');
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, deletedAt: null },
      include: {
        guest: true,
        property: { include: { settings: true } },
        roomType: true,
        agency: true,
        payments: true,
        charges: { where: { voidedAt: null }, orderBy: { createdAt: 'asc' } },
      },
    });

    if (!booking) {
      throw new NotFoundException(`Booking not found for ID: ${bookingId}`);
    }

    const ledgerSum = booking.payments.reduce(
      (sum, p) => sum.plus(p.amount),
      new Prisma.Decimal(0),
    );
    // Same rule as the payments ledger: advance + every ledger row.
    const totalPaid = sumPaid(booking.advancePaid, ledgerSum);

    const template = templateId
      ? // Only the booking's own organization templates, or the platform default, may be rendered.
        await this.prisma.invoiceTemplate.findFirst({
          where: {
            id: templateId,
            OR: [{ organizationId: booking.property.organizationId }, { isDefault: true }],
          },
        })
      : await this.prisma.invoiceTemplate.findFirst({
          where: {
            organizationId: booking.property.organizationId,
            status: TemplateStatus.PUBLISHED,
          },
          orderBy: { version: 'desc' },
        });

    const platformDefault = template
      ? null
      : await this.prisma.invoiceTemplate.findFirst({
          where: { isDefault: true, isActive: true, organization: { slug: 'orvyn-system-admin' } },
          orderBy: { createdAt: 'desc' },
        });
    const htmlContent = template?.htmlContent || platformDefault?.htmlContent || DEFAULT_TEMPLATE_HTML;

    const settings = booking.property.settings;
    const gstEnabled = !!settings?.gstEnabled && booking.gstAmount.greaterThan(0);
    const nights = Math.max(
      1,
      Math.round((new Date(booking.checkOutDate).getTime() - new Date(booking.checkInDate).getTime()) / 86400000),
    );
    const tacRate = booking.agency?.defaultTacRate ?? null;
    const tacAmount =
      booking.tacAmount ?? (tacRate ? booking.baseAmount.mul(tacRate).div(100) : new Prisma.Decimal(0));
    const refund = booking.refundAmount ?? new Prisma.Decimal(0);
    const balanceDue = computeBalanceDue(booking.totalAmount, booking.advancePaid, ledgerSum);

    const compiledHtml = this.compilePlaceholders(
      htmlContent,
      {
        invoiceTitle:
          renderMode === 'CANCELLATION' ? 'Cancellation invoice' : renderMode === 'AGENCY' ? 'Agency invoice' : 'Invoice',
        guestName: booking.guest.fullName,
        guestEmail: booking.guest.email,
        guestPhone: booking.guest.phone,
        propertyName: booking.property.name,
        propertyAddress: booking.property.address,
        invoiceNumber: invoiceNumberOverride || 'INV-PREVIEW-001',
        bookingId: booking.id,
        roomTypeName: booking.roomType.name,
        checkInDate: new Date(booking.checkInDate).toLocaleDateString('en-IN'),
        checkOutDate: new Date(booking.checkOutDate).toLocaleDateString('en-IN'),
        nights,
        baseAmount: booking.baseAmount.toNumber(),
        gstRate: settings?.gstRate ? settings.gstRate.toNumber() : null,
        gstAmount: booking.gstAmount.toNumber(),
        advancePaid: (booking.advancePaid ?? new Prisma.Decimal(0)).toNumber(),
        totalAmount: booking.totalAmount.toNumber(),
        totalPaid: totalPaid.toNumber(),
        balanceDue: balanceDue.toNumber(),
        agencyName: booking.agency?.name,
        tacRate: tacRate ? tacRate.toNumber() : null,
        tacAmount: tacAmount.toNumber(),
        netToProperty: booking.baseAmount.minus(tacAmount).toNumber(),
        refundAmount: refund.toNumber(),
        forfeitedAmount: Prisma.Decimal.max(
          new Prisma.Decimal(0),
          new Prisma.Decimal(booking.advancePaid ?? 0).minus(refund),
        ).toNumber(),
        cancellationReason: booking.cancellationReason,
        terms: settings?.termsAndConditions,
        extraCharges: booking.charges.map((c) => ({
          description: c.description,
          quantity: c.quantity,
          amount: c.amount.toNumber(),
        })),
        extraChargesTotal: booking.charges.reduce((s, c) => s.plus(c.amount), new Prisma.Decimal(0)).toNumber(),
      },
      {
        IF_GST_ENABLED: gstEnabled,
        IF_AGENCY_MODE: renderMode === 'AGENCY',
        IF_GUEST_MODE: renderMode === 'GUEST',
        IF_CANCELLATION: renderMode === 'CANCELLATION',
        IF_BALANCE_DUE: balanceDue.greaterThan(0),
        IF_HAS_AGENCY: !!booking.agency,
        IF_HAS_EXTRAS: booking.charges.length > 0,
      },
    );

    return {
      previewHtml: compiledHtml,
      bookingId: booking.id,
      isAgency: renderMode === 'AGENCY',
    };
  }
}
