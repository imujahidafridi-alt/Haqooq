export function getLicenseSubmissionError(
  status: string | undefined,
  hasNewFile: boolean,
  existingDocumentPath?: string | null
): string | null {
  if (status === 'rejected' && !hasNewFile) {
    return 'Choose a new license document to replace the rejected one.';
  }
  if (!hasNewFile && !existingDocumentPath) {
    return 'Choose your license document.';
  }
  return null;
}

export function isValidVerificationDate(value: string): boolean {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isValidLicenseNumber(value: string): boolean {
  return /^[0-9]{1,100}$/.test(value);
}
