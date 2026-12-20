import type { ParsedContestInput } from './types.js';

/**
 * Parses a Codeforces contest URL or numeric ID into structured metadata.
 * Supports:
 * - "2040"
 * - "https://codeforces.com/contest/2040"
 * - "https://codeforces.com/contest/2040/standings"
 * - "https://codeforces.com/gym/105000"
 * - "https://codeforces.com/group/v7LyiucCMh/contest/658614"
 * - "https://codeforces.com/group/v7LyiucCMh/contest/658614/standings"
 */
export function parseContestInput(
  rawInput: string,
  optionalGroupCode?: string
): ParsedContestInput | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const cleanGroup = optionalGroupCode?.trim() || undefined;

  // Plain numeric contest ID
  if (/^\d+$/.test(trimmed)) {
    const contestId = Number.parseInt(trimmed, 10);
    if (!Number.isSafeInteger(contestId) || contestId <= 0) return null;
    return {
      contestId,
      groupCode: cleanGroup,
      isGym: false,
      isGroup: Boolean(cleanGroup),
      rawInput: trimmed,
    };
  }

  // URL patterns
  let url: URL;
  try {
    url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const parts = url.pathname.split('/').filter(Boolean);

  // /group/{groupCode}/contest/{contestId}(/...)
  const groupIdx = parts.indexOf('group');
  if (groupIdx !== -1 && parts[groupIdx + 1] && parts[groupIdx + 2] === 'contest' && parts[groupIdx + 3]) {
    const contestId = Number.parseInt(parts[groupIdx + 3], 10);
    if (!Number.isSafeInteger(contestId) || contestId <= 0) return null;
    return {
      contestId,
      groupCode: parts[groupIdx + 1],
      isGym: false,
      isGroup: true,
      rawInput: trimmed,
    };
  }

  // /gym/{contestId}(/...)
  const gymIdx = parts.indexOf('gym');
  if (gymIdx !== -1 && parts[gymIdx + 1]) {
    const contestId = Number.parseInt(parts[gymIdx + 1], 10);
    if (!Number.isSafeInteger(contestId) || contestId <= 0) return null;
    return {
      contestId,
      groupCode: cleanGroup,
      isGym: true,
      isGroup: Boolean(cleanGroup),
      rawInput: trimmed,
    };
  }

  // /contest/{contestId}(/...)
  const contestIdx = parts.indexOf('contest');
  if (contestIdx !== -1 && parts[contestIdx + 1]) {
    const contestId = Number.parseInt(parts[contestIdx + 1], 10);
    if (!Number.isSafeInteger(contestId) || contestId <= 0) return null;
    return {
      contestId,
      groupCode: cleanGroup,
      isGym: false,
      isGroup: Boolean(cleanGroup),
      rawInput: trimmed,
    };
  }

  return null;
}

export function formatRelativeTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatMinutes(seconds: number): string {
  return `${Math.max(0, Math.floor(seconds / 60))}`;
}

export function getShortVerdict(verdict: string): string {
  switch (verdict) {
    case 'OK':
      return 'AC';
    case 'WRONG_ANSWER':
      return 'WA';
    case 'TIME_LIMIT_EXCEEDED':
      return 'TLE';
    case 'MEMORY_LIMIT_EXCEEDED':
      return 'MLE';
    case 'RUNTIME_ERROR':
      return 'RE';
    case 'COMPILATION_ERROR':
      return 'CE';
    case 'IDLENESS_LIMIT_EXCEEDED':
      return 'ILE';
    case 'PRESENTATION_ERROR':
      return 'PE';
    case 'CHALLENGED':
      return 'HACK';
    case 'PARTIAL':
      return 'PT';
    default:
      return verdict.slice(0, 4).toUpperCase();
  }
}
