import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  extractJson,
  isGroqEndpoint,
  normalizeLanguage,
  percentChange,
  reminderMessage,
  summariseExpenses,
  summariseGst,
  summariseSales,
  usesGroqReasoning,
} from './ai.service';

const reminder = {
  number: 'INV-00042',
  customerName: 'Sharma Traders',
  contactName: 'Rakesh Sharma',
  amount: 59500,
  dueDate: new Date('2026-11-01T00:00:00'),
  daysOverdue: 12,
  companyName: 'Acme Traders Pvt Ltd',
  companyMobile: '9876543210',
};

describe('language handling', () => {
  it('defaults to English and accepts Hinglish', () => {
    expect(normalizeLanguage(undefined)).toBe('EN');
    expect(normalizeLanguage('EN')).toBe('EN');
    expect(normalizeLanguage('hinglish')).toBe('HINGLISH');
  });
});

describe('provider detection', () => {
  it('recognises Groq base URLs', () => {
    expect(isGroqEndpoint('https://api.groq.com/openai/v1')).toBe(true);
    expect(isGroqEndpoint('https://api.openai.com/v1')).toBe(false);
    expect(isGroqEndpoint('http://localhost:11434/v1')).toBe(false);
    expect(isGroqEndpoint('not a url')).toBe(false);
  });

  it('only sends Groq reasoning options to GPT-OSS models on Groq', () => {
    expect(usesGroqReasoning('https://api.groq.com/openai/v1', 'openai/gpt-oss-120b')).toBe(true);
    expect(usesGroqReasoning('https://api.groq.com/openai/v1', 'openai/gpt-oss-20b')).toBe(true);
    expect(usesGroqReasoning('https://api.groq.com/openai/v1', 'qwen/qwen3.8-27b')).toBe(false);
    expect(usesGroqReasoning('https://api.openai.com/v1', 'gpt-4o-mini')).toBe(false);
  });
});

describe('reminderMessage', () => {
  it('writes a polite English reminder with real facts', () => {
    const text = reminderMessage(reminder, 'EN');
    expect(text).toContain('Rakesh Sharma');
    expect(text).toContain('INV-00042');
    expect(text).toContain('₹59,500.00');
    expect(text).toContain('01 Nov 2026');
    expect(text).toContain('12 days ago');
    expect(text).toContain('Acme Traders Pvt Ltd');
    expect(text).not.toMatch(/legal action|penalty|interest/i);
  });

  it('writes natural Hinglish with aap-form', () => {
    const text = reminderMessage(reminder, 'HINGLISH');
    expect(text).toContain('Namaste Rakesh Sharma ji');
    expect(text).toContain('payment pending');
    expect(text).toContain('dhanyavaad');
    expect(text).toContain('Kripya');
    expect(text).not.toContain('tum');
    expect(text).toContain('₹59,500.00');
  });

  it('handles not-yet-due invoices and no contact person', () => {
    const text = reminderMessage({ ...reminder, contactName: null, dueDate: '2026-12-01', daysOverdue: 0 }, 'EN');
    expect(text).toContain('Sharma Traders');
    expect(text).toContain('The due date is 01 Dec 2026');
  });
});

describe('date and percentage helpers', () => {
  it('counts calendar days without going negative', () => {
    expect(daysBetween(new Date('2026-11-01T18:00:00'), new Date('2026-11-13T02:00:00'))).toBe(12);
    expect(daysBetween(new Date('2026-12-01T00:00:00'), new Date('2026-11-13T00:00:00'))).toBe(0);
  });

  it('computes month-on-month change', () => {
    expect(percentChange(112, 100)).toBe(12);
    expect(percentChange(90, 100)).toBe(-10);
    expect(percentChange(50, 0)).toBeNull();
  });
});

describe('sales summary', () => {
  const facts = {
    invoiced: 130000,
    invoiceCount: 6,
    currentMonth: 112000,
    previousMonth: 100000,
    received: 78000,
    outstanding: 120000,
    overdueCount: 3,
    overdueAmount: 59500,
    expenses: 41000,
    netProfit: 89000,
    conversionRate: 42,
    topCustomer: { name: 'Sharma Traders', total: 61500 },
  };

  it('mentions growth, top customer and overdue money in English', () => {
    const { summary, highlights } = summariseSales(facts, 'EN');
    expect(summary).toContain('₹1,30,000.00');
    expect(summary).toContain('12% month on month');
    expect(summary).toContain('Sharma Traders');
    expect(summary).toContain('₹59,500.00');
    expect(summary).toContain('3 invoices worth');
    expect(highlights.length).toBeGreaterThanOrEqual(4);
  });

  it('mentions growth, top customer and overdue money in Hinglish', () => {
    const { summary } = summariseSales(facts, 'HINGLISH');
    expect(summary).toContain('pichhle month se 12% zyada');
    expect(summary).toContain('overdue');
    expect(summary).toContain('₹1,30,000.00');
  });

  it('reports the all-clear when nothing is overdue', () => {
    const { summary } = summariseSales({ ...facts, overdueCount: 0, overdueAmount: 0 }, 'EN');
    expect(summary).toContain('Nothing is overdue');
  });
});

describe('gst and expense summaries', () => {
  it('summarises GST with a top slab', () => {
    const { summary, highlights } = summariseGst(
      { invoiceCount: 4, taxable: 100000, cgst: 9000, sgst: 9000, igst: 0, totalGst: 18000, invoiced: 118000, topSlab: { rate: 18, taxable: 100000 } },
      'EN',
    );
    expect(summary).toContain('₹18,000.00');
    expect(summary).toContain('₹1,00,000.00');
    expect(summary).toContain('18%');
    expect(highlights.join(' ')).toContain('CGST');
  });

  it('summarises expenses with the leading category', () => {
    const { summary } = summariseExpenses(
      { total: 50000, gstTotal: 4000, count: 10, months: 1, topCategory: { category: 'Travel', amount: 20000 } },
      'EN',
    );
    expect(summary).toContain('₹50,000.00');
    expect(summary).toContain('Travel');
    expect(summary).toContain('40% of spend');
    expect(summary).toContain('average per active month was ₹50,000.00');
  });
});

describe('extractJson', () => {
  it('parses fenced JSON replies', () => {
    const parsed = extractJson<{ summary: string }>('```json\n{"summary":"ok"}\n```');
    expect(parsed?.summary).toBe('ok');
  });

  it('parses JSON embedded in prose', () => {
    const parsed = extractJson<{ reminders: { invoiceId: string }[] }>(
      'Here you go: {"reminders":[{"invoiceId":"a"}]} — thanks',
    );
    expect(parsed?.reminders[0].invoiceId).toBe('a');
  });

  it('returns null for garbage', () => {
    expect(extractJson('no json here')).toBeNull();
  });
});
