import nodemailer, { type Transporter } from 'nodemailer';
import { prisma } from '../config/prisma';
import { currentBusinessId } from '../config/tenant';
import { HttpError, notFound } from '../utils/http';
import { getSettings, type AppSettingsRow } from './settings.service';
import { buildQuotationPdf } from './quotation-pdf.service';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string | null;
  pass: string | null;
  fromName: string;
  fromEmail: string;
}

/** Pull `Name <email>` out of the SMTP_FROM env value. */
function parseFrom(value: string | undefined): { name: string; email: string } | null {
  if (!value) return null;
  const match = value.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (match) return { name: match[1] || 'Quotations', email: match[2] };
  return { name: 'Quotations', email: value.trim() };
}

/**
 * Settings win; environment variables are the fallback so a deployment can be
 * configured without touching the database.
 */
export function resolveSmtp(settings: AppSettingsRow): SmtpConfig | null {
  const envFrom = parseFrom(process.env.SMTP_FROM);
  const host = settings.smtpHost?.trim() || process.env.SMTP_HOST?.trim() || '';
  const fromEmail = settings.smtpFromEmail?.trim() || envFrom?.email || '';
  if (!host || !fromEmail) return null;
  return {
    host,
    port: settings.smtpPort ?? Number(process.env.SMTP_PORT ?? 587),
    secure: settings.smtpSecure || process.env.SMTP_SECURE === 'true',
    user: settings.smtpUser?.trim() || process.env.SMTP_USER?.trim() || null,
    pass: settings.smtpPass || process.env.SMTP_PASS || null,
    fromName: settings.smtpFromName?.trim() || envFrom?.name || 'Quotations',
    fromEmail,
  };
}

function transporterFor(config: SmtpConfig): Transporter {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: config.pass ?? '' } : undefined,
  });
}

export async function smtpStatus() {
  const settings = await getSettings();
  const config = resolveSmtp(settings);
  return {
    configured: Boolean(config),
    host: config?.host ?? null,
    port: config?.port ?? null,
    secure: config?.secure ?? false,
    fromName: config?.fromName ?? null,
    fromEmail: config?.fromEmail ?? null,
  };
}

export interface SendQuotationEmailInput {
  to: string;
  subject?: string | null;
  message?: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function money(value: unknown): string {
  return `₹${Number(value ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export async function sendQuotationEmail(
  quotationId: string,
  input: SendQuotationEmailInput,
  businessId = currentBusinessId(),
) {
  // Check the document first so a wrong/foreign id returns 404 rather than an SMTP error.
  const exists = await prisma.quotation.findFirst({
    where: { id: quotationId, businessId, deletedAt: null },
    select: { id: true },
  });
  if (!exists) throw notFound('Quotation');

  const settings = await getSettings();
  const config = resolveSmtp(settings);
  if (!config) {
    throw new HttpError(400, 'Email is not configured yet. Add SMTP details in Settings → Email delivery.');
  }

  const { buffer, quotation, publicUrl } = await buildQuotationPdf(quotationId, businessId);
  const subject = input.subject?.trim() || `Quotation ${quotation.number} from ${config.fromName}`;
  const body =
    input.message?.trim() ||
    [
      `Dear ${quotation.customer.name},`,
      '',
      `Please find attached quotation ${quotation.number} for ${money(quotation.grandTotal)}.`,
      publicUrl ? `You can also view it online: ${publicUrl}` : '',
      '',
      'Please let us know if you have any questions.',
      '',
      `Regards,`,
      config.fromName,
    ]
      .filter((line) => line !== '')
      .join('\n');

  const transporter = transporterFor(config);
  const info = await transporter.sendMail({
    from: `${config.fromName} <${config.fromEmail}>`,
    to: input.to,
    subject,
    text: body,
    html: `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.6;color:#1a212e">${escapeHtml(body).replace(/\n/g, '<br/>')}</div>`,
    attachments: [
      {
        filename: `${quotation.number}.pdf`,
        content: buffer,
        contentType: 'application/pdf',
      },
    ],
  });

  return { sent: true, to: input.to, subject, messageId: info.messageId, publicUrl };
}

export async function sendTestEmail(to: string) {
  const settings = await getSettings();
  const config = resolveSmtp(settings);
  if (!config) {
    throw new HttpError(400, 'Email is not configured yet. Add SMTP details in Settings → Email delivery.');
  }
  const transporter = transporterFor(config);
  const info = await transporter.sendMail({
    from: `${config.fromName} <${config.fromEmail}>`,
    to,
    subject: 'Quotation app — SMTP test',
    text: 'Your SMTP settings are working. Quotation PDFs can now be emailed to customers.',
    html: '<p>Your SMTP settings are working. Quotation PDFs can now be emailed to customers.</p>',
  });
  return { sent: true, to, messageId: info.messageId };
}

/** Read the saved SMTP password flag without ever exposing the password. */
export async function smtpPasswordSet(): Promise<boolean> {
  const row = await prisma.appSettings.findFirst({ select: { smtpPass: true } });
  return Boolean(row?.smtpPass);
}
