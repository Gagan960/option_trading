import { EngineValidationError } from './types.js';

export const MS_PER_DAY = 86_400_000;
export const MS_PER_YEAR = 365 * MS_PER_DAY;

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Parses a YYYY-MM-DD expiry date as 15:30:00+05:30 (IST market close).
 * Always uses an explicit +05:30 offset so results never depend on server timezone.
 */
export function parseExpiryIst(expiryDate: string): Date {
  const match = DATE_ONLY_REGEX.exec(expiryDate.trim());
  if (!match) {
    throw new EngineValidationError(
      `Invalid expiryDate "${expiryDate}". Expected YYYY-MM-DD.`,
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  // Verify calendar validity (e.g. reject 2026-02-30) in UTC before building IST instant
  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    throw new EngineValidationError(
      `Invalid calendar date in expiryDate "${expiryDate}".`,
    );
  }

  const isoIst = `${match[1]}-${match[2]}-${match[3]}T15:30:00+05:30`;
  const parsed = new Date(isoIst);
  if (Number.isNaN(parsed.getTime())) {
    throw new EngineValidationError(
      `Unable to parse expiryDate "${expiryDate}".`,
    );
  }

  return parsed;
}

/**
 * Computes time to expiry T in years:
 *   T = (expiry 15:30 IST - snapshotTime) in ms / (365 * 86,400,000)
 * Rejects snapshots at or after expiry (T <= 0).
 */
export function yearsToExpiry(
  expiryDate: string,
  snapshotTime: Date | string,
): number {
  const expiryInstant = parseExpiryIst(expiryDate);
  const snapshotInstant =
    snapshotTime instanceof Date ? snapshotTime : new Date(snapshotTime);

  if (Number.isNaN(snapshotInstant.getTime())) {
    throw new EngineValidationError('Invalid snapshotTime timestamp.');
  }

  const diffMs = expiryInstant.getTime() - snapshotInstant.getTime();
  const years = diffMs / MS_PER_YEAR;

  if (years <= 0) {
    throw new EngineValidationError(
      'Snapshot time must be strictly before expiry (15:30 IST).',
    );
  }

  return years;
}
