import { describe, expect, it } from "vitest";
import { byRecency, isStocked } from "./products";

const item = (name, extra) => ({ name, created_at: "2026-01-01T08:00:00", ...extra });
const order = (...products) => products.slice().sort(byRecency).map((p) => p.name);

describe("byRecency", () => {
  it("puts the most recently handled item first", () => {
    expect(
      order(
        item("Plywood", { last_recorded_at: "2026-11-02T10:00:00" }),
        item("Cement", { last_recorded_at: "2026-11-27T10:00:00" }),
        item("Hacksaw", { last_recorded_at: "2026-06-14T10:00:00" })
      )
    ).toEqual(["Cement", "Plywood", "Hacksaw"]);
  });

  it("falls back to the day an item was added when it has never been handled", () => {
    // A product the admin added this morning has no records at all, and it is the one
    // most likely to be rung up next — it must not sink below the whole catalogue.
    expect(
      order(
        item("Cement", { last_recorded_at: "2026-11-20T10:00:00" }),
        item("Tie Wire", { created_at: "2026-11-28T09:00:00" })
      )
    ).toEqual(["Tie Wire", "Cement"]);
  });

  it("orders by name when two items were handled at the same moment", () => {
    // Every line on one receipt shares its date, so this is the common case, not an edge.
    const when = "2026-11-27T10:00:00";
    expect(
      order(item("Sand", { last_recorded_at: when }), item("Gravel", { last_recorded_at: when }))
    ).toEqual(["Gravel", "Sand"]);
  });

  it("sorts an item with no dates at all last instead of throwing", () => {
    // The service worker's saved copy of /api/products outlives a deploy, so a till that
    // upgraded offline can be reading a list recorded before either field existed.
    expect(
      order({ name: "Unknown" }, item("Cement", { last_recorded_at: "2026-11-27T10:00:00" }))
    ).toEqual(["Cement", "Unknown"]);
  });
});

describe("isStocked", () => {
  it("is true for an item the shop stocks", () => {
    expect(isStocked({ is_active: true })).toBe(true);
  });

  it("is false only for an item explicitly switched off", () => {
    expect(isStocked({ is_active: false })).toBe(false);
  });

  it("treats a missing is_active as stocked", () => {
    // A product list the service worker saved before the column existed. Reading the absent
    // field as switched off would empty every picker on a till that upgraded offline.
    expect(isStocked({ name: "Cement" })).toBe(true);
  });
});
