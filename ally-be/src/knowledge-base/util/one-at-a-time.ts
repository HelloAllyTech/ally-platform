/**
 * Runs jobs that share a key one after another, in the order they were asked for; jobs with
 * different keys still run side by side. A failed job never blocks the next one.
 *
 * The knowledge ingest uses it per document: two re-reads of the same document that overlap each
 * delete the other's passages (each ends by deleting "every other version"), which left the
 * document indexed with nothing in it. In one process only: two servers reading the same queue can
 * still overlap.
 */
export class OneAtATime {
  private readonly last = new Map<string, Promise<unknown>>();

  async run<T>(key: string, job: () => Promise<T>): Promise<T> {
    const before = this.last.get(key) ?? Promise.resolve();
    const mine = before.then(job, job);
    this.last.set(key, mine);
    try {
      return await mine;
    } finally {
      if (this.last.get(key) === mine) this.last.delete(key);
    }
  }
}
