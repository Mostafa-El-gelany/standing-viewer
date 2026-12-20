import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RESOLVER_CONFIG,
  buildRevealQueue,
  buildScoreboard,
  createSampleContestDataset,
  parseContestInput,
} from './index.js';

describe('parseContestInput', () => {
  it('parses plain numeric contest ID', () => {
    expect(parseContestInput('2040')).toEqual({
      contestId: 2040,
      groupCode: undefined,
      isGym: false,
      isGroup: false,
      rawInput: '2040',
    });
  });

  it('parses group contest URL', () => {
    expect(
      parseContestInput('https://codeforces.com/group/v7LyiucCMh/contest/658614/standings')
    ).toEqual({
      contestId: 658614,
      groupCode: 'v7LyiucCMh',
      isGym: false,
      isGroup: true,
      rawInput: 'https://codeforces.com/group/v7LyiucCMh/contest/658614/standings',
    });
  });

  it('parses gym URL', () => {
    expect(parseContestInput('https://codeforces.com/gym/105000')).toMatchObject({
      contestId: 105000,
      isGym: true,
      isGroup: false,
    });
  });
});

describe('ICPC scoring and freeze engine', () => {
  it('hides post-freeze outcomes and counts them as pending', () => {
    const ds = createSampleContestDataset();
    const frozen = buildScoreboard(ds, DEFAULT_RESOLVER_CONFIG, new Set());
    expect(frozen.freezeTimestampSeconds).toBe(7200);
    expect(frozen.totalPendingFrozen).toBeGreaterThan(0);

    // Byte Knights (t1) solved E at 159m (after freeze at 120m)
    const t1Frozen = frozen.rows.find((r) => r.participant.id === 't1')!;
    expect(t1Frozen.problems['E'].solved).toBe(false);
    expect(t1Frozen.problems['E'].pendingFrozenCount).toBe(2);
  });

  it('calculates exact penalty with 20m per prior WA', () => {
    const ds = createSampleContestDataset();
    const queue = buildRevealQueue(ds, DEFAULT_RESOLVER_CONFIG);
    const allRevealed = new Set(queue.flatMap((e) => e.revealedSubmissionIds ?? [e.submission.id]));
    const finalBoard = buildScoreboard(ds, DEFAULT_RESOLVER_CONFIG, allRevealed);

    expect(finalBoard.totalPendingFrozen).toBe(0);
    const t1 = finalBoard.rows.find((r) => r.participant.id === 't1')!;
    // E had 1 TLE before AC at 159m => 159 + 20 = 179
    expect(t1.problems['E'].solved).toBe(true);
    expect(t1.problems['E'].penaltyMinutes).toBe(179);
  });

  it('orders rankings by solved desc then penalty asc', () => {
    const ds = createSampleContestDataset();
    const queue = buildRevealQueue(ds, DEFAULT_RESOLVER_CONFIG);
    const allRevealed = new Set(queue.flatMap((e) => e.revealedSubmissionIds ?? [e.submission.id]));
    const finalBoard = buildScoreboard(ds, DEFAULT_RESOLVER_CONFIG, allRevealed);

    for (let i = 1; i < finalBoard.rows.length; i++) {
      const prev = finalBoard.rows[i - 1];
      const curr = finalBoard.rows[i];
      if (prev.solvedCount === curr.solvedCount) {
        expect(prev.totalPenalty).toBeLessThanOrEqual(curr.totalPenalty);
      } else {
        expect(prev.solvedCount).toBeGreaterThan(curr.solvedCount);
      }
    }
  });

  it('Test case A: Test A — excludes unofficial and unknown participants from resolver, queue, and first-blood', () => {
    const ds = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      metadata: {
        id: 3,
        name: 'Unofficial Test',
        type: 'ICPC' as const,
        phase: 'FINISHED' as const,
        durationSeconds: 10800,
        freezeDurationSeconds: 3600,
        provider: 'sample' as const,
        capabilities: { hasSubmissions: true, hasFrozenSimulation: true, hasExactTimestamps: true },
      },
      problems: [{ index: 'A', name: 'Alpha' }],
      participants: [
        { id: 'u', name: 'Ghost Team', handles: ['ghost'], participantType: 'OUT_OF_COMPETITION' as const, participantClassification: 'unofficial' as const },
        { id: 'unk', name: 'Unknown Team', handles: ['unk'], participantType: 'CONTESTANT' as const, participantClassification: 'unknown' as const },
        { id: 'o', name: 'Official Team', handles: ['off'], participantType: 'CONTESTANT' as const, participantClassification: 'official' as const },
      ],
      submissions: [
        { id: 1, contestId: 3, participantId: 'u', problemIndex: 'A', creationTimeSeconds: 0, relativeTimeSeconds: 0, verdict: 'OK' as const },
        { id: 2, contestId: 3, participantId: 'unk', problemIndex: 'A', creationTimeSeconds: 100, relativeTimeSeconds: 100, verdict: 'OK' as const },
        { id: 3, contestId: 3, participantId: 'o', problemIndex: 'A', creationTimeSeconds: 7800, relativeTimeSeconds: 7800, verdict: 'OK' as const },
      ],
    };

    const queue = buildRevealQueue(ds, DEFAULT_RESOLVER_CONFIG);
    expect(queue).toHaveLength(1);
    expect(queue[0].participantName).toBe('Official Team');

    const finalBoard = buildScoreboard(ds, DEFAULT_RESOLVER_CONFIG, new Set([3]));
    expect(finalBoard.rows).toHaveLength(1);
    expect(finalBoard.rows[0].participant.id).toBe('o');
    expect(finalBoard.rows[0].problems['A'].isFirstBlood).toBe(true);
  });

  it('Test B: aggregates three unsuccessful submissions into one FAILED event with 3 failed attempts and 0 penalty', () => {
    const ds = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      metadata: {
        id: 2,
        name: 'Unsolved Test',
        type: 'ICPC' as const,
        phase: 'FINISHED' as const,
        durationSeconds: 10800,
        freezeDurationSeconds: 3600,
        provider: 'sample' as const,
        capabilities: { hasSubmissions: true, hasFrozenSimulation: true, hasExactTimestamps: true },
      },
      problems: [{ index: 'A', name: 'Alpha' }],
      participants: [{ id: 'y', name: 'Team Y', handles: ['y'], participantType: 'CONTESTANT' as const, participantClassification: 'official' as const }],
      submissions: [
        { id: 10, contestId: 2, participantId: 'y', problemIndex: 'A', creationTimeSeconds: 7300, relativeTimeSeconds: 7300, verdict: 'WRONG_ANSWER' as const },
        { id: 11, contestId: 2, participantId: 'y', problemIndex: 'A', creationTimeSeconds: 7600, relativeTimeSeconds: 7600, verdict: 'RUNTIME_ERROR' as const },
        { id: 12, contestId: 2, participantId: 'y', problemIndex: 'A', creationTimeSeconds: 8000, relativeTimeSeconds: 8000, verdict: 'TIME_LIMIT_EXCEEDED' as const },
      ],
    };

    const queue = buildRevealQueue(ds, DEFAULT_RESOLVER_CONFIG);
    expect(queue).toHaveLength(1);
    expect(queue[0].outcome).toBe('FAILED');
    expect(queue[0].priorFailedAttempts).toBe(3);
    expect(queue[0].penaltyAddedMinutes).toBe(0);
    expect(queue[0].revealedSubmissionIds).toEqual([10, 11, 12]);

    const board = buildScoreboard(ds, DEFAULT_RESOLVER_CONFIG, new Set([10, 11, 12]));
    expect(board.rows[0].solvedCount).toBe(0);
    expect(board.rows[0].totalPenalty).toBe(0);
  });

  it('Test C: aggregates 4 failed attempts + 1 AC into one ACCEPTED event with +80m penalty', () => {
    const ds = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      metadata: {
        id: 1,
        name: 'Aggregated Reveal Test',
        type: 'ICPC' as const,
        phase: 'FINISHED' as const,
        durationSeconds: 10800,
        freezeDurationSeconds: 3600,
        provider: 'sample' as const,
        capabilities: { hasSubmissions: true, hasFrozenSimulation: true, hasExactTimestamps: true },
      },
      problems: [{ index: 'B', name: 'Beta' }],
      participants: [{ id: 'x', name: 'Team X', handles: ['x'], participantType: 'CONTESTANT' as const, participantClassification: 'official' as const }],
      submissions: [
        { id: 1, contestId: 1, participantId: 'x', problemIndex: 'B', creationTimeSeconds: 7300, relativeTimeSeconds: 7300, verdict: 'WRONG_ANSWER' as const },
        { id: 2, contestId: 1, participantId: 'x', problemIndex: 'B', creationTimeSeconds: 7400, relativeTimeSeconds: 7400, verdict: 'RUNTIME_ERROR' as const },
        { id: 3, contestId: 1, participantId: 'x', problemIndex: 'B', creationTimeSeconds: 7500, relativeTimeSeconds: 7500, verdict: 'TIME_LIMIT_EXCEEDED' as const },
        { id: 4, contestId: 1, participantId: 'x', problemIndex: 'B', creationTimeSeconds: 7600, relativeTimeSeconds: 7600, verdict: 'WRONG_ANSWER' as const },
        { id: 5, contestId: 1, participantId: 'x', problemIndex: 'B', creationTimeSeconds: 7800, relativeTimeSeconds: 7800, verdict: 'OK' as const },
      ],
    };

    const queue = buildRevealQueue(ds, DEFAULT_RESOLVER_CONFIG);
    expect(queue).toHaveLength(1);
    expect(queue[0].outcome).toBe('ACCEPTED');
    expect(queue[0].priorFailedAttempts).toBe(4);
    expect(queue[0].revealedSubmissionIds).toEqual([1, 2, 3, 4, 5]);
    // 7800s = 130m + 4 * 20m = 210m
    expect(queue[0].penaltyAddedMinutes).toBe(210);
  });

  it('Test E & F: respects freeze boundary and excludes unofficial blind-hour submissions', () => {
    const ds = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      metadata: {
        id: 4,
        name: 'Boundary Test',
        type: 'ICPC' as const,
        phase: 'FINISHED' as const,
        durationSeconds: 10800,
        freezeDurationSeconds: 3600,
        provider: 'sample' as const,
        capabilities: { hasSubmissions: true, hasFrozenSimulation: true, hasExactTimestamps: true },
      },
      problems: [{ index: 'A', name: 'Alpha' }],
      participants: [
        { id: 'u', name: 'Unofficial', handles: ['u'], participantType: 'VIRTUAL' as const, participantClassification: 'unofficial' as const },
        { id: 'o', name: 'Official', handles: ['o'], participantType: 'CONTESTANT' as const, participantClassification: 'official' as const },
      ],
      submissions: [
        { id: 1, contestId: 4, participantId: 'o', problemIndex: 'A', creationTimeSeconds: 7199, relativeTimeSeconds: 7199, verdict: 'WRONG_ANSWER' as const },
        { id: 2, contestId: 4, participantId: 'o', problemIndex: 'A', creationTimeSeconds: 7200, relativeTimeSeconds: 7200, verdict: 'OK' as const },
        { id: 3, contestId: 4, participantId: 'u', problemIndex: 'A', creationTimeSeconds: 7250, relativeTimeSeconds: 7250, verdict: 'WRONG_ANSWER' as const },
        { id: 4, contestId: 4, participantId: 'u', problemIndex: 'A', creationTimeSeconds: 7300, relativeTimeSeconds: 7300, verdict: 'OK' as const },
      ],
    };

    const queue = buildRevealQueue(ds, DEFAULT_RESOLVER_CONFIG);
    expect(queue).toHaveLength(1);
    expect(queue[0].submission.id).toBe(2);
    // Prior pre-freeze WA at 7199s counts as 1 failed attempt => 120 + 20 = 140m
    expect(queue[0].penaltyAddedMinutes).toBe(140);
  });

  it('Mandatory regression: creates exactly 3 events for 2 unsolved + 1 solved blind-hour team/problem pairs', () => {
    const ds = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      metadata: {
        id: 5,
        name: 'Mandatory Unsolved Regression',
        type: 'ICPC' as const,
        phase: 'FINISHED' as const,
        durationSeconds: 10800,
        freezeDurationSeconds: 3600,
        provider: 'sample' as const,
        capabilities: { hasSubmissions: true, hasFrozenSimulation: true, hasExactTimestamps: true },
      },
      problems: [
        { index: 'A', name: 'Problem A' },
        { index: 'B', name: 'Problem B' },
        { index: 'C', name: 'Problem C' },
      ],
      participants: [
        { id: 'ta', name: 'Team A', handles: ['ta'], participantType: 'CONTESTANT' as const, participantClassification: 'official' as const },
        { id: 'tb', name: 'Team B', handles: ['tb'], participantType: 'CONTESTANT' as const, participantClassification: 'official' as const },
        { id: 'tc', name: 'Team C', handles: ['tc'], participantType: 'CONTESTANT' as const, participantClassification: 'official' as const },
      ],
      submissions: [
        { id: 1, contestId: 5, participantId: 'ta', problemIndex: 'A', creationTimeSeconds: 7300, relativeTimeSeconds: 7300, verdict: 'WRONG_ANSWER' as const },
        { id: 2, contestId: 5, participantId: 'ta', problemIndex: 'A', creationTimeSeconds: 7400, relativeTimeSeconds: 7400, verdict: 'RUNTIME_ERROR' as const },
        { id: 3, contestId: 5, participantId: 'tb', problemIndex: 'B', creationTimeSeconds: 7500, relativeTimeSeconds: 7500, verdict: 'WRONG_ANSWER' as const },
        { id: 4, contestId: 5, participantId: 'tb', problemIndex: 'B', creationTimeSeconds: 7600, relativeTimeSeconds: 7600, verdict: 'TIME_LIMIT_EXCEEDED' as const },
        { id: 5, contestId: 5, participantId: 'tc', problemIndex: 'C', creationTimeSeconds: 7700, relativeTimeSeconds: 7700, verdict: 'OK' as const },
      ],
    };

    const queue = buildRevealQueue(ds, { ...DEFAULT_RESOLVER_CONFIG, revealOrder: 'chronological' });
    expect(queue).toHaveLength(3);

    expect(queue[0].participantName).toBe('Team A');
    expect(queue[0].problemIndex).toBe('A');
    expect(queue[0].outcome).toBe('FAILED');
    expect(queue[0].priorFailedAttempts).toBe(2);
    expect(queue[0].penaltyAddedMinutes).toBe(0);

    expect(queue[1].participantName).toBe('Team B');
    expect(queue[1].problemIndex).toBe('B');
    expect(queue[1].outcome).toBe('FAILED');
    expect(queue[1].priorFailedAttempts).toBe(2);
    expect(queue[1].penaltyAddedMinutes).toBe(0);

    expect(queue[2].participantName).toBe('Team C');
    expect(queue[2].problemIndex).toBe('C');
    expect(queue[2].outcome).toBe('ACCEPTED');
  });
});
