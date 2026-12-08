/**
 * Builds the HTML that is saved as an invoice template from the visual editor's settings.
 * Unlike the editor's on-screen sample, it uses server placeholders ({{guest_name}}, ...) and
 * conditional sections ({{#IF_GST_ENABLED}}...{{/IF_GST_ENABLED}}), so one saved template
 * renders correctly for every booking and for guest, agency and cancellation invoices.
 */
export interface BrandedTemplateOptions {
  accentColor: string;
  invoiceTitle: string;
  footerNote: string;
  propertyGst?: string;
  showBankDetails: boolean;
  bankAccountName?: string;
  bankName?: string;
  bankAccountNum?: string;
  bankIfsc?: string;
  /** Only http(s) URLs are embedded; uploaded data URLs are too large to store in a template. */
  logoUrl?: string;
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const safeColor = (value: string) => (/^#[0-9a-fA-F]{3,8}$/.test(value) ? value : '#0B6E4F');

export function buildBrandedTemplate(o: BrandedTemplateOptions): string {
  const accent = safeColor(o.accentColor);
  const logo = o.logoUrl && /^https?:\/\//.test(o.logoUrl) ? `<img src="${escapeHtml(o.logoUrl)}" alt="" style="height:48px;margin-bottom:6px" />` : '';
  const gstin = o.propertyGst ? ` &middot; GSTIN ${escapeHtml(o.propertyGst)}` : '';
  const bank = o.showBankDetails
    ? `{{#IF_GUEST_MODE}}{{#IF_BALANCE_DUE}}
  <div class="box">
    <strong>Pay to</strong><br/>
    ${escapeHtml(o.bankAccountName ?? '')}<br/>
    ${escapeHtml(o.bankName ?? '')} &middot; A/c ${escapeHtml(o.bankAccountNum ?? '')} &middot; IFSC ${escapeHtml(o.bankIfsc ?? '')}
  </div>
  {{/IF_BALANCE_DUE}}{{/IF_GUEST_MODE}}`
    : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>{{invoice_title}} {{invoice_number}}</title>
  <style>
    body { font-family: 'Helvetica Neue', Arial, sans-serif; padding: 36px; color: #1e293b; margin: 0; font-size: 12px; }
    .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid ${accent}; padding-bottom: 12px; }
    h1 { margin: 0; font-size: 22px; color: ${accent}; }
    .muted { color: #64748b; }
    .grid { display: flex; gap: 24px; margin: 18px 0; }
    .grid > div { flex: 1; line-height: 1.6; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; background: #f8fafc; padding: 9px 10px; border-bottom: 1px solid #e2e8f0; font-size: 11px; color: #64748b; }
    td { padding: 9px 10px; border-bottom: 1px solid #f1f5f9; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .total td { font-weight: bold; color: ${accent}; }
    .due td { font-weight: bold; color: #b91c1c; }
    .box { margin-top: 18px; padding: 12px; border: 1px solid #e2e8f0; border-radius: 8px; line-height: 1.6; }
    .foot { margin-top: 24px; font-size: 11px; color: #64748b; white-space: pre-line; }
  </style>
</head>
<body>
  <div class="head">
    <div>
      ${logo}
      <h1>{{#IF_GUEST_MODE}}${escapeHtml(o.invoiceTitle || 'Invoice')}{{/IF_GUEST_MODE}}{{^IF_GUEST_MODE}}{{invoice_title}}{{/IF_GUEST_MODE}}</h1>
      <div class="muted">{{property_name}}, {{property_address}}${gstin}</div>
    </div>
    <div class="muted" style="text-align:right">{{invoice_number}}<br/>{{created_at}}</div>
  </div>

  <div class="grid">
    <div>
      <strong>{{#IF_AGENCY_MODE}}Billed to agency{{/IF_AGENCY_MODE}}{{^IF_AGENCY_MODE}}Billed to{{/IF_AGENCY_MODE}}</strong><br/>
      {{#IF_AGENCY_MODE}}{{agency_name}}<br/>Guest: {{guest_name}}{{/IF_AGENCY_MODE}}
      {{^IF_AGENCY_MODE}}{{guest_name}}<br/>{{guest_phone}}<br/>{{guest_email}}{{/IF_AGENCY_MODE}}
    </div>
    <div>
      <strong>Stay</strong><br/>
      {{check_in_date}} to {{check_out_date}}<br/>
      {{nights}} nights, {{room_type}}
      {{#IF_CANCELLATION}}<br/><strong>Cancelled.</strong> {{cancellation_reason}}{{/IF_CANCELLATION}}
    </div>
  </div>

  <table>
    <thead><tr><th>Description</th><th class="num">Amount</th></tr></thead>
    <tbody>
      <tr><td>Accommodation ({{room_type}}, {{nights}} nights)</td><td class="num">{{base_amount}}</td></tr>
      {{#IF_GST_ENABLED}}<tr><td>GST at {{gst_rate}}</td><td class="num">{{gst_amount}}</td></tr>{{/IF_GST_ENABLED}}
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
${bank}
  <div class="foot">${escapeHtml(o.footerNote || '')}
{{terms}}</div>
</body>
</html>`;
}
