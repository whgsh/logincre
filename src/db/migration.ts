import { BlockEntity } from "@logseq/libs/dist/LSPlugin.user";
import { IncrementalBlock } from "../types";
import { getIbProperty, inferLegacyIbShape, parseIbProperties, writeIbProperties } from "./ibRepository";
import { IB_PROPS } from "./ibProperties";

function hasProp(props: Record<string, any>, key: string): boolean {
  return getIbProperty(props, key) != null;
}

export function buildLegacyMigrationPatch(block: Pick<BlockEntity, "uuid" | "content" | "properties">):
  Partial<IncrementalBlock> | null {
  const props = block.properties ?? {};
  const ib = parseIbProperties(block.uuid, props, { content: block.content });
  if (!ib) return null;
  if (ib.stage === "archived" || ib.stage === "done") return null;

  const inferred = inferLegacyIbShape(block.content);
  const patch: Partial<IncrementalBlock> = {};
  if (!hasProp(props, IB_PROPS.scheduler)) patch.scheduler = inferred.scheduler;
  if (!hasProp(props, IB_PROPS.kind)) patch.kind = inferred.kind;
  if (!hasProp(props, IB_PROPS.stage)) patch.stage = inferred.stage;
  if (!hasProp(props, IB_PROPS.value)) patch.value = ib.value;
  if (!hasProp(props, IB_PROPS.reps)) patch.reps = ib.reps;

  return Object.keys(patch).length > 0 ? patch : {};
}

export async function migrateLegacyBlock(block: Pick<BlockEntity, "uuid" | "content" | "properties">):
  Promise<"migrated" | "skipped" | "unchanged"> {
  const patch = buildLegacyMigrationPatch(block);
  if (patch == null) return "skipped";
  if (Object.keys(patch).length === 0) return "unchanged";
  await writeIbProperties(block.uuid, patch);
  return "migrated";
}

export async function migrateLegacyIbsToDbSchema(): Promise<{
  migrated: number;
  skipped: number;
  unchanged: number;
}> {
  const query = `[
    :find (pull ?b [:block/uuid :block/content :block/properties])
    :where
      [?b :block/properties ?prop]
      [(get ?prop :ib-a) _]
      [(get ?prop :ib-b) _]
  ]`;
  const ret = await logseq.DB.datascriptQuery(query);
  const summary = { migrated: 0, skipped: 0, unchanged: 0 };
  for (const row of ret ?? []) {
    const result = await migrateLegacyBlock(row[0]);
    summary[result] += 1;
  }
  return summary;
}

export async function migrateLegacyIbsCommand(): Promise<void> {
  try {
    const summary = await migrateLegacyIbsToDbSchema();
    await logseq.UI.showMsg(
      `Migrated ${summary.migrated} incremental blocks. ${summary.unchanged} unchanged, ${summary.skipped} skipped.`,
      "success"
    );
  } catch (error) {
    console.error(error);
    await logseq.UI.showMsg("Incremental Blocks migration failed. See console for details.", "error");
  }
}
