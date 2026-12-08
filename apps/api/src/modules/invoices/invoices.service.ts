import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import { Response } from 'express';
import { PrismaService } from '../../database/prisma.service';
import { PdfQueueService } from './services/pdf-queue.service';
import { InvoiceHtmlRendererService, InvoiceRenderMode, INVOICE_PLACEHOLDERS, INVOICE_CONDITIONS } from './services/invoice-html-renderer.service';
import { PuppeteerBrowserService } from './services/puppeteer-browser.service';
import { STORAGE_PROVIDER, IStorageProvider } from '../../common/storage/storage-provider.interface';
import { CreateTemplateDto } from './dto/create-template.dto';
import { InvoiceStatus, TemplateStatus, InvoiceType } from '@prisma/client';

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pdfQueueService: PdfQueueService,
    private readonly htmlRenderer: InvoiceHtmlRendererService,
    private readonly browserService: PuppeteerBrowserService,
    @Inject(STORAGE_PROVIDER) private readonly storage: IStorageProvider,
  ) {}

  /**
   * Helper: Multi-tenant ownership verification
   */
  async verifyInvoiceOwnership(userId: string, invoiceId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { organizationId: true, role: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        property: {
          select: { organizationId: true },
        },
      },
    });

    if (!invoice) {
      throw new NotFoundException(`Invoice with ID ${invoiceId} not found`);
    }

    if (user.role !== 'SUPER_ADMIN' && invoice.property.organizationId !== user.organizationId) {
      throw new ForbiddenException('Access denied: Invoice belongs to another tenant organization');
    }

    return invoice;
  }

  /**
   * 1. Dynamic Live Invoice Preview (Never stored permanently)
   */
  async generatePreview(
    userId: string,
    bookingId: string,
    templateId?: string,
    isAgency = false,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { organizationId: true, role: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, deletedAt: null },
      include: { property: true },
    });

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    if (user.role !== 'SUPER_ADMIN' && booking.property.organizationId !== user.organizationId) {
      throw new ForbiddenException('Access denied: Booking belongs to another organization');
    }

    return this.htmlRenderer.renderInvoiceHtml(bookingId, templateId, 'INV-PREVIEW-001', isAgency);
  }

  /**
   * 2. Issue Final Invoice (Atomic Sequential Numbering & Queued PDF Generation)
   */
  async issueInvoice(
    userId: string,
    bookingId: string,
    idempotencyKey?: string,
    mode: InvoiceRenderMode = 'GUEST',
  ) {
    if (!['GUEST', 'AGENCY', 'CANCELLATION'].includes(mode)) {
      throw new BadRequestException('mode must be GUEST, AGENCY or CANCELLATION');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { organizationId: true, role: true },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (idempotencyKey) {
      const existing = await this.prisma.invoice.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        return {
          message: 'Invoice already exists for this idempotency key.',
          invoice: {
            id: existing.id,
            invoiceNumber: existing.invoiceNumber,
            status: existing.status,
            jobId: existing.jobId || existing.id,
            createdAt: existing.createdAt,
          },
        };
      }
    }

    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, deletedAt: null },
      include: {
        property: true,
      },
    });

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    if (user.role !== 'SUPER_ADMIN' && booking.property.organizationId !== user.organizationId) {
      throw new ForbiddenException('Access denied: Booking belongs to another organization');
    }
    if (mode === 'AGENCY' && !booking.agencyId) {
      throw new BadRequestException('This booking has no agency, so an agency invoice cannot be made.');
    }
    if (mode === 'CANCELLATION' && booking.status !== 'CANCELLED') {
      throw new BadRequestException('Cancel the booking first, then make its cancellation invoice.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Increment property nextInvoiceSequence atomically
      const updatedProperty = await tx.property.update({
        where: { id: booking.propertyId },
        data: {
          nextInvoiceSequence: { increment: 1 },
        },
      });

      const year = new Date().getFullYear();
      const seqStr = String(updatedProperty.nextInvoiceSequence - 1).padStart(6, '0');
      const invoiceNumber = `INV-${year}-${seqStr}`;

      // 2. Fetch active template version
      const activeTemplate = await tx.invoiceTemplate.findFirst({
        where: {
          organizationId: booking.property.organizationId,
          status: TemplateStatus.PUBLISHED,
        },
        orderBy: { version: 'desc' },
      });

      const filename = `${invoiceNumber}-v1`;
      const jobId = idempotencyKey || `invoice-${Date.now()}`;

      // 3. Create Invoice record in GENERATING status
      const invoice = await tx.invoice.create({
        data: {
          bookingId,
          propertyId: booking.propertyId,
          invoiceNumber,
          invoiceVersion: 1,
          templateVersion: activeTemplate?.version || 1,
          templateId: activeTemplate?.id || null,
          type: mode === 'CANCELLATION' ? InvoiceType.CANCELLATION : InvoiceType.FINAL,
          isAgencyMode: mode === 'AGENCY',
          status: InvoiceStatus.QUEUED,
          jobId,
          idempotencyKey,
          generatedById: userId,
        },
      });

      return { invoice, activeTemplate, filename, jobId };
    });

    // 4. Enqueue background PDF generation job into BullMQ
    try {
      await this.pdfQueueService.enqueuePdfJob({
        invoiceId: result.invoice.id,
        bookingId,
        idempotencyKey,
        templateId: result.activeTemplate?.id,
        filename: result.filename,
      });
    } catch (err: any) {
      // The job never reached the queue: record it, so the invoice does not wait forever.
      // The download endpoint can still render this invoice on demand.
      await this.prisma.invoice.update({
        where: { id: result.invoice.id },
        data: { status: InvoiceStatus.FAILED, failureReason: `Could not queue PDF job: ${err?.message ?? 'unknown error'}` },
      });
      result.invoice.status = InvoiceStatus.FAILED;
    }

    return {
      message: 'Invoice issued successfully. PDF generation is processing in the background.',
      invoice: {
        id: result.invoice.id,
        invoiceNumber: result.invoice.invoiceNumber,
        status: result.invoice.status,
        jobId: result.jobId,
        createdAt: result.invoice.createdAt,
      },
    };
  }

  /**
   * 3. Query Invoice PDF Job Status and Progress
   */
  async getInvoiceStatus(userId: string, invoiceId: string) {
    const invoice = await this.verifyInvoiceOwnership(userId, invoiceId);

    const jobId = invoice.jobId || invoice.id;
    const bullJob = await this.pdfQueueService.getJobStatus(jobId);

    let progress = 0;
    if (invoice.status === InvoiceStatus.READY) {
      progress = 100;
    } else if (bullJob) {
      progress = bullJob.progress;
    } else if (invoice.status === InvoiceStatus.GENERATING) {
      progress = 10;
    } else if (invoice.status === InvoiceStatus.QUEUED) {
      progress = 5;
    }

    return {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      progress,
      pdfUrl: invoice.pdfUrl || null,
      cloudinaryPublicId: invoice.cloudinaryPublicId || null,
      fileSize: invoice.fileSize || null,
      generatedAt: invoice.generatedAt || null,
      failureReason: invoice.failureReason || bullJob?.failedReason || null,
    };
  }

   /**
   * 4. Secure Invoice Download / Stream (Instant streaming + On-the-fly fallback)
   */
  async downloadInvoice(userId: string, invoiceId: string, res: Response) {
    const invoice = await this.verifyInvoiceOwnership(userId, invoiceId);
    if (!invoice) throw new NotFoundException('Invoice not found');

    const filename = `${invoice.invoiceNumber}.pdf`;

    // 1. Try fetching & streaming from Cloudinary CDN if ready (with 3s circuit breaker timeout)
    if (invoice.pdfUrl && invoice.pdfUrl.startsWith('http')) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);
        const response = await fetch(invoice.pdfUrl, { signal: controller.signal });
        clearTimeout(timeoutId);

        if (response.ok) {
          const arrayBuffer = await response.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
          res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
          return res.send(buffer);
        }
      } catch (err) {
        // Fallthrough instantly to fast Puppeteer live PDF generation
      }
    }

    // 2. High-Performance Fallback: Render PDF buffer on-the-fly (<400ms) & stream directly
    const rendered = await this.htmlRenderer.renderInvoiceHtml(
      invoice.bookingId,
      invoice.templateId || undefined,
      invoice.invoiceNumber,
      invoice.isAgencyMode,
      invoice.type === InvoiceType.CANCELLATION ? 'CANCELLATION' : invoice.isAgencyMode ? 'AGENCY' : 'GUEST',
    );

    const pdfBuffer = await this.browserService.renderPdfFromHtml(rendered.previewHtml);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.send(pdfBuffer);
  }

  /** Placeholder and conditional-section reference for template editors. */
  getTemplatePlaceholders() {
    return {
      placeholders: INVOICE_PLACEHOLDERS,
      conditions: INVOICE_CONDITIONS.map((name) => ({
        name,
        usage: `{{#${name}}} shown when true {{/${name}}}  ·  {{^${name}}} shown when false {{/${name}}}`,
      })),
    };
  }

  /** Compile template HTML against fixed sample data. Used by the editor's live preview; stores nothing. */
  async renderTemplatePreviewPdf(htmlContent: string, mode: InvoiceRenderMode, gstEnabled: boolean, res: Response) {
    const { previewHtml } = this.renderTemplatePreview(htmlContent, mode, gstEnabled);
    const pdf = await this.browserService.renderPdfFromHtml(previewHtml);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="invoice-design-sample.pdf"');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(pdf);
  }

  renderTemplatePreview(htmlContent: string, mode: InvoiceRenderMode, gstEnabled: boolean) {
    if (htmlContent.length > 200_000) {
      throw new BadRequestException('Template is too large (200 KB limit).');
    }
    const sample = {
      invoiceTitle: mode === 'CANCELLATION' ? 'Cancellation invoice' : mode === 'AGENCY' ? 'Agency invoice' : 'Invoice',
      guestName: 'Anjali Menon',
      guestEmail: 'anjali@example.com',
      guestPhone: '+91 98470 12345',
      propertyName: 'Sample Backwater Resort',
      propertyAddress: 'Kumarakom, Kottayam, Kerala',
      invoiceNumber: 'INV-2026-000123',
      bookingId: 'BK-SAMPLE',
      roomTypeName: 'Lake View Cottage',
      checkInDate: '12/12/2026',
      checkOutDate: '15/12/2026',
      nights: 3,
      baseAmount: 18000,
      gstRate: 12,
      gstAmount: gstEnabled ? 2160 : 0,
      advancePaid: 5000,
      extraCharges: [
        { description: 'Minibar', quantity: 1, amount: 450 },
        { description: 'Laundry', quantity: 3, amount: 300 },
      ],
      extraChargesTotal: 750,
      totalAmount: gstEnabled ? 20910 : 18750,
      totalPaid: 10000,
      balanceDue: gstEnabled ? 10910 : 8750,
      agencyName: 'Kerala Holidays Travel',
      tacRate: 10,
      tacAmount: 1800,
      netToProperty: 16200,
      refundAmount: 3000,
      forfeitedAmount: 2000,
      cancellationReason: 'Guest changed travel plans',
      terms: 'Check-in 2 PM, check-out 11 AM.',
    };
    const previewHtml = this.htmlRenderer.compilePlaceholders(htmlContent, sample, {
      IF_GST_ENABLED: gstEnabled,
      IF_AGENCY_MODE: mode === 'AGENCY',
      IF_GUEST_MODE: mode === 'GUEST',
      IF_CANCELLATION: mode === 'CANCELLATION',
      IF_BALANCE_DUE: true,
      IF_HAS_AGENCY: mode === 'AGENCY',
      IF_HAS_EXTRAS: mode !== 'CANCELLATION',
    });
    return { previewHtml };
  }

  /**
   * 5. Owner Template Designer: Save Draft Template
   */
  async saveDraftTemplate(userId: string, dto: CreateTemplateDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { organizationId: true },
    });

    if (!user) throw new NotFoundException('User not found');

    const template = await this.prisma.invoiceTemplate.create({
      data: {
        organizationId: user.organizationId,
        name: dto.name,
        htmlContent: dto.htmlContent,
        themeConfig: dto.themeConfig,
        status: TemplateStatus.DRAFT,
        version: 1,
      },
    });

    return {
      message: 'Invoice template draft saved',
      template,
    };
  }

  /**
   * 6. Owner Template Designer: Publish Template Version
   */
  async publishTemplate(userId: string, templateId: string) {
    const template = await this.prisma.invoiceTemplate.findUnique({
      where: { id: templateId },
    });

    if (!template) throw new NotFoundException('Template not found');

    const caller = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { organizationId: true, role: true },
    });
    if (!caller || (caller.role !== 'SUPER_ADMIN' && caller.organizationId !== template.organizationId)) {
      // Same response as a missing template, so other tenants' template IDs are not revealed.
      throw new NotFoundException('Template not found');
    }

    const latestVersion = await this.prisma.invoiceTemplate.count({
      where: { organizationId: template.organizationId },
    });

    const published = await this.prisma.invoiceTemplate.update({
      where: { id: templateId },
      data: {
        status: TemplateStatus.PUBLISHED,
        version: latestVersion + 1,
        isActive: true,
      },
    });

    return {
      message: `Invoice template v${published.version} published successfully`,
      template: published,
    };
  }

  /**
   * 7. List Invoice Templates
   */
  async getTemplates(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { organizationId: true },
    });

    if (!user) throw new NotFoundException('User not found');

    const templates = await this.prisma.invoiceTemplate.findMany({
      where: { organizationId: user.organizationId },
      orderBy: { createdAt: 'desc' },
    });

    return { templates };
  }
}
