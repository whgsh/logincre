import Beta from "./beta";
import { IbStage, IncrementalBlock } from "../types";

export interface ReadingScheduleInput {
  ib: IncrementalBlock;
  action: "skimmed" | "processed" | "extracted" | "postponed" | "archived" | "done";
  reviewedAt: Date;
  manualIntervalDays?: number;
}

export interface ReadingScheduleResult {
  due?: number;
  stage: IbStage;
  value: number;
  betaParams?: {
    a: number;
    b: number;
  };
  interval?: number;
  reps: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function clampValue(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function dueAfter(reviewedAt: Date, days: number): number {
  const date = new Date(reviewedAt);
  date.setHours(0, 0, 0, 0);
  return date.getTime() + Math.max(0, days) * DAY_MS;
}

function nextBeta(ib: IncrementalBlock, value: number): { a: number; b: number } {
  const beta = Beta.fromParams(ib.betaParams);
  beta.mean = clampValue(value);
  return beta.params;
}

export function scheduleReadingAction(input: ReadingScheduleInput): ReadingScheduleResult {
  const currentInterval = input.ib.reading?.interval ?? input.ib.scheduling?.interval ?? 1;
  const currentValue = input.ib.value;
  const reps = input.ib.reps + 1;

  if (input.action === "archived") {
    return {
      stage: "archived",
      value: currentValue,
      betaParams: input.ib.betaParams,
      reps,
    };
  }
  if (input.action === "done") {
    return {
      stage: "done",
      value: currentValue,
      betaParams: input.ib.betaParams,
      reps,
    };
  }

  const interval =
    input.manualIntervalDays ??
    (input.action === "skimmed"
      ? 1
      : input.action === "processed"
        ? Math.max(2, Math.ceil(currentInterval * 1.5))
        : input.action === "extracted"
          ? Math.max(3, Math.ceil(currentInterval * 2))
          : currentInterval);
  const stage: IbStage =
    input.action === "skimmed"
      ? "skim"
      : input.action === "processed"
        ? "elaborate"
        : input.action === "extracted"
          ? "extract"
          : input.ib.stage;
  const value =
    input.action === "extracted"
      ? clampValue(currentValue * 0.85)
      : input.action === "processed"
        ? clampValue(currentValue * 0.95)
        : currentValue;

  return {
    due: dueAfter(input.reviewedAt, interval),
    stage,
    value,
    betaParams: nextBeta(input.ib, value),
    interval,
    reps,
  };
}
