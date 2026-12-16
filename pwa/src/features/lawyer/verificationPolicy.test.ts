import { describe, expect, it } from 'vitest';
import { getLicenseSubmissionError, isValidLicenseNumber, isValidVerificationDate } from './verificationPolicy';

describe('isValidLicenseNumber', () => {
  it('accepts digits and preserves leading zeroes', () => {
    expect(isValidLicenseNumber('001234')).toBe(true);
  });
  it('rejects empty, non-numeric, and overlong values', () => {
    for (const value of ['', '123A', '123-4', ' 123', '1'.repeat(101)]) expect(isValidLicenseNumber(value)).toBe(false);
  });
});

describe('getLicenseSubmissionError', () => {
  it('requires a new license file after rejection, even if one is already on record', () => {
    expect(getLicenseSubmissionError('rejected', false, 'credentials/user/license.pdf'))
      .toBe('Choose a new license document to replace the rejected one.');
  });

  describe('isValidVerificationDate', () => {
    it('accepts empty optional dates and real calendar dates', () => {
      expect(isValidVerificationDate('')).toBe(true);
      expect(isValidVerificationDate('2024-02-29')).toBe(true);
    });

    it('rejects malformed and impossible calendar dates', () => {
      expect(isValidVerificationDate('2024-13-01')).toBe(false);
      expect(isValidVerificationDate('2024-02-30')).toBe(false);
      expect(isValidVerificationDate('02/29/2024')).toBe(false);
    });
  });

  it('allows the existing file when more information was requested', () => {
    expect(getLicenseSubmissionError('more_info', false, 'credentials/user/license.pdf'))
      .toBeNull();
  });

  it('requires a file for a first submission', () => {
    expect(getLicenseSubmissionError('pending', false)).toBe('Choose your license document.');
  });
});
