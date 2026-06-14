import { BlockEntity } from "@logseq/libs/dist/LSPlugin.user";
import Beta from "../algorithm/beta";
import { toEndOfDay } from "../utils/datetime";
import {
  BetaParams,
  FsrsState,
  IbKind,
  IbScheduler,
  IbStage,
  IncrementalBlock,
} from "../types";
import { IB_PROPERTY_NAMES, IB_PROPS } from "./ibProperties";

type DbProps = Record<string, any>;

const IB_KINDS: IbKind[] = [
  "source",
  "extract",
  "question",
  "cloze",
  "card",
  "media",
  "pdf",
];
const IB_STAGES: IbStage[] = [
  "inbox",
  "skim",
  "extract",
  "elaborate",
  "test",
  "memorize",
  "archived",
  "done",
];
const IB_SCHEDULERS: IbScheduler[] = ["reading", "fsrs", "legacy"];
const FSRS_STATES: FsrsState["state"][] = ["New", "Learning", "Review", "Relearning"];

function toCamelCase(key: string): string {
  return key.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
}

export function getIbProperty(props: DbProps, key: string): any {
  return props[key] ?? props[toCamelCase(key)];
}

function asNumber(value: any): number | undefined {
  if (value == null || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function asString(value: any): string | undefined {
  if (value == null) return undefined;
  return String(value);
}

function asScheduler(value: any): IbScheduler | undefined {
  return IB_SCHEDULERS.includes(value) ? value : undefined;
}

function asKind(value: any): IbKind | undefined {
  return IB_KINDS.includes(value) ? value : undefined;
}

function asStage(value: any): IbStage | undefined {
  return IB_STAGES.includes(value) ? value : undefined;
}

function asFsrsStateName(value: any): FsrsState["state"] | undefined {
  return FSRS_STATES.includes(value) ? value : undefined;
}

function defaultValue(betaParams: BetaParams): number {
  const beta = Beta.fromParams(betaParams);
  return beta.mean;
}

function hasLegacyPriority(props: DbProps): boolean {
  const a = asNumber(getIbProperty(props, IB_PROPS.betaA));
  const b = asNumber(getIbProperty(props, IB_PROPS.betaB));
  return (
    a != null && a > 0 &&
    b != null && b > 0
  );
}

export function inferLegacyIbShape(content = ""): Pick<IncrementalBlock, "scheduler" | "kind" | "stage"> {
  const hasCloze = content.includes("{{cloze");
  const hasCardTag = /(^|\s)#card(\s|$)/i.test(content);
  if (hasCloze) {
    return { scheduler: "fsrs", kind: "cloze", stage: "memorize" };
  }
  if (hasCardTag) {
    return { scheduler: "fsrs", kind: "card", stage: "memorize" };
  }
  return { scheduler: "reading", kind: "source", stage: "inbox" };
}

export function parseIbProperties(
  uuid: string,
  props: DbProps,
  opts: { content?: string } = {}
): IncrementalBlock | null {
  const betaA = asNumber(getIbProperty(props, IB_PROPS.betaA));
  const betaB = asNumber(getIbProperty(props, IB_PROPS.betaB));
  const betaParams = {
    a: betaA != null && betaA > 0 ? betaA : 1,
    b: betaB != null && betaB > 0 ? betaB : 1,
  };
  const explicitScheduler = asScheduler(getIbProperty(props, IB_PROPS.scheduler));
  const isLegacy = !explicitScheduler && hasLegacyPriority(props);
  if (!explicitScheduler && !isLegacy) return null;

  const legacyShape = inferLegacyIbShape(opts.content);
  const scheduler = explicitScheduler ?? legacyShape.scheduler;
  const kind = asKind(getIbProperty(props, IB_PROPS.kind)) ?? legacyShape.kind;
  const stage = asStage(getIbProperty(props, IB_PROPS.stage)) ?? legacyShape.stage;
  const value = asNumber(getIbProperty(props, IB_PROPS.value)) ?? defaultValue(betaParams);
  const due = asNumber(getIbProperty(props, IB_PROPS.due));
  const reps = asNumber(getIbProperty(props, IB_PROPS.reps)) ?? 0;
  const interval = asNumber(getIbProperty(props, IB_PROPS.interval));
  const multiplier = asNumber(getIbProperty(props, IB_PROPS.multiplier));

  const fsrs: FsrsState | undefined =
    scheduler === "fsrs"
      ? {
          state: asFsrsStateName(getIbProperty(props, IB_PROPS.fsrsState)) ?? "New",
          difficulty: asNumber(getIbProperty(props, IB_PROPS.fsrsDifficulty)),
          stability: asNumber(getIbProperty(props, IB_PROPS.fsrsStability)),
          elapsedDays: asNumber(getIbProperty(props, IB_PROPS.fsrsElapsedDays)),
          scheduledDays: asNumber(getIbProperty(props, IB_PROPS.fsrsScheduledDays)),
          lapses: asNumber(getIbProperty(props, IB_PROPS.fsrsLapses)),
          lastReview: asNumber(getIbProperty(props, IB_PROPS.lastReview)),
          desiredRetention: asNumber(getIbProperty(props, IB_PROPS.fsrsDesiredRetention)),
        }
      : undefined;

  const source = {
    type: asString(getIbProperty(props, IB_PROPS.sourceType)),
    url: asString(getIbProperty(props, IB_PROPS.sourceUrl)),
    path: asString(getIbProperty(props, IB_PROPS.sourcePath)),
    quote: asString(getIbProperty(props, IB_PROPS.sourceQuote)),
    readpoint: getIbProperty(props, IB_PROPS.readpoint),
    pdfPage: asNumber(getIbProperty(props, IB_PROPS.pdfPage)),
    pdfHighlightId: asString(getIbProperty(props, IB_PROPS.pdfHighlightId)),
    mediaStart: asNumber(getIbProperty(props, IB_PROPS.mediaStart)),
    mediaEnd: asNumber(getIbProperty(props, IB_PROPS.mediaEnd)),
  };
  const hasSource = Object.values(source).some((value) => value != null);

  return {
    uuid,
    scheduler,
    kind,
    stage,
    value,
    due,
    reps,
    betaParams,
    reading: interval != null || multiplier != null ? { interval, multiplier } : undefined,
    fsrs,
    source: hasSource ? source : undefined,
    scheduling:
      due != null
        ? {
            dueDate: due,
            interval: interval ?? 1,
            multiplier: multiplier ?? 1,
            reps,
          }
        : undefined,
    extractData:
      source.readpoint != null
        ? {
            readpoint: asNumber(source.readpoint) ?? 0,
          }
        : undefined,
  };
}

function flattenPatch(patch: Partial<IncrementalBlock>): Map<string, any> {
  const props = new Map<string, any>();
  if ("scheduler" in patch) props.set(IB_PROPS.scheduler, patch.scheduler);
  if ("kind" in patch) props.set(IB_PROPS.kind, patch.kind);
  if ("stage" in patch) props.set(IB_PROPS.stage, patch.stage);
  if ("value" in patch) props.set(IB_PROPS.value, patch.value);
  if ("due" in patch) props.set(IB_PROPS.due, patch.due);
  if ("reps" in patch) props.set(IB_PROPS.reps, patch.reps);
  if (patch.betaParams) {
    props.set(IB_PROPS.betaA, patch.betaParams.a);
    props.set(IB_PROPS.betaB, patch.betaParams.b);
  }
  if (patch.reading) {
    if ("interval" in patch.reading) props.set(IB_PROPS.interval, patch.reading.interval);
    if ("multiplier" in patch.reading) props.set(IB_PROPS.multiplier, patch.reading.multiplier);
  }
  if (patch.fsrs) {
    if ("state" in patch.fsrs) props.set(IB_PROPS.fsrsState, patch.fsrs.state);
    if ("difficulty" in patch.fsrs) props.set(IB_PROPS.fsrsDifficulty, patch.fsrs.difficulty);
    if ("stability" in patch.fsrs) props.set(IB_PROPS.fsrsStability, patch.fsrs.stability);
    if ("elapsedDays" in patch.fsrs) props.set(IB_PROPS.fsrsElapsedDays, patch.fsrs.elapsedDays);
    if ("scheduledDays" in patch.fsrs) props.set(IB_PROPS.fsrsScheduledDays, patch.fsrs.scheduledDays);
    if ("lapses" in patch.fsrs) props.set(IB_PROPS.fsrsLapses, patch.fsrs.lapses);
    if ("lastReview" in patch.fsrs) props.set(IB_PROPS.lastReview, patch.fsrs.lastReview);
    if ("desiredRetention" in patch.fsrs) {
      props.set(IB_PROPS.fsrsDesiredRetention, patch.fsrs.desiredRetention);
    }
  }
  if (patch.source) {
    if ("type" in patch.source) props.set(IB_PROPS.sourceType, patch.source.type);
    if ("url" in patch.source) props.set(IB_PROPS.sourceUrl, patch.source.url);
    if ("path" in patch.source) props.set(IB_PROPS.sourcePath, patch.source.path);
    if ("quote" in patch.source) props.set(IB_PROPS.sourceQuote, patch.source.quote);
    if ("readpoint" in patch.source) props.set(IB_PROPS.readpoint, patch.source.readpoint);
    if ("pdfPage" in patch.source) props.set(IB_PROPS.pdfPage, patch.source.pdfPage);
    if ("pdfHighlightId" in patch.source) {
      props.set(IB_PROPS.pdfHighlightId, patch.source.pdfHighlightId);
    }
    if ("mediaStart" in patch.source) props.set(IB_PROPS.mediaStart, patch.source.mediaStart);
    if ("mediaEnd" in patch.source) props.set(IB_PROPS.mediaEnd, patch.source.mediaEnd);
  }
  return props;
}

function propChanged(current: DbProps, key: string, value: any): boolean {
  const oldValue = getIbProperty(current, key);
  if (oldValue == null && value == null) return false;
  return String(oldValue) !== String(value);
}

export async function readIb(uuid: string): Promise<IncrementalBlock | null> {
  const props = await logseq.Editor.getBlockProperties(uuid);
  if (!props) return null;
  let content = "";
  const needsLegacyContent = !getIbProperty(props, IB_PROPS.scheduler) && hasLegacyPriority(props);
  if (needsLegacyContent) {
    const block = await logseq.Editor.getBlock(uuid, { includeChildren: false });
    content = block?.content ?? "";
  }
  const ib = parseIbProperties(uuid, props, { content });
  if (ib && needsLegacyContent) {
    await writeIbProperties(uuid, {
      scheduler: ib.scheduler,
      kind: ib.kind,
      stage: ib.stage,
      value: ib.value,
      reps: ib.reps,
    });
  }
  return ib;
}

export async function writeIbProperties(
  uuid: string,
  patch: Partial<IncrementalBlock>
): Promise<void> {
  const current = (await logseq.Editor.getBlockProperties(uuid)) ?? {};
  const props = flattenPatch(patch);
  for (const [key, value] of props) {
    if (value === undefined || value === null) {
      if (getIbProperty(current, key) != null) {
        await logseq.Editor.removeBlockProperty(uuid, key);
      }
      continue;
    }
    if (propChanged(current, key, value)) {
      await logseq.Editor.upsertBlockProperty(uuid, key, value);
    }
  }
}

export async function convertBlockToDbIb(
  uuid: string,
  opts: {
    kind?: IbKind;
    stage?: IbStage;
    scheduler?: IbScheduler;
    value?: number;
  } = {}
): Promise<IncrementalBlock | null> {
  const block = await logseq.Editor.getBlock(uuid, { includeChildren: false });
  if (!block) return null;
  const current = parseIbProperties(uuid, block.properties ?? {}, { content: block.content });
  const legacyShape = inferLegacyIbShape(block.content);
  const scheduler = opts.scheduler ?? current?.scheduler ?? legacyShape.scheduler;
  const kind = opts.kind ?? current?.kind ?? legacyShape.kind;
  const stage = opts.stage ?? current?.stage ?? legacyShape.stage;
  const betaParams = current?.betaParams ?? { a: 1, b: 1 };
  const value = opts.value ?? current?.value ?? (logseq.settings?.defaultPriority as number) ?? 0.5;
  const reps = current?.reps ?? 0;

  await writeIbProperties(uuid, {
    scheduler,
    kind,
    stage,
    value,
    reps,
    betaParams,
  });
  return readIb(uuid);
}

export async function removeIbProperties(uuid: string): Promise<void> {
  await Promise.all(
    IB_PROPERTY_NAMES.map((name) => logseq.Editor.removeBlockProperty(uuid, name))
  );
}

function blockToIb(block: BlockEntity): IncrementalBlock | null {
  return parseIbProperties(block.uuid, block.properties ?? {}, { content: block.content });
}

export async function queryDueIbs(opts: {
  now: Date;
  scheduler?: IbScheduler;
  includeArchived?: boolean;
  limit?: number;
}): Promise<IncrementalBlock[]> {
  const query = `[
    :find (pull ?b [:block/uuid :block/content :block/properties])
    :where
      [?b :block/properties ?prop]
      (or
        [(get ?prop :ib-scheduler) _]
        (and
          [(get ?prop :ib-a) _]
          [(get ?prop :ib-b) _]
        )
      )
      [(get ?prop :ib-due) _]
  ]`;
  const ret = await logseq.DB.datascriptQuery(query);
  const nowTime = opts.now.getTime();
  const readingDue = toEndOfDay(opts.now).getTime();
  let ibs: IncrementalBlock[] = ((ret ?? []) as any[][])
    .map((row: any[]) => blockToIb(row[0]))
    .filter((ib: IncrementalBlock | null): ib is IncrementalBlock => ib != null)
    .filter((ib) => !opts.scheduler || ib.scheduler === opts.scheduler)
    .filter((ib) => {
      if (opts.includeArchived) return true;
      return ib.stage !== "archived" && ib.stage !== "done";
    })
    .filter((ib) => {
      if (ib.due == null) return false;
      return ib.scheduler === "fsrs" ? ib.due <= nowTime : ib.due <= readingDue;
    });
  if (opts.limit != null) ibs = ibs.slice(0, opts.limit);
  return ibs;
}
