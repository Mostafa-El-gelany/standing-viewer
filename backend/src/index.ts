import express from 'express';
import cors from 'cors';
import {
  createSampleContestDataset,
  parseContestInput,
  type ApiErrorPayload,
} from '@resolver/shared';
import {
  SERVER_CONFIG,
  clearRuntimeCredentials,
  getCredentialsStatus,
  setRuntimeCredentials,
} from './config.js';
import { CodeforcesApiError, codeforcesClient } from './codeforcesClient.js';
import { parseStandingsHtml } from './htmlStandingsParser.js';

const app = express();

app.use(
  cors({
    origin: SERVER_CONFIG.corsOrigin,
    credentials: false,
  })
);
app.use(express.json({ limit: '15mb' }));

function sendError(res: express.Response, status: number, payload: ApiErrorPayload): void {
  res.status(status).json(payload);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'codeforces-icpc-resolver-backend' });
});

app.get('/api/credentials/status', (_req, res) => {
  res.json(getCredentialsStatus());
});

app.post('/api/credentials', (req, res) => {
  const { apiKey, apiSecret } = req.body ?? {};
  if (typeof apiKey !== 'string' || typeof apiSecret !== 'string') {
    sendError(res, 400, {
      error: 'apiKey and apiSecret must be strings.',
      code: 'INVALID_INPUT',
    });
    return;
  }
  setRuntimeCredentials(apiKey, apiSecret);
  res.json(getCredentialsStatus());
});

app.delete('/api/credentials', (_req, res) => {
  clearRuntimeCredentials();
  res.json(getCredentialsStatus());
});

app.post('/api/test-connection', async (_req, res) => {
  const result = await codeforcesClient.testConnection();
  res.status(result.ok ? 200 : 502).json(result);
});

app.get('/api/contest/sample', (_req, res) => {
  res.json(createSampleContestDataset());
});

app.post('/api/contest/fetch', async (req, res) => {
  const { input, groupCode, showUnofficial } = req.body ?? {};
  if (typeof input !== 'string' || !input.trim()) {
    sendError(res, 400, {
      error: 'Please enter a valid Codeforces contest URL or contest ID.',
      code: 'INVALID_INPUT',
    });
    return;
  }

  const parsed = parseContestInput(input, typeof groupCode === 'string' ? groupCode : undefined);
  if (!parsed) {
    sendError(res, 400, {
      error: `Could not parse contest input: "${input}".`,
      code: 'INVALID_INPUT',
      suggestion:
        'Use a numeric ID (e.g. 2040) or a URL like https://codeforces.com/contest/2040 or https://codeforces.com/group/CODE/contest/658614.',
    });
    return;
  }

  try {
    const dataset = await codeforcesClient.fetchContestDataset(parsed.contestId, {
      groupCode: parsed.groupCode,
      showUnofficial: Boolean(showUnofficial),
    });
    res.json(dataset);
  } catch (err) {
    if (err instanceof CodeforcesApiError) {
      const status =
        err.code === 'RATE_LIMITED'
          ? 429
          : err.code === 'CONTEST_NOT_FOUND' || err.code === 'GROUP_CONTEST_RESTRICTED'
            ? 404
            : 502;
      sendError(res, status, {
        error: err.message,
        code: err.code,
        suggestion: err.suggestion,
      });
      return;
    }
    sendError(res, 500, {
      error: err instanceof Error ? err.message : 'Unexpected server error.',
      code: 'INTERNAL_ERROR',
    });
  }
});

app.post('/api/contest/parse-html', (req, res) => {
  const { html, contestId, contestName, groupCode, durationSeconds, freezeDurationSeconds } =
    req.body ?? {};

  if (typeof html !== 'string' || !html.trim()) {
    sendError(res, 400, {
      error: 'Please paste the standings HTML content.',
      code: 'INVALID_INPUT',
    });
    return;
  }

  try {
    const dataset = parseStandingsHtml(html, {
      contestId: typeof contestId === 'number' ? contestId : Number.parseInt(String(contestId), 10) || 0,
      contestName: typeof contestName === 'string' ? contestName : undefined,
      groupCode: typeof groupCode === 'string' ? groupCode : undefined,
      durationSeconds:
        typeof durationSeconds === 'number' && durationSeconds > 0 ? durationSeconds : undefined,
      freezeDurationSeconds:
        typeof freezeDurationSeconds === 'number' && freezeDurationSeconds >= 0
          ? freezeDurationSeconds
          : undefined,
    });
    res.json(dataset);
  } catch (err) {
    sendError(res, 400, {
      error: err instanceof Error ? err.message : 'Failed to parse standings HTML.',
      code: 'PARSE_ERROR',
      suggestion:
        'Open the contest standings page in your browser, save/copy the full page HTML (or the standings table HTML), and paste it here.',
    });
  }
});

app.listen(SERVER_CONFIG.port, () => {
  console.log(
    `[resolver-backend] Listening on http://localhost:${SERVER_CONFIG.port} (credentials: ${
      getCredentialsStatus().configured ? 'configured' : 'none'
    })`
  );
});
