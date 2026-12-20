import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Download,
  FileJson,
  Globe,
  KeyRound,
  Loader2,
  Play,
  Sparkles,
  Trophy,
  Upload,
} from 'lucide-react';
import {
  formatRelativeTime,
  type ApiCredentialsStatus,
  type ApiTestResult,
  type ContestDataset,
  type RevealOrder,
  type ResolverConfig,
} from '@resolver/shared';
import { api } from '../lib/api';

interface SetupViewProps {
  dataset: ContestDataset | null;
  config: ResolverConfig;
  onDatasetLoaded: (dataset: ContestDataset) => void;
  onConfigChange: (next: ResolverConfig) => void;
  onStartResolver: () => void;
}

type SourceTab = 'api' | 'html' | 'json';

export const SetupView: React.FC<SetupViewProps> = ({
  dataset,
  config,
  onDatasetLoaded,
  onConfigChange,
  onStartResolver,
}) => {
  const [tab, setTab] = useState<SourceTab>('api');
  const [contestInput, setContestInput] = useState('');
  const [groupCode, setGroupCode] = useState('');
  const [showUnofficial, setShowUnofficial] = useState(false);

  const [credsStatus, setCredsStatus] = useState<ApiCredentialsStatus | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [testResult, setTestResult] = useState<ApiTestResult | null>(null);

  const [htmlInput, setHtmlInput] = useState('');
  const [htmlContestId, setHtmlContestId] = useState('658614');
  const [htmlContestName, setHtmlContestName] = useState('');
  const [htmlDurationMin, setHtmlDurationMin] = useState('180');
  const [htmlFreezeMin, setHtmlFreezeMin] = useState('60');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.getCredentialsStatus().then(setCredsStatus).catch(() => {});
  }, []);

  const handleSaveCredentials = async () => {
    setError(null);
    setNotice(null);
    try {
      const status = await api.saveCredentials(apiKey, apiSecret);
      setCredsStatus(status);
      setApiSecret('');
      setNotice('API credentials saved in backend memory (secret is never sent back to browser).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save credentials.');
    }
  };

  const handleClearCredentials = async () => {
    const status = await api.clearCredentials();
    setCredsStatus(status);
    setApiKey('');
    setApiSecret('');
    setTestResult(null);
  };

  const handleTestConnection = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.testConnection();
      setTestResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleFetchContest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const ds = await api.fetchContest({
        input: contestInput,
        groupCode: groupCode.trim() || undefined,
        showUnofficial,
      });
      onDatasetLoaded(ds);
      onConfigChange({
        ...config,
        freezeDurationSeconds: ds.metadata.freezeDurationSeconds,
        includeUnofficial: showUnofficial,
      });
      setNotice(`Loaded "${ds.metadata.name}" with ${ds.participants.length} participants and ${ds.submissions.length} submissions.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch contest.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSample = async () => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const ds = await api.fetchSampleContest();
      onDatasetLoaded(ds);
      onConfigChange({
        ...config,
        freezeDurationSeconds: ds.metadata.freezeDurationSeconds,
      });
      setNotice('Loaded built-in sample ICPC contest.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample contest.');
    } finally {
      setLoading(false);
    }
  };

  const handleParseHtml = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const ds = await api.parseStandingsHtml({
        html: htmlInput,
        contestId: Number.parseInt(htmlContestId, 10) || 0,
        contestName: htmlContestName.trim() || undefined,
        groupCode: groupCode.trim() || undefined,
        durationSeconds: (Number.parseInt(htmlDurationMin, 10) || 180) * 60,
        freezeDurationSeconds: (Number.parseInt(htmlFreezeMin, 10) || 60) * 60,
      });
      onDatasetLoaded(ds);
      onConfigChange({
        ...config,
        freezeDurationSeconds: ds.metadata.freezeDurationSeconds,
      });
      setNotice(`Parsed HTML standings for "${ds.metadata.name}" (${ds.participants.length} teams).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse HTML.');
    } finally {
      setLoading(false);
    }
  };

  const handleJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ContestDataset;
        if (!parsed.metadata || !Array.isArray(parsed.participants) || !Array.isArray(parsed.submissions)) {
          throw new Error('Invalid contest JSON format.');
        }
        onDatasetLoaded(parsed);
        onConfigChange({
          ...config,
          freezeDurationSeconds: parsed.metadata.freezeDurationSeconds ?? 3600,
        });
        setError(null);
        setNotice(`Imported offline contest "${parsed.metadata.name}".`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not read JSON file.');
      }
    };
    reader.readAsText(file);
  };

  const handleExportJson = () => {
    if (!dataset) return;
    const blob = new Blob([JSON.stringify(dataset, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cf-contest-${dataset.metadata.id || 'export'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100">
      {/* Header */}
      <header className="border-b border-slate-800/80 bg-[#090e1c]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-slate-950 shadow-lg shadow-amber-500/20">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-white">
                ICPC Contest Resolver
              </h1>
              <p className="text-xs text-slate-400">
                Codeforces scoreboard freeze simulator &amp; live reveal ceremony
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleLoadSample}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Load Sample Contest
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-6 py-8 lg:grid-cols-12">
        {/* Left column: Data acquisition */}
        <div className="space-y-6 lg:col-span-7">
          {/* Source selector tabs */}
          <div className="rounded-2xl border border-slate-800 bg-[#0c1324] p-5 shadow-xl">
            <div className="mb-4 flex gap-1 rounded-xl bg-slate-950/70 p-1">
              {[
                { id: 'api' as const, label: 'Official API', icon: Globe },
                { id: 'html' as const, label: 'HTML Standings (Group)', icon: Code2 },
                { id: 'json' as const, label: 'Offline JSON', icon: FileJson },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    tab === id
                      ? 'bg-slate-800 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {tab === 'api' && (
              <form onSubmit={handleFetchContest} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Codeforces Contest URL or ID
                  </label>
                  <input
                    type="text"
                    value={contestInput}
                    onChange={(e) => setContestInput(e.target.value)}
                    placeholder="e.g. 2040 or https://codeforces.com/group/v7LyiucCMh/contest/658614"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                    required
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                      Group Code <span className="text-slate-500">(optional)</span>
                    </label>
                    <input
                      type="text"
                      value={groupCode}
                      onChange={(e) => setGroupCode(e.target.value)}
                      placeholder="e.g. v7LyiucCMh"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <label className="flex items-center gap-2.5 pt-6 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={showUnofficial}
                      onChange={(e) => setShowUnofficial(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-700 bg-slate-950 accent-amber-500"
                    />
                    Include unofficial / out-of-competition
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-50"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  Fetch Contest Data
                </button>
              </form>
            )}

            {tab === 'html' && (
              <form onSubmit={handleParseHtml} className="space-y-4">
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <strong>Group contest fallback:</strong> Codeforces API restricts{' '}
                  <code className="rounded bg-black/30 px-1">contest.standings</code> to group
                  managers. Open the standings page in your browser, copy its HTML (or just{' '}
                  <code className="rounded bg-black/30 px-1">&lt;table class="standings"&gt;</code>),
                  and paste it below.
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-300">Contest ID</label>
                    <input
                      type="text"
                      value={htmlContestId}
                      onChange={(e) => setHtmlContestId(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-300">Contest Name (optional)</label>
                    <input
                      type="text"
                      value={htmlContestName}
                      onChange={(e) => setHtmlContestName(e.target.value)}
                      placeholder="Auto-detected from HTML"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-300">Duration (minutes)</label>
                    <input
                      type="number"
                      min={1}
                      value={htmlDurationMin}
                      onChange={(e) => setHtmlDurationMin(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-300">Freeze Duration (minutes)</label>
                    <input
                      type="number"
                      min={0}
                      value={htmlFreezeMin}
                      onChange={(e) => setHtmlFreezeMin(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>
                <textarea
                  rows={5}
                  value={htmlInput}
                  onChange={(e) => setHtmlInput(e.target.value)}
                  placeholder="Paste Codeforces standings page HTML here..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  required
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-400 disabled:opacity-50"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Code2 className="h-4 w-4" />}
                  Parse Standings HTML
                </button>
              </form>
            )}

            {tab === 'json' && (
              <div className="space-y-4">
                <p className="text-xs text-slate-400">
                  Import a previously exported contest dataset JSON file for 100% offline replay.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleJsonUpload}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-700 bg-slate-950/60 px-6 py-10 text-sm font-medium text-slate-300 transition hover:border-amber-400/60 hover:text-white"
                >
                  <Upload className="h-6 w-6 text-amber-400" />
                  Click to choose a JSON file
                </button>
              </div>
            )}

            {error && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{notice}</span>
              </div>
            )}
          </div>

          {/* API Credentials Card */}
          <div className="rounded-2xl border border-slate-800 bg-[#0c1324] p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-amber-400" />
                <h2 className="text-sm font-bold text-white">Codeforces API Credentials</h2>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  credsStatus?.configured
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {credsStatus?.configured ? `Configured (${credsStatus.source})` : 'Public mode'}
              </span>
            </div>
            <p className="mb-4 text-xs text-slate-400">
              Secrets are held only on the local backend and never returned to the browser or stored in
              localStorage.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={credsStatus?.maskedKey ?? 'API Key'}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
              <input
                type="password"
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                placeholder="API Secret"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={handleSaveCredentials}
                className="rounded-lg bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-700"
              >
                Save Credentials
              </button>
              <button
                onClick={handleTestConnection}
                disabled={loading}
                className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
              >
                Test Connection
              </button>
              {credsStatus?.configured && (
                <button
                  onClick={handleClearCredentials}
                  className="rounded-lg px-3.5 py-2 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/10"
                >
                  Clear
                </button>
              )}
            </div>
            {testResult && (
              <div
                className={`mt-3 rounded-lg px-3 py-2 text-xs ${
                  testResult.ok
                    ? 'bg-emerald-500/10 text-emerald-300'
                    : 'bg-rose-500/10 text-rose-300'
                }`}
              >
                {testResult.message} ({testResult.latencyMs}ms)
              </div>
            )}
          </div>
        </div>

        {/* Right column: Contest Preview & Resolver Launch */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-2xl border border-slate-800 bg-[#0c1324] p-5 shadow-xl">
            <h2 className="mb-4 text-sm font-bold text-white">Contest Preview</h2>

            {!dataset ? (
              <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/40 px-5 py-12 text-center">
                <Trophy className="mx-auto mb-3 h-8 w-8 text-slate-600" />
                <p className="text-sm font-medium text-slate-400">No contest loaded yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Fetch a contest, import HTML/JSON, or load the sample contest to begin.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      {dataset.metadata.type}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                      {dataset.metadata.provider}
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-extrabold text-white">
                    {dataset.metadata.name}
                  </h3>
                  <p className="text-xs text-slate-400">ID: {dataset.metadata.id}</p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg bg-slate-950/70 p-2.5">
                    <span className="text-slate-500">Participants</span>
                    <div className="mt-0.5 font-mono text-sm font-bold text-white">
                      {dataset.participants.length}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2.5">
                    <span className="text-slate-500">Problems</span>
                    <div className="mt-0.5 font-mono text-sm font-bold text-white">
                      {dataset.problems.length}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2.5">
                    <span className="text-slate-500">Duration</span>
                    <div className="mt-0.5 font-mono text-sm font-bold text-white">
                      {formatRelativeTime(dataset.metadata.durationSeconds)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2.5">
                    <span className="text-slate-500">Submissions</span>
                    <div className="mt-0.5 font-mono text-sm font-bold text-white">
                      {dataset.submissions.length}
                    </div>
                  </div>
                </div>

                {/* Resolver Configuration */}
                <div className="space-y-3 border-t border-slate-800 pt-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                        Freeze Duration (min)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={Math.floor(dataset.metadata.durationSeconds / 60)}
                        value={Math.floor(config.freezeDurationSeconds / 60)}
                        onChange={(e) =>
                          onConfigChange({
                            ...config,
                            freezeDurationSeconds: Math.max(0, Number(e.target.value) || 0) * 60,
                          })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                        Reveal Order
                      </label>
                      <select
                        value={config.revealOrder}
                        onChange={(e) =>
                          onConfigChange({
                            ...config,
                            revealOrder: e.target.value as RevealOrder,
                          })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="icpc">ICPC (Bottom-Up)</option>
                        <option value="chronological">Chronological</option>
                        <option value="reverse-chronological">Reverse Chronological</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    onClick={onStartResolver}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Launch Resolver
                  </button>
                  <button
                    onClick={handleExportJson}
                    title="Export contest JSON for offline replay"
                    className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-3 text-slate-300 transition hover:bg-slate-800 hover:text-white"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
