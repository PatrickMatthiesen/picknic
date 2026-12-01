import { formatMeasurement, getUnitById, resolveUnit, type MeasurementPreference } from "@/lib/units";

export const MIN_RECIPE_SERVINGS = 1;
export const MAX_RECIPE_SERVINGS = 24;
export const MAX_PLANNED_SERVINGS = 100;

export type ScalableIngredient = {
  id: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  unitId?: string | null;
};

export type PackageSnapSuggestion = {
  ingredientId: string;
  ingredientName: string;
  targetQuantity: number;
  unitSymbol: string;
  multiplier: number;
  effectiveServings: number;
};

const METRIC_MASS_PACKS = [200, 250, 300, 400, 500, 750, 1000, 1500, 2000] as const;
const METRIC_VOLUME_PACKS = [250, 400, 500, 750, 1000, 1500, 2000] as const;
const US_OZ_PACKS = [8, 12, 16, 24, 32] as const;
const US_LB_PACKS = [0.5, 1, 1.5, 2, 3, 4] as const;

export function getMaxServings(baseServings: number, currentServings = 0): number {
  const safeBase = Number.isFinite(baseServings) && baseServings > 0 ? Math.round(baseServings) : MIN_RECIPE_SERVINGS;
  const safeCurrent = Number.isFinite(currentServings) && currentServings > 0 ? Math.ceil(currentServings) : 0;
  return Math.max(MAX_RECIPE_SERVINGS, safeBase, Math.min(MAX_PLANNED_SERVINGS, safeCurrent));
}

export function clampServings(value: number, baseServings = MAX_RECIPE_SERVINGS, maxOverride = 0): number {
  if (!Number.isFinite(value)) return MIN_RECIPE_SERVINGS;
  return Math.min(getMaxServings(baseServings, maxOverride), Math.max(MIN_RECIPE_SERVINGS, Math.round(value)));
}

export function computeServingsMultiplier(baseServings: number, targetServings: number): number {
  const safeBase = baseServings > 0 ? baseServings : 1;
  return clampServings(targetServings, safeBase) / safeBase;
}

export function formatEffectiveServings(baseServings: number, multiplier: number): string {
  const safeBase = baseServings > 0 ? baseServings : 1;
  const exact = safeBase * multiplier;
  const rounded = Math.round(exact * 10) / 10;
  const display = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(/\.0$/, "");
  return `${display} ${rounded === 1 ? "serving" : "servings"}`;
}

function pickNextPackInBounds(
  currentValue: number,
  packs: readonly number[],
  baseServings: number,
  currentMultiplier: number,
): number | null {
  const safeBase = baseServings > 0 ? baseServings : 1;
  const maxServ = getMaxServings(safeBase);
  const valid = packs.filter((pack) => {
    const eff = safeBase * currentMultiplier * (pack / currentValue);
    return eff >= MIN_RECIPE_SERVINGS && eff <= maxServ;
  });
  if (valid.length === 0) return null;
  const nextUp = valid.find((pack) => pack > currentValue * 1.01);
  if (nextUp !== undefined) return nextUp;
  const first = valid[0]!;
  return Math.abs(first - currentValue) > currentValue * 0.01 ? first : null;
}

/**
 * Computes a sensible next supermarket package size for a scalable ingredient
 * (e.g. 400 g -> 500 g pasta/meat pack, 1.25 cans -> 2 cans, 14 oz -> 16 oz).
 * Returns null for tiny seasonings, unmeasured ingredients, or when no in-bounds pack differs.
 */
export function getNextPackageSnap(
  ingredient: ScalableIngredient,
  baseServings: number,
  currentMultiplier: number,
  preference: MeasurementPreference,
): PackageSnapSuggestion | null {
  if (ingredient.quantity == null || ingredient.quantity <= 0) return null;

  const formatted = formatMeasurement(
    ingredient.quantity,
    ingredient.unit,
    ingredient.unitId,
    preference,
    currentMultiplier,
  );
  const displayQty = formatted.rawQuantity ?? formatted.quantity;
  const unit = getUnitById(formatted.unitId) ?? resolveUnit(formatted.unitSymbol ?? ingredient.unit);
  if (displayQty == null || displayQty <= 0 || !unit) return null;

  let ratio: number | null = null;
  let targetQuantity: number | null = null;
  let unitSymbol = formatted.unitSymbol ?? unit.symbol;

  if ((unit.id === "metric-gram" && displayQty >= 100) || (unit.id === "metric-kilogram" && displayQty >= 0.2)) {
    const grams = unit.id === "metric-kilogram" ? displayQty * 1000 : displayQty;
    const nextGrams = pickNextPackInBounds(grams, METRIC_MASS_PACKS, baseServings, currentMultiplier);
    if (nextGrams !== null) {
      ratio = nextGrams / grams;
      targetQuantity = nextGrams >= 1000 ? nextGrams / 1000 : nextGrams;
      unitSymbol = nextGrams >= 1000 ? "kg" : "g";
    }
  } else if (
    (unit.id === "metric-milliliter" && displayQty >= 150)
    || (unit.id === "metric-deciliter" && displayQty >= 1.5)
    || (unit.id === "metric-liter" && displayQty >= 0.2)
  ) {
    const ml = unit.id === "metric-liter" ? displayQty * 1000 : unit.id === "metric-deciliter" ? displayQty * 100 : displayQty;
    const nextMl = pickNextPackInBounds(ml, METRIC_VOLUME_PACKS, baseServings, currentMultiplier);
    if (nextMl !== null) {
      ratio = nextMl / ml;
      targetQuantity = nextMl >= 1000 ? nextMl / 1000 : nextMl;
      unitSymbol = nextMl >= 1000 ? "l" : "ml";
    }
  } else if (unit.id === "us-ounce" && displayQty >= 4) {
    const nextOz = pickNextPackInBounds(displayQty, US_OZ_PACKS, baseServings, currentMultiplier);
    if (nextOz !== null) {
      ratio = nextOz / displayQty;
      targetQuantity = nextOz;
      unitSymbol = "oz";
    }
  } else if (unit.id === "us-pound" && displayQty >= 0.25) {
    const nextLb = pickNextPackInBounds(displayQty, US_LB_PACKS, baseServings, currentMultiplier);
    if (nextLb !== null) {
      ratio = nextLb / displayQty;
      targetQuantity = nextLb < 1 ? Math.round(nextLb * 16) : nextLb;
      unitSymbol = nextLb < 1 ? "oz" : "lb";
    }
  } else if (unit.id === "count-can" || unit.id === "count-loaf") {
    const countPacks = [1, 2, 3, 4, 5, 6] as const;
    const nextCount = pickNextPackInBounds(displayQty, countPacks, baseServings, currentMultiplier);
    if (nextCount !== null) {
      ratio = nextCount / displayQty;
      targetQuantity = nextCount;
      unitSymbol = unit.symbol;
    }
  }

  if (ratio === null || targetQuantity === null) return null;

  const nextMultiplier = currentMultiplier * ratio;
  const safeBase = baseServings > 0 ? baseServings : 1;

  return {
    ingredientId: ingredient.id,
    ingredientName: ingredient.name,
    targetQuantity,
    unitSymbol,
    multiplier: nextMultiplier,
    effectiveServings: Math.round(safeBase * nextMultiplier * 10) / 10,
  };
}

export function isPackageSnappable(
  ingredient: ScalableIngredient,
  baseServings: number,
  currentMultiplier: number,
  preference: MeasurementPreference,
): boolean {
  return getNextPackageSnap(ingredient, baseServings, currentMultiplier, preference) !== null;
}
