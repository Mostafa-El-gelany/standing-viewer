import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  buildRevealQueue,
  buildScoreboard,
  formatMinutes,
  formatRelativeTime,
  getShortVerdict,
  type ContestDataset,
  type ResolverConfig,
  type ResolverEvent,
} from '@resolver/shared';
import { soundEngine } from '../lib/audio';

interface ResolverViewProps {
  dataset: ContestDataset;
  config: ResolverConfig;
  onExit: () => void;
}

export const ResolverView: React.FC<ResolverViewProps> = ({ dataset, config, onExit }) => {
  const queue = useMemo(() => buildRevealQueue(dataset, config), [dataset, config]);
  const [cursor, setCursor] = useState(0); // number of revealed events
  const [isPlaying, setIsPlaying] = useState(false);
  const [delayMs, setDelayMs] = useState(1400);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showPodium, setShowPodium] = useState(false);
  const [lastEvent, setLastEvent] = useState<ResolverEvent | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const isComplete = cursor >= queue.length;

  useEffect(() => {
    soundEngine.enabled = !muted;
  }, [muted]);

  const revealedIds = useMemo(() => {
    const set = new Set<number>();
    for (let i = 0; i < cursor && i < queue.length; i++) {
      const ids = queue[i].revealedSubmissionIds;
      if (ids && ids.length > 0) {
        for (const id of ids) set.add(id);
      } else {
        set.add(queue[i].submission.id);
      }
    }
    return set;
  }, [queue, cursor]);

  const snapshot = useMemo(
    () => buildScoreboard(dataset, config, revealedIds),
    [dataset, config, revealedIds]
  );

  const stepNext = useCallback(() => {
    setCursor((prev) => {
      if (prev >= queue.length) {
        setIsPlaying(false);
        return prev;
      }
      const ev = queue[prev];
      setLastEvent(ev);
      if (ev.outcome === 'ACCEPTED') {
        soundEngine.playAccepted();
      } else {
        soundEngine.playWrong();
      }
      const next = prev + 1;
      if (next >= queue.length) {
        setIsPlaying(false);
        setTimeout(() => {
          soundEngine.playFanfare();
          setShowPodium(true);
        }, 700);
      }
      return next;
    });
  }, [queue]);

  const stepPrev = useCallback(() => {
    setIsPlaying(false);
    setShowPodium(false);
    setCursor((prev) => {
      const next = Math.max(0, prev - 1);
      setLastEvent(next > 0 ? queue[next - 1] : null);
      return next;
    });
  }, [queue]);

  const skipToNextAccepted = useCallback(() => {
    setIsPlaying(false);
    for (let i = cursor; i < queue.length; i++) {
      if (queue[i].outcome === 'ACCEPTED') {
        setCursor(i + 1);
        setLastEvent(queue[i]);
        soundEngine.playAccepted();
        if (i + 1 >= queue.length) {
          setTimeout(() => {
            soundEngine.playFanfare();
            setShowPodium(true);
          }, 700);
        }
        return;
      }
    }
    setCursor(queue.length);
  }, [cursor, queue]);

  const revealAll = useCallback(() => {
    setIsPlaying(false);
    setCursor(queue.length);
    setLastEvent(queue.length > 0 ? queue[queue.length - 1] : null);
    soundEngine.playFanfare();
    setShowPodium(true);
  }, [queue]);

  const reset = useCallback(() => {
    setIsPlaying(false);
    setShowPodium(false);
    setCursor(0);
    setLastEvent(null);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  }, []);

  useEffect(() => {
    if (!isPlaying || isComplete) return;
    const timer = window.setInterval(stepNext, delayMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, isComplete, delayMs, stepNext]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault();
        stepNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPrev();
      } else if (e.key.toLowerCase() === 'p') {
        setIsPlaying((p) => !p);
      } else if (e.key.toLowerCase() === 's') {
        skipToNextAccepted();
      } else if (e.key.toLowerCase() === 'r') {
        reset();
      } else if (e.key.toLowerCase() === 'm') {
        setMuted((m) => !m);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepNext, stepPrev, skipToNextAccepted, reset, toggleFullscreen]);

  const progressPct = queue.length > 0 ? Math.round((cursor / queue.length) * 100) : 100;
  const topThree = snapshot.rows.slice(0, 3);

  return (
    <div ref={containerRef} className="flex min-h-screen flex-col bg-[#060913] text-slate-100">
      {/* Top Broadcast Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090f1f]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onExit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Setup
            </button>
            <div>
              <h1 className="text-sm font-extrabold tracking-tight text-white sm:text-base">
                {dataset.metadata.name}
              </h1>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span className="font-mono">
                  Freeze @ {formatRelativeTime(snapshot.freezeTimestampSeconds)}
                </span>
                <span>•</span>
                <span className="font-mono text-amber-300">
                  {cursor} / {queue.length} revealed ({progressPct}%)
                </span>
              </div>
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={stepPrev}
              disabled={cursor === 0}
              title="Previous (←)"
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-200 transition hover:bg-slate-800 disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <button
              onClick={() => setIsPlaying((p) => !p)}
              disabled={isComplete}
              title="Play / Pause (P)"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:opacity-40"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              {isPlaying ? 'Pause' : 'Auto'}
            </button>

            <button
              onClick={stepNext}
              disabled={isComplete}
              title="Reveal Next (Space / →)"
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>

            <button
              onClick={skipToNextAccepted}
              disabled={isComplete}
              title="Skip to next AC (S)"
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-emerald-400 transition hover:bg-slate-800 disabled:opacity-35"
            >
              <SkipForward className="h-4 w-4" />
            </button>

            <button
              onClick={revealAll}
              disabled={isComplete}
              title="Reveal All"
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-amber-300 transition hover:bg-slate-800 disabled:opacity-35"
            >
              <FastForward className="h-4 w-4" />
            </button>

            <select
              value={delayMs}
              onChange={(e) => setDelayMs(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs font-semibold text-slate-200"
              title="Reveal speed"
            >
              <option value={2500}>0.4x</option>
              <option value={1400}>1x</option>
              <option value={750}>2x</option>
              <option value={300}>4x</option>
            </select>

            <button
              onClick={reset}
              title="Reset (R)"
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              onClick={() => setMuted((m) => !m)}
              title="Toggle Sound (M)"
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:bg-slate-800"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              onClick={toggleFullscreen}
              title="Fullscreen (F)"
              className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:bg-slate-800"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Progress bar */}
        <div className="h-1 w-full bg-slate-900">
          <motion.div
            className="h-full bg-gradient-to-r from-amber-500 via-emerald-400 to-teal-400"
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.35 }}
          />
        </div>
      </header>

      {/* Active Reveal Spotlight Banner */}
      <AnimatePresence mode="wait">
        {lastEvent && (
          <motion.div
            key={lastEvent.index}
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.25 }}
            className={`border-b px-4 py-2.5 ${
              lastEvent.outcome === 'ACCEPTED'
                ? 'border-emerald-500/40 bg-emerald-500/12'
                : 'border-rose-500/40 bg-rose-500/12'
            }`}
          >
            <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 text-sm">
              <div className="flex items-center gap-3">
                <span
                  className={`rounded-md px-2.5 py-0.5 font-mono text-xs font-extrabold ${
                    lastEvent.outcome === 'ACCEPTED'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-rose-500 text-white'
                  }`}
                >
                  {getShortVerdict(lastEvent.submission.verdict)}
                </span>
                <span className="font-bold text-white">{lastEvent.participantName}</span>
                <span className="text-slate-400">on Problem</span>
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                  {lastEvent.problemIndex}
                </span>
              </div>
              <div className="flex items-center gap-4 font-mono text-xs text-slate-300">
                <span>@ {formatRelativeTime(lastEvent.submission.relativeTimeSeconds)}</span>
                {lastEvent.outcome === 'ACCEPTED' && (
                  <span className="font-bold text-emerald-300">
                    +{lastEvent.penaltyAddedMinutes} min
                  </span>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Animated Scoreboard */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5">
        <div className="overflow-x-auto rounded-2xl border border-slate-800/90 bg-[#0a1020] shadow-2xl">
          <div className="min-w-[780px]">
            {/* Column Header */}
            <div
              className="grid items-center gap-2 border-b border-slate-800 bg-slate-950/80 px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-400"
              style={{
                gridTemplateColumns: `56px minmax(200px, 1.8fr) 64px 76px repeat(${dataset.problems.length}, minmax(60px, 1fr))`,
              }}
            >
              <div className="text-center">#</div>
              <div>Team / Participant</div>
              <div className="text-center">Solved</div>
              <div className="text-center">Penalty</div>
              {dataset.problems.map((p) => (
                <div key={p.index} className="text-center text-slate-200" title={p.name}>
                  {p.index}
                </div>
              ))}
            </div>

            {/* Rows */}
            <div className="divide-y divide-slate-800/60">
              {snapshot.rows.map((row) => {
                const isSpotlight = lastEvent?.submission.participantId === row.participant.id;
                const medalClass =
                  row.rank === 1
                    ? 'bg-amber-400/20 text-amber-300 border-amber-400/50'
                    : row.rank === 2
                      ? 'bg-slate-300/15 text-slate-200 border-slate-400/40'
                      : row.rank === 3
                        ? 'bg-orange-600/20 text-orange-300 border-orange-500/40'
                        : 'bg-slate-900/70 text-slate-300 border-slate-800';

                return (
                  <motion.div
                    layout
                    key={row.participant.id}
                    transition={{ type: 'spring', stiffness: 320, damping: 32 }}
                    className={`grid items-center gap-2 px-4 py-2.5 transition-colors ${
                      isSpotlight
                        ? lastEvent?.outcome === 'ACCEPTED'
                          ? 'bg-emerald-500/15 ring-1 ring-inset ring-emerald-400/60'
                          : 'bg-rose-500/15 ring-1 ring-inset ring-rose-400/60'
                        : 'hover:bg-slate-900/50'
                    }`}
                    style={{
                      gridTemplateColumns: `56px minmax(200px, 1.8fr) 64px 76px repeat(${dataset.problems.length}, minmax(60px, 1fr))`,
                    }}
                  >
                    {/* Rank */}
                    <div className="flex justify-center">
                      <span
                        className={`inline-flex h-8 w-9 items-center justify-center rounded-lg border font-mono text-sm font-extrabold tabular-nums ${medalClass}`}
                      >
                        {row.rank}
                      </span>
                    </div>

                    {/* Name */}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-white">
                        {row.participant.name}
                      </div>
                      {row.hasPendingFrozen && (
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                          Frozen pending
                        </div>
                      )}
                    </div>

                    {/* Solved */}
                    <div className="text-center font-mono text-base font-extrabold tabular-nums text-emerald-400">
                      {row.solvedCount}
                    </div>

                    {/* Penalty */}
                    <div className="text-center font-mono text-sm font-semibold tabular-nums text-slate-300">
                      {row.totalPenalty}
                    </div>

                    {/* Problems */}
                    {dataset.problems.map((p) => {
                      const st = row.problems[p.index];
                      if (!st) return <div key={p.index} />;

                      const isActiveCell = isSpotlight && lastEvent?.problemIndex === p.index;

                      if (st.solved) {
                        return (
                          <div
                            key={p.index}
                            className={`flex h-11 flex-col items-center justify-center rounded-lg border text-center transition ${
                              st.isFirstBlood
                                ? 'border-emerald-300/80 bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25'
                                : 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                            } ${isActiveCell ? 'scale-105 ring-2 ring-emerald-300' : ''}`}
                          >
                            <span className="font-mono text-xs font-extrabold leading-none">
                              +{st.failedAttempts > 0 ? st.failedAttempts : ''}
                            </span>
                            <span className="mt-0.5 font-mono text-[10px] leading-none opacity-90">
                              {formatMinutes(st.firstSolveTimeSeconds ?? 0)}
                            </span>
                          </div>
                        );
                      }

                      if (st.pendingFrozenCount > 0) {
                        return (
                          <div
                            key={p.index}
                            className="cell-frozen-pulse flex h-11 flex-col items-center justify-center rounded-lg border border-amber-500/60 bg-amber-500/20 text-amber-200"
                          >
                            <span className="font-mono text-xs font-extrabold leading-none">
                              ? {st.pendingFrozenCount}
                            </span>
                            {st.failedAttempts > 0 && (
                              <span className="mt-0.5 font-mono text-[10px] text-amber-300/80">
                                -{st.failedAttempts}
                              </span>
                            )}
                          </div>
                        );
                      }

                      if (st.failedAttempts > 0) {
                        return (
                          <div
                            key={p.index}
                            className={`flex h-11 items-center justify-center rounded-lg border border-rose-500/40 bg-rose-500/15 font-mono text-xs font-bold text-rose-300 ${
                              isActiveCell ? 'scale-105 ring-2 ring-rose-400' : ''
                            }`}
                          >
                            -{st.failedAttempts}
                          </div>
                        );
                      }

                      return (
                        <div
                          key={p.index}
                          className="h-11 rounded-lg border border-slate-800/60 bg-slate-950/30"
                        />
                      );
                    })}
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </main>

      {/* Final Winners' Podium Overlay */}
      <AnimatePresence>
        {showPodium && topThree.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-6 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.9, y: 24 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 12 }}
              className="w-full max-w-2xl rounded-3xl border border-amber-400/40 bg-[#0b1224] p-8 text-center shadow-2xl shadow-amber-500/10"
            >
              <Trophy className="mx-auto mb-3 h-12 w-12 text-amber-400" />
              <h2 className="text-2xl font-extrabold tracking-tight text-white">
                Final Standings Podium
              </h2>
              <p className="mt-1 text-sm text-slate-400">{dataset.metadata.name}</p>

              <div className="mt-8 grid items-end gap-4 sm:grid-cols-3">
                {/* 2nd place */}
                {topThree[1] && (
                  <div className="order-2 rounded-2xl border border-slate-400/40 bg-slate-800/50 p-4 sm:order-1">
                    <div className="font-mono text-xs font-bold text-slate-300">2ND PLACE</div>
                    <div className="mt-1 truncate text-base font-extrabold text-white">
                      {topThree[1].participant.name}
                    </div>
                    <div className="mt-2 font-mono text-sm text-emerald-400">
                      {topThree[1].solvedCount} solved • {topThree[1].totalPenalty}m
                    </div>
                  </div>
                )}

                {/* 1st place */}
                {topThree[0] && (
                  <div className="order-1 rounded-2xl border border-amber-400/70 bg-gradient-to-b from-amber-500/25 to-amber-500/5 p-6 sm:order-2 sm:pb-8">
                    <div className="font-mono text-xs font-extrabold text-amber-300">CHAMPION</div>
                    <div className="mt-1 truncate text-lg font-extrabold text-white">
                      {topThree[0].participant.name}
                    </div>
                    <div className="mt-2 font-mono text-sm font-bold text-emerald-300">
                      {topThree[0].solvedCount} solved • {topThree[0].totalPenalty}m
                    </div>
                  </div>
                )}

                {/* 3rd place */}
                {topThree[2] && (
                  <div className="order-3 rounded-2xl border border-orange-500/40 bg-orange-500/10 p-4">
                    <div className="font-mono text-xs font-bold text-orange-300">3RD PLACE</div>
                    <div className="mt-1 truncate text-base font-extrabold text-white">
                      {topThree[2].participant.name}
                    </div>
                    <div className="mt-2 font-mono text-sm text-emerald-400">
                      {topThree[2].solvedCount} solved • {topThree[2].totalPenalty}m
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-8 flex justify-center gap-3">
                <button
                  onClick={() => setShowPodium(false)}
                  className="rounded-xl bg-slate-800 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-slate-700"
                >
                  View Final Scoreboard
                </button>
                <button
                  onClick={reset}
                  className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
                >
                  Replay Ceremony
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
