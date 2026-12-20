import type {
  ContestDataset,
  ProblemStatus,
  ResolverConfig,
  ResolverEvent,
  StandingRow,
  Submission,
} from './types.js';

export const DEFAULT_RESOLVER_CONFIG: ResolverConfig = {
  penaltyPerWrongMinutes: 20,
  countCompilationError: false,
  freezeDurationSeconds: 3600,
  revealOrder: 'icpc',
  includeUnofficial: false,
};

export interface ScoreboardSnapshot {
  rows: StandingRow[];
  totalPendingFrozen: number;
  freezeTimestampSeconds: number;
}

function isOfficialParticipant(p: ContestDataset['participants'][number]): boolean {
  if (p.participantClassification) {
    return p.participantClassification === 'official';
  }
  return p.participantType === 'CONTESTANT';
}

function isPenaltyCountedVerdict(verdict: Submission['verdict'], countCE: boolean): boolean {
  if (verdict === 'OK' || verdict === 'TESTING' || verdict === 'SKIPPED') return false;
  if (verdict === 'COMPILATION_ERROR') return countCE;
  return true;
}

/**
 * Computes the exact freeze timestamp (seconds from contest start).
 */
export function getFreezeTimestamp(durationSeconds: number, freezeDurationSeconds: number): number {
  const clampedFreeze = Math.max(0, Math.min(durationSeconds, freezeDurationSeconds));
  return durationSeconds - clampedFreeze;
}

/**
 * Sorts rows according to standard ICPC ranking rules:
 * 1. Solved count descending
 * 2. Total penalty ascending
 * 3. Latest accepted submission time ascending (tie-breaker)
 * 4. Participant name ascending (deterministic)
 */
export function rankRows(rows: StandingRow[], previousRanks?: Map<string, number>): StandingRow[] {
  const sorted = [...rows].sort((a, b) => {
    if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
    if (a.totalPenalty !== b.totalPenalty) return a.totalPenalty - b.totalPenalty;
    if (a.lastSolveTimeSeconds !== b.lastSolveTimeSeconds) {
      return a.lastSolveTimeSeconds - b.lastSolveTimeSeconds;
    }
    return a.participant.name.localeCompare(b.participant.name);
  });

  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (
      i > 0 &&
      (sorted[i].solvedCount !== sorted[i - 1].solvedCount ||
        sorted[i].totalPenalty !== sorted[i - 1].totalPenalty)
    ) {
      currentRank = i + 1;
    }
    sorted[i].rank = currentRank;
    if (previousRanks) {
      const prev = previousRanks.get(sorted[i].participant.id);
      sorted[i].rankDelta = prev !== undefined ? prev - currentRank : 0;
    } else {
      sorted[i].rankDelta = 0;
    }
  }

  return sorted;
}

/**
 * Computes the scoreboard snapshot given a set of revealed submissions
 * and pending frozen submissions (whose verdicts are never leaked into statuses).
 */
export function buildScoreboard(
  dataset: ContestDataset,
  config: ResolverConfig,
  revealedSubmissionIds: Set<number>
): ScoreboardSnapshot {
  const freezeTs = getFreezeTimestamp(dataset.metadata.durationSeconds, config.freezeDurationSeconds);
  const problemIndices = dataset.problems.map((p) => p.index);

  const activeParticipants = dataset.participants.filter((p) =>
    config.includeUnofficial ? true : isOfficialParticipant(p)
  );

  // First-to-solve tracking across currently revealed OK submissions
  const firstBloodByProblem = new Map<string, number>();

  const submissionsByParticipant = new Map<string, Submission[]>();
  for (const sub of dataset.submissions) {
    if (sub.relativeTimeSeconds > dataset.metadata.durationSeconds && dataset.metadata.durationSeconds > 0) {
      continue;
    }
    let list = submissionsByParticipant.get(sub.participantId);
    if (!list) {
      list = [];
      submissionsByParticipant.set(sub.participantId, list);
    }
    list.push(sub);
  }

  const rows: StandingRow[] = [];
  let totalPendingFrozen = 0;

  for (const participant of activeParticipants) {
    const problems: Record<string, ProblemStatus> = {};
    for (const idx of problemIndices) {
      problems[idx] = {
        problemIndex: idx,
        solved: false,
        failedAttempts: 0,
        penaltyMinutes: 0,
        pendingFrozenCount: 0,
      };
    }

    const subs = (submissionsByParticipant.get(participant.id) ?? []).sort(
      (a, b) => a.relativeTimeSeconds - b.relativeTimeSeconds || a.id - b.id
    );

    let solvedCount = 0;
    let totalPenalty = 0;
    let lastSolveTimeSeconds = 0;
    let hasPendingFrozen = false;

    for (const sub of subs) {
      const status = problems[sub.problemIndex];
      if (!status) continue;

      const isPreFreeze = sub.relativeTimeSeconds < freezeTs;
      const isRevealed = isPreFreeze || revealedSubmissionIds.has(sub.id);

      if (!isRevealed) {
        // Never leak verdict or outcome for unrevealed frozen submissions!
        if (!status.solved) {
          status.pendingFrozenCount += 1;
          hasPendingFrozen = true;
          totalPendingFrozen += 1;
        }
        continue;
      }

      if (status.solved) {
        // Once solved, subsequent submissions do not affect scoring.
        continue;
      }

      if (sub.verdict === 'OK') {
        status.solved = true;
        status.firstSolveTimeSeconds = sub.relativeTimeSeconds;
        const solveMinutes = Math.floor(Math.max(0, sub.relativeTimeSeconds) / 60);
        const penalty = solveMinutes + status.failedAttempts * config.penaltyPerWrongMinutes;
        status.penaltyMinutes = penalty;
        status.lastRevealedFailed = false;
        solvedCount += 1;
        totalPenalty += penalty;
        lastSolveTimeSeconds = Math.max(lastSolveTimeSeconds, sub.relativeTimeSeconds);

        const currentFB = firstBloodByProblem.get(sub.problemIndex);
        if (currentFB === undefined || sub.relativeTimeSeconds < currentFB) {
          firstBloodByProblem.set(sub.problemIndex, sub.relativeTimeSeconds);
        }
      } else if (isPenaltyCountedVerdict(sub.verdict, config.countCompilationError)) {
        status.failedAttempts += 1;
        status.lastRevealedFailed = true;
      }
    }

    rows.push({
      rank: 0,
      participant,
      solvedCount,
      totalPenalty,
      lastSolveTimeSeconds,
      problems,
      hasPendingFrozen,
    });
  }

  // Mark first blood
  for (const row of rows) {
    for (const [idx, fbTime] of firstBloodByProblem.entries()) {
      const st = row.problems[idx];
      if (st?.solved && st.firstSolveTimeSeconds === fbTime) {
        st.isFirstBlood = true;
      }
    }
  }

  return {
    rows: rankRows(rows),
    totalPendingFrozen,
    freezeTimestampSeconds: freezeTs,
  };
}

/**
 * Generates the ordered list of resolver events (post-freeze submissions to reveal).
 */
export function buildRevealQueue(
  dataset: ContestDataset,
  config: ResolverConfig
): ResolverEvent[] {
  const freezeTs = getFreezeTimestamp(dataset.metadata.durationSeconds, config.freezeDurationSeconds);
  const participantMap = new Map(dataset.participants.map((p) => [p.id, p]));

  const activeSet = new Set(
    dataset.participants
      .filter((p) => (config.includeUnofficial ? true : isOfficialParticipant(p)))
      .map((p) => p.id)
  );

  // Track pre-freeze state per (participantId, problemIndex)
  const solvedMap = new Map<string, boolean>();
  const failedMap = new Map<string, number>();

  const chronological = [...dataset.submissions]
    .filter((s) => activeSet.has(s.participantId))
    .filter((s) => dataset.metadata.durationSeconds <= 0 || s.relativeTimeSeconds <= dataset.metadata.durationSeconds)
    .sort((a, b) => a.relativeTimeSeconds - b.relativeTimeSeconds || a.id - b.id);

  const rawFrozenEvents: ResolverEvent[] = [];
  // One reveal event per (participantId, problemIndex) for blind-hour submissions
  const frozenGroupIds = new Map<string, number[]>();
  const frozenGroupEvent = new Map<string, ResolverEvent>();

  for (const sub of chronological) {
    const key = `${sub.participantId}::${sub.problemIndex}`;
    const alreadySolved = solvedMap.get(key) ?? false;
    const priorFailed = failedMap.get(key) ?? 0;

    let outcome: ResolverEvent['outcome'] = 'FAILED';
    let penaltyAddedMinutes = 0;

    if (alreadySolved) {
      outcome = 'IGNORED_AFTER_SOLVE';
    } else if (sub.verdict === 'OK') {
      outcome = 'ACCEPTED';
      penaltyAddedMinutes =
        Math.floor(Math.max(0, sub.relativeTimeSeconds) / 60) +
        priorFailed * config.penaltyPerWrongMinutes;
      solvedMap.set(key, true);
    } else if (sub.verdict === 'COMPILATION_ERROR' && !config.countCompilationError) {
      outcome = 'COMPILATION_ERROR';
    } else if (isPenaltyCountedVerdict(sub.verdict, config.countCompilationError)) {
      outcome = 'FAILED';
      failedMap.set(key, priorFailed + 1);
    } else {
      outcome = 'IGNORED_AFTER_SOLVE';
    }

    if (sub.relativeTimeSeconds >= freezeTs) {
      let idList = frozenGroupIds.get(key);
      if (!idList) {
        idList = [];
        frozenGroupIds.set(key, idList);
      }
      idList.push(sub.id);

      // Keep the latest relevant outcome for this team/problem (first AC wins; otherwise last fail)
      if (outcome !== 'IGNORED_AFTER_SOLVE') {
        const failedCountForEvent =
          outcome === 'FAILED' ? priorFailed + 1 : priorFailed;
        frozenGroupEvent.set(key, {
          index: 0,
          submission: sub,
          participantName: participantMap.get(sub.participantId)?.name ?? sub.participantId,
          problemIndex: sub.problemIndex,
          isFrozenSubmission: true,
          priorFailedAttempts: failedCountForEvent,
          outcome,
          penaltyAddedMinutes,
        });
      }
    }
  }

  for (const [key, ev] of frozenGroupEvent.entries()) {
    rawFrozenEvents.push({
      ...ev,
      revealedSubmissionIds: frozenGroupIds.get(key) ?? [ev.submission.id],
    });
  }

  let ordered: ResolverEvent[];

  if (config.revealOrder === 'chronological') {
    ordered = rawFrozenEvents;
  } else if (config.revealOrder === 'reverse-chronological') {
    ordered = [...rawFrozenEvents].reverse();
  } else {
    // ICPC dramatic reveal: start from bottom-ranked team on the frozen board,
    // revealing each team's pending problems in order until they have no more
    // or climb past others. For deterministic smooth UX, group by frozen rank descending.
    const frozenSnapshot = buildScoreboard(dataset, config, new Set());
    const frozenRankMap = new Map<string, number>();
    frozenSnapshot.rows.forEach((row, idx) => {
      frozenRankMap.set(row.participant.id, idx);
    });

    ordered = [...rawFrozenEvents].sort((a, b) => {
      const rankA = frozenRankMap.get(a.submission.participantId) ?? 0;
      const rankB = frozenRankMap.get(b.submission.participantId) ?? 0;
      if (rankA !== rankB) return rankB - rankA; // bottom to top
      if (a.problemIndex !== b.problemIndex) return a.problemIndex.localeCompare(b.problemIndex);
      return a.submission.relativeTimeSeconds - b.submission.relativeTimeSeconds;
    });
  }

  return ordered.map((ev, index) => ({ ...ev, index }));
}
