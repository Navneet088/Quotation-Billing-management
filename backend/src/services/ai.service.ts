import { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { getSettings } from './settings.service';
import { refreshOverdueInvoices } from './invoice.service';
import { getExpensesReport, getGstReport, getSalesReport } from './report.service';
import { getQuotationGstReport, getQuotationSalesReport } from './quotation-report.service';
import { indianNumber } from './pdf.helpers';

/**
 * AI helper with a deterministic fallback.
 *
 * The two features (payment reminder drafts, plain-language report summaries)
 * must never become dead buttons, so every generator first builds a sensible
 * rule-based answer and only replaces it with an LLM answer when a key is
 * configured and the call succeeds.
 */

export type AiLanguage = 'EN' | 'HINGLISH';
export type AiSource = 'ai' | 'template';
export type ReportKind = 'sales' | 'gst' | 'expenses' | 'quotations' | 'quotation-gst';

export interface AiConfig {
  configured: boolean;
  apiKey: string;
  baseUrl: string;
  model: string;
  language: AiLanguage;
  keySource: 'settings' | 'env' | 'none';
}

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';
const REQUEST_TIMEOUT_MS = 25_000;

export function normalizeLanguage(value: string | null | undefined): AiLanguage {
  return String(value ?? '').toUpperCase() === 'HINGLISH' ? 'HINGLISH' : 'EN';
}

export async function getAiConfig(): Promise<AiConfig> {
  const settings = await getSettings();
  const dbKey = settings.aiApiKey?.trim() ?? '';
  const envKey = env.AI_API_KEY?.trim() ?? '';
  const apiKey = dbKey || envKey;
  return {
    configured: Boolean(apiKey),
    apiKey,
    baseUrl: (settings.aiBaseUrl?.trim() || env.AI_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, ''),
    model: settings.aiModel?.trim() || env.AI_MODEL?.trim() || DEFAULT_MODEL,
    language: normalizeLanguage(settings.aiLanguage),
    keySource: dbKey ? 'settings' : envKey ? 'env' : 'none',
  };
}

/** Never leak the key to the browser. */
export function describeAiConfig(config: AiConfig) {
  return {
    configured: config.configured,
    aiKeySet: config.configured,
    provider: 'openai-compatible',
    baseUrl: config.baseUrl,
    model: config.model,
    language: config.language,
    keySource: config.keySource,
  };
}

export function inr(value: number | string): string {
  return `₹${indianNumber(value)}`;
}

export function formatIndianDate(value: Date | string | null | undefined): string {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}

export function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Whole days between two dates (calendar days, never negative). */
export function daysBetween(from: Date, to: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

/** True for any GroqCloud host (api.groq.com). */
export function isGroqEndpoint(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname.endsWith('groq.com');
  } catch {
    return /(^|\.)groq\.com/i.test(baseUrl);
  }
}

/**
 * Groq's GPT-OSS models are reasoning models: they support JSON object mode
 * and a `reasoning_effort` knob. Low effort keeps reminders/summaries fast and
 * stops reasoning tokens from eating the completion budget.
 */
export function usesGroqReasoning(baseUrl: string, model: string): boolean {
  return isGroqEndpoint(baseUrl) && /gpt-oss/i.test(model);
}

/** Trims a provider error body so nothing sensitive or enormous reaches the UI. */
function providerError(status: number, body: string): string {
  let detail = body;
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string };
    detail = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message ?? body;
  } catch {
    /* plain text body */
  }
  const clean = detail
    .replace(/gsk_[A-Za-z0-9_-]{8,}/g, 'gsk_***') // Groq
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-***') // OpenAI
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  return `AI provider returned ${status}${clean ? `: ${clean}` : ''}`;
}

async function chatCompletion(
  messages: { role: 'system' | 'user'; content: string }[],
  opts: { maxTokens?: number; temperature?: number; json?: boolean } = {},
): Promise<string> {
  const config = await getAiConfig();
  if (!config.configured) throw new Error('No AI key configured');

  const groqReasoning = usesGroqReasoning(config.baseUrl, config.model);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: opts.temperature ?? 0.4,
        max_tokens: opts.maxTokens ?? 700,
        // Provider-specific extras are only sent where they are understood.
        ...(groqReasoning ? { reasoning_effort: 'low' } : {}),
        ...(groqReasoning && opts.json ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(providerError(res.status, text));

    const data = JSON.parse(text) as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error('The AI provider returned an empty response.');
    return content;
  } finally {
    clearTimeout(timer);
  }
}

/** Parses the first JSON object/array in a model reply (handles ``` fences). */
export function extractJson<T>(text: string): T | null {
  const withoutFences = text.replace(/```(?:json)?/gi, '').trim();
  const firstObj = withoutFences.indexOf('{');
  const firstArr = withoutFences.indexOf('[');
  const start = [firstObj, firstArr].filter((i) => i >= 0).sort((a, b) => a - b)[0];
  if (start === undefined) return null;
  const endObj = withoutFences.lastIndexOf('}');
  const endArr = withoutFences.lastIndexOf(']');
  const end = Math.max(endObj, endArr);
  if (end <= start) return null;
  try {
    return JSON.parse(withoutFences.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

// ───────────────────────── Reminder drafts ─────────────────────────

export interface ReminderFacts {
  number: string;
  customerName: string;
  contactName?: string | null;
  amount: number;
  dueDate?: Date | string | null;
  daysOverdue: number;
  companyName: string;
  companyMobile?: string | null;
}

export interface ReminderDraft {
  invoiceId: string;
  number: string;
  customerName: string;
  contactName: string | null;
  mobile: string | null;
  balanceDue: number;
  dueDate: string | null;
  daysOverdue: number;
  message: string;
  source: AiSource;
}

/**
 * Built-in polite reminder. Kept deliberately calm and non-threatening:
 * it asks for a payment date, offers an escape hatch when already paid, and
 * thanks the customer.
 */
export function reminderMessage(facts: ReminderFacts, language: AiLanguage): string {
  const who = facts.contactName?.trim() || facts.customerName;
  const amount = inr(facts.amount);
  const due = formatIndianDate(facts.dueDate);
  const lateText = facts.daysOverdue > 0
    ? language === 'HINGLISH'
      ? `Due date ${due} thi — ${facts.daysOverdue} din ho gaye hain.`
      : `The due date was ${due} (${facts.daysOverdue} day${facts.daysOverdue === 1 ? '' : 's'} ago).`
    : language === 'HINGLISH'
      ? `Due date ${due} hai.`
      : `The due date is ${due}.`;

  if (language === 'HINGLISH') {
    return [
      `Namaste ${who} ji,`,
      '',
      `Ek chhoti si reminder — invoice ${facts.number} ka ${amount} payment pending hai. ${lateText}`,
      '',
      'Kripya apni suvidha ke anusar payment process kar dijiye. Agar payment ho chuka hai to is message ko ignore karein aur humein payment reference bhej dein, taaki hum record update kar sakein.',
      '',
      'Aapke business ke liye dhanyavaad.',
      '',
      'Sadar,',
      facts.companyName,
      ...(facts.companyMobile ? [facts.companyMobile] : []),
    ].join('\n');
  }

  return [
    `Dear ${who},`,
    '',
    `A gentle reminder that invoice ${facts.number} for ${amount} is still pending. ${lateText}`,
    '',
    'Could you please process the payment at your earliest convenience? If it has already been paid, kindly ignore this message and share the payment reference so we can update our records.',
    '',
    'Thank you for your continued business.',
    '',
    'Warm regards,',
    facts.companyName,
    ...(facts.companyMobile ? [facts.companyMobile] : []),
  ].join('\n');
}

export async function generateReminderDrafts(input: {
  invoiceIds?: string[];
  language?: string;
  limit?: number;
} = {}) {
  await refreshOverdueInvoices();

  const language = normalizeLanguage(input.language);
  const today = startOfToday();
  const ids = (input.invoiceIds ?? []).filter(Boolean).slice(0, 20);
  const take = Math.min(Math.max(input.limit ?? 10, 1), 20);

  const where: Prisma.InvoiceWhereInput = {
    deletedAt: null,
    status: { in: ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE'] },
    balanceDue: { gt: 0 },
    ...(ids.length
      ? { id: { in: ids } }
      : { OR: [{ status: 'OVERDUE' }, { dueDate: { lt: today } }] }),
  };

  const [invoices, company] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: [{ dueDate: 'asc' }, { date: 'asc' }],
      take,
      include: { customer: { select: { name: true, contactPerson: true, mobile: true } } },
    }),
    prisma.companyProfile.findFirst(),
  ]);

  const companyName = company?.name?.trim() || 'My Company';
  const companyMobile = company?.mobile?.trim() || null;

  const drafts: ReminderDraft[] = invoices.map((invoice) => {
    const due = invoice.dueDate ?? null;
    const daysOverdue = due ? daysBetween(due, today) : 0;
    const amount = Number(invoice.balanceDue ?? 0);
    const facts: ReminderFacts = {
      number: invoice.number,
      customerName: invoice.customer?.name ?? 'Customer',
      contactName: invoice.customer?.contactPerson ?? null,
      amount,
      dueDate: due,
      daysOverdue,
      companyName,
      companyMobile,
    };
    return {
      invoiceId: invoice.id,
      number: invoice.number,
      customerName: facts.customerName,
      contactName: facts.contactName ?? null,
      mobile: invoice.customer?.mobile ?? null,
      balanceDue: amount,
      dueDate: due ? due.toISOString() : null,
      daysOverdue,
      message: reminderMessage(facts, language),
      source: 'template' as const,
    };
  });

  const config = await getAiConfig();
  let aiUsed = false;

  if (config.configured && drafts.length > 0) {
    try {
      const facts = drafts.map((d, index) => ({
        invoiceId: d.invoiceId,
        index,
        invoiceNumber: d.number,
        customer: d.contactName || d.customerName,
        amount: Math.round(d.balanceDue * 100) / 100,
        dueDate: formatIndianDate(d.dueDate),
        daysOverdue: d.daysOverdue,
        company: companyName,
      }));

      const languageInstruction = language === 'HINGLISH'
        ? 'Write in natural, respectful Hinglish (Roman-script Hindi mixed with normal English business words). Use "aap", never "tum".'
        : 'Write in clear, warm, professional English (Indian business style).';

      const reply = await chatCompletion(
        [
          {
            role: 'system',
            content: [
              'You draft short payment reminder messages on behalf of a small Indian business.',
              languageInstruction,
              'Rules: be polite and non-threatening; never mention legal action, penalties or interest;',
              'each message must be 4-6 short lines (max 70 words), include the invoice number, exact amount',
              'with the ₹ symbol, the due date and days overdue, a clear request to pay, and a thank-you;',
              'if the payment may already be done, ask for the payment reference instead of assuming;',
              'sign off with the company name. Use ONLY the facts supplied — never invent amounts or dates.',
              'Return STRICT JSON only, shaped exactly as {"reminders":[{"invoiceId":"...","message":"..."}]}.',
            ].join(' '),
          },
          {
            role: 'user',
            content: `Draft ${drafts.length} reminder message(s) for these invoices:\n${JSON.stringify(facts, null, 2)}`,
          },
        ],
        { maxTokens: 2200, temperature: 0.5, json: true },
      );

      const parsed = extractJson<{ reminders?: { invoiceId?: string; message?: string }[] }>(reply);
      const byId = new Map(
        (parsed?.reminders ?? [])
          .filter((r) => typeof r.invoiceId === 'string' && typeof r.message === 'string' && r.message.trim())
          .map((r) => [r.invoiceId as string, String(r.message).trim().slice(0, 1200)]),
      );
      for (const draft of drafts) {
        const message = byId.get(draft.invoiceId);
        if (message) {
          draft.message = message;
          draft.source = 'ai';
          aiUsed = true;
        }
      }
    } catch (error) {
      // Silent fallback: the template draft is already correct and useful.
      console.warn('[ai] reminder generation fell back to templates:', error instanceof Error ? error.message : error);
    }
  }

  return { drafts, language, aiUsed, aiConfigured: config.configured, model: config.model, generatedAt: new Date().toISOString() };
}

// ───────────────────────── Report summaries ─────────────────────────

export interface SalesFacts {
  invoiced: number;
  invoiceCount: number;
  currentMonth: number;
  previousMonth: number;
  received: number;
  outstanding: number;
  overdueCount: number;
  overdueAmount: number;
  expenses: number;
  netProfit: number;
  conversionRate: number;
  topCustomer?: { name: string; total: number };
}

export function summariseSales(facts: SalesFacts, language: AiLanguage): { summary: string; highlights: string[] } {
  const pct = percentChange(facts.currentMonth, facts.previousMonth);
  const collectionPct = facts.invoiced > 0 ? Math.round((facts.received / facts.invoiced) * 100) : null;
  const top = facts.topCustomer;
  const direction = pct === null ? '' : pct >= 0 ? 'up' : 'down';

  if (language === 'HINGLISH') {
    const summary = [
      `Is period me ${facts.invoiceCount} invoice${facts.invoiceCount === 1 ? '' : 's'} par ${inr(facts.invoiced)} ka sales hua`,
      pct === null ? '' : `, pichhle month se ${Math.abs(pct)}% ${pct >= 0 ? 'zyada' : 'kam'}`,
      '. ',
      top ? `Sabse bada customer ${top.name} (${inr(top.total)}) raha. ` : '',
      facts.overdueCount > 0
        ? `${facts.overdueCount} invoice ${inr(facts.overdueAmount)} ke overdue hain — inhi par pehle follow-up karein. `
        : 'Abhi koi invoice overdue nahi hai. ',
      `Collection ${inr(facts.received)}`,
      collectionPct === null ? '' : ` (invoiced ka ${collectionPct}%)`,
      ` raha, aur ${inr(facts.expenses)} expenses ke baad net ${inr(facts.netProfit)} bacha.`,
    ].join('');

    const highlights = [
      `Sales: ${inr(facts.invoiced)} — ${facts.invoiceCount} invoice${facts.invoiceCount === 1 ? '' : 's'}`,
      pct === null
        ? `Is month ${inr(facts.currentMonth)} invoiced (comparison ke liye pichhla data nahi)`
        : `Month-on-month: ${Math.abs(pct)}% ${pct >= 0 ? 'up' : 'down'} (${inr(facts.currentMonth)} vs ${inr(facts.previousMonth)})`,
      top ? `Top customer: ${top.name} — ${inr(top.total)}` : 'Top customer data available nahi',
      facts.overdueCount > 0
        ? `Overdue: ${facts.overdueCount} invoice, ${inr(facts.overdueAmount)} pending`
        : 'Overdue: kuch nahi',
      `Net: ${inr(facts.netProfit)} (${inr(facts.expenses)} expenses ke baad)`,
    ];
    return { summary, highlights };
  }

  const summary = [
    `Invoiced ${inr(facts.invoiced)} across ${facts.invoiceCount} invoice${facts.invoiceCount === 1 ? '' : 's'} this period`,
    pct === null ? '' : `, ${direction} ${Math.abs(pct)}% month on month`,
    '. ',
    top ? `Top customer: ${top.name} (${inr(top.total)}). ` : '',
    facts.overdueCount > 0
      ? `${facts.overdueCount} invoice${facts.overdueCount === 1 ? '' : 's'} worth ${inr(facts.overdueAmount)} ${facts.overdueCount === 1 ? 'is' : 'are'} overdue — start follow-ups there. `
      : 'Nothing is overdue right now. ',
    `Collections were ${inr(facts.received)}`,
    collectionPct === null ? '' : ` (${collectionPct}% of invoiced)`,
    `, and ${inr(facts.expenses)} in expenses left a net of ${inr(facts.netProfit)}.`,
  ].join('');

  const highlights = [
    `Revenue: ${inr(facts.invoiced)} from ${facts.invoiceCount} invoice${facts.invoiceCount === 1 ? '' : 's'}`,
    pct === null
      ? `This month: ${inr(facts.currentMonth)} invoiced (no prior month to compare)`
      : `Month on month: ${Math.abs(pct)}% ${pct >= 0 ? 'up' : 'down'} (${inr(facts.currentMonth)} vs ${inr(facts.previousMonth)})`,
    top ? `Top customer: ${top.name} — ${inr(top.total)}` : 'Top customer: not enough data yet',
    facts.overdueCount > 0
      ? `Overdue: ${facts.overdueCount} invoice${facts.overdueCount === 1 ? '' : 's'}, ${inr(facts.overdueAmount)} pending`
      : 'Overdue: none',
    `Net: ${inr(facts.netProfit)} after ${inr(facts.expenses)} in expenses`,
  ];
  return { summary, highlights };
}

export interface GstFacts {
  invoiceCount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalGst: number;
  invoiced: number;
  topSlab?: { rate: number; taxable: number };
}

export function summariseGst(facts: GstFacts, language: AiLanguage): { summary: string; highlights: string[] } {
  if (language === 'HINGLISH') {
    const summary = [
      `Is period me ${facts.invoiceCount} invoice par taxable value ${inr(facts.taxable)} rahi, jis par total GST ${inr(facts.totalGst)} bana`,
      ` (CGST ${inr(facts.cgst)}, SGST ${inr(facts.sgst)}, IGST ${inr(facts.igst)}). `,
      facts.topSlab ? `Sabse badi slab ${facts.topSlab.rate}% rahi, jis par ${inr(facts.topSlab.taxable)} taxable tha. ` : '',
      `Tax ke saath total invoiced value ${inr(facts.invoiced)} hai.`,
    ].join('');
    return {
      summary,
      highlights: [
        `Taxable value: ${inr(facts.taxable)}`,
        `Total GST: ${inr(facts.totalGst)} (CGST ${inr(facts.cgst)} + SGST ${inr(facts.sgst)} + IGST ${inr(facts.igst)})`,
        facts.topSlab ? `Top slab: ${facts.topSlab.rate}% — ${inr(facts.topSlab.taxable)} taxable` : 'Slab-wise data available nahi',
        `Invoiced with tax: ${inr(facts.invoiced)}`,
      ],
    };
  }

  const summary = [
    `GST liability for the period is ${inr(facts.totalGst)} on a taxable value of ${inr(facts.taxable)} across ${facts.invoiceCount} invoice${facts.invoiceCount === 1 ? '' : 's'}`,
    ` (CGST ${inr(facts.cgst)}, SGST ${inr(facts.sgst)}, IGST ${inr(facts.igst)}). `,
    facts.topSlab ? `The largest slab is ${facts.topSlab.rate}% with ${inr(facts.topSlab.taxable)} taxable. ` : '',
    `Total invoiced value including tax is ${inr(facts.invoiced)}.`,
  ].join('');
  return {
    summary,
    highlights: [
      `Taxable value: ${inr(facts.taxable)}`,
      `Total GST: ${inr(facts.totalGst)} (CGST ${inr(facts.cgst)} + SGST ${inr(facts.sgst)} + IGST ${inr(facts.igst)})`,
      facts.topSlab ? `Largest slab: ${facts.topSlab.rate}% — ${inr(facts.topSlab.taxable)} taxable` : 'No slab-wise data yet',
      `Invoiced with tax: ${inr(facts.invoiced)}`,
    ],
  };
}

export interface ExpenseFacts {
  total: number;
  gstTotal: number;
  count: number;
  months: number;
  topCategory?: { category: string; amount: number };
}

export function summariseExpenses(facts: ExpenseFacts, language: AiLanguage): { summary: string; highlights: string[] } {  const share = facts.topCategory && facts.total > 0
    ? Math.round((facts.topCategory.amount / facts.total) * 100)
    : null;
  const average = facts.months > 0 ? facts.total / facts.months : 0;

  if (language === 'HINGLISH') {
    return {
      summary: [
        `Is period me ${facts.count} entr${facts.count === 1 ? 'y' : 'ies'} me total ${inr(facts.total)} kharch hua`,
        facts.topCategory ? `, jisme sabse bada hissa ${facts.topCategory.category} ka ${inr(facts.topCategory.amount)}${share === null ? '' : ` (${share}%)`} raha` : '',
        `. GST paid ${inr(facts.gstTotal)} raha aur active month ka average spend ${inr(average)} rahi.`,
      ].join(''),
      highlights: [
        `Total spend: ${inr(facts.total)}`,
        facts.topCategory ? `Top category: ${facts.topCategory.category} — ${inr(facts.topCategory.amount)}${share === null ? '' : ` (${share}%)`}` : 'Category data available nahi',
        `GST paid: ${inr(facts.gstTotal)}`,
        `Average per active month: ${inr(average)}`,
      ],
    };
  }

  return {
    summary: [
      `You spent ${inr(facts.total)} across ${facts.count} entr${facts.count === 1 ? 'y' : 'ies'} this period`,
      facts.topCategory ? `, led by ${facts.topCategory.category} at ${inr(facts.topCategory.amount)}${share === null ? '' : ` (${share}% of spend)`}` : '',
      `. GST paid was ${inr(facts.gstTotal)}, and the average per active month was ${inr(average)}.`,
    ].join(''),
    highlights: [
      `Total spend: ${inr(facts.total)}`,
      facts.topCategory ? `Top category: ${facts.topCategory.category} — ${inr(facts.topCategory.amount)}${share === null ? '' : ` (${share}%)`}` : 'No category data yet',
      `GST paid: ${inr(facts.gstTotal)}`,
      `Average per active month: ${inr(average)}`,
    ],
  };
}

export interface ReportSummaryResult {
  kind: ReportKind;
  range: { from: string; to: string };
  language: AiLanguage;
  summary: string;
  highlights: string[];
  source: AiSource;
  aiConfigured: boolean;
  model: string;
  generatedAt: string;
}

async function summariseWithAi(
  kind: ReportKind,
  facts: unknown,
  fallback: { summary: string; highlights: string[] },
  language: AiLanguage,
): Promise<{ summary: string; highlights: string[]; source: AiSource; model: string; aiConfigured: boolean }> {
  const config = await getAiConfig();
  if (!config.configured) {
    return { ...fallback, source: 'template', model: config.model, aiConfigured: false };
  }

  try {
    const languageInstruction = language === 'HINGLISH'
      ? 'Write in natural Hinglish (Roman-script Hindi with normal English business words), respectful and simple.'
      : 'Write in clear, plain business English (Indian context).';

    const reply = await chatCompletion(
      [
        {
          role: 'system',
          content: [
            'You are a concise business analyst for a small Indian business.',
            languageInstruction,
            'Turn the supplied report facts into a 2-3 sentence summary plus 3-5 short highlight bullets.',
            'Use ONLY the numbers supplied — never invent or round-trip a number into a different value.',
            'Always keep the ₹ symbol and Indian digit grouping. Be direct about risks (overdue money, falling sales).',
            'Return STRICT JSON: {"summary":"...","highlights":["...","..."]}. No markdown, no code fences.',
          ].join(' '),
        },
        {
          role: 'user',
          content: `Report: ${kind}\nFacts:\n${JSON.stringify(facts, null, 2)}`,
        },
      ],
      { maxTokens: 1200, temperature: 0.3, json: true },
    );

    const parsed = extractJson<{ summary?: string; highlights?: string[] }>(reply);
    const summary = typeof parsed?.summary === 'string' ? parsed.summary.trim() : '';
    const highlights = Array.isArray(parsed?.highlights)
      ? parsed.highlights.filter((h): h is string => typeof h === 'string' && h.trim().length > 0).slice(0, 6)
      : [];
    if (!summary) return { ...fallback, source: 'template', model: config.model, aiConfigured: true };
    return {
      summary: summary.slice(0, 1200),
      highlights: highlights.length ? highlights.map((h) => h.trim().slice(0, 240)) : fallback.highlights,
      source: 'ai',
      model: config.model,
      aiConfigured: true,
    };
  } catch (error) {
    console.warn('[ai] report summary fell back to templates:', error instanceof Error ? error.message : error);
    return { ...fallback, source: 'template', model: config.model, aiConfigured: true };
  }
}

export async function generateReportSummary(input: {
  kind: ReportKind;
  from?: string;
  to?: string;
  language?: string;
}): Promise<ReportSummaryResult> {
  const language = normalizeLanguage(input.language);

  if (input.kind === 'sales') {
    await refreshOverdueInvoices();
    const report = await getSalesReport(input.from, input.to);
    const monthly = report.charts.monthly;
    const currentMonth = monthly.length ? monthly[monthly.length - 1].invoiced : 0;
    const previousMonth = monthly.length > 1 ? monthly[monthly.length - 2].invoiced : 0;
    const overdueAgg = await prisma.invoice.aggregate({
      where: { deletedAt: null, status: 'OVERDUE', balanceDue: { gt: 0 } },
      _count: { _all: true },
      _sum: { balanceDue: true },
    });
    const top = report.topCustomers[0];

    const facts: SalesFacts = {
      invoiced: report.kpis.invoicedTotal,
      invoiceCount: report.kpis.invoiceCount,
      currentMonth,
      previousMonth,
      received: report.kpis.receivedTotal,
      outstanding: report.kpis.outstanding,
      overdueCount: overdueAgg._count._all,
      overdueAmount: Number(overdueAgg._sum.balanceDue ?? 0),
      expenses: report.kpis.expensesTotal,
      netProfit: report.kpis.netProfit,
      conversionRate: report.kpis.conversionRate,
      topCustomer: top ? { name: top.name, total: Number(top.total) } : undefined,
    };

    const fallback = summariseSales(facts, language);
    const generated = await summariseWithAi('sales', facts, fallback, language);
    return {
      kind: 'sales',
      range: { from: report.range.from.toISOString(), to: report.range.to.toISOString() },
      language,
      ...generated,
      generatedAt: new Date().toISOString(),
    };
  }

  if (input.kind === 'gst') {
    const report = await getGstReport(input.from, input.to);
    const topSlab = [...report.byRate].sort((a, b) => b.taxable - a.taxable)[0];
    const facts: GstFacts = {
      invoiceCount: report.summary.invoiceCount,
      taxable: report.summary.taxable,
      cgst: report.summary.cgst,
      sgst: report.summary.sgst,
      igst: report.summary.igst,
      totalGst: report.summary.totalGst,
      invoiced: report.summary.invoiced,
      topSlab: topSlab ? { rate: topSlab.gstRate, taxable: topSlab.taxable } : undefined,
    };
    const fallback = summariseGst(facts, language);
    const generated = await summariseWithAi('gst', facts, fallback, language);
    return {
      kind: 'gst',
      range: { from: report.range.from.toISOString(), to: report.range.to.toISOString() },
      language,
      ...generated,
      generatedAt: new Date().toISOString(),
    };
  }

  const report = await getExpensesReport(input.from, input.to);
  const topCategory = report.byCategory[0];
  const facts: ExpenseFacts = {
    total: report.total,
    gstTotal: report.gstTotal,
    count: report.count,
    months: report.byMonth.filter((m) => m.total > 0).length,
    topCategory: topCategory ? { category: topCategory.category, amount: topCategory.amount } : undefined,
  };
  const fallback = summariseExpenses(facts, language);
  const generated = await summariseWithAi('expenses', facts, fallback, language);
  return {
    kind: 'expenses',
    range: { from: report.range.from.toISOString(), to: report.range.to.toISOString() },
    language,
    ...generated,
    generatedAt: new Date().toISOString(),
  };
}

/** Used by Settings → "Test connection". */
export async function testAiConnection(): Promise<{ ok: boolean; model: string; latencyMs: number; message: string }> {
  const config = await getAiConfig();
  if (!config.configured) {
    return { ok: false, model: config.model, latencyMs: 0, message: 'No API key saved yet — rule-based drafts are still available.' };
  }
  const started = Date.now();
  try {
    const reply = await chatCompletion(
      [{ role: 'user', content: 'Reply with exactly: OK' }],
      { maxTokens: 64, temperature: 0 },
    );
    return {
      ok: true,
      model: config.model,
      latencyMs: Date.now() - started,
      message: `Connected to ${config.model} in ${Date.now() - started} ms${reply ? ` (reply: ${reply.slice(0, 20)})` : ''}.`,
    };
  } catch (error) {
    return {
      ok: false,
      model: config.model,
      latencyMs: Date.now() - started,
      message: error instanceof Error ? error.message : 'Connection failed',
    };
  }
}
