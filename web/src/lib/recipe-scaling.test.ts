import { describe, expect, test } from "bun:test";
import {
  clampServings,
  computeServingsMultiplier,
  formatEffectiveServings,
  getNextPackageSnap,
  isPackageSnappable,
} from "./recipe-scaling";

describe("recipe scaling and package snapping", () => {
  test("supports flexible odd serving counts like 5 and respects baseServings > 24", () => {
    expect(computeServingsMultiplier(4, 5)).toBe(1.25);
    expect(clampServings(0, 4)).toBe(1);
    expect(clampServings(99, 4)).toBe(24);
    expect(clampServings(36, 36)).toBe(36);
    expect(computeServingsMultiplier(36, 36)).toBe(1);
    expect(formatEffectiveServings(4, 1.25)).toBe("5 servings");
    expect(formatEffectiveServings(4, 0.25)).toBe("1 serving");
  });

  test("snaps a 400g packaged ingredient to a 500g supermarket pack and recalculates servings", () => {
    const snap = getNextPackageSnap(
      { id: "pasta", name: "penne", quantity: 400, unit: "g", unitId: "metric-gram" },
      4,
      1,
      "metric",
    );

    expect(snap).not.toBeNull();
    expect(snap!.targetQuantity).toBe(500);
    expect(snap!.unitSymbol).toBe("g");
    expect(snap!.multiplier).toBeCloseTo(1.25, 4);
    expect(snap!.effectiveServings).toBe(5);
  });

  test("handles metric deciliter (dl) volumes converted from US cups cleanly", () => {
    const snap = getNextPackageSnap(
      { id: "broth", name: "chicken broth", quantity: 2, unit: "cup", unitId: "us-cup" },
      4,
      1,
      "metric",
    );

    expect(snap).not.toBeNull();
    expect(snap!.targetQuantity).toBe(500);
    expect(snap!.unitSymbol).toBe("ml");
    expect(snap!.effectiveServings).toBeGreaterThanOrEqual(1);
    expect(snap!.effectiveServings).toBeLessThanOrEqual(24);
  });

  test("snaps countable cans to the next whole can within serving bounds", () => {
    const snap = getNextPackageSnap(
      { id: "tom", name: "crushed tomatoes", quantity: 1, unit: "can", unitId: "count-can" },
      4,
      1.25,
      "metric",
    );

    expect(snap).not.toBeNull();
    expect(snap!.targetQuantity).toBe(2);
    expect(snap!.effectiveServings).toBe(8);
  });

  test("does not mark tiny seasonings or zero/null quantities as package-snappable", () => {
    expect(
      isPackageSnappable(
        { id: "salt", name: "salt", quantity: 5, unit: "g", unitId: "metric-gram" },
        4,
        1,
        "metric",
      ),
    ).toBe(false);
    expect(
      isPackageSnappable(
        { id: "pepper", name: "pepper", quantity: null, unit: null, unitId: null },
        4,
        1,
        "metric",
      ),
    ).toBe(false);
    expect(
      isPackageSnappable(
        { id: "zero", name: "water", quantity: 0, unit: "ml", unitId: "metric-milliliter" },
        4,
        1,
        "metric",
      ),
    ).toBe(false);
  });

  test("snaps fractional repeats like 4/3 cans to an exact pack without rounding drift and preserves high planned servings", () => {
    const snap = getNextPackageSnap(
      { id: "tom", name: "crushed tomatoes", quantity: 1, unit: "can", unitId: "count-can" },
      3,
      4 / 3,
      "original",
    );

    expect(snap).not.toBeNull();
    expect(snap!.targetQuantity).toBe(2);
    expect(snap!.multiplier).toBeCloseTo(2, 6);
    expect(snap!.effectiveServings).toBe(6);
    expect(clampServings(49, 4, 50)).toBe(49);
  });
});
