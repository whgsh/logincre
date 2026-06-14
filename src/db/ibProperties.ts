export const IB_PROPS = {
  scheduler: "ib-scheduler",
  kind: "ib-kind",
  stage: "ib-stage",

  value: "ib-value",
  due: "ib-due",
  reps: "ib-reps",
  lastReview: "ib-last-review",

  betaA: "ib-a",
  betaB: "ib-b",
  interval: "ib-interval",
  multiplier: "ib-multiplier",

  fsrsState: "ib-fsrs-state",
  fsrsDifficulty: "ib-fsrs-difficulty",
  fsrsStability: "ib-fsrs-stability",
  fsrsElapsedDays: "ib-fsrs-elapsed-days",
  fsrsScheduledDays: "ib-fsrs-scheduled-days",
  fsrsLapses: "ib-fsrs-lapses",
  fsrsDesiredRetention: "ib-fsrs-desired-retention",

  sourceType: "ib-source-type",
  sourceUrl: "ib-source-url",
  sourcePath: "ib-source-path",
  sourceQuote: "ib-source-quote",
  readpoint: "ib-readpoint",

  pdfPage: "ib-pdf-page",
  pdfHighlightId: "ib-pdf-highlight-id",
  mediaStart: "ib-media-start",
  mediaEnd: "ib-media-end",
} as const;

export type IbPropertyName = typeof IB_PROPS[keyof typeof IB_PROPS];

export const IB_PROPERTY_NAMES = Object.values(IB_PROPS);
