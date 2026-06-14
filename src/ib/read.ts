import { IncrementalBlock } from "../types";
import { parseIbProperties, readIb } from "../db/ibRepository";

/*
 * Block recognized as ib if at least a and b properties.
 */
export function ibFromProperties(uuid: string, props: Record<string, any>): IncrementalBlock | null {
  return parseIbProperties(uuid, props);
}

export async function ibFromUuid(uuid: string): Promise<IncrementalBlock | null> {
  return readIb(uuid);
}
