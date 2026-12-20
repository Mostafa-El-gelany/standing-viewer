import * as cheerio from 'cheerio';
import type {
  ContestDataset,
  ContestProblem,
  Participant,
  ParticipantClassification,
  ParticipantType,
  Submission,
} from '@resolver/shared';

interface ParsedProblemColumn extends ContestProblem {
  colIndex: number;
  problemId?: string;
}

/**
 * Explicitly classifies a row as official, unofficial, or unknown using
 * Codeforces standings row metadata, rank marker (*), CSS classes, and
 * contestant cell superscripts/titles.
 * Never uses a displayed time of 0 as the sole criterion.
 */
function detectParticipantType(
  rowClass: string,
  rankText: string,
  contestantHtml: string,
  contestantTitle: string
): { participantType: ParticipantType; classification: ParticipantClassification } {
  const combined = `${rowClass} ${contestantTitle} ${contestantHtml}`.toLowerCase();

  if (combined.includes('virtual') || rowClass.toLowerCase().includes('virtual')) {
    return { participantType: 'VIRTUAL', classification: 'unofficial' };
  }
  if (combined.includes('practice')) {
    return { participantType: 'PRACTICE', classification: 'unofficial' };
  }
  if (combined.includes('manager')) {
    return { participantType: 'MANAGER', classification: 'unofficial' };
  }
  if (
    rankText === '*' ||
    combined.includes('out of competition') ||
    combined.includes('out-of-competition') ||
    combined.includes('unofficial') ||
    contestantHtml.includes('<sup>*</sup>')
  ) {
    return { participantType: 'OUT_OF_COMPETITION', classification: 'unofficial' };
  }

  // Only explicitly verified numeric rank rows are classified as official.
  if (/^\d+$/.test(rankText)) {
    return { participantType: 'CONTESTANT', classification: 'official' };
  }

  return { participantType: 'OUT_OF_COMPETITION', classification: 'unknown' };
}

/**
 * Extracts a problem index from a Codeforces problem URL path, e.g.:
 * - /group/{groupCode}/contest/{contestId}/problem/{problemIndex}
 * - /contest/{contestId}/problem/{problemIndex}
 * - /gym/{contestId}/problem/{problemIndex}
 */
function extractProblemIndexFromHref(href?: string): string | null {
  if (!href) return null;
  const match = href.match(/\/(?:group\/[^/]+\/)?(?:contest|gym)\/\d+\/problem\/([^/?#]+)/i);
  if (!match) return null;
  return decodeURIComponent(match[1]).trim();
}

/**
 * Parses a saved Codeforces contest standings HTML page using cheerio.
 * Supports both regular contests (A, B, C) and group contests with custom
 * problem labels (e.g. A_Blue, B_Silver, C_Green).
 *
 * Designed as a clean, non-bypassing fallback for private/group contests
 * where the official API restricts contest.standings to group managers.
 */
export function parseStandingsHtml(
  html: string,
  options?: {
    contestId?: number;
    contestName?: string;
    groupCode?: string;
    durationSeconds?: number;
    freezeDurationSeconds?: number;
  }
): ContestDataset {
  const $ = cheerio.load(html);

  const table = $('table.standings').first();
  if (table.length === 0) {
    throw new Error(
      'Could not find a Codeforces standings table (table.standings) in the provided HTML.'
    );
  }

  // Extract contest name from page header if not supplied
  const detectedName =
    options?.contestName?.trim() ||
    $('.contest-name').first().text().trim() ||
    $('title')
      .first()
      .text()
      .replace(/\s*-\s*Codeforces.*$/i, '')
      .trim() ||
    'Imported Codeforces Contest';

  // Parse problem headers from links inside header <th> elements
  const problemColumns: ParsedProblemColumn[] = [];
  const headerCells = table.find('tr').first().find('th');

  headerCells.each((idx, el) => {
    const th = $(el);
    const link = th.find('a[href*="/problem/"]').first();
    const visibleText = th.text().trim();

    if (link.length > 0) {
      const href = link.attr('href');
      const indexFromUrl = extractProblemIndexFromHref(href);
      const linkText = link.text().trim();
      const linkTitle = link.attr('title')?.trim();

      const problemIndex = indexFromUrl || linkText || visibleText;
      if (!problemIndex) return;

      // Preserve the full problem label/name separately (e.g. "A_Blue" or title)
      const fullName = linkTitle || linkText || visibleText || `Problem ${problemIndex}`;

      problemColumns.push({
        index: problemIndex,
        name: fullName,
        colIndex: idx,
      });
      return;
    }

    // Fallback for plain text standard problem headers (A, B, C, A1, etc.)
    if (/^[A-Z]\d*$/.test(visibleText)) {
      problemColumns.push({
        index: visibleText,
        name: th.attr('title')?.trim() || `Problem ${visibleText}`,
        colIndex: idx,
      });
    }
  });

  if (problemColumns.length === 0) {
    throw new Error(
      'Could not detect any problem columns in table.standings. Expected header <th> elements containing links with "/problem/{index}" URLs or standard labels (A, B, C, ...).'
    );
  }

  const problems: ContestProblem[] = problemColumns.map(({ index, name, points, tags }) => ({
    index,
    name,
    ...(points !== undefined ? { points } : {}),
    ...(tags !== undefined ? { tags } : {}),
  }));

  // Prefer explicit tr[participantId] rows as used by Codeforces standings tables
  let teamRows = table.find('tr[participantId]');
  const hasExplicitParticipantId = teamRows.length > 0;
  if (!hasExplicitParticipantId) {
    teamRows = table.find('tr').slice(1);
  }

  const participants: Participant[] = [];
  const submissions: Submission[] = [];
  const contestId = options?.contestId ?? 0;
  let syntheticSubId = 1;

  // Track problemId -> problemIndex mapping for validation across rows
  const problemIdToIndex = new Map<string, string>();

  teamRows.each((_, rowEl) => {
    const row = $(rowEl);
    if (row.hasClass('standingsStatisticsRow')) return;

    const cells = row.find('td');
    if (cells.length === 0) return;

    const rankText = cells.eq(0).text().trim();
    const rank = Number.parseInt(rankText, 10);

    const whoCell = row.find('.contestant-cell').first();
    const identityCell = whoCell.length > 0 ? whoCell : cells.eq(1);
    const teamName =
      identityCell.find('a').first().text().trim() ||
      identityCell.text().trim().replace(/\s+/g, ' ');
    if (!teamName) return;

    const handles: string[] = [];
    identityCell.find('a.rated-user').each((__, a) => {
      const h = $(a).text().trim();
      if (h) handles.push(h);
    });
    if (handles.length === 0) handles.push(teamName);

    const solvedText = cells.eq(2).text().trim();
    const penaltyText = cells.eq(3).text().trim();
    const solvedCount = Number.parseInt(solvedText, 10) || 0;
    const penalty = Number.parseInt(penaltyText, 10) || 0;

    const rawParticipantId = (row.attr('participantid') ?? row.attr('participantId'))?.trim();
    const participantId = rawParticipantId
      ? `cf:${rawParticipantId}`
      : `html:${participants.length + 1}:${teamName.toLowerCase().replace(/\s+/g, '_')}`;

    const { participantType, classification } = detectParticipantType(
      row.attr('class') ?? '',
      rankText,
      identityCell.html() ?? '',
      `${identityCell.attr('title') ?? ''} ${identityCell.find('sup').attr('title') ?? ''}`
    );

    participants.push({
      id: participantId,
      name: teamName,
      handles,
      participantType,
      participantClassification: classification,
      rank: Number.isFinite(rank) ? rank : undefined,
      solvedCount,
      penalty,
    });

    // Prefer explicit td[problemId] cells when present and validate count against headers
    const problemCells = row.find('td[problemId]');
    const useExplicitProblemCells = problemCells.length > 0;

    if (useExplicitProblemCells && problemCells.length !== problemColumns.length) {
      throw new Error(
        `Problem cell count mismatch for "${teamName}": found ${problemCells.length} td[problemId] cells, expected ${problemColumns.length} to match problem headers.`
      );
    }

    problemColumns.forEach((problem, pIdx) => {
      const cell = useExplicitProblemCells ? problemCells.eq(pIdx) : cells.eq(problem.colIndex);
      if (cell.length === 0) return;

      if (useExplicitProblemCells) {
        const pid = (cell.attr('problemid') ?? cell.attr('problemId'))?.trim();
        if (pid) {
          const existing = problemIdToIndex.get(pid);
          if (existing && existing !== problem.index) {
            throw new Error(
              `Inconsistent problemId mapping detected: problemId="${pid}" mapped to both "${existing}" and "${problem.index}".`
            );
          }
          problemIdToIndex.set(pid, problem.index);
        }
      }

      const cellText = cell.text().trim().replace(/\s+/g, ' ');
      if (!cellText) return;

      const acceptedSpan = cell.find('.cell-accepted').first().text().trim();
      const timeSpan = cell.find('.cell-time').first().text().trim();
      const rejectedSpan = cell.find('.cell-rejected').first().text().trim();

      if (acceptedSpan) {
        const wrongMatch = acceptedSpan.match(/\+(\d+)/);
        const wrongCount = wrongMatch ? Number.parseInt(wrongMatch[1], 10) : 0;

        let relativeSeconds = 0;
        const timeMatch = timeSpan.match(/(\d+):(\d+)/);
        if (timeMatch) {
          relativeSeconds =
            Number.parseInt(timeMatch[1], 10) * 3600 +
            Number.parseInt(timeMatch[2], 10) * 60;
        }

        // Note: Standings HTML does not contain exact timestamps of failed attempts.
        // We synthesize prior WA events immediately before the solve time solely
        // to preserve exact ICPC penalty calculation.
        for (let w = 0; w < wrongCount; w++) {
          submissions.push({
            id: syntheticSubId++,
            contestId,
            participantId,
            problemIndex: problem.index,
            creationTimeSeconds: Math.max(0, relativeSeconds - (wrongCount - w) * 60),
            relativeTimeSeconds: Math.max(0, relativeSeconds - (wrongCount - w) * 60),
            verdict: 'WRONG_ANSWER',
          });
        }

        submissions.push({
          id: syntheticSubId++,
          contestId,
          participantId,
          problemIndex: problem.index,
          creationTimeSeconds: relativeSeconds,
          relativeTimeSeconds: relativeSeconds,
          verdict: 'OK',
        });
      } else if (rejectedSpan) {
        const failMatch = rejectedSpan.match(/-(\d+)/);
        const failCount = failMatch ? Number.parseInt(failMatch[1], 10) : 0;
        for (let w = 0; w < failCount; w++) {
          submissions.push({
            id: syntheticSubId++,
            contestId,
            participantId,
            problemIndex: problem.index,
            creationTimeSeconds: (w + 1) * 600,
            relativeTimeSeconds: (w + 1) * 600,
            verdict: 'WRONG_ANSWER',
          });
        }
      }
    });
  });

  if (participants.length === 0) {
    throw new Error('Standings table was found, but no participant rows could be parsed.');
  }

  return {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    metadata: {
      id: contestId,
      name: detectedName,
      type: 'ICPC',
      phase: 'FINISHED',
      durationSeconds: options?.durationSeconds ?? 10800,
      freezeDurationSeconds: options?.freezeDurationSeconds ?? 3600,
      groupCode: options?.groupCode,
      isGroupContest: Boolean(options?.groupCode),
      provider: 'codeforces-html',
      capabilities: {
        hasSubmissions: true,
        hasFrozenSimulation: true,
        hasExactTimestamps: false,
        notes:
          'Imported from standings HTML. Accepted solve times are exact (to the minute); failed attempt timestamps are reconstructed before each solve. Full chronological reveal requires individual submission history.',
      },
    },
    problems,
    participants,
    submissions: submissions.sort(
      (a, b) => a.relativeTimeSeconds - b.relativeTimeSeconds || a.id - b.id
    ),
  };
}
