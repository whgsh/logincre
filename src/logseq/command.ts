import { BlockEntity } from "@logseq/libs/dist/LSPlugin.user";
import { RENDERER_MACRO_NAME } from "../globals";
import { removePropsFromContent } from "../utils/logseq";
import { convertBlockToIb } from "../ib/create";
import { writeIbProperties } from "../db/ibRepository";
import { replaceSelectionByOffset } from "./selection";
import { createNewFsrsState } from "../algorithm/fsrsScheduler";

export async function onCreateIbCommand({ uuid }: { uuid: string }) {
  await convertBlockToIb({ uuid });
}

export async function onCreateIbShortcut() {
  const block = await logseq.Editor.getCurrentBlock();
  if (!block) return;
  await convertBlockToIb({ uuid: block.uuid, block })
}

export async function onCreatePbCommand({ uuid }: { uuid: string }) {
  await convertBlockToIb({ uuid, priorityOnly: true });
}

export async function onCreateIbWithSiblingsCommand({ uuid }: { uuid: string }) {
  // Siblings are children of parent block. 
  // However block data contains db id of parent rather than uuid.
  // Using getBlock with db id of page doesn't work.
  // So if top-level block (parent=page), get page blocks instead.
  const block = await logseq.Editor.getBlock(uuid);
  if (!block) return;
  let siblings: BlockEntity[];
  if (block.parent.id == block.page.id) {
    // Even with includeChildren doesn't return children.
    const page = await logseq.Editor.getPage(block.page.id, { includeChildren: true });
    if (!page) return;
    // Neither getPage nor getBlock works.. So just get page tree.
    siblings = await logseq.Editor.getPageBlocksTree(page.uuid);
  } else {
    const parentBlock = await logseq.Editor.getBlock(block.parent.id, { includeChildren: true });
    if (!parentBlock) return;
    siblings = parentBlock.children as BlockEntity[];
  }
  for (let sibling of siblings) {
    if (sibling.uuid == uuid) {
      // If this is the block the command was run on, dont pass the block itself
      // so that the editing content is retrieved.
      await convertBlockToIb({ uuid: sibling.uuid });
    } else {
      await convertBlockToIb({ uuid: sibling.uuid, block: sibling });
    }
  }
}

export async function onCreateIbWithChildrenCommand({ uuid }: { uuid: string }) {
}

export async function onCreateSelectedIbsCommand({ uuid }: { uuid: string }) {
  const selected = await logseq.Editor.getSelectedBlocks();
  if (!selected) return;
  for (const block of selected) {
    await convertBlockToIb({ uuid: block.uuid, block: block });
  }
}

export async function extractSelectionCommand() {
  const isEditing = await logseq.Editor.checkEditing();
  if (!isEditing) return;
  const selection = top?.window.getSelection()?.toString();
  if (!selection) return;
  const block = await logseq.Editor.getCurrentBlock();
  if (!block) return;
  const content = `${selection}`;
  const extractUuid = await logseq.Editor.newBlockUUID()
  const extractBlock = await logseq.Editor.insertBlock(block.uuid, content, { 
    focus: false, customUUID: extractUuid });
  if (!extractBlock) return;
  await writeIbProperties(extractUuid, {
    scheduler: "reading",
    kind: "extract",
    stage: "elaborate",
    value: logseq.settings?.defaultPriority as number ?? 0.5,
    reps: 0,
    betaParams: { a: 1, b: 1 },
  });
  const reffedContent = replaceSelectionByOffset(block.content, selection, `((${extractUuid}))`);
  if (reffedContent) await logseq.Editor.updateBlock(block.uuid, reffedContent);
}

export async function extractClozeCommand(asIb: boolean = true) {
  const isEditing = await logseq.Editor.checkEditing();
  if (!isEditing) return;
  const selection = top?.window.getSelection()?.toString();
  if (!selection) return;
  const block = await logseq.Editor.getCurrentBlock();
  if (!block) return;
  let content = removePropsFromContent(block.content);
  const replacedContent = replaceSelectionByOffset(content, selection, ` {{cloze ${selection}}} `);
  if (!replacedContent) {
    logseq.UI.showMsg("Selection is ambiguous; cloze was not created.", "warning");
    return;
  }
  content = replacedContent;
  if (asIb) {
    if (!(logseq.settings?.fsrsEnabled as boolean ?? true)) {
      logseq.UI.showMsg("FSRS scheduler is disabled in Incremental Blocks settings.", "warning");
      return;
    }
    const extractUuid = await logseq.Editor.newBlockUUID();
    const extractBlock = await logseq.Editor.insertBlock(block.uuid, content, {
      focus: false,
      customUUID: extractUuid,
    });
    if (!extractBlock) return;
    await writeIbProperties(extractUuid, {
      scheduler: "fsrs",
      kind: "cloze",
      stage: "memorize",
      value: logseq.settings?.defaultPriority as number ?? 0.5,
      reps: 0,
      betaParams: { a: 1, b: 1 },
      fsrs: createNewFsrsState({
        desiredRetention: logseq.settings?.fsrsDesiredRetention as number ?? 0.9,
      }),
    });
  } else {
    // Child block will be cloze card
    content = content.replace(RENDERER_MACRO_NAME, '');
    content = `${content} #card`;
    await logseq.Editor.insertBlock(block.uuid, content, { focus: false });
  }
}
