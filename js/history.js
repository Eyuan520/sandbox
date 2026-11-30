export class EditHistory {
  constructor(limit = 24) {
    this.limit = limit;
    this.past = [];
    this.future = [];
  }

  capture(world) {
    this.past.push(world.snapshot());
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  undo(world) {
    if (!this.past.length) return false;
    this.future.push(world.snapshot());
    world.restore(this.past.pop());
    return true;
  }

  redo(world) {
    if (!this.future.length) return false;
    this.past.push(world.snapshot());
    world.restore(this.future.pop());
    return true;
  }
}

export class Timeline {
  constructor(limit = 24, interval = 15) {
    this.limit = limit;
    this.interval = interval;
    this.frames = [];
  }

  reset(world) {
    this.frames = [world.snapshot()];
  }

  record(world) {
    if (world.tick % this.interval !== 0) return;
    this.frames.push(world.snapshot());
    if (this.frames.length > this.limit) this.frames.shift();
  }

  rewind(world, ticks = 90) {
    const target = world.tick - ticks;
    const older = this.frames.filter(frame => frame.tick < world.tick);
    if (!older.length) return false;
    const frame = older.findLast(item => item.tick <= target) || older[0];
    world.restore(frame);
    this.frames = this.frames.filter(item => item.tick <= frame.tick);
    return true;
  }

  get seconds() {
    if (this.frames.length < 2) return 0;
    return (this.frames.at(-1).tick - this.frames[0].tick) / 30;
  }
}
