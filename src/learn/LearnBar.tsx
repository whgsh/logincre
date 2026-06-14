import React from "react";
import { useAppDispatch, useAppSelector } from "../state/hooks";
import {
  archiveRep,
  convertRepToFsrs,
  doneRep,
  finishRep,
  getPriorityUpdates,
  Popover,
  popoverVisible,
  postponeRep,
  questionRep,
  stopLearning
} from "./learnSlice";
import PriorityComponent from "./PriorityComponent";
import PriorityPopover from "./PriorityPopover";
import ScheduleComponent from "./ScheduleComponent";
import SchedulePopover from "./SchedulePopover";
import ActionsPopover from "./ActionsPopover";
import QueuePopover from "./QueuePopover";
import SettingsComponent from "./SettingsComponent";
import * as theme from "../utils/theme";

export default function LearnBar() {
  const dispatch = useAppDispatch();
  const currentIbData = useAppSelector(state => state.learn.current);
  const popover = useAppSelector(state => state.learn.popover);
  let pollTimer: NodeJS.Timeout;
  
  React.useEffect(() => {
    // On a timer, get new priority updates. This is because
    // time spent on an ib increases priority.
    pollTimer = setInterval(() => dispatch(getPriorityUpdates()), 2000);
    return () => clearInterval(pollTimer);
  }, []);
  
  function quit() {
    dispatch(stopLearning());
  }

  let popoverView = <></>;
  let selfPos = 'self-center';
  if (popover == Popover.priority) {
    popoverView = <PriorityPopover />;
  } else if (popover == Popover.schedule) {
    popoverView = <SchedulePopover />;
  } else if (popover == Popover.actions) {
    popoverView = <ActionsPopover />;
    selfPos = 'self-start';
  } else if (popover == Popover.queue) {
    popoverView = <QueuePopover />;
    selfPos = 'self-end';
  }

  const scheduler = currentIbData?.ib.scheduler ?? "reading";
  const reps = currentIbData?.ib.reps ?? currentIbData?.ib.scheduling?.reps ?? 0;

  const buttonClass = "w-fit text-white py-1 px-2 border-b-2 rounded bg-primary/90 hover:bg-primary";
  const secondaryButtonClass = "w-fit py-1 px-2 border rounded hover:bg-secondary";
  const actionButtons = scheduler === "fsrs" ? (
    <>
      <button className={buttonClass} onClick={() => dispatch(finishRep({ type: "fsrs", rating: "again" }))}>Again</button>
      <button className={buttonClass} onClick={() => dispatch(finishRep({ type: "fsrs", rating: "hard" }))}>Hard</button>
      <button className={buttonClass} onClick={() => dispatch(finishRep({ type: "fsrs", rating: "good" }))}>Good</button>
      <button className={buttonClass} onClick={() => dispatch(finishRep({ type: "fsrs", rating: "easy" }))}>Easy</button>
      <button className={secondaryButtonClass} onClick={() => dispatch(postponeRep({ interval: 1 }))}>Later</button>
      <button className={secondaryButtonClass} onClick={() => dispatch(archiveRep())}>Archive</button>
    </>
  ) : (
    <>
      <button className={buttonClass} onClick={() => dispatch(finishRep({ type: "reading", action: "skimmed" }))}>Skimmed</button>
      <button className={buttonClass} onClick={() => dispatch(finishRep({ type: "reading", action: "processed" }))}>Processed</button>
      <button className={buttonClass} onClick={() => dispatch(finishRep({ type: "reading", action: "extracted" }))}>Extract</button>
      <button className={secondaryButtonClass} onClick={() => dispatch(questionRep())}>Question</button>
      <button className={secondaryButtonClass} onClick={() => dispatch(convertRepToFsrs("cloze"))}>Cloze</button>
      <button className={secondaryButtonClass} onClick={() => dispatch(postponeRep({ interval: 1 }))}>Later</button>
      <button className={secondaryButtonClass} onClick={() => dispatch(archiveRep())}>Archive</button>
      <button className={secondaryButtonClass} onClick={() => dispatch(doneRep())}>Done</button>
    </>
  );

  return (
    <div
      className="flex flex-col space-y-1"
      onMouseLeave={() => dispatch(popoverVisible(Popover.none))}
    >
      <div
        className={`w-fit ${selfPos} border border-2 bg-background rounded transition ease-out delay-75 ${popover != Popover.none ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'}`}
      >
        {popoverView}
      </div>

      <div
        className="border border-2 bg-background rounded-lg shadow-sm p-1 flex space-x-1 self-center"
        style={{
          //          backgroundColor: `var(--ls-secondary-background-color, var(--ls-secondary-background-color-plugin))`,
          color: `var(--ls-primary-text-color, var(--ls-primary-text-color-plugin))`,
          width: 'fit-content',
          //height: 40
        }}
      >
        <div
          className="flex space-x-1"
          onMouseEnter={() => dispatch(popoverVisible(Popover.none))}
        >
          {actionButtons}
        </div>

        <span className={`text-xs ${theme.TXT_MUTED} flex flex-col items-center justify-end`}>
          <i className="ti ti-repeat"></i>
          <span>{reps + 1}</span>
        </span>
        
        <button 
          className="w-fit text-white py-1 px-1 w-1/6 border-b-2 rounded flex hover:bg-secondary"
          onMouseEnter={() => dispatch(popoverVisible(Popover.actions))}
        >
          <i style={{fontSize: 20, color: 'gray'}} className="ti ti-dots-circle-horizontal self-center"></i>
        </button>
        
        {scheduler !== "fsrs" && <PriorityComponent />}

        {scheduler !== "fsrs" && <ScheduleComponent />}
        
        <SettingsComponent />
        
        <button 
          className="w-fit text-white py-1 px-1 w-1/6 border-b-2 rounded flex hover:bg-secondary"
          onMouseEnter={() => dispatch(popoverVisible(Popover.queue))}
        >
          <i style={{fontSize: 20, color: 'gray'}} className="ti ti-layout-list self-center"></i>
        </button>

        <button
          className="border rounded px-1 hover:bg-secondary"
          onClick={quit}
          onMouseEnter={() => dispatch(popoverVisible(Popover.none))}
        >
          Quit
        </button>
      </div>
    </div>
  )
}
