import { createAsyncThunk, createSlice, PayloadAction } from "@reduxjs/toolkit";
import { getPriorityUpdate, PriorityUpdate } from "../algorithm/priority";
import { AppDispatch, RootState } from "../state/store";
import { getBlockHierarchyContent } from "../utils/logseq";
import { nextInterval } from "../algorithm/scheduling";
import { addDays, todayMidnight } from "../utils/datetime";
import { logseq as PL } from "../../package.json";
import { BetaParams, FsrsReviewRating, IncrementalBlock, QueueItem, Timestamp } from "../types";
import Beta from "../algorithm/beta";
import { BlockEntity } from "@logseq/libs/dist/LSPlugin";
import { convertBlockToIb } from "../ib/create";
import { readIb, writeIbProperties } from "../db/ibRepository";
import { queryDueIbs } from "../db/ibQueries";
import { scoreQueueItem } from "../algorithm/queueScoring";
import { createNewFsrsState, scheduleFsrsReview } from "../algorithm/fsrsScheduler";
import { ReadingScheduleInput, scheduleReadingAction } from "../algorithm/readingScheduler";
import { appendReviewLog, ReviewLogEntry } from "../storage/reviewLogStore";

export enum Popover { none, priority, schedule, actions, queue }

export enum RepAction { 
  finish, // Rep finished, update priority and schedule
  postpone, // Move to another day, keep everything as is
  done, // Block is done, clean up and go to next rep
  next, // Simply pop the current ib, without action
}

// Detailed data on currently learning ib
export interface CurrentIBData {
  item: QueueItem,
  ib: IncrementalBlock,
  block: BlockEntity,
  start: Timestamp,
  contents: Record<string, string>,
  newContents: Record<string, string>,
  priorityUpdate?: PriorityUpdate,
  manualPriority?: number,
  manualInterval?: number,
  newPriority: BetaParams,
  newInterval: number
}

interface LearnState {
  learning: boolean,
  learnStart?: Timestamp,
  // Whether or not anki cards should be part of queue
  anki: boolean,
  queue: QueueItem[],
  busy: boolean,
  current: CurrentIBData | null,
  // Whether or not we have started listening for new block events, as the listener
  // should only be installed once.
  blockListenerActive: boolean,
  // Whether or not to auto ib when learning
  autoIb: boolean,
  popover: Popover
}

const initialState: LearnState = {
  learning: false,
  anki: false,
  queue: [],
  busy: false,
  current: null,
  blockListenerActive: false,
  autoIb: logseq.settings?.learnAutoIb as boolean ?? false,
  popover: Popover.none
}

const learnSlice = createSlice({
  name: 'learn',
  initialState,
  reducers: {
    learningStarted(state, action: PayloadAction<QueueItem[]>) {
      if (state.learning) return;
      state.learning = true;
      state.learnStart = (new Date()).getTime();
      state.queue = action.payload;
      // Assume listener activated on first learn
      if (!state.blockListenerActive) {
        state.blockListenerActive = true;
      }
    },
    learningEnded(state) {
      if (!state.learning) return;
      state.queue = [];
      state.current = null;
      state.learning = false;
      state.learnStart = undefined;
    },
    manuallyPrioritized(state, action: PayloadAction<number | null>) {
      if (!state.current) return;
      const priority = action.payload;
      state.current.manualPriority = priority ?? undefined;
      if (priority) {
        // Calculate updated params based on manual priority
        const newBeta = Beta.fromParams(state.current.ib.betaParams);
        newBeta.mean = priority;
        state.current.newPriority = newBeta.params;
      } else {
        // Calculate updated params based on priority update
        if (state.current.priorityUpdate) {
          const newBeta = Beta.fromParams(state.current.ib.betaParams);
          newBeta.applyPriorityUpdate(state.current.priorityUpdate);
          state.current.newPriority = newBeta.params;
        }
      }
    },
    manuallyScheduled(state, action: PayloadAction<number | null>) {
      if (!state.current) return;
      const interval = action.payload;
      state.current.manualInterval = interval ?? undefined;
      if (interval) {
        state.current.newInterval = interval;
      } else {
        state.current.newInterval = state.current.ib.scheduling ? nextInterval(state.current.ib) : 1;
      }
    },
    queueItemRemoved(state, action: PayloadAction<string>) {
      const uuid = action.payload;
      for (let i = 0; i < state.queue.length; i++) {
        if (state.queue[i].uuid == uuid) {
          state.queue.splice(i, 1);
          break;
        }
      }        
    },
    queueItemAdded(state, action: PayloadAction<QueueItem>) {
      const item = action.payload;
      for (let i = 0; i < state.queue.length; i++) {
        if (state.queue[i].priority < item.priority) {
          state.queue.splice(i, 0, item);
          break;
        }
      }  
    },
    popoverVisible(state, action: PayloadAction<Popover>) {
      state.popover = action.payload;
    }
  },
  extraReducers: builder => {
    builder
      .addCase(nextIb.pending, (state, action) => {
        state.busy = true;
      })
      .addCase(nextIb.fulfilled, (state, action) => {
        state.busy = false;
        if (state.current) {
          state.queue.shift();
        }
        state.current = action.payload;
      })
      .addCase(nextIb.rejected, (state, action) => {
        console.error('next ib rejected');
        state.busy = false;
      })
      .addCase(getPriorityUpdates.fulfilled, (state, action) => {
        state.current = action.payload;
      })
      .addCase(toggleAutoIb.fulfilled, (state, action) => {
        state.autoIb = action.payload;
      })
  }
});

export const { manuallyPrioritized, manuallyScheduled, queueItemAdded, queueItemRemoved, popoverVisible } = learnSlice.actions;

type FinishRepArgs =
  | { type: "fsrs"; rating: FsrsReviewRating }
  | { type: "reading"; action: ReadingScheduleInput["action"]; manualIntervalDays?: number };

function reviewLogId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
}

async function currentGraphName(): Promise<string> {
  const graph = await (logseq.App as any).getCurrentGraph?.();
  if (typeof graph === "string") return graph;
  return graph?.name ?? graph?.path ?? logseq.baseInfo?.id ?? "default";
}

async function appendCurrentReviewLog(
  current: CurrentIBData,
  entry: Omit<ReviewLogEntry, "id" | "graph" | "uuid" | "timestamp" | "kind">
) {
  await appendReviewLog({
    id: reviewLogId(),
    graph: await currentGraphName(),
    uuid: current.ib.uuid,
    timestamp: Date.now(),
    kind: current.ib.kind,
    durationMs: Date.now() - current.start,
    ...entry,
  });
}

function queueScore(ib: IncrementalBlock, now: Date): number {
  const base = scoreQueueItem(ib, now);
  const mode = logseq.settings?.queueMode as string ?? "balanced";
  if (mode === "memory-first" && ib.scheduler === "fsrs") return base + 100;
  if (mode === "reading-first" && ib.scheduler === "reading") return base + 100;
  return base;
}


/*
 * Some visual feedback is given to show that learning mode is on.
 */
async function reflectLearningChangedInGui(learning: boolean, dueIbUuid?: string) {
  // Toolbar button color
  const color = learning ? 'hotpink' : 'dimgrey';
  logseq.provideStyle(`
    #${PL.id} {
      color: ${color};
    }
  `);

  void dueIbUuid;
}

export const stopLearning = () => {
  return (dispatch: AppDispatch, getState: () => RootState) => {
    const state = getState();
    dispatch(learnSlice.actions.learningEnded());
    reflectLearningChangedInGui(false);
  }
}

export const startLearning = (type: 'due' | 'subset') => {
  return async (dispatch: AppDispatch, getState: () => RootState) => {
    let state = getState();
    const blockListenerActive = state.learn.blockListenerActive;
    
    // Build queue
    const now = new Date();
    const fsrsEnabled = logseq.settings?.fsrsEnabled as boolean ?? true;
    const dueIbs = (await queryDueIbs(now))
      .filter((ib) => fsrsEnabled || ib.scheduler !== "fsrs");
    const queue = [...dueIbs]
      .sort((a: IncrementalBlock, b: IncrementalBlock) => queueScore(b, now) - queueScore(a, now))
      .map<QueueItem>((ib: IncrementalBlock) => {
        return {
          type: ib.scheduler === "fsrs" ? "card" : "source",
          uuid: ib.uuid,
          priority: queueScore(ib, now),
          scheduler: ib.scheduler,
        };
      });
    dispatch(learnSlice.actions.learningStarted(queue));

    state = getState();
    if (state.learn.learning) { 
      reflectLearningChangedInGui(true);
      await dispatch(nextRep());

      if (!blockListenerActive) {
        logseq.DB.onChanged(async ({ blocks, txData, txMeta }) => {
          const state = getState();
          if (state.learn.learning && state.learn.autoIb && txMeta?.outlinerOp == 'insert-blocks') {
            for (const block of blocks) {
              await convertBlockToIb({
                uuid: block.uuid,
                block,
                backToEditing: true
              });
            }
          }
        });
      }
    }
  }
}

/*
Retrieves next ib from queue and updates state accordingly.
Does not clean up current ib, and therefore should not be
called directly, but as a final step of a repetition action.
*/
export const nextIb = createAsyncThunk<CurrentIBData | null, void, { state: RootState }>(
  'learn/nextIb', 
  async (_, { getState, dispatch }) => {
    let { learn } = getState();

    // Check if there's another element in the queue.
    // Since during review the current element stays at top of the queue,
    // the index that we have to check depends on if there's
    // currently an active element that is being reviewed or not.
    const getNextItem = (): QueueItem | undefined => learn.queue[learn.current ? 1 : 0];

    // If the next ib is a card, need to make sure that
    // we are in sync with anki queue.
    let nextItem = getNextItem();
    /*
    if (nextItem && learn.anki && nextItem.type == 'card') {
      try {
        // Check if any cards were reviewed during duration of current ib,
        // or, if first element in queue, since start time of learning.
        const since = learn.current?.start ?? learn.learnStart!;
        let reviews = await getDeckReviews(anki.deckName,
          toUnixTimestamp(since)
        );

        // Filter reviews to remove current card reviews, if they exist.
        // This happens when current qib is a card. Since finishRep
        // is responsible for handling the card, we can filter its reps.
        const currentCardId = learn.current?.qib.cardId;
        if (currentCardId) {
          reviews = reviews.filter((r) => r.cardID != currentCardId);
        }

        // Handle additional reviews made by user.
        // Check if the cards are no longer in filtered deck, and if so
        // remove from queue.
        if (reviews.length > 0) {
          const cards = await getCardData(reviews.map((r) => r.cardID));
          if (cards.length != reviews.length) {
            throw new Error('Could not get card data for one or more cards')
          }

          // Remove qibs of cards that have been reviewed and are no longer
          // in the deck.
          for (let i = 0; i < cards.length; i++) {
            const card = cards[i];
            if (card.deckName != anki.deckName) {
              dispatch(queueItemRemoved(card.fields.uuid.value as string));
              reviews.splice(i, 1);
            }
          }

          // The remainder of reviews pertain cards that have been reviewed
          // but are still in the deck. Since their due value no longer
          // corresponds to their priority order, we have to fix that.
          if (reviews.length > 0) {
            //@ts-ignore
            await dispatch(orderCardsInDeck({ by: 'queue' }));            
          }
          
        }
      } catch (e: any) {
        logseq.UI.showMsg('Anki error: ' + e.toString(), 'error');
        //@ts-ignore
        dispatch(stopLearning());
        throw e;
      }
    }
    */

    // Retrieve next qib's data.
    // Since the next qib may potentially have changed if it was a
    // reviewed card, re-get the next qib in line.
    let nextIbData: CurrentIBData | null = null;
    ({ learn } = getState());
    nextItem = getNextItem();
    
    if (nextItem) {
      // Get the next ib and its metadata.
      const block = await logseq.Editor.getBlock(nextItem.uuid, {includeChildren: false});
      if (!block) {
        //@ts-ignore
        dispatch(stopLearning());
        logseq.UI.showMsg('Block not found', 'error');
        return null;
      }
      const contents = await getBlockHierarchyContent(nextItem.uuid, 3);
      const ib = await readIb(block.uuid);
      if (!ib) {
        dispatch(queueItemRemoved(block.uuid));
        return null;
      }
      nextIbData = {
        item: nextItem,
        block,
        ib,
        start: (new Date()).getTime(),
        contents: contents,
        newContents: contents,
        newPriority: {...ib.betaParams},
        newInterval: ib.scheduling ? nextInterval(ib) : 1
      };
    }
    return nextIbData;
  },
  {
    condition: (_, { getState }) => {
      const { learn } = getState() as RootState;
      if (learn.busy) return false;
    }
  }
);

export const getPriorityUpdates = createAsyncThunk<CurrentIBData | null, void, { state: RootState }>(
  'learn/getPriorityUpdate', 
  async (_, { getState, dispatch }) => {
    const { learn } = getState();
    if (!learn.current) return null;
    const current: CurrentIBData = {...learn.current};
    current.newContents = await getBlockHierarchyContent(current.ib.uuid, 3);
    current.priorityUpdate = getPriorityUpdate(current);
    if (!current.manualPriority) {
      const newBeta = Beta.fromParams(current.ib.betaParams);
      newBeta.applyPriorityUpdate(current.priorityUpdate);
      current.newPriority = newBeta.params;
    }
    return current;
  },
  {
    condition: (_, { getState }) => {
      const { learn } = getState(); 
      if (learn.current == null) {
        return false;
      }
    }
  }
);

export const nextRep = () => {
  return async (dispatch: AppDispatch, getState: () => RootState) => {
    await dispatch(nextIb());
    await dispatch(getPriorityUpdates());

    const openIb = logseq.settings?.learnAutoOpen as boolean ?? true;
    if (openIb) {
      const { learn } = getState();
      if (learn.current) {
        logseq.App.pushState('page', { name: learn.current.item.uuid })
      }
    }
  }
}

export const finishRep = (opts?: FinishRepArgs) => {
  return async (dispatch: AppDispatch, getState: () => RootState) => {
    const { learn } = getState();
    let current = learn.current;
    
    if (current) {
      const reviewedAt = new Date();
      if (current.ib.scheduler === "fsrs") {
        const action = opts?.type === "fsrs" ? opts : null;
        if (!action) {
          logseq.UI.showMsg("FSRS cards require Again, Hard, Good, or Easy.", "warning");
          return;
        }
        const result = scheduleFsrsReview({
          ib: current.ib,
          rating: action.rating,
          reviewedAt,
        });
        await writeIbProperties(current.ib.uuid, {
          due: result.due,
          reps: result.reps,
          fsrs: result.fsrs,
          stage: current.ib.stage === "inbox" ? "memorize" : current.ib.stage,
        });
        await appendCurrentReviewLog(current, {
          scheduler: "fsrs",
          stageBefore: current.ib.stage,
          stageAfter: current.ib.stage === "inbox" ? "memorize" : current.ib.stage,
          rating: action.rating,
          dueBefore: current.ib.due,
          dueAfter: result.due,
          repsBefore: current.ib.reps,
          repsAfter: result.reps,
          fsrsBefore: current.ib.fsrs,
          fsrsAfter: result.fsrs,
        });
      } else {
        const action: Extract<FinishRepArgs, { type: "reading" }> = opts?.type === "reading"
          ? opts
          : { type: "reading", action: "processed" };
        const ib: IncrementalBlock = {
          ...current.ib,
          betaParams: current.newPriority,
          value: current.manualPriority ?? current.ib.value,
        };
        const result = scheduleReadingAction({
          ib,
          action: action.action,
          reviewedAt,
          manualIntervalDays: action.manualIntervalDays ?? current.manualInterval,
        });
        await writeIbProperties(current.ib.uuid, {
          due: result.due,
          stage: result.stage,
          value: result.value,
          reps: result.reps,
          betaParams: result.betaParams,
          reading: {
            interval: result.interval,
            multiplier: current.ib.reading?.multiplier ?? current.ib.scheduling?.multiplier,
          },
        });
        await appendCurrentReviewLog(current, {
          scheduler: "reading",
          stageBefore: current.ib.stage,
          stageAfter: result.stage,
          readingAction: action.action,
          dueBefore: current.ib.due,
          dueAfter: result.due,
          repsBefore: current.ib.reps,
          repsAfter: result.reps,
        });
      }
    }
    await dispatch(nextRep());
  }
}

/*
*/
export const postponeRep = ({ interval }: { interval: number }) => {
  return async (dispatch: AppDispatch, getState: () => RootState) => {
    const { learn } = getState();
    let current = learn.current;
    if (current) {
      const newDue = current.ib.scheduler === "fsrs"
        ? Date.now() + interval * 24 * 60 * 60 * 1000
        : addDays(todayMidnight(), interval).getTime();
      await writeIbProperties(current.ib.uuid, { due: newDue });
      await appendCurrentReviewLog(current, {
        scheduler: current.ib.scheduler === "fsrs" ? "fsrs" : "reading",
        stageBefore: current.ib.stage,
        stageAfter: current.ib.stage,
        readingAction: "postponed",
        dueBefore: current.ib.due,
        dueAfter: newDue,
        repsBefore: current.ib.reps,
        repsAfter: current.ib.reps,
      });
    }
    await dispatch(nextRep());
  }
}

export const archiveRep = () => {
  return async (dispatch: AppDispatch, getState: () => RootState) => {
    const { learn } = getState();
    const current = learn.current;
    if (current) {
      await writeIbProperties(current.ib.uuid, { stage: "archived", due: undefined });
      await appendCurrentReviewLog(current, {
        scheduler: current.ib.scheduler === "fsrs" ? "fsrs" : "reading",
        stageBefore: current.ib.stage,
        stageAfter: "archived",
        readingAction: "archived",
        dueBefore: current.ib.due,
        dueAfter: undefined,
        repsBefore: current.ib.reps,
        repsAfter: current.ib.reps,
      });
    }
    await dispatch(nextRep());
  }
}

export const questionRep = () => {
  return async (dispatch: AppDispatch, getState: () => RootState) => {
    const { learn } = getState();
    const current = learn.current;
    if (current) {
      await writeIbProperties(current.ib.uuid, {
        scheduler: "reading",
        kind: "question",
        stage: "test",
      });
      await appendCurrentReviewLog(current, {
        scheduler: "reading",
        stageBefore: current.ib.stage,
        stageAfter: "test",
        readingAction: "question",
        dueBefore: current.ib.due,
        dueAfter: current.ib.due,
        repsBefore: current.ib.reps,
        repsAfter: current.ib.reps,
      });
    }
    await dispatch(nextRep());
  }
}

export const convertRepToFsrs = (kind: "cloze" | "card" = "cloze") => {
  return async (dispatch: AppDispatch, getState: () => RootState) => {
    if (!(logseq.settings?.fsrsEnabled as boolean ?? true)) {
      logseq.UI.showMsg("FSRS scheduler is disabled in Incremental Blocks settings.", "warning");
      return;
    }
    const { learn } = getState();
    const current = learn.current;
    if (current) {
      const fsrs = createNewFsrsState({
        desiredRetention: logseq.settings?.fsrsDesiredRetention as number ?? 0.9,
      });
      const due = Date.now();
      await writeIbProperties(current.ib.uuid, {
        scheduler: "fsrs",
        kind,
        stage: "memorize",
        due,
        reps: current.ib.reps,
        fsrs,
      });
      await appendCurrentReviewLog(current, {
        scheduler: "reading",
        stageBefore: current.ib.stage,
        stageAfter: "memorize",
        readingAction: `convert-${kind}`,
        dueBefore: current.ib.due,
        dueAfter: due,
        repsBefore: current.ib.reps,
        repsAfter: current.ib.reps,
        fsrsAfter: fsrs,
      });
    }
    await dispatch(nextRep());
  }
}

export const laterRep = ({ next=true }: { next?: boolean }) => {
  return async (dispatch: AppDispatch, getState: () => RootState) => {
    const state = getState();
    if (state.learn.queue.length > 1) {
      const current = state.learn.current!;
      let priority = Beta.fromProps(current.ib.betaParams)!.sample({});
      if (priority > state.learn.queue[1].priority) {
        priority = Math.max(0., state.learn.queue[1].priority - 0.01);
      }
      const item = {...current.item, priority };
      dispatch(queueItemAdded(item));
    }
    if (next) {
      await dispatch(nextRep());
    }
  }
}

export const doneRep = (opts?: {}) => {
  return async (dispatch: AppDispatch, getState: () => RootState) => {
    const { learn } = getState();
    let current = learn.current;
    if (current) {
      await writeIbProperties(current.ib.uuid, { stage: "done", due: undefined });
      await appendCurrentReviewLog(current, {
        scheduler: current.ib.scheduler === "fsrs" ? "fsrs" : "reading",
        stageBefore: current.ib.stage,
        stageAfter: "done",
        readingAction: "done",
        dueBefore: current.ib.due,
        dueAfter: undefined,
        repsBefore: current.ib.reps,
        repsAfter: current.ib.reps,
      });
    }
    await dispatch(nextRep());
  }
}

export const toggleAutoIb = createAsyncThunk<boolean, boolean, { state: RootState }>(
  'learn/toggleAutoIb', 
  (toOn, { getState, dispatch }) => {
    logseq.updateSettings({ learnAutoIb: toOn });
    return toOn;
  },
  {
    condition: (toOn, { getState }) => {
      const { learn } = getState(); 
      if (learn.autoIb == toOn) {
        return false;
      }
    }
  }
);

export default learnSlice.reducer;
