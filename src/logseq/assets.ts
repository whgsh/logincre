export interface GraphAsset {
  path?: string;
  name?: string;
  [key: string]: any;
}

export async function listCurrentGraphAssets(): Promise<GraphAsset[]> {
  const listFiles = (logseq.Assets as any).listFilesOfCurrentGraph;
  if (typeof listFiles !== "function") return [];
  return await listFiles();
}

export function makeAssetUrl(path: string): string | null {
  const makeUrl = (logseq.Assets as any).makeUrl;
  if (typeof makeUrl !== "function") return null;
  return makeUrl(path);
}

export async function openAsset(path: string): Promise<void> {
  const builtInOpen = (logseq.Assets as any).builtInOpen;
  if (typeof builtInOpen === "function") {
    await builtInOpen(path);
    return;
  }
  const openPDFViewer = (logseq.Editor as any).openPDFViewer;
  if (typeof openPDFViewer === "function") {
    await openPDFViewer(path);
  }
}
