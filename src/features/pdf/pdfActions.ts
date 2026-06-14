import { writeIbProperties } from "../../db/ibRepository";
import { openAsset } from "../../logseq/assets";

interface PdfHighlightPayload {
  path?: string;
  assetPath?: string;
  page?: number;
  pageNumber?: number;
  id?: string;
  highlightId?: string;
  text?: string;
  content?: string;
  quote?: string;
}

function highlightValue(payload: PdfHighlightPayload | undefined, key: keyof PdfHighlightPayload):
  any {
  return payload?.[key];
}

export async function extractPdfHighlightAsIb(payload?: PdfHighlightPayload): Promise<void> {
  const current = await logseq.Editor.getCurrentBlock();
  if (!current) {
    await logseq.UI.showMsg("Select a block before extracting a PDF highlight.", "warning");
    return;
  }

  const quote =
    highlightValue(payload, "quote") ??
    highlightValue(payload, "text") ??
    highlightValue(payload, "content") ??
    "";
  const sourcePath = highlightValue(payload, "path") ?? highlightValue(payload, "assetPath");
  const page = highlightValue(payload, "page") ?? highlightValue(payload, "pageNumber");
  const highlightId = highlightValue(payload, "highlightId") ?? highlightValue(payload, "id");
  const childUuid = await logseq.Editor.newBlockUUID();
  const child = await logseq.Editor.insertBlock(current.uuid, quote || "PDF highlight", {
    focus: false,
    customUUID: childUuid,
  });
  if (!child) return;

  await writeIbProperties(childUuid, {
    scheduler: "reading",
    kind: "pdf",
    stage: "extract",
    value: logseq.settings?.defaultPriority as number ?? 0.5,
    reps: 0,
    betaParams: { a: 1, b: 1 },
    source: {
      type: "pdf",
      path: sourcePath,
      quote,
      pdfPage: typeof page === "number" ? page : Number(page) || undefined,
      pdfHighlightId: highlightId,
    },
  });
}

export async function openSourcePdf(path?: string): Promise<void> {
  if (!path) return;
  await openAsset(path);
}

export function setupPdfActions(): void {
  logseq.App.registerCommandPalette({
    key: "ib-extract-pdf-highlight",
    label: "Extract PDF Highlight as Incremental Block",
  }, () => extractPdfHighlightAsIb());

  const registerHighlightContextMenuItem = (logseq.Editor as any).registerHighlightContextMenuItem;
  if (typeof registerHighlightContextMenuItem === "function") {
    registerHighlightContextMenuItem(
      "Extract PDF Highlight as Incremental Block",
      (payload: PdfHighlightPayload) => extractPdfHighlightAsIb(payload)
    );
  }
}
