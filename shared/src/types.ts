export type ContestType = 'ICPC' | 'CF' | 'IOI';

export type ContestPhase =
  | 'BEFORE'
  | 'CODING'
  | 'PENDING_SYSTEM_TEST'
  | 'SYSTEM_TEST'
  | 'FINISHED';

export type SubmissionVerdict =
  | 'OK'
  | 'WRONG_ANSWER'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'RUNTIME_ERROR'
  | 'COMPILATION_ERROR'
  | 'IDLENESS_LIMIT_EXCEEDED'
  | 'PRESENTATION_ERROR'
  | 'CHALLENGED'
  | 'PARTIAL'
  | 'FAILED'
  | 'TESTING'
  | 'SKIPPED'
  | 'OTHER';

export type ParticipantType =
  | 'CONTESTANT'
  | 'PRACTICE'
  | 'VIRTUAL'
  | 'MANAGER'
  | 'OUT_OF_COMPETITION';

export type DataProviderId = 'codeforces-api' | 'codeforces-html' | 'json-import' | 'sample';

export type RevealOrder = 'icpc' | 'chronological' | 'reverse-chronological';

export interface ContestProblem {
  index: string;
  name: string;
  points?: number;
  tags?: string[];
}

export interface ContestMetadata {
  id: number;
  name: string;
  type: ContestType;
  phase: ContestPhase;
  durationSeconds: number;
  freezeDurationSeconds: number;
  startTimeSeconds?: number;
  groupCode?: string;
  isGroupContest?: boolean;
  provider: DataProviderId;
  capabilities: {
    hasSubmissions: boolean;
    hasFrozenSimulation: boolean;
    hasExactTimestamps: boolean;
    notes?: string;
  };
}

export type ParticipantClassification = 'official' | 'unofficial' | 'unknown';

export interface Participant {
  id: string;
  name: string;
  handles: string[];
  teamId?: number;
  teamName?: string;
  participantType: ParticipantType;
  participantClassification?: ParticipantClassification;
  rank?: number;
  solvedCount?: number;
  penalty?: number;
}

export interface Submission {
  id: number;
  contestId: number;
  participantId: string;
  problemIndex: string;
  creationTimeSeconds: number;
  relativeTimeSeconds: number;
  verdict: SubmissionVerdict;
  programmingLanguage?: string;
  passedTestCount?: number;
}

export interface ProblemStatus {
  problemIndex: string;
  solved: boolean;
  firstSolveTimeSeconds?: number;
  /** Number of counted failed attempts before AC (or total failed attempts if unsolved). */
  failedAttempts: number;
  /** Penalty contributed by this problem (0 unless solved). */
  penaltyMinutes: number;
  /** Number of submissions during the frozen window that are not yet revealed. */
  pendingFrozenCount: number;
  /** True if the last revealed submission on this problem was a failed attempt. */
  lastRevealedFailed?: boolean;
  /** True if this problem is currently being revealed. */
  isRevealing?: boolean;
  /** Outcome flash state immediately after reveal. */
  justRevealed?: 'OK' | 'FAIL' | 'IGNORED';
  /** First-to-solve flag for bonus visual highlight. */
  isFirstBlood?: boolean;
}

export interface StandingRow {
  rank: number;
  participant: Participant;
  solvedCount: number;
  totalPenalty: number;
  /** Tie-breaker: latest accepted submission time in seconds (optional). */
  lastSolveTimeSeconds: number;
  problems: Record<string, ProblemStatus>;
  /** Rank delta from the previous state (positive = moved up). */
  rankDelta?: number;
  /** Whether the row has any unrevealed frozen submissions. */
  hasPendingFrozen: boolean;
}

export interface ResolverEvent {
  index: number;
  submission: Submission;
  participantName: string;
  problemIndex: string;
  /** Whether the submission occurs after freeze. */
  isFrozenSubmission: boolean;
  /** Prior failed attempts on this problem before this submission. */
  priorFailedAttempts: number;
  /** Effective outcome in ICPC scoring. */
  outcome: 'ACCEPTED' | 'FAILED' | 'COMPILATION_ERROR' | 'IGNORED_AFTER_SOLVE';
  /** Penalty added by this submission (in minutes). */
  penaltyAddedMinutes: number;
  /** All post-freeze submission IDs aggregated into this reveal unit (for same participant+problem). */
  revealedSubmissionIds?: number[];
  /** Board rank of participant before this reveal. */
  rankBefore?: number;
  /** Board rank of participant after this reveal. */
  rankAfter?: number;
}

export interface ContestDataset {
  version: string;
  exportedAt: string;
  metadata: ContestMetadata;
  problems: ContestProblem[];
  participants: Participant[];
  submissions: Submission[];
}

export interface ParsedContestInput {
  contestId: number;
  groupCode?: string;
  isGym: boolean;
  isGroup: boolean;
  rawInput: string;
}

export interface ResolverConfig {
  penaltyPerWrongMinutes: number;
  countCompilationError: boolean;
  freezeDurationSeconds: number;
  revealOrder: RevealOrder;
  includeUnofficial: boolean;
}

export interface ApiCredentialsStatus {
  configured: boolean;
  hasKey: boolean;
  hasSecret: boolean;
  maskedKey?: string;
  source: 'env' | 'runtime' | 'none';
}

export interface ApiTestResult {
  ok: boolean;
  authenticated: boolean;
  message: string;
  latencyMs: number;
  sampleContestCount?: number;
}

export interface ApiErrorPayload {
  error: string;
  code:
    | 'INVALID_INPUT'
    | 'CREDENTIALS_MISSING'
    | 'CF_API_ERROR'
    | 'GROUP_CONTEST_RESTRICTED'
    | 'CONTEST_NOT_FOUND'
    | 'RATE_LIMITED'
    | 'PARSE_ERROR'
    | 'INTERNAL_ERROR';
  details?: string;
  suggestion?: string;
}
