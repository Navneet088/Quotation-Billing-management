import { describe, expect, it } from 'vitest';
import { decryptField, encryptField, maskAccountNumber } from '../services/crypto.service';

describe('bank account encryption', () => {
  it('round-trips a value without storing it in plaintext', () => {
    const cipher = encryptField('50100123456789');
    expect(cipher).toMatch(/^enc:v1:/);
    expect(cipher).not.toContain('50100123456789');
    expect(decryptField(cipher)).toBe('50100123456789');
  });

  it('leaves legacy plaintext readable', () => {
    expect(decryptField('123456789012')).toBe('123456789012');
  });

  it('does not double-encrypt an already encrypted value', () => {
    const cipher = encryptField('123456789012');
    expect(encryptField(cipher)).toBe(cipher);
  });

  it('returns null for empty values', () => {
    expect(encryptField('')).toBeNull();
    expect(decryptField(null)).toBeNull();
  });

  it('masks all but the last four digits', () => {
    expect(maskAccountNumber('50100123456789')).toBe('••••••••••6789');
    expect(maskAccountNumber('1234')).toBe('••••');
    expect(maskAccountNumber('•••• 6789')).toBe('•••• 6789');
    expect(maskAccountNumber(null)).toBeNull();
  });
});
