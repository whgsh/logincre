export async function canUseDbGraph(): Promise<boolean> {
  try {
    await (logseq.App as any).getInfo?.();
  } catch (error) {
    console.warn("Could not read Logseq app info", error);
  }

  const missingDbApis =
    typeof (logseq.App as any).checkCurrentIsDbGraph !== "function" ||
    typeof logseq.DB?.datascriptQuery !== "function" ||
    typeof logseq.Editor?.getBlockProperties !== "function" ||
    typeof logseq.Editor?.upsertBlockProperty !== "function" ||
    typeof logseq.Editor?.removeBlockProperty !== "function";
  if (missingDbApis) {
    await logseq.UI.showMsg(
      "Incremental Blocks requires a Logseq version with DB graph APIs.",
      "warning",
      { timeout: 0 }
    );
    return false;
  }

  const isDb = await (logseq.App as any).checkCurrentIsDbGraph();
  if (!isDb) {
    await logseq.UI.showMsg(
      "Incremental Blocks now supports DB graph only. Please open a DB graph.",
      "warning",
      { timeout: 0 }
    );
    return false;
  }
  return true;
}
