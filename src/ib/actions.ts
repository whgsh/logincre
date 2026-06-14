import { IncrementalBlock } from "../types";
import { writeIbProperties } from "../db/ibRepository";

export async function doneIb(ib: IncrementalBlock) {
  await writeIbProperties(ib.uuid, { stage: "done", due: undefined });
}
