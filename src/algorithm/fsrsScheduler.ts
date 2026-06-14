import { FsrsReviewRating, FsrsState, IncrementalBlock } from "../types";

export interface FsrsScheduleInput {
  ib: IncrementalBlock;
  rating: FsrsReviewRating;
  reviewedAt: Date;
}

export interface FsrsScheduleResult {
  due: number;
  reps: number;
  fsrs: FsrsState;
  scheduledDays?: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

// TODO: Replace this fallback math with ts-fsrs once the missing
// file:../react-range dependency no longer blocks pnpm installs.

export function createNewFsrsState(opts: {
  desiredRetention?: number;
} = {}): FsrsState {
  return {
    state: "New",
    lapses: 0,
    desiredRetention: opts.desiredRetention ?? 0.9,
  };
}

function elapsedDays(fsrs: FsrsState | undefined, reviewedAt: Date): number {
  if (!fsrs?.lastReview) return 0;
  return Math.max(0, Math.floor((reviewedAt.getTime() - fsrs.lastReview) / DAY_MS));
}

function scheduleOffset(rating: FsrsReviewRating, current: FsrsState | undefined): {
  due: number;
  scheduledDays?: number;
  state: FsrsState["state"];
} {
  const stability = Math.max(1, current?.stability ?? 1);
  if (rating === "again") return { due: 5 * MINUTE_MS, scheduledDays: 0, state: "Learning" };
  if (rating === "hard") {
    const days = Math.max(0, Math.round(stability * 0.5));
    return days === 0
      ? { due: 10 * MINUTE_MS, scheduledDays: 0, state: "Learning" }
      : { due: days * DAY_MS, scheduledDays: days, state: "Review" };
  }
  if (rating === "easy") {
    const days = Math.max(3, Math.round(stability * 2.5));
    return { due: days * DAY_MS, scheduledDays: days, state: "Review" };
  }
  const days = Math.max(1, Math.round(stability * 1.5));
  return { due: days * DAY_MS, scheduledDays: days, state: "Review" };
}

function nextDifficulty(rating: FsrsReviewRating, current?: number): number {
  const base = current ?? 5;
  const delta = rating === "again" ? 1 : rating === "hard" ? 0.4 : rating === "easy" ? -0.6 : -0.2;
  return Math.min(10, Math.max(1, Number((base + delta).toFixed(3))));
}

function nextStability(rating: FsrsReviewRating, current?: number): number {
  const base = Math.max(1, current ?? 1);
  if (rating === "again") return 1;
  if (rating === "hard") return Number(Math.max(1, base * 1.2).toFixed(3));
  if (rating === "easy") return Number((base * 2.5).toFixed(3));
  return Number((base * 1.7).toFixed(3));
}

export function scheduleFsrsReview(input: FsrsScheduleInput): FsrsScheduleResult {
  const current = input.ib.fsrs ?? createNewFsrsState();
  const offset = scheduleOffset(input.rating, current);
  const due = input.reviewedAt.getTime() + offset.due;
  const lapses = (current.lapses ?? 0) + (input.rating === "again" ? 1 : 0);
  const scheduledDays = offset.scheduledDays;

  const fsrs: FsrsState = {
    state: offset.state,
    difficulty: nextDifficulty(input.rating, current.difficulty),
    stability: nextStability(input.rating, current.stability),
    elapsedDays: elapsedDays(current, input.reviewedAt),
    scheduledDays,
    lapses,
    lastReview: input.reviewedAt.getTime(),
    desiredRetention: current.desiredRetention ?? 0.9,
  };

  return {
    due,
    reps: input.ib.reps + 1,
    fsrs,
    scheduledDays,
  };
}
