// Preloaded by .github/workflows/future-clock.yml (node --require): moves Date
// forward by CLOCK_OFFSET_SECONDS. The database of that job runs on the same
// offset, so a test that only passes before some date fails there first.
const offset = Number(process.env.CLOCK_OFFSET_SECONDS ?? 0) * 1000;
if (offset !== 0) {
  const Real = Date;
  class Shifted extends Real {
    constructor(...args) {
      if (args.length > 0) super(...args);
      else super(Real.now() + offset);
    }
    static now() {
      return Real.now() + offset;
    }
  }
  globalThis.Date = new Proxy(Shifted, { apply: () => new Shifted().toString() });
}
