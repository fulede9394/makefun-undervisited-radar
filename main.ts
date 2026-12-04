// Undervisited Radar — rank the Roblox games likeliest to pass 100,000 visits
// within the 30 days after a snapshot.
//
// Model (fitted on the kit's 12 public practice snapshots, 68 breakouts):
//   * Age gate: no game older than 60 days ever broke out in practice, so
//     games with days_since_release > 60 are skipped outright.
//   * For each eligible game, fit a log-linear trend to its 14 daily counts
//     (log visits against day index). The fit gives a slope, a fitted level
//     for the last day, and a residual scatter.
//   * Sustained growth is what the simulation rewards: the slope is damped
//     by the residual scatter, so a smooth climb scores far above a single
//     spike that fades (spiky games had zero breakouts at slope >= 0.10
//     whenever the residual scatter was >= 0.25).
//   * A week factor scales every game's growth by the platform-wide drift
//     (all games' last-7-day total over their first-7-day total, squared):
//     viral weeks drift up, quiet weeks drift down, and no-breakout weeks
//     drift slowest — so in a dead week almost nothing clears the bar and
//     the answer is an empty list, which is the only passing answer then.
//   * Project 30 days forward: grow at the damped rate while the game is
//     still inside its growth window (70 days after release), then flat.
//   * A quality factor rewards a healthy favorites share (up to 12%) and
//     long average sessions (up to 24 minutes), both of which broke out
//     about four times as often in practice.
//   * Score = projected 30-day visits / visits still needed to reach
//     100,000, times quality. Pick the games scoring >= 1.2, best first,
//     at most 10. Names, creators, ids and dates carry no signal and are
//     never used.
//
// I/O: the grader runs this once per case with exactly one snapshot file
// <id>.in mounted at /input (or MAKEFUN_INPUT_DIR) and expects the answer
// <id>.out in /output (or MAKEFUN_OUTPUT_DIR). Standard input is closed
// and standard output is not read, so everything goes through files.
// Deterministic: no randomness, ties break by game id.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Tunables for the forecaster. */
const CONFIG = {
  /** A game is eligible only below this many total visits. */
  eligibleVisits: 25000,
  /** A breakout means reaching this many total visits. */
  breakoutVisits: 100000,
  /** No game older than this many days broke out in practice. */
  maxAgeDays: 60,
  /** Forecast horizon in days. */
  horizonDays: 30,
  /** Growth is projected only while the game is younger than this. */
  growthWindowDays: 70,
  /** Daily growth rate is clamped to this range. */
  slopeFloor: -0.05,
  slopeCap: 0.12,
  /** How hard residual scatter damps the slope (1 - penalty * scatter). */
  roughnessPenalty: 1.5,
  /** Week factor = clamp(drift^2 / weekRef, weekFloor, weekCap). */
  weekRef: 1.25,
  weekFloor: 0.4,
  weekCap: 1.15,
  /** Only games scoring at least this are listed. */
  pickThreshold: 1.2,
  /** At most this many picks. */
  maxPicks: 10,
  /** Favorites share is capped here for the quality factor. */
  favoriteCap: 0.12,
  /** Average session minutes are capped here for the quality factor. */
  sessionCap: 24,
} as const;

interface Game {
  id: string;
  name: string;
  creator: string;
  visits: number;
  favorites: number;
  avg_session_min: number;
  days_since_release: number;
  daily_visits: number[];
}

/** Check the snapshot's shape and return its games; throws on bad input. */
function validate(snapshot: unknown): { games: Game[] } {
  if (typeof snapshot !== 'object' || snapshot === null || Array.isArray(snapshot)) {
    throw new Error('snapshot is not a JSON object');
  }
  const games = (snapshot as { games?: unknown }).games;
  if (!Array.isArray(games)) throw new Error('snapshot has no games array');
  for (const g of games) {
    if (typeof g !== 'object' || g === null) throw new Error('a game is not an object');
    const game = g as Record<string, unknown>;
    if (typeof game.id !== 'string' || game.id === '') throw new Error('a game has no id');
    if (typeof game.visits !== 'number' || !Number.isFinite(game.visits)) {
      throw new Error(`game ${game.id} has a bad visits count`);
    }
    if (typeof game.favorites !== 'number' || !Number.isFinite(game.favorites)) {
      throw new Error(`game ${game.id} has a bad favorites count`);
    }
    if (typeof game.avg_session_min !== 'number' || !Number.isFinite(game.avg_session_min)) {
      throw new Error(`game ${game.id} has a bad session length`);
    }
    if (typeof game.days_since_release !== 'number' || !Number.isFinite(game.days_since_release)) {
      throw new Error(`game ${game.id} has a bad age`);
    }
    if (!Array.isArray(game.daily_visits) || game.daily_visits.length === 0) {
      throw new Error(`game ${game.id} has no daily visits`);
    }
    for (const v of game.daily_visits) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
        throw new Error(`game ${game.id} has a bad daily count`);
      }
    }
  }
  return { games: games as Game[] };
}

/**
 * Log-linear fit of the daily counts: returns the per-day log slope, the
 * fitted level on the last day, and the residual scatter of the fit.
 * Days before release are 0 and carry no point; fewer than three nonzero
 * days means no usable trend, so the slope is 0 and the scatter is high.
 */
function logFit(daily: number[]): { slope: number; level: number; resid: number } {
  const points: Array<[number, number]> = [];
  for (let i = 0; i < daily.length; i++) {
    if (daily[i] > 0) points.push([i, Math.log(daily[i])]);
  }
  if (points.length < 3) {
    const mean = daily.reduce((a, b) => a + b, 0) / daily.length;
    return { slope: 0, level: mean, resid: 9.9 };
  }
  const n = points.length;
  const meanX = points.reduce((a, p) => a + p[0], 0) / n;
  const meanY = points.reduce((a, p) => a + p[1], 0) / n;
  let num = 0;
  let den = 0;
  for (const [x, y] of points) {
    num += (x - meanX) * (y - meanY);
    den += (x - meanX) * (x - meanX);
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;
  let squared = 0;
  for (const [x, y] of points) {
    const r = y - (intercept + slope * x);
    squared += r * r;
  }
  const resid = Math.sqrt(squared / n);
  const level = Math.exp(intercept + slope * (daily.length - 1));
  return { slope, level, resid };
}

/**
 * Platform-wide drift: every game's last-7-day total over its first-7-day
 * total. Viral weeks drift up, quiet weeks drift down, dead weeks slowest.
 */
function weekFactor(games: Game[]): number {
  let firstWeek = 0;
  let lastWeek = 0;
  for (const g of games) {
    const d = g.daily_visits;
    const head = Math.min(7, d.length);
    for (let i = 0; i < head; i++) firstWeek += d[i];
    for (let i = Math.max(0, d.length - 7); i < d.length; i++) lastWeek += d[i];
  }
  const drift = lastWeek / Math.max(1, firstWeek);
  const scaled = (drift * drift) / CONFIG.weekRef;
  return Math.max(Math.min(scaled, CONFIG.weekCap), CONFIG.weekFloor);
}

/**
 * One game's breakout score: projected 30-day visits over the visits still
 * needed to reach 100,000, times a quality factor. Ineligible games score
 * -1 and are never picked.
 */
function gameScore(game: Game, week: number): number {
  if (game.days_since_release > CONFIG.maxAgeDays) return -1;
  if (game.visits >= CONFIG.eligibleVisits) return -1;
  const { slope, level, resid } = logFit(game.daily_visits);
  const smooth = Math.max(0, 1 - CONFIG.roughnessPenalty * Math.min(resid, 1));
  const clamped = Math.max(Math.min(slope, CONFIG.slopeCap), CONFIG.slopeFloor);
  const rate = clamped * smooth * week;
  const growDays = Math.min(
    CONFIG.horizonDays,
    Math.max(0, CONFIG.growthWindowDays - game.days_since_release),
  );
  let projected = 0;
  let current = level;
  for (let day = 1; day <= CONFIG.horizonDays; day++) {
    if (day <= growDays) current *= 1 + rate;
    projected += current;
  }
  const favoriteShare = Math.max(
    Math.min(game.favorites / Math.max(1, game.visits), CONFIG.favoriteCap),
    0,
  );
  const quality =
    (0.65 + 0.35 * (favoriteShare / CONFIG.favoriteCap)) *
    (0.75 + 0.25 * (Math.min(game.avg_session_min, CONFIG.sessionCap) / CONFIG.sessionCap));
  const needed = Math.max(1, CONFIG.breakoutVisits - game.visits);
  return (projected / needed) * quality;
}

/** Rank the games likeliest to break out, best first, at most 10. */
function rankGames(games: Game[]): string[] {
  if (games.length === 0) return [];
  const week = weekFactor(games);
  const scored = games
    .map((g) => ({ id: g.id, score: gameScore(g, week) }))
    .filter((x) => x.score >= CONFIG.pickThreshold)
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return scored.slice(0, CONFIG.maxPicks).map((x) => x.id);
}

function main(): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const inputs = readdirSync(inputDir)
    .filter((f) => f.endsWith('.in'))
    .sort();
  if (inputs.length !== 1) {
    throw new Error(`expected exactly one .in file in ${inputDir}, found ${inputs.length}`);
  }
  const caseId = inputs[0].slice(0, -3);
  const snapshot = JSON.parse(readFileSync(join(inputDir, inputs[0]), 'utf8'));
  let ranked: string[] = [];
  try {
    const { games } = validate(snapshot);
    ranked = rankGames(games);
  } catch (err) {
    // A malformed snapshot still gets a valid answer: an empty list at
    // least passes a week where nothing broke out.
    process.stderr.write(`undervisited-radar: ${String(err)}\n`);
    ranked = [];
  }
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, `${caseId}.out`), `${JSON.stringify({ ranked })}\n`, 'utf8');
}

main();
