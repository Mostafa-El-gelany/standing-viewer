import type {
  ApiCredentialsStatus,
  ApiErrorPayload,
  ApiTestResult,
  ContestDataset,
} from '@resolver/shared';

async function handleResponse<T>(res: Response): Promise<T> {
  const data = await res.json();
  if (!res.ok) {
    const err = data as ApiErrorPayload;
    const message = err.suggestion ? `${err.error} — ${err.suggestion}` : err.error || `Request failed (${res.status})`;
    const error = new Error(message) as Error & { code?: string; suggestion?: string };
    error.code = err.code;
    error.suggestion = err.suggestion;
    throw error;
  }
  return data as T;
}

export const api = {
  async getCredentialsStatus(): Promise<ApiCredentialsStatus> {
    const res = await fetch('/api/credentials/status');
    return handleResponse<ApiCredentialsStatus>(res);
  },

  async saveCredentials(apiKey: string, apiSecret: string): Promise<ApiCredentialsStatus> {
    const res = await fetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey, apiSecret }),
    });
    return handleResponse<ApiCredentialsStatus>(res);
  },

  async clearCredentials(): Promise<ApiCredentialsStatus> {
    const res = await fetch('/api/credentials', { method: 'DELETE' });
    return handleResponse<ApiCredentialsStatus>(res);
  },

  async testConnection(): Promise<ApiTestResult> {
    const res = await fetch('/api/test-connection', { method: 'POST' });
    return res.json();
  },

  async fetchSampleContest(): Promise<ContestDataset> {
    const res = await fetch('/api/contest/sample');
    return handleResponse<ContestDataset>(res);
  },

  async fetchContest(payload: {
    input: string;
    groupCode?: string;
    showUnofficial?: boolean;
  }): Promise<ContestDataset> {
    const res = await fetch('/api/contest/fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return handleResponse<ContestDataset>(res);
  },

  async parseStandingsHtml(payload: {
    html: string;
    contestId?: number;
    contestName?: string;
    groupCode?: string;
    durationSeconds?: number;
    freezeDurationSeconds?: number;
  }): Promise<ContestDataset> {
    const res = await fetch('/api/contest/parse-html', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return handleResponse<ContestDataset>(res);
  },
};
