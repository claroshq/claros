import { describe, expect, it, vi } from "vitest";
import { isTransientDbError, retryTransientDb } from "../src/transient-db.js";

const lost = () => new Error("Failed query: x", { cause: new Error("D1_ERROR: Network connection lost.") });

describe("transient database errors", () => {
  it("recognises D1 connection failures, also as a cause", () => {
    expect(isTransientDbError(lost())).toBe(true);
    expect(isTransientDbError(new Error("D1_ERROR: UNIQUE constraint failed"))).toBe(false);
    expect(isTransientDbError(null)).toBe(false);
  });

  it("retries them at most twice, and nothing else", async () => {
    const ok = vi.fn().mockRejectedValueOnce(lost()).mockResolvedValue("ok");
    expect(await retryTransientDb(ok, [0, 0])).toBe("ok");
    const always = vi.fn().mockRejectedValue(lost());
    await expect(retryTransientDb(always, [0, 0])).rejects.toThrow("Failed query");
    expect(always).toHaveBeenCalledTimes(3);
    const other = vi.fn().mockRejectedValue(new Error("no such table"));
    await expect(retryTransientDb(other, [0, 0])).rejects.toThrow("no such table");
    expect(other).toHaveBeenCalledTimes(1);
  });
});
