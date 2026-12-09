import { describe, it, expect, vi } from "vitest";

import { changedPositions, isPermutationOf, nextCategorySortOrder, nextDeviceSortOrder, planReorder } from "./listOrder";

describe("isPermutationOf", () => {
  const current = ["a", "b", "c"];
  it("accepts a reordering of exactly the current ids", () => {
    expect(isPermutationOf(["c", "a", "b"], current)).toBe(true);
  });
  it("rejects a stale list: missing, extra, foreign or duplicated ids", () => {
    expect(isPermutationOf(["a", "b"], current)).toBe(false);
    expect(isPermutationOf(["a", "b", "c", "d"], current)).toBe(false);
    expect(isPermutationOf(["a", "b", "x"], current)).toBe(false);
    expect(isPermutationOf(["a", "a", "b"], current)).toBe(false);
  });
  it("rejects non-arrays and non-string entries", () => {
    expect(isPermutationOf(undefined, current)).toBe(false);
    expect(isPermutationOf("abc", current)).toBe(false);
    expect(isPermutationOf([1, 2, 3], ["1", "2", "3"])).toBe(false);
  });
});

describe("changedPositions", () => {
  it("numbers densely from 0 and resolves ties — the #119 case (all sortOrder 0)", () => {
    const current = new Map([["a", 0], ["b", 0], ["c", 0]]);
    expect(changedPositions(["b", "a", "c"], current)).toEqual([
      { id: "a", sortOrder: 1 },
      { id: "c", sortOrder: 2 },
    ]);
  });
  it("skips rows whose position does not change", () => {
    const current = new Map([["a", 0], ["b", 1], ["c", 2]]);
    expect(changedPositions(["a", "c", "b"], current)).toEqual([
      { id: "c", sortOrder: 1 },
      { id: "b", sortOrder: 2 },
    ]);
    expect(changedPositions(["a", "b", "c"], current)).toEqual([]);
  });
});

describe("next*SortOrder", () => {
  const db = (max: number | null) => {
    const aggregate = vi.fn(async () => ({ _max: { sortOrder: max } }));
    return { client: { device: { aggregate }, deviceCategory: { aggregate } } as never, aggregate };
  };
  it("puts a new row behind the last one", async () => {
    expect(await nextDeviceSortOrder(db(4).client, "u", "c")).toBe(5);
    expect(await nextCategorySortOrder(db(0).client, "u")).toBe(1);
  });
  it("starts at 0 in an empty list", async () => {
    expect(await nextDeviceSortOrder(db(null).client, "u", null)).toBe(0);
  });
  it("scopes devices to user + category and categories to the user's own ones", async () => {
    const d = db(1);
    await nextDeviceSortOrder(d.client, "u", null);
    expect(d.aggregate).toHaveBeenCalledWith({ where: { userId: "u", categoryId: null }, _max: { sortOrder: true } });
    const c = db(1);
    await nextCategorySortOrder(c.client, "u");
    expect(c.aggregate).toHaveBeenCalledWith({ where: { userId: "u", isBuiltIn: false }, _max: { sortOrder: true } });
  });
});

describe("planReorder", () => {
  const rows = [{ id: "a", sortOrder: 0 }, { id: "b", sortOrder: 0 }];
  it("returns the positions to write for a valid reordering", () => {
    expect(planReorder(["b", "a"], rows)).toEqual([{ id: "a", sortOrder: 1 }]);
  });
  it("returns null for a stale list", () => {
    expect(planReorder(["a"], rows)).toBeNull();
  });
});
