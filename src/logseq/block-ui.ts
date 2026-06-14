import { IncrementalBlock } from "../types";
import { dateDiffInDays, todayMidnight } from "../utils/datetime";

const sepDiv = `<div
  class="h-full"
  style="background: #00000015; width: 2px"
></div>`;

export function generateIbUI(ib: IncrementalBlock): string {
  const dueDays = ib.due != null ? dateDiffInDays(todayMidnight(), new Date(ib.due)) : null;
  const dueText = dueDays == null
    ? "unscheduled"
    : dueDays <= 0
      ? "due today"
      : `due in ${dueDays}d`;
  const value = ib.value.toFixed(2);

  // Document extract
  let extractHtml = '';
  if (!ib.extractData) {
  } else if ('readpoint' in ib.extractData) {
    console.log(ib);
    extractHtml = `    
    ${sepDiv}
    <button
      class="flex items-center rounded py-0.5 bg-base-4 hover:bg-secondary/70"
      style="font-size: .85rem"
      data-block-uuid="${ib.uuid}"
      data-on-click="openDoc"
    >
      <div class="flex px-1">
        <span>View extract</span>
      </div>
    </button>
    `;    
  }
  
  let html = `
  <button
    class="flex items-center rounded py-0.5 bg-base-4 hover:bg-secondary/70"
    style="font-size: .85rem"
    data-block-uuid="${ib.uuid}"
    data-on-click="toggleIbPopover"
  >
    <div class="flex font-semibold px-1">
      <span>IB</span>
    </div>
    ${sepDiv}
    <div class="flex px-1"><span>${ib.kind}</span></div>
    ${sepDiv}
    <div class="flex px-1"><span>${ib.stage}</span></div>
    ${sepDiv}
    <div class="flex px-1"><span>${dueText}</span></div>
    ${sepDiv}
    <div class="flex px-1"><span>value ${value}</span></div>
  </button>
  <button
    class="flex items-center rounded py-0.5 bg-base-4 hover:bg-secondary/70"
    style="font-size: .85rem"
    data-block-uuid="${ib.uuid}"
    data-on-click="startReviewBlock"
  >
    <div class="flex px-1"><span>Start review</span></div>
  </button>
  <button
    class="flex items-center rounded py-0.5 bg-base-4 hover:bg-secondary/70"
    style="font-size: .85rem"
    data-block-uuid="${ib.uuid}"
    data-on-click="convertBlockToFsrs"
  >
    <div class="flex px-1"><span>Convert to FSRS</span></div>
  </button>
  <button
    class="flex items-center rounded py-0.5 bg-base-4 hover:bg-secondary/70"
    style="font-size: .85rem"
    data-block-uuid="${ib.uuid}"
    data-on-click="archiveBlockIb"
  >
    <div class="flex px-1"><span>Archive</span></div>
  </button>
  ${extractHtml}
  `;
  return html;
}
