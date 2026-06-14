import { IbKind, IbScheduler, IbStage, IncrementalBlock } from "../types";
import { toEndOfDay } from "../utils/datetime";
import { parseIbProperties, queryDueIbs as queryDueRepositoryIbs } from "./ibRepository";

async function queryIbBlocks(): Promise<IncrementalBlock[]> {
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
  ]`;
  const ret = await logseq.DB.datascriptQuery(query);
  return (ret ?? [])
    .map((row: any[]) =>
      parseIbProperties(row[0].uuid, row[0].properties ?? {}, { content: row[0].content ?? "" })
    )
    .filter((ib: IncrementalBlock | null): ib is IncrementalBlock => ib != null);
}

function activeOnly(ibs: IncrementalBlock[]): IncrementalBlock[] {
  return ibs.filter((ib) => ib.stage !== "archived" && ib.stage !== "done");
}

export async function queryAllIbs(opts: { includeArchived?: boolean } = {}):
  Promise<IncrementalBlock[]> {
  const ibs = await queryIbBlocks();
  return opts.includeArchived ? ibs : activeOnly(ibs);
}

export async function queryDueIbs(now: Date = new Date()): Promise<IncrementalBlock[]> {
  return queryDueRepositoryIbs({ now });
}

export async function queryDueFsrsIbs(now: Date = new Date()): Promise<IncrementalBlock[]> {
  return queryDueRepositoryIbs({ now, scheduler: "fsrs" });
}

export async function queryDueReadingIbs(today: Date = new Date()): Promise<IncrementalBlock[]> {
  const endOfDay = toEndOfDay(today).getTime();
  const ibs = await queryDueRepositoryIbs({ now: today, scheduler: "reading" });
  return ibs.filter((ib) => ib.due != null && ib.due <= endOfDay);
}

export async function queryByStage(stage: IbStage): Promise<IncrementalBlock[]> {
  const ibs = await queryAllIbs({ includeArchived: true });
  return ibs.filter((ib) => ib.stage === stage);
}

export async function queryByKind(kind: IbKind): Promise<IncrementalBlock[]> {
  const ibs = await queryAllIbs();
  return ibs.filter((ib) => ib.kind === kind);
}

export async function queryArchivedIbs(): Promise<IncrementalBlock[]> {
  const ibs = await queryAllIbs({ includeArchived: true });
  return ibs.filter((ib) => ib.stage === "archived" || ib.stage === "done");
}

export async function queryByScheduler(scheduler: IbScheduler): Promise<IncrementalBlock[]> {
  const ibs = await queryAllIbs();
  return ibs.filter((ib) => ib.scheduler === scheduler);
}

export async function queryByRef(refName: string): Promise<IncrementalBlock[]> {
  const refLiteral = JSON.stringify(refName.toLowerCase());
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
      [?ref :block/name ${refLiteral}]
      (or [?b :block/refs ?ref] [?b :block/path-refs ?ref])
  ]`;
  const ret = await logseq.DB.datascriptQuery(query);
  return (ret ?? [])
    .map((row: any[]) =>
      parseIbProperties(row[0].uuid, row[0].properties ?? {}, { content: row[0].content ?? "" })
    )
    .filter((ib: IncrementalBlock | null): ib is IncrementalBlock =>
      ib != null && ib.stage !== "archived" && ib.stage !== "done"
    );
}
