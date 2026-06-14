export interface Ref {
  name: string,
  uuid: string,
  id: number
}

export interface Page {
  uuid: string,
  name: string,
  collection: string | null
}

export interface QueueItem {
  uuid: string,
  priority: number,
  type: 'source' | 'card',
  scheduler?: IbScheduler
}

// Simplified ib data just for queue purposes.
export interface QueueIb {
  id: number,
  uuid: string,
  content: string,
  priority: number,
  page: Page,
  pathRefs: Ref[],
  pageTags: Ref[],
  // pathRefs + pageTags
  refs: Ref[],
  // Anki card id 
  cardId?: number
}

export interface BetaParams {
  a: number,
  b: number
}

export interface Scheduling {
  multiplier: number;
  interval: number;
  reps: number;
  dueDate: number;
}

export interface MedData {
  start: number,
  end: number,
  volume?: number,
  rate?: number,
  loop?: boolean
}

export interface DocData {
  readpoint: number
}

export type ExtractData = DocData | MedData;

export type IbKind =
  | "source"
  | "extract"
  | "question"
  | "cloze"
  | "card"
  | "media"
  | "pdf";

export type IbStage =
  | "inbox"
  | "skim"
  | "extract"
  | "elaborate"
  | "test"
  | "memorize"
  | "archived"
  | "done";

export type IbScheduler = "reading" | "fsrs" | "legacy";

export type FsrsReviewRating = "again" | "hard" | "good" | "easy";

export interface FsrsState {
  state: "New" | "Learning" | "Review" | "Relearning";
  difficulty?: number;
  stability?: number;
  elapsedDays?: number;
  scheduledDays?: number;
  lapses?: number;
  lastReview?: number;
  desiredRetention?: number;
}

export interface MediaFragment {
  flag?: string;
  url?: string;
  format?: string;
  start?: number;
  end?: number;
  urlTimed?: string;
  volume?: number;
  rate?: number;
  loop?: boolean;
}

export interface IncrementalBlock {
  uuid: string,
  scheduler: IbScheduler,
  kind: IbKind,
  stage: IbStage,
  value: number,
  due?: number,
  reps: number,
  betaParams: BetaParams,
  reading?: {
    interval?: number,
    multiplier?: number
  },
  fsrs?: FsrsState,
  source?: {
    type?: string,
    url?: string,
    path?: string,
    quote?: string,
    readpoint?: string | number,
    pdfPage?: number,
    pdfHighlightId?: string,
    mediaStart?: number,
    mediaEnd?: number
  },
  sample?: number,
  scheduling?: Scheduling,
  extractData?: ExtractData
}

export declare type Timestamp = number;

// Filtering
export const equalities = ['>', '≥', '<', '≤', '='] as const;
export declare type Equality = typeof equalities[number];

export const eqToFun = new Map<Equality, (a: number, b: number) => boolean>([
  ['=', (a, b) => a == b],
  ['>', (a, b) => a > b],
  ['≥', (a, b) => a >= b],
  ['<', (a, b) => a < b],
  ['≤', (a, b) => a <= b]
]);

export const filterModes = ['and', 'or', 'not'] as const;
export declare type FilterMode = typeof filterModes[number];

// Null means no filter
export interface IbFilters {
  dueDate: Timestamp | null,
  dueDateEq: Equality,
  refs: Ref[] | null,
  refsMode: FilterMode,
  interval: number | null,
  intervalEq: Equality
}
