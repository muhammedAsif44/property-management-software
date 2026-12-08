import { httpClient } from '@/lib/api/http-client';

export interface CreateTemplatePayload {
  name: string;
  htmlContent: string;
  themeConfig?: Record<string, any>;
}

/** GUEST: stay, GST and balance. AGENCY: commission breakdown. CANCELLATION: refund and forfeited amount. */
export type InvoiceMode = 'GUEST' | 'AGENCY' | 'CANCELLATION';

export interface TemplatePlaceholders {
  placeholders: { key: string; description: string }[];
  conditions: { name: string; usage: string }[];
}

export const invoiceService = {
  async issueInvoice(bookingId: string, mode: InvoiceMode = 'GUEST') {
    const raw = await httpClient.post<any>(`/bookings/${bookingId}/invoice`, { mode });
    return raw?.data || raw;
  },

  async getTemplatePlaceholders(): Promise<TemplatePlaceholders> {
    const raw = await httpClient.get<any>(`/invoice-templates/placeholders`);
    return raw?.data || raw;
  },

  async renderTemplatePreview(htmlContent: string, mode: InvoiceMode, gstEnabled: boolean): Promise<{ previewHtml: string }> {
    const raw = await httpClient.post<any>(`/invoice-templates/render-preview`, { htmlContent, mode, gstEnabled });
    return raw?.data || raw;
  },

  /** Downloads the unsaved design, filled with sample data, as a PDF. */
  async downloadTemplateSamplePdf(htmlContent: string, mode: InvoiceMode, gstEnabled: boolean) {
    return httpClient.downloadFile('/invoice-templates/preview-pdf', 'invoice-design-sample.pdf', { htmlContent, mode, gstEnabled });
  },

  async generatePreview(bookingId: string, templateId?: string, isAgency = false) {
    const q = templateId ? `?templateId=${templateId}&isAgency=${isAgency}` : `?isAgency=${isAgency}`;
    const raw = await httpClient.post<any>(`/bookings/${bookingId}/invoice/preview${q}`);
    return raw?.data || raw;
  },

  async getTemplates() {
    const raw = await httpClient.get<any>(`/invoice-templates`);
    return raw?.data || raw;
  },

  async saveDraftTemplate(payload: CreateTemplatePayload) {
    const raw = await httpClient.post<any>(`/invoice-templates`, payload);
    return raw?.data || raw;
  },

  async publishTemplate(templateId: string) {
    const raw = await httpClient.post<any>(`/invoice-templates/${templateId}/publish`);
    return raw?.data || raw;
  },

  async downloadInvoice(invoiceId: string, invoiceNumber: string) {
    return httpClient.downloadFile(`/invoices/${invoiceId}/download`, `${invoiceNumber}.pdf`);
  },
};
