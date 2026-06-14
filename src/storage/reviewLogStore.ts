import { FsrsReviewRating, FsrsState, IbKind, IbScheduler, IbStage } from "../types";

export interface ReviewLogEntry {
  id: string;
  graph: string;
  uuid: string;
  timestamp: number;
  scheduler: IbScheduler;
  kind: IbKind;
  stageBefore: IbStage;
  stageAfter: IbStage;
  rating?: FsrsReviewRating;
  readingAction?: string;
  dueBefore?: number;
  dueAfter?: number;
  repsBefore?: number;
  repsAfter?: number;
  fsrsBefore?: FsrsState;
  fsrsAfter?: FsrsState;
  durationMs?: number;
}

interface FileStorageLike {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
}

function storage(): FileStorageLike {
  const fileStorage = (logseq as any).FileStorage;
  if (fileStorage) return fileStorage;
  const sandboxStorage = (logseq as any).Assets?.makeSandboxStorage?.();
  if (sandboxStorage) return sandboxStorage;
  throw new Error("Logseq FileStorage is not available");
}

function graphPath(graphName: string): string {
  return encodeURIComponent(graphName);
}

function monthKey(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function logKey(graphName: string, month: string): string {
  return `review-logs/${graphPath(graphName)}/${month}.jsonl`;
}

function indexKey(graphName: string): string {
  return `review-logs/${graphPath(graphName)}/index.json`;
}

async function getText(key: string): Promise<string | null> {
  const value = await storage().getItem(key);
  return typeof value === "string" ? value : null;
}

async function setText(key: string, value: string): Promise<void> {
  await storage().setItem(key, value);
}

async function addKeyToIndex(graphName: string, key: string): Promise<void> {
  const raw = await getText(indexKey(graphName));
  const keys = raw ? JSON.parse(raw) as string[] : [];
  if (!keys.includes(key)) {
    keys.push(key);
    keys.sort();
    await setText(indexKey(graphName), JSON.stringify(keys));
  }
}

export async function appendReviewLog(entry: ReviewLogEntry): Promise<void> {
  try {
    const key = logKey(entry.graph, monthKey(entry.timestamp));
    const oldLog = await getText(key);
    const line = JSON.stringify(entry);
    await setText(key, oldLog ? `${oldLog.replace(/\n?$/, "\n")}${line}\n` : `${line}\n`);
    await addKeyToIndex(entry.graph, key);
  } catch (error) {
    console.warn("Failed to append Incremental Blocks review log", error);
    await logseq.UI.showMsg(
      "Review was saved, but Incremental Blocks could not write the review log.",
      "warning"
    );
  }
}

export async function getReviewLogKeys(graphName: string): Promise<string[]> {
  const raw = await getText(indexKey(graphName));
  return raw ? JSON.parse(raw) as string[] : [];
}

export async function readReviewLogs(opts: {
  graphName: string;
  from?: Date;
  to?: Date;
}): Promise<ReviewLogEntry[]> {
  const keys = await getReviewLogKeys(opts.graphName);
  const entries: ReviewLogEntry[] = [];
  for (const key of keys) {
    const raw = await getText(key);
    if (!raw) continue;
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      const entry = JSON.parse(line) as ReviewLogEntry;
      if (opts.from && entry.timestamp < opts.from.getTime()) continue;
      if (opts.to && entry.timestamp > opts.to.getTime()) continue;
      entries.push(entry);
    }
  }
  return entries.sort((a, b) => a.timestamp - b.timestamp);
}
