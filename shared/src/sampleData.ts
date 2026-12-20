import type { ContestDataset } from './types.js';

/**
 * High-quality sample ICPC contest dataset for offline development, demos, and testing.
 * Includes a 3-hour contest with a 1-hour freeze and dramatic rank swings in the frozen period.
 */
export function createSampleContestDataset(): ContestDataset {
  const contestId = 999001;
  const durationSeconds = 10800; // 3 hours
  const freezeDurationSeconds = 3600; // 1 hour freeze (starts at 7200s / 2:00:00)

  const problems = [
    { index: 'A', name: 'Warmup Queries' },
    { index: 'B', name: 'Balanced Brackets' },
    { index: 'C', name: 'Grid Pathfinding' },
    { index: 'D', name: 'Modular Fibonacci' },
    { index: 'E', name: 'Tree Decomposition' },
    { index: 'F', name: 'Convex Hull Trick' },
  ];

  const participants = [
    { id: 't1', name: 'Byte Knights', handles: ['byte_a', 'byte_b', 'byte_c'], participantType: 'CONTESTANT' as const },
    { id: 't2', name: 'Segment Tree Ninjas', handles: ['seg_1', 'seg_2', 'seg_3'], participantType: 'CONTESTANT' as const },
    { id: 't3', name: 'AC/DC Coders', handles: ['acdc_1', 'acdc_2', 'acdc_3'], participantType: 'CONTESTANT' as const },
    { id: 't4', name: 'DP or Die', handles: ['dp_1', 'dp_2', 'dp_3'], participantType: 'CONTESTANT' as const },
    { id: 't5', name: 'Runtime Terror', handles: ['rt_1', 'rt_2', 'rt_3'], participantType: 'CONTESTANT' as const },
    { id: 't6', name: 'Off By One', handles: ['obo_1', 'obo_2', 'obo_3'], participantType: 'CONTESTANT' as const },
    { id: 't7', name: 'Graph Gurus', handles: ['gg_1', 'gg_2', 'gg_3'], participantType: 'CONTESTANT' as const },
    { id: 't8', name: 'Bitmask Bandits', handles: ['bm_1', 'bm_2', 'bm_3'], participantType: 'CONTESTANT' as const },
    { id: 't9', name: 'Complexity Zero', handles: ['cz_1', 'cz_2', 'cz_3'], participantType: 'CONTESTANT' as const },
    { id: 't10', name: 'Null Pointers', handles: ['np_1', 'np_2', 'np_3'], participantType: 'CONTESTANT' as const },
  ];

  let nextId = 1000;
  const sub = (
    participantId: string,
    problemIndex: string,
    minutes: number,
    verdict: ContestDataset['submissions'][number]['verdict']
  ) => ({
    id: nextId++,
    contestId,
    participantId,
    problemIndex,
    creationTimeSeconds: 1730000000 + minutes * 60,
    relativeTimeSeconds: minutes * 60,
    verdict,
    programmingLanguage: 'GNU C++20 (64)',
  });

  const submissions: ContestDataset['submissions'] = [
    // Pre-freeze (0 - 119 min)
    sub('t1', 'A', 8, 'OK'),
    sub('t1', 'B', 24, 'OK'),
    sub('t1', 'C', 52, 'WRONG_ANSWER'),
    sub('t1', 'C', 61, 'OK'),
    sub('t1', 'D', 98, 'OK'),

    sub('t2', 'A', 11, 'OK'),
    sub('t2', 'B', 29, 'OK'),
    sub('t2', 'C', 68, 'OK'),
    sub('t2', 'D', 105, 'TIME_LIMIT_EXCEEDED'),

    sub('t3', 'A', 9, 'OK'),
    sub('t3', 'B', 35, 'WRONG_ANSWER'),
    sub('t3', 'B', 42, 'OK'),
    sub('t3', 'C', 74, 'OK'),

    sub('t4', 'A', 14, 'OK'),
    sub('t4', 'B', 38, 'OK'),
    sub('t4', 'D', 82, 'OK'),

    sub('t5', 'A', 12, 'OK'),
    sub('t5', 'B', 45, 'OK'),
    sub('t5', 'C', 88, 'WRONG_ANSWER'),
    sub('t5', 'C', 95, 'OK'),

    sub('t6', 'A', 16, 'OK'),
    sub('t6', 'B', 50, 'OK'),

    sub('t7', 'A', 19, 'OK'),
    sub('t7', 'B', 57, 'WRONG_ANSWER'),
    sub('t7', 'B', 64, 'OK'),

    sub('t8', 'A', 21, 'OK'),
    sub('t8', 'B', 71, 'OK'),

    sub('t9', 'A', 25, 'WRONG_ANSWER'),
    sub('t9', 'A', 30, 'OK'),

    sub('t10', 'A', 33, 'OK'),

    // Frozen period (120 - 180 min) - dramatic swings!
    sub('t10', 'B', 132, 'OK'),
    sub('t9', 'B', 128, 'OK'),
    sub('t9', 'C', 155, 'WRONG_ANSWER'),
    sub('t9', 'C', 164, 'OK'),

    sub('t8', 'C', 135, 'WRONG_ANSWER'),
    sub('t8', 'C', 148, 'OK'),
    sub('t8', 'D', 172, 'TIME_LIMIT_EXCEEDED'),

    sub('t7', 'C', 130, 'OK'),
    sub('t7', 'D', 161, 'OK'),

    sub('t6', 'C', 126, 'OK'),
    sub('t6', 'D', 149, 'WRONG_ANSWER'),
    sub('t6', 'D', 158, 'OK'),
    sub('t6', 'E', 177, 'OK'), // huge upset!

    sub('t5', 'D', 138, 'OK'),
    sub('t5', 'E', 169, 'WRONG_ANSWER'),
    sub('t5', 'E', 175, 'OK'),

    sub('t4', 'C', 125, 'OK'),
    sub('t4', 'E', 152, 'OK'),
    sub('t4', 'F', 178, 'OK'), // champion contender!

    sub('t3', 'D', 131, 'OK'),
    sub('t3', 'E', 163, 'OK'),

    sub('t2', 'D', 124, 'OK'),
    sub('t2', 'E', 145, 'OK'),
    sub('t2', 'F', 174, 'WRONG_ANSWER'),

    sub('t1', 'E', 140, 'TIME_LIMIT_EXCEEDED'),
    sub('t1', 'E', 159, 'OK'),
    sub('t1', 'F', 176, 'WRONG_ANSWER'),
  ];

  return {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    metadata: {
      id: contestId,
      name: 'ICPC Regional Finals — Sample Showcase',
      type: 'ICPC',
      phase: 'FINISHED',
      durationSeconds,
      freezeDurationSeconds,
      startTimeSeconds: 1730000000,
      provider: 'sample',
      capabilities: {
        hasSubmissions: true,
        hasFrozenSimulation: true,
        hasExactTimestamps: true,
        notes: 'Built-in sample ICPC contest with dramatic post-freeze reveals.',
      },
    },
    problems,
    participants,
    submissions,
  };
}
