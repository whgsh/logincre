import { BlockEntity, PageEntity } from "@logseq/libs/dist/LSPlugin.user";
import Beta from "./algorithm/beta";
import { todayMidnight, dateDiffInDays } from "./utils/datetime";
import { getIbProperty, writeIbProperties } from "./db/ibRepository";
import { IB_PROPS } from "./db/ibProperties";

class IncrementalBlock {
  readonly uuid: string;
  readonly properties: Record<string, any>;
  readonly block: BlockEntity | null;
  readonly beta: Beta | null;
  readonly dueDate: Date | null;
  readonly sample: number | null;
  readonly multiplier: number;
  readonly interval: number | null;
  readonly reps: number | null;
  
  constructor(uuid: string, props: Record<string, any>, block?: BlockEntity) {
    this.uuid = uuid;
    this.properties = props;
    this.block = block ?? null;
    this.beta = Beta.fromProps(props);
    
    const due = new Date(parseFloat(getIbProperty(props, IB_PROPS.due)));
    if (due instanceof Date && !isNaN(due.getTime())) {
      this.dueDate = due;
    } else {
      this.dueDate = null;
    }

    const sample = parseFloat(getIbProperty(props, "ib-sample"));
    if (Beta.isValidSample(sample)) {
      this.sample = sample;
    } else if (this.beta) {
      // Should be the sample of today
      // this.sample = this.sampleAt(this.dueDate ?? todayMidnight());
      this.sample = this.sampleAt(todayMidnight());
    } else {
      this.sample = null;
    }

    const multiplier = parseFloat(getIbProperty(props, IB_PROPS.multiplier));
    if (typeof multiplier === 'number' && multiplier >= 1) {
      this.multiplier = multiplier;
    } else {
      this.multiplier = logseq.settings?.defaultMultiplier as number ?? 2.;
    }

    const reps = parseFloat(getIbProperty(props, IB_PROPS.reps));
    if (typeof reps === 'number' && reps >= 0 && Number.isInteger(reps)) {
      this.reps = reps;
    } else {
      this.reps = null;
    }

    const interval = parseFloat(getIbProperty(props, IB_PROPS.interval));
    if (typeof interval === 'number' && interval >= 0) {
      this.interval = interval;
    } else {
      this.interval = null;
    }
  }

  public sampleAt(date: Date) : number | null {
    if (!this.beta) return null;
    // Add uuid prefix as different ibs can have same beta.
    return this.beta.sample({ prefix: this.uuid, seedDate: date });
  }

  static async fromUuid(uuid: string, opts : { propsOnly?: boolean } = {}) {
    if (opts.propsOnly ?? true) {
      const props = await logseq.Editor.getBlockProperties(uuid);
      return new this(uuid, props);
    } else {
      const block = await logseq.Editor.getBlock(uuid);
      return this.fromBlock(block!);
    }
  }

  static fromBlock(block: BlockEntity) {
    return new this(block.uuid, block.properties ?? {}, block);
  }

  static fromPage(page: PageEntity) {
    return new this(page.uuid, page.properties ?? {});
  }

  public copy() : IncrementalBlock {
    if (this.block) return IncrementalBlock.fromBlock(this.block);
    return new IncrementalBlock(this.uuid, this.properties);
  }

  public dueDays(): number | null {
    if (!this.dueDate) return null;
    const today = todayMidnight();
    const diff = dateDiffInDays(today, this.dueDate);
    return diff;
  }

  public dueToday() : boolean {
    const dueDays = this.dueDays();
    if (dueDays == null) return false;
    return dueDays <= 0;
  }

  public async done() {
    await writeIbProperties(this.uuid, { stage: "done", due: undefined });
  }

  public get priorityOnly() : boolean {
    return this.dueDate == null || this.interval == null;
  }
}

export default IncrementalBlock;
