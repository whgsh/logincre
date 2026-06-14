import { createNewFsrsState } from "../algorithm/fsrsScheduler";
import { writeIbProperties } from "../db/ibRepository";

interface SelectionContext {
  blockUuid: string;
  content: string;
  selection: string;
  start?: number;
  end?: number;
}

let currentSelection: SelectionContext | null = null;

function eventOffset(event: any, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = event?.[key] ?? event?.range?.[key] ?? event?.selection?.[key];
    if (typeof value === "number") return value;
  }
  return undefined;
}

export function replaceSelectionByOffset(
  content: string,
  selection: string,
  replacement: string,
  start?: number,
  end?: number
): string | null {
  if (
    start != null &&
    end != null &&
    start >= 0 &&
    end >= start &&
    content.slice(start, end) === selection
  ) {
    return `${content.slice(0, start)}${replacement}${content.slice(end)}`;
  }

  const first = content.indexOf(selection);
  if (first === -1) return null;
  if (content.indexOf(selection, first + selection.length) !== -1) return null;
  return `${content.slice(0, first)}${replacement}${content.slice(first + selection.length)}`;
}

function selectionRect(): DOMRect | null {
  const selection = top?.window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  return selection.getRangeAt(0).getBoundingClientRect();
}

async function setParentReference(ctx: SelectionContext, childUuid: string): Promise<void> {
  const next = replaceSelectionByOffset(
    ctx.content,
    ctx.selection,
    `((${childUuid}))`,
    ctx.start,
    ctx.end
  );
  if (next != null && next !== ctx.content) {
    await logseq.Editor.updateBlock(ctx.blockUuid, next);
  }
}

async function createSelectionChild(
  props: {
    kind: "extract" | "cloze" | "question";
    stage: "elaborate" | "memorize" | "test";
    scheduler: "reading" | "fsrs";
    content: string;
    replaceParent?: boolean;
    sourceQuote?: string;
  }
): Promise<void> {
  if (!currentSelection) return;
  if (props.scheduler === "fsrs" && !(logseq.settings?.fsrsEnabled as boolean ?? true)) {
    await logseq.UI.showMsg("FSRS scheduler is disabled in Incremental Blocks settings.", "warning");
    return;
  }
  const ctx = currentSelection;
  const childUuid = await logseq.Editor.newBlockUUID();
  const child = await logseq.Editor.insertBlock(ctx.blockUuid, props.content, {
    focus: false,
    customUUID: childUuid,
  });
  if (!child) return;

  await writeIbProperties(childUuid, {
    scheduler: props.scheduler,
    kind: props.kind,
    stage: props.stage,
    value: logseq.settings?.defaultPriority as number ?? 0.5,
    reps: 0,
    betaParams: { a: 1, b: 1 },
    fsrs: props.scheduler === "fsrs"
      ? createNewFsrsState({
          desiredRetention: logseq.settings?.fsrsDesiredRetention as number ?? 0.9,
        })
      : undefined,
    source: props.sourceQuote ? { quote: props.sourceQuote } : undefined,
  });

  if (props.replaceParent) {
    await setParentReference(ctx, childUuid);
  }
}

function showSelectionMenu(): void {
  const rect = selectionRect();
  if (!rect) return;
  logseq.provideUI({
    key: "ib-selection-menu",
    path: "body",
    template: `
      <div
        class="bg-background border rounded shadow flex"
        style="position: fixed; left: ${rect.left}px; top: ${Math.max(0, rect.top - 36)}px; z-index: 99; font-size: 12px"
      >
        <button class="px-2 py-1 hover:bg-secondary" data-on-click="ibSelectionExtract">Extract</button>
        <button class="px-2 py-1 hover:bg-secondary" data-on-click="ibSelectionCloze">Cloze</button>
        <button class="px-2 py-1 hover:bg-secondary" data-on-click="ibSelectionQuestion">Question</button>
        <button class="px-2 py-1 hover:bg-secondary" data-on-click="ibSelectionQuote">Quote</button>
      </div>
    `,
  });
}

export function setupSelectionWorkflow(): void {
  const onInputSelectionEnd = (logseq.Editor as any).onInputSelectionEnd;
  if (typeof onInputSelectionEnd !== "function") return;

  logseq.provideModel({
    ibSelectionExtract() {
      createSelectionChild({
        kind: "extract",
        stage: "elaborate",
        scheduler: "reading",
        content: currentSelection?.selection ?? "",
        replaceParent: true,
      });
    },
    ibSelectionCloze() {
      const selection = currentSelection?.selection ?? "";
      createSelectionChild({
        kind: "cloze",
        stage: "memorize",
        scheduler: "fsrs",
        content: `{{cloze ${selection}}}`,
      });
    },
    ibSelectionQuestion() {
      createSelectionChild({
        kind: "question",
        stage: "test",
        scheduler: "reading",
        content: currentSelection?.selection ?? "",
      });
    },
    ibSelectionQuote() {
      const selection = currentSelection?.selection ?? "";
      createSelectionChild({
        kind: "extract",
        stage: "elaborate",
        scheduler: "reading",
        content: selection,
        sourceQuote: selection,
      });
    },
  });

  onInputSelectionEnd(async (event: any) => {
    const isEditing = await logseq.Editor.checkEditing();
    if (!isEditing) return;
    const selection = top?.window.getSelection()?.toString();
    if (!selection) return;
    const block = await logseq.Editor.getCurrentBlock();
    if (!block) return;
    const editingContent = await logseq.Editor.getEditingBlockContent();
    currentSelection = {
      blockUuid: block.uuid,
      content: editingContent || block.content,
      selection,
      start: eventOffset(event, ["start", "from", "anchorOffset"]),
      end: eventOffset(event, ["end", "to", "focusOffset"]),
    };
    showSelectionMenu();
  });
}
