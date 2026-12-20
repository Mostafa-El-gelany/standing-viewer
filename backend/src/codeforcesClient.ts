import crypto from 'node:crypto';
import type {
  ApiTestResult,
  ContestDataset,
  ContestMetadata,
  ContestPhase,
  ContestProblem,
  ContestType,
  Participant,
  ParticipantType,
  Submission,
  SubmissionVerdict,
} from '@resolver/shared';
import { SERVER_CONFIG, getCredentials } from './config.js';

const CF_API_BASE = 'https://codeforces.com/api';

interface CfApiResponse<T> {
  status: 'OK' | 'FAILED';
  comment?: string;
  result?: T;
}

export interface CfContest {
  id: number;
  name: string;
  type: ContestType;
  phase: ContestPhase;
  frozen: boolean;
  durationSeconds: number;
  freezeDurationSeconds?: number;
  startTimeSeconds?: number;
}

export interface CfProblem {
  contestId?: number;
  index: string;
  name: string;
  points?: number;
  tags?: string[];
}

export interface CfMember {
  handle: string;
  name?: string;
}

export interface CfParty {
  contestId?: number;
  members: CfMember[];
  participantType: ParticipantType;
  teamId?: number;
  teamName?: string;
}

export interface CfRanklistRow {
  party: CfParty;
  rank: number;
  points: number;
  penalty: number;
}

export interface CfSubmission {
  id: number;
  contestId?: number;
  creationTimeSeconds: number;
  relativeTimeSeconds: number;
  problem: CfProblem;
  author: CfParty;
  programmingLanguage: string;
  verdict?: string;
  passedTestCount: number;
}

/**
 * Generates an official Codeforces API SHA-512 signature.
 * Format: <rand>/<methodName>?<sortedQuery>#<apiSecret>
 */
export function buildApiSignature(
  methodName: string,
  params: Record<string, string | number | boolean>,
  apiSecret: string,
  rand?: string
): { rand: string; apiSig: string; queryString: string } {
  const prefix = rand ?? crypto.randomBytes(3).toString('hex'); // 6 hex chars
  const sortedEntries = Object.entries(params)
    .map(([k, v]) => [k, String(v)] as [string, string])
    .sort(([aKey, aVal], [bKey, bVal]) => {
      if (aKey !== bKey) return aKey.localeCompare(bKey);
      return aVal.localeCompare(bVal);
    });

  const queryString = sortedEntries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const toHash = `${prefix}/${methodName}?${queryString}#${apiSecret}`;
  const hash = crypto.createHash('sha512').update(toHash).digest('hex');

  return {
    rand: prefix,
    apiSig: `${prefix}${hash}`,
    queryString,
  };
}

function buildParticipantId(party: CfParty): string {
  if (party.teamId) return `team:${party.teamId}`;
  if (party.teamName) return `team:${party.teamName.toLowerCase().trim()}`;
  const handles = party.members.map((m) => m.handle.toLowerCase()).sort().join('+');
  return `${party.participantType}:${handles}`;
}

function buildParticipantName(party: CfParty): string {
  if (party.teamName) return party.teamName;
  return party.members.map((m) => m.handle).join(', ');
}

function normalizeVerdict(raw?: string): SubmissionVerdict {
  const allowed = new Set<SubmissionVerdict>([
    'OK',
    'WRONG_ANSWER',
    'TIME_LIMIT_EXCEEDED',
    'MEMORY_LIMIT_EXCEEDED',
    'RUNTIME_ERROR',
    'COMPILATION_ERROR',
    'IDLENESS_LIMIT_EXCEEDED',
    'PRESENTATION_ERROR',
    'CHALLENGED',
    'PARTIAL',
    'FAILED',
    'TESTING',
    'SKIPPED',
  ]);
  if (raw && allowed.has(raw as SubmissionVerdict)) {
    return raw as SubmissionVerdict;
  }
  return 'OTHER';
}

export class CodeforcesApiError extends Error {
  constructor(
    message: string,
    public readonly code:
      | 'CF_API_ERROR'
      | 'GROUP_CONTEST_RESTRICTED'
      | 'CONTEST_NOT_FOUND'
      | 'RATE_LIMITED',
    public readonly suggestion?: string
  ) {
    super(message);
    this.name = 'CodeforcesApiError';
  }
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class CodeforcesClient {
  private lastRequestAt = 0;
  private cache = new Map<string, CacheEntry<unknown>>();
  private fetchImpl: typeof fetch;

  constructor(fetchImpl: typeof fetch = fetch) {
    this.fetchImpl = fetchImpl;
  }

  private async throttle(): Promise<void> {
    const now = Date.now();
    const wait = this.lastRequestAt + SERVER_CONFIG.rateLimitMs - now;
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    this.lastRequestAt = Date.now();
  }

  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  private setCached<T>(key: string, value: T): void {
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + SERVER_CONFIG.cacheTtlMs,
    });
  }

  async callMethod<T>(
    methodName: string,
    params: Record<string, string | number | boolean> = {},
    options?: { useCache?: boolean; requireAuth?: boolean }
  ): Promise<T> {
    const creds = getCredentials();
    const useCache = options?.useCache ?? true;

    const cacheKey = `${methodName}:${JSON.stringify(
      Object.entries(params).sort(([a], [b]) => a.localeCompare(b))
    )}`;

    if (useCache) {
      const hit = this.getCached<T>(cacheKey);
      if (hit !== null) return hit;
    }

    await this.throttle();

    const finalParams: Record<string, string | number | boolean> = { ...params };
    let url: string;

    if (creds) {
      finalParams.apiKey = creds.apiKey;
      finalParams.time = Math.floor(Date.now() / 1000);
      const { apiSig, queryString } = buildApiSignature(methodName, finalParams, creds.apiSecret);
      url = `${CF_API_BASE}/${methodName}?${queryString}&apiSig=${apiSig}`;
    } else {
      const queryString = Object.entries(finalParams)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&');
      url = queryString ? `${CF_API_BASE}/${methodName}?${queryString}` : `${CF_API_BASE}/${methodName}`;
    }

    const res = await this.fetchImpl(url);
    const data = (await res.json()) as CfApiResponse<T>;

    if (!res.ok || data.status !== 'OK' || data.result === undefined) {
      const comment = data.comment ?? `HTTP ${res.status}`;
      if (comment.toLowerCase().includes('call limit')) {
        throw new CodeforcesApiError(comment, 'RATE_LIMITED', 'Wait a few seconds and try again.');
      }
      if (comment.toLowerCase().includes('not found')) {
        throw new CodeforcesApiError(
          comment,
          'CONTEST_NOT_FOUND',
          'For group contests, Codeforces API restricts contest.standings and contest.status to group managers even when contest.list succeeds. Use the HTML Standings Importer or JSON Import instead.'
        );
      }
      throw new CodeforcesApiError(comment, 'CF_API_ERROR');
    }

    if (useCache) {
      this.setCached(cacheKey, data.result);
    }

    return data.result;
  }

  async testConnection(): Promise<ApiTestResult> {
    const start = Date.now();
    const creds = getCredentials();
    try {
      const list = await this.callMethod<CfContest[]>('contest.list', { gym: false }, { useCache: false });
      return {
        ok: true,
        authenticated: Boolean(creds),
        message: creds
          ? 'Authenticated Codeforces API connection succeeded.'
          : 'Public Codeforces API connection succeeded (no credentials configured).',
        latencyMs: Date.now() - start,
        sampleContestCount: list.length,
      };
    } catch (err) {
      return {
        ok: false,
        authenticated: Boolean(creds),
        message: err instanceof Error ? err.message : 'Failed to connect to Codeforces API.',
        latencyMs: Date.now() - start,
      };
    }
  }

  async fetchContestDataset(
    contestId: number,
    options?: { groupCode?: string; showUnofficial?: boolean }
  ): Promise<ContestDataset> {
    const groupCode = options?.groupCode;
    const showUnofficial = options?.showUnofficial ?? false;

    let contestMetaFromList: CfContest | undefined;
    if (groupCode) {
      try {
        const groupContests = await this.callMethod<CfContest[]>('contest.list', {
          gym: true,
          groupCode,
        });
        contestMetaFromList = groupContests.find((c) => c.id === contestId);
      } catch {
        // Continue to contest.standings so we surface the most accurate error
      }
    }

    let standings: {
      contest: CfContest;
      problems: CfProblem[];
      rows: CfRanklistRow[];
    };

    try {
      standings = await this.callMethod('contest.standings', {
        contestId,
        showUnofficial,
        ...(groupCode ? { groupCode } : {}),
      });
    } catch (err) {
      if (groupCode && err instanceof CodeforcesApiError && err.code === 'CONTEST_NOT_FOUND') {
        const nameHint = contestMetaFromList ? ` ("${contestMetaFromList.name}")` : '';
        throw new CodeforcesApiError(
          `Codeforces API returned "${err.message}" for group contest ${contestId}${nameHint}.`,
          'GROUP_CONTEST_RESTRICTED',
          'Group members (non-managers) cannot access contest.standings via the official API. Save the contest standings page HTML from your browser and import it using the HTML Standings tab.'
        );
      }
      throw err;
    }

    let rawSubmissions: CfSubmission[] = [];
    let hasSubmissions = true;
    try {
      rawSubmissions = await this.callMethod<CfSubmission[]>('contest.status', {
        contestId,
        ...(groupCode ? { groupCode } : {}),
      });
    } catch {
      hasSubmissions = false;
    }

    const contest = standings.contest;
    const problems: ContestProblem[] = standings.problems.map((p) => ({
      index: p.index,
      name: p.name,
      points: p.points,
      tags: p.tags,
    }));

    const participants: Participant[] = standings.rows.map((row) => ({
      id: buildParticipantId(row.party),
      name: buildParticipantName(row.party),
      handles: row.party.members.map((m) => m.handle),
      teamId: row.party.teamId,
      teamName: row.party.teamName,
      participantType: row.party.participantType,
      rank: row.rank,
      solvedCount: Math.round(row.points),
      penalty: row.penalty,
    }));

    const participantIds = new Set(participants.map((p) => p.id));

    const submissions: Submission[] = rawSubmissions
      .map((s) => ({
        id: s.id,
        contestId,
        participantId: buildParticipantId(s.author),
        problemIndex: s.problem.index,
        creationTimeSeconds: s.creationTimeSeconds,
        relativeTimeSeconds: s.relativeTimeSeconds,
        verdict: normalizeVerdict(s.verdict),
        programmingLanguage: s.programmingLanguage,
        passedTestCount: s.passedTestCount,
      }))
      .filter((s) => participantIds.has(s.participantId))
      .sort((a, b) => a.relativeTimeSeconds - b.relativeTimeSeconds || a.id - b.id);

    const metadata: ContestMetadata = {
      id: contest.id,
      name: contest.name,
      type: contest.type,
      phase: contest.phase,
      durationSeconds: contest.durationSeconds,
      freezeDurationSeconds: contest.freezeDurationSeconds ?? 3600,
      startTimeSeconds: contest.startTimeSeconds,
      groupCode,
      isGroupContest: Boolean(groupCode),
      provider: 'codeforces-api',
      capabilities: {
        hasSubmissions,
        hasFrozenSimulation: hasSubmissions,
        hasExactTimestamps: hasSubmissions,
        notes: hasSubmissions
          ? 'Loaded full standings and submission history from the official Codeforces API.'
          : 'Loaded standings only; submission history was unavailable.',
      },
    };

    return {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      metadata,
      problems,
      participants,
      submissions,
    };
  }
}

export const codeforcesClient = new CodeforcesClient();
