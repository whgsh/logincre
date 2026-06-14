import { beforeEach, describe, expect, test, vi } from "vitest";
import { scheduleFsrsReview, createNewFsrsState } from "../src/algorithm/fsrsScheduler";
import { scheduleReadingAction } from "../src/algorithm/readingScheduler";
import { scoreQueueItem } from "../src/algorithm/queueScoring";
import { canUseDbGraph } from "../src/logseq/dbGraphGuard";
import { buildLegacyMigrationPatch } from "../src/db/migration";
import { parseIbProperties, queryDueIbs as queryDueRepositoryIbs, readIb } from "../src/db/ibRepository";
import { IB_PROPS } from "../src/db/ibProperties";
import {
  appendReviewLog,
  getReviewLogKeys,
  readReviewLogs,
  ReviewLogEntry,
} from "../src/storage/reviewLogStore";
import { IncrementalBlock } from "../src/types";

function baseIb(patch: Partial<IncrementalBlock> = {}): IncrementalBlock {
  return {
    uuid: "u1",
    scheduler: "reading",
    kind: "source",
    stage: "inbox",
    value: 0.5,
    reps: 0,
    betaParams: { a: 1, b: 1 },
    ...patch,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  const storage = new Map<string, string>();
  (globalThis as any).logseq = {
    settings: {},
    baseInfo: { id: "test-plugin" },
    App: {
      getInfo: vi.fn(),
      checkCurrentIsDbGraph: vi.fn().mockResolvedValue(true),
    },
    DB: {
      datascriptQuery: vi.fn(),
    },
    Editor: {
      getBlock: vi.fn(),
      getBlockProperties: vi.fn(),
      upsertBlockProperty: vi.fn(),
      removeBlockProperty: vi.fn(),
    },
    UI: {
      showMsg: vi.fn(),
    },
    FileStorage: {
      getItem: vi.fn((key: string) => storage.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        storage.set(key, value);
      }),
    },
  };
});

describe("DB IB parsing and migration", () => {
  test("legacy block with ib-a and ib-b is parsed as a reading block", () => {
    const ib = parseIbProperties("legacy", {
      [IB_PROPS.betaA]: 2,
      [IB_PROPS.betaB]: 3,
    });
    expect(ib?.scheduler).toBe("reading");
    expect(ib?.kind).toBe("source");
    expect(ib?.stage).toBe("inbox");
    expect(ib?.betaParams).toEqual({ a: 2, b: 3 });
  });

  test("readIb lazily writes missing legacy DB schema properties", async () => {
    (logseq.Editor.getBlockProperties as any).mockResolvedValue({
      [IB_PROPS.betaA]: 1,
      [IB_PROPS.betaB]: 1,
    });
    (logseq.Editor.getBlock as any).mockResolvedValue({ uuid: "legacy", content: "read me" });

    const ib = await readIb("legacy");

    expect(ib?.scheduler).toBe("reading");
    expect(logseq.Editor.upsertBlockProperty).toHaveBeenCalledWith(
      "legacy",
      IB_PROPS.scheduler,
      "reading"
    );
  });

  test("new FSRS block is parsed without normalizing due timestamp", () => {
    const due = new Date("2026-06-14T12:34:56.789Z").getTime();
    const ib = parseIbProperties("fsrs", {
      [IB_PROPS.scheduler]: "fsrs",
      [IB_PROPS.kind]: "cloze",
      [IB_PROPS.stage]: "memorize",
      [IB_PROPS.value]: 0.72,
      [IB_PROPS.due]: due,
      [IB_PROPS.reps]: 4,
      [IB_PROPS.fsrsState]: "Review",
      [IB_PROPS.fsrsDifficulty]: 5.1,
      [IB_PROPS.fsrsStability]: 9.2,
    });

    expect(ib?.scheduler).toBe("fsrs");
    expect(ib?.due).toBe(due);
    expect(ib?.fsrs?.state).toBe("Review");
  });

  test("migration patch is idempotent", () => {
    const block = {
      uuid: "legacy",
      content: "read me",
      properties: {
        [IB_PROPS.betaA]: 1,
        [IB_PROPS.betaB]: 1,
      },
    };
    const first = buildLegacyMigrationPatch(block);
    const second = buildLegacyMigrationPatch({
      ...block,
      properties: {
        ...block.properties,
        [IB_PROPS.scheduler]: first?.scheduler,
        [IB_PROPS.kind]: first?.kind,
        [IB_PROPS.stage]: first?.stage,
        [IB_PROPS.value]: first?.value,
        [IB_PROPS.reps]: first?.reps,
      },
    });

    expect(first).toMatchObject({
      scheduler: "reading",
      kind: "source",
      stage: "inbox",
    });
    expect(second).toEqual({});
  });
});

describe("schedulers and scoring", () => {
  test.each(["again", "hard", "good", "easy"] as const)(
    "%s produces valid FSRS output",
    (rating) => {
      const reviewedAt = new Date("2026-06-14T12:34:56.789Z");
      const result = scheduleFsrsReview({
        ib: baseIb({
          scheduler: "fsrs",
          kind: "cloze",
          stage: "memorize",
          fsrs: createNewFsrsState(),
        }),
        rating,
        reviewedAt,
      });

      expect(result.reps).toBe(1);
      expect(result.due).toBeGreaterThan(reviewedAt.getTime());
      expect(result.fsrs.lastReview).toBe(reviewedAt.getTime());
    }
  );

  test("FSRS good keeps sub-day due timestamp precision", () => {
    const reviewedAt = new Date("2026-06-14T12:34:56.789Z");
    const result = scheduleFsrsReview({
      ib: baseIb({ scheduler: "fsrs", fsrs: createNewFsrsState() }),
      rating: "good",
      reviewedAt,
    });
    expect(new Date(result.due).getUTCHours()).toBe(12);
    expect(new Date(result.due).getUTCMinutes()).toBe(34);
  });

  test("reading due is date-level", () => {
    const result = scheduleReadingAction({
      ib: baseIb(),
      action: "skimmed",
      reviewedAt: new Date("2026-06-14T12:34:56.789Z"),
    });
    const due = new Date(result.due!);
    expect(due.getHours()).toBe(0);
    expect(result.stage).toBe("skim");
  });

  test("archived and done blocks are excluded by queue score", () => {
    expect(scoreQueueItem(baseIb({ stage: "archived" }), new Date())).toBeLessThan(0);
    expect(scoreQueueItem(baseIb({ stage: "done" }), new Date())).toBeLessThan(0);
  });

  test("archived and done blocks are excluded from due query", async () => {
    const due = new Date("2026-06-14T10:00:00Z").getTime();
    (logseq.DB.datascriptQuery as any).mockResolvedValue([
      [{ uuid: "active", content: "", properties: {
        [IB_PROPS.scheduler]: "reading",
        [IB_PROPS.kind]: "source",
        [IB_PROPS.stage]: "inbox",
        [IB_PROPS.due]: due,
      } }],
      [{ uuid: "archived", content: "", properties: {
        [IB_PROPS.scheduler]: "reading",
        [IB_PROPS.kind]: "source",
        [IB_PROPS.stage]: "archived",
        [IB_PROPS.due]: due,
      } }],
      [{ uuid: "done", content: "", properties: {
        [IB_PROPS.scheduler]: "reading",
        [IB_PROPS.kind]: "source",
        [IB_PROPS.stage]: "done",
        [IB_PROPS.due]: due,
      } }],
    ]);

    const result = await queryDueRepositoryIbs({ now: new Date("2026-06-14T12:00:00Z") });
    expect(result.map((ib) => ib.uuid)).toEqual(["active"]);
  });
});

describe("review log storage", () => {
  test("append creates valid JSONL and indexed keys", async () => {
    const entry: ReviewLogEntry = {
      id: "log1",
      graph: "graph",
      uuid: "u1",
      timestamp: new Date("2026-06-14T12:00:00Z").getTime(),
      scheduler: "reading",
      kind: "source",
      stageBefore: "inbox",
      stageAfter: "skim",
      readingAction: "skimmed",
    };

    await appendReviewLog(entry);

    const keys = await getReviewLogKeys("graph");
    expect(keys).toEqual(["review-logs/graph/2026-06.jsonl"]);
    await expect(readReviewLogs({ graphName: "graph" })).resolves.toEqual([entry]);
  });
});

describe("DB graph guard", () => {
  test("startup disables plugin in non-DB graph", async () => {
    (logseq.App.checkCurrentIsDbGraph as any).mockResolvedValue(false);

    await expect(canUseDbGraph()).resolves.toBe(false);
    expect(logseq.UI.showMsg).toHaveBeenCalledWith(
      "Incremental Blocks now supports DB graph only. Please open a DB graph.",
      "warning",
      { timeout: 0 }
    );
  });
});
