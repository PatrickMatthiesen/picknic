import { describe, expect, test } from "bun:test";
import {
  assignComponentFilterKeys,
  cookingStorageKeyForScope,
  createNextSessionOnAdd,
  createNextSessionOnRemove,
  createNextSessionOnScale,
  createNextSessionOnStart,
  createNextSessionOnToggle,
  makeCookingItemId,
  makeCookingScope,
  parseCookingSession,
  type CookingTableItem,
} from "./cooking-session";

const mainItem: CookingTableItem = {
  itemId: makeCookingItemId("rec_1", null),
  recipeId: "rec_1",
  title: "Brown-Butter Gnocchi",
  componentLabel: null,
  baseServings: 4,
  multiplier: 1.25,
  ingredients: [{ id: "i1", name: "gnocchi", notes: null, quantity: 500, unit: "g", unitId: "metric-gram", component: null }],
  steps: [{ id: "s1", position: 1, instruction: "Pan fry gnocchi.", component: null, durationMinutes: 8, advanceNotice: false }],
};

const sideComponent: CookingTableItem = {
  itemId: makeCookingItemId("rec_2", "Garlic Crumbs"),
  recipeId: "rec_2",
  title: "Crispy Pasta",
  componentLabel: "Garlic Crumbs",
  baseServings: 4,
  multiplier: 1,
  ingredients: [{ id: "i2", name: "breadcrumbs", notes: null, quantity: 60, unit: "g", unitId: "metric-gram", component: "Garlic Crumbs" }],
  steps: [{ id: "s2", position: 1, instruction: "Toast crumbs.", component: "Garlic Crumbs", durationMinutes: 3, advanceNotice: false }],
};

describe("composable cooking table session", () => {
  test("starts a session with a main recipe and composes added sides/components without mutating originals", () => {
    const started = createNextSessionOnStart(mainItem, "2026-11-25T18:00:00.000Z");
    expect(started.items).toHaveLength(1);

    const composed = createNextSessionOnAdd(started, sideComponent);
    expect(composed.items).toHaveLength(2);
    expect(composed.items[1]!.componentLabel).toBe("Garlic Crumbs");

    const scaled = createNextSessionOnScale(composed, sideComponent.itemId, 2);
    expect(scaled.items[1]!.multiplier).toBe(2);
    expect(sideComponent.multiplier).toBe(1);
  });

  test("tracks checked ingredients and steps and cleans up when removing an item", () => {
    let session = createNextSessionOnStart(mainItem, "2026-11-25T18:00:00.000Z");
    session = createNextSessionOnAdd(session, sideComponent);
    session = createNextSessionOnToggle(session, "ingredient", `${sideComponent.itemId}::i2`);
    session = createNextSessionOnToggle(session, "step", `${mainItem.itemId}::s1`);

    expect(session.checkedIngredients).toEqual([`${sideComponent.itemId}::i2`]);
    expect(session.checkedSteps).toEqual([`${mainItem.itemId}::s1`]);

    const afterRemove = createNextSessionOnRemove(session, sideComponent.itemId);
    expect(afterRemove.items).toHaveLength(1);
    expect(afterRemove.checkedIngredients).toEqual([]);
    expect(afterRemove.checkedSteps).toEqual([`${mainItem.itemId}::s1`]);
  });

  test("parses invalid storage payloads safely to an empty session", () => {
    expect(parseCookingSession("not-json").items).toEqual([]);
    expect(parseCookingSession(null).items).toEqual([]);
  });

  test("keeps component checkmarks when removing its full recipe", () => {
    const component = { ...mainItem, itemId: makeCookingItemId(mainItem.recipeId, "Sauce"), componentLabel: "Sauce" };
    const composed = createNextSessionOnAdd(createNextSessionOnStart(mainItem), component);
    const ingredientKey = `${component.itemId}::i1`;
    const stepKey = `${component.itemId}::s1`;
    const checkedIngredient = createNextSessionOnToggle(composed, "ingredient", ingredientKey);
    const checkedStep = createNextSessionOnToggle(checkedIngredient, "step", stepKey);
    const remaining = createNextSessionOnRemove(checkedStep, mainItem.itemId);

    expect(remaining.checkedIngredients).toEqual([ingredientKey]);
    expect(remaining.checkedSteps).toEqual([stepKey]);
  });

  test("isolates storage keys per authenticated user and household scope and preserves distinct component ids", () => {
    const scopeA = makeCookingScope("user-a", "house-1");
    const scopeB = makeCookingScope("user-b", "house-1");
    const scopeA2 = makeCookingScope("user-a", "house-2");
    expect(cookingStorageKeyForScope(scopeA)).not.toBe(cookingStorageKeyForScope(scopeB));
    expect(cookingStorageKeyForScope(scopeA)).not.toBe(cookingStorageKeyForScope(scopeA2));
    expect(makeCookingItemId("rec_1", "comp-1")).not.toBe(makeCookingItemId("rec_1", "comp-2"));
  });

  test("pairs disjoint editor ingredient/step component ids by name while keeping duplicate names distinct", () => {
    const singleIng = assignComponentFilterKeys([{ key: "ingredient-component-initial", component: "Main" }]);
    const singleStep = assignComponentFilterKeys([{ key: "instruction-component-initial", component: "" }]);
    expect(singleIng[0]!.filterKey).toBe(singleStep[0]!.filterKey);

    const multiIng = assignComponentFilterKeys([
      { key: "ingredient-component-1", component: "Filling" },
      { key: "ingredient-component-2", component: "Filling" },
      { key: "ingredient-component-3", component: "Glaze" },
    ]);
    const multiStep = assignComponentFilterKeys([
      { key: "instruction-component-1", component: "Filling" },
      { key: "instruction-component-2", component: "Filling" },
      { key: "instruction-component-3", component: "Glaze" },
    ]);
    expect(multiIng.map((g) => g.filterKey)).toEqual(["filling#0", "filling#1", "glaze#0"]);
    expect(multiStep.map((g) => g.filterKey)).toEqual(["filling#0", "filling#1", "glaze#0"]);
  });
});
