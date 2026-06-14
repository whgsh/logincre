import Beta from "./beta";
import { IncrementalBlock } from "../types";

const DAY_MS = 24 * 60 * 60 * 1000;

const STAGE_BOOST: Record<string, number> = {
  inbox: 0.05,
  skim: 0.1,
  extract: 0.2,
  elaborate: 0.25,
  test: 0.35,
  memorize: 0.4,
  archived: -100,
  done: -100,
};

function overdueDays(ib: IncrementalBlock, now: Date): number {
  if (ib.due == null) return 0;
  return Math.max(0, (now.getTime() - ib.due) / DAY_MS);
}

function valueBoost(ib: IncrementalBlock): number {
  return Math.max(0, Math.min(1, ib.value));
}

function fsrsMemoryUrgency(ib: IncrementalBlock, now: Date): number {
  if (ib.due == null) return 0;
  const dueDistanceDays = (ib.due - now.getTime()) / DAY_MS;
  const stability = Math.max(1, ib.fsrs?.stability ?? 1);
  return Math.max(0, 1 - dueDistanceDays / stability);
}

function readingPrioritySample(ib: IncrementalBlock, now: Date): number {
  return Beta.fromParams(ib.betaParams).sample({ prefix: ib.uuid, seedDate: now });
}

export function scoreQueueItem(ib: IncrementalBlock, now: Date): number {
  if (ib.stage === "archived" || ib.stage === "done") return -100;
  const overdueBoost = overdueDays(ib, now);
  if (ib.scheduler === "fsrs") {
    return overdueBoost + fsrsMemoryUrgency(ib, now) + valueBoost(ib);
  }
  return readingPrioritySample(ib, now) + overdueBoost + (STAGE_BOOST[ib.stage] ?? 0);
}
