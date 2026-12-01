"use client";

import { BellRing, CalendarPlus, Check, ChefHat, Clock3, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { IngredientMeasurement, useMeasurementPreference } from "@/app/_components/ingredient-measurement";
import { IngredientUnitSelector } from "@/app/_components/ingredient-unit-selector";
import {
  addCookingItem,
  assignComponentFilterKeys,
  getCookingSessionServerSnapshot,
  getCookingSessionSnapshot,
  makeCookingItemId,
  setActiveCookingScope,
  startCookingItem,
  subscribeCookingSession,
  type CookingTableItem,
} from "@/lib/cooking-session";
import {
  clampServings,
  computeServingsMultiplier,
  formatEffectiveServings,
  getMaxServings,
  getNextPackageSnap,
  MIN_RECIPE_SERVINGS,
  type PackageSnapSuggestion,
} from "@/lib/recipe-scaling";

export type DetailIngredient = {
  id: string;
  name: string;
  notes: string | null;
  quantity: number | null;
  unit: string | null;
  unitId: string | null;
};

export type DetailIngredientGroup = {
  component: string;
  ingredients: DetailIngredient[];
  key: string;
};

export type DetailStep = {
  id: string;
  instruction: string;
  durationMinutes: number | null;
  advanceNotice: boolean;
  position: number;
};

export type DetailStepGroup = {
  component: string;
  durationMinutes: number;
  key: string;
  steps: DetailStep[];
};

export function RecipeIngredientsClient({
  addSelected,
  baseServings,
  cookingScope,
  groups,
  heroPhoto,
  heroSubtitle,
  heroTitle,
  heroMeta,
  notes,
  planHref,
  recipeId,
  recipeRevisionId,
  secondaryActions,
  stepGroups,
  totalTimeMinutes,
}: {
  addSelected: (data: FormData) => void | Promise<void>;
  baseServings: number;
  cookingScope: string;
  groups: DetailIngredientGroup[];
  heroPhoto?: ReactNode;
  heroSubtitle?: string | null;
  heroTitle: string;
  heroMeta: ReactNode;
  notes?: string | null;
  planHref: string;
  recipeId: string;
  recipeRevisionId: string;
  secondaryActions: ReactNode;
  stepGroups: DetailStepGroup[];
  totalTimeMinutes?: number | null;
}) {
  const router = useRouter();
  const maxServings = getMaxServings(baseServings);
  const [preference, setPreference] = useMeasurementPreference();

  useEffect(() => {
    setActiveCookingScope(cookingScope);
  }, [cookingScope]);

  const cookingSession = useSyncExternalStore(
    subscribeCookingSession,
    () => getCookingSessionSnapshot(cookingScope),
    getCookingSessionServerSnapshot,
  );
  const [targetServings, setTargetServings] = useState<number>(() => clampServings(baseServings, baseServings));
  const [customMultiplier, setCustomMultiplier] = useState<number | null>(null);
  const [anchoredPack, setAnchoredPack] = useState<PackageSnapSuggestion | null>(null);
  const [activeComponent, setActiveComponent] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());

  const safeBase = baseServings > 0 ? baseServings : 1;
  const multiplier = customMultiplier ?? computeServingsMultiplier(safeBase, targetServings);
  const effectiveServingsValue = Math.round(safeBase * multiplier * 10) / 10;

  const keyedIngredientGroups = useMemo(() => assignComponentFilterKeys(groups), [groups]);
  const keyedStepGroups = useMemo(() => assignComponentFilterKeys(stepGroups), [stepGroups]);

  const componentFilters = useMemo(() => {
    const seen = new Set<string>();
    const items: Array<{ id: string; label: string }> = [];
    for (const g of keyedIngredientGroups) {
      if (!seen.has(g.filterKey)) {
        seen.add(g.filterKey);
        items.push({ id: g.filterKey, label: g.displayLabel });
      }
    }
    for (const g of keyedStepGroups) {
      if (!seen.has(g.filterKey)) {
        seen.add(g.filterKey);
        items.push({ id: g.filterKey, label: g.displayLabel });
      }
    }
    return items;
  }, [keyedIngredientGroups, keyedStepGroups]);

  const showComponentTabs = componentFilters.length > 1;
  const visibleIngredientGroups = activeComponent === null
    ? keyedIngredientGroups
    : keyedIngredientGroups.filter((g) => g.filterKey === activeComponent);
  const visibleStepGroups = activeComponent === null
    ? keyedStepGroups
    : keyedStepGroups.filter((g) => g.filterKey === activeComponent);

  const hasSnappableIngredient = useMemo(
    () =>
      groups.some((group) =>
        group.ingredients.some((ing) => getNextPackageSnap(ing, safeBase, multiplier, preference) !== null),
      ),
    [groups, safeBase, multiplier, preference],
  );

  function stepServings(delta: number) {
    const current = Math.round(effectiveServingsValue);
    setAnchoredPack(null);
    setCustomMultiplier(null);
    setTargetServings(clampServings(current + delta, safeBase));
  }

  function handlePackSnap(ingredient: DetailIngredient) {
    const suggestion = getNextPackageSnap(ingredient, safeBase, multiplier, preference);
    if (!suggestion) return;
    setAnchoredPack(suggestion);
    setCustomMultiplier(suggestion.multiplier);
    setTargetServings(clampServings(suggestion.effectiveServings, safeBase));
  }

  function toggleIngredient(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const activeComponentLabel = activeComponent === null
    ? null
    : componentFilters.find((c) => c.id === activeComponent)?.label ?? null;

  const currentCookingItemId = makeCookingItemId(recipeId, activeComponent);
  const hasActiveCooking = cookingSession.items.length > 0;
  const alreadyInCooking = cookingSession.items.some((item) => item.itemId === currentCookingItemId);

  function buildCookingItem(): CookingTableItem {
    return {
      itemId: currentCookingItemId,
      recipeId,
      recipeRevisionId,
      title: heroTitle,
      componentLabel: activeComponentLabel,
      baseServings: safeBase,
      multiplier,
      ingredients: visibleIngredientGroups.flatMap((group) =>
        group.ingredients.map((ing) => ({
          id: ing.id,
          name: ing.name,
          notes: ing.notes,
          quantity: ing.quantity,
          unit: ing.unit,
          unitId: ing.unitId,
          component: group.component || null,
        })),
      ),
      steps: visibleStepGroups
        .flatMap((group) =>
          group.steps.map((step) => ({
            id: step.id,
            position: step.position,
            instruction: step.instruction,
            component: group.component || null,
            durationMinutes: step.durationMinutes,
            advanceNotice: step.advanceNotice,
          })),
        )
        .sort((left, right) => left.position - right.position),
    };
  }

  function handleStartOrAddCooking() {
    const item = buildCookingItem();
    if (hasActiveCooking) {
      addCookingItem(item, cookingScope);
    } else {
      startCookingItem(item, cookingScope);
    }
    router.push("/cook");
  }

  const servingsAnnotation = `for ${formatEffectiveServings(safeBase, multiplier).replace(/\s*servings?$/i, "")}`;

  return (
    <>
      <section className={heroPhoto ? "recipe-detail-hero" : "recipe-detail-hero is-no-photo"}>
        <div className="recipe-hero-copy">
          <h1 className="recipe-hero-title">{heroTitle}</h1>
          {heroSubtitle ? <p className="recipe-hero-desc">{heroSubtitle}</p> : null}
          {heroMeta}
          <div className="recipe-hero-actions">
            {alreadyInCooking ? (
              <Link className="app-theme-primary-button" href="/cook">
                <ChefHat aria-hidden="true" size={16} /> Return to cooking
              </Link>
            ) : (
              <button className="app-theme-primary-button" onClick={handleStartOrAddCooking} type="button">
                {hasActiveCooking ? <Plus aria-hidden="true" size={16} /> : <ChefHat aria-hidden="true" size={16} />}
                {hasActiveCooking
                  ? activeComponentLabel
                    ? `Add ${activeComponentLabel} to cooking`
                    : "Add to cooking"
                  : activeComponentLabel
                    ? `Start cooking ${activeComponentLabel}`
                    : "Start cooking"}
              </button>
            )}
            <Link className="app-theme-secondary-button" href={planHref}>
              <CalendarPlus aria-hidden="true" size={16} /> + This week
            </Link>
            {secondaryActions}
          </div>
        </div>
        {heroPhoto}
      </section>

      <div className="recipe-controls">
        {showComponentTabs ? (
          <div className="recipe-comp-tabs" role="group" aria-label="Recipe components">
            <button
              aria-pressed={activeComponent === null}
              className={activeComponent === null ? "recipe-comp-tab is-active" : "recipe-comp-tab"}
              onClick={() => setActiveComponent(null)}
              type="button"
            >
              Full dish
            </button>
            {componentFilters.map((comp) => (
              <button
                aria-pressed={activeComponent === comp.id}
                className={activeComponent === comp.id ? "recipe-comp-tab is-active" : "recipe-comp-tab"}
                key={comp.id || "__main__"}
                onClick={() => setActiveComponent(comp.id)}
                type="button"
              >
                {comp.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="recipe-control-group">
          <IngredientUnitSelector onChange={setPreference} preference={preference} />

          <div className="recipe-servings-stepper" role="group" aria-label="Servings">
            <button
              aria-label="Decrease servings"
              disabled={effectiveServingsValue <= MIN_RECIPE_SERVINGS}
              onClick={() => stepServings(-1)}
              type="button"
            >
              −
            </button>
            <span>{formatEffectiveServings(safeBase, multiplier)}</span>
            <button
              aria-label="Increase servings"
              disabled={effectiveServingsValue >= maxServings}
              onClick={() => stepServings(1)}
              type="button"
            >
              +
            </button>
          </div>
        </div>
      </div>

      {anchoredPack ? (
        <div className="recipe-pack-banner" role="status">
          <span>
            Matched to <strong>{anchoredPack.targetQuantity} {anchoredPack.unitSymbol} {anchoredPack.ingredientName}</strong>{" "}
            (~{formatEffectiveServings(safeBase, multiplier)}).
          </span>
          <button
            onClick={() => {
              setAnchoredPack(null);
              setCustomMultiplier(null);
              setTargetServings(clampServings(safeBase, safeBase));
            }}
            type="button"
          >
            Reset to {safeBase}
          </button>
        </div>
      ) : null}

      <form action={addSelected} id="recipe-groceries-form">
        <div className="paper-sheet recipe-notebook-spread">
          <aside className="notebook-page notebook-page-left">
            <header className="paper-sheet-header">
              <h2>Ingredients</h2>
              <span className="paper-sheet-count">{servingsAnnotation}</span>
            </header>
            <div className="notebook-ruled paper-ruled-ingredients">
              {visibleIngredientGroups.map((group) => (
                <section className="recipe-ingredient-group" key={group.key}>
                  {groups.length > 1 && group.component ? (
                    <h3 className="recipe-ingredient-group-title">{group.component}</h3>
                  ) : null}
                  <ul className="recipe-ingredient-list">
                    {group.ingredients.map((ingredient) => {
                      const snapSuggestion = getNextPackageSnap(ingredient, safeBase, multiplier, preference);
                      const scaledRaw = ingredient.quantity == null ? null : Math.round(ingredient.quantity * multiplier * 100) / 100;
                      const isAnchored = anchoredPack?.ingredientId === ingredient.id;

                      return (
                        <li className="recipe-ingredient-row" key={ingredient.id}>
                          <div className="recipe-qty-cell">
                            {snapSuggestion ? (
                              <button
                                className={isAnchored ? "recipe-pack-qty is-anchored" : "recipe-pack-qty"}
                                onClick={() => handlePackSnap(ingredient)}
                                title={`Scale recipe to ${snapSuggestion.targetQuantity} ${snapSuggestion.unitSymbol} ${ingredient.name}`}
                                type="button"
                              >
                                <IngredientMeasurement
                                  interactive={false}
                                  multiplier={multiplier}
                                  preference={preference}
                                  quantity={ingredient.quantity}
                                  unit={ingredient.unit}
                                  unitId={ingredient.unitId}
                                />
                              </button>
                            ) : (
                              <IngredientMeasurement
                                multiplier={multiplier}
                                preference={preference}
                                quantity={ingredient.quantity}
                                unit={ingredient.unit}
                                unitId={ingredient.unitId}
                              />
                            )}
                          </div>
                          <span className="recipe-ingredient-label" onClick={() => toggleIngredient(ingredient.id)}>
                            <span>{ingredient.name}</span>
                            {ingredient.notes ? <small> · {ingredient.notes}</small> : null}
                          </span>
                          <span className="recipe-ingredient-check-wrap">
                            {selectedIds.has(ingredient.id) ? (
                              <>
                                <input name="ingredientId" type="hidden" value={ingredient.id} />
                                <input name={`quantity-${ingredient.id}`} type="hidden" value={scaledRaw ?? ""} />
                              </>
                            ) : null}
                            <button
                              aria-label={`Add ${ingredient.name} to groceries`}
                              aria-pressed={selectedIds.has(ingredient.id)}
                              className={selectedIds.has(ingredient.id) ? "recipe-check-box is-checked" : "recipe-check-box"}
                              onClick={() => toggleIngredient(ingredient.id)}
                              type="button"
                            >
                              {selectedIds.has(ingredient.id) ? <Check aria-hidden="true" size={11} strokeWidth={3} /> : null}
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
            {keyedIngredientGroups
              .filter((group) => !visibleIngredientGroups.includes(group))
              .flatMap((group) => group.ingredients)
              .filter((ingredient) => selectedIds.has(ingredient.id))
              .map((ingredient) => {
                const scaledRaw = ingredient.quantity == null ? null : Math.round(ingredient.quantity * multiplier * 100) / 100;
                return (
                  <span hidden key={`hidden-${ingredient.id}`}>
                    <input name="ingredientId" type="hidden" value={ingredient.id} />
                    <input name={`quantity-${ingredient.id}`} type="hidden" value={scaledRaw ?? ""} />
                  </span>
                );
              })}
          </aside>

          <section className="notebook-page notebook-page-right recipe-instructions">
            <header className="paper-sheet-header">
              <h2>Method</h2>
              {totalTimeMinutes ? <span className="paper-sheet-count">{totalTimeMinutes} min</span> : null}
            </header>
            <div className="notebook-ruled paper-ruled-steps-body">
              {visibleStepGroups.map((group) => (
                <section className="recipe-step-component" key={group.key}>
                  {stepGroups.length > 1 || group.component ? (
                    <header className="recipe-step-component-header">
                      <h3>{group.component || "Instructions"}</h3>
                      {group.durationMinutes ? (
                        <span>
                          <Clock3 aria-hidden="true" size={13} /> {group.durationMinutes} min
                        </span>
                      ) : null}
                    </header>
                  ) : null}
                  <ol className="recipe-step-list">
                    {group.steps.map((step) => (
                      <li className="recipe-step-item" key={step.id}>
                        <span className="recipe-step-num">{step.position}</span>
                        <div className="recipe-step-content">
                          <p>{step.instruction}</p>
                          {step.advanceNotice || step.durationMinutes ? (
                            <small className="recipe-step-meta">
                              {step.advanceNotice ? (
                                <span className="advance-notice">
                                  <BellRing aria-hidden="true" size={13} /> Advance notice
                                </span>
                              ) : null}
                              {step.durationMinutes ? (
                                <span>
                                  <Clock3 aria-hidden="true" size={13} /> {step.durationMinutes} min
                                </span>
                              ) : null}
                            </small>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
              {notes ? <p className="recipe-page-hand-note">Note: {notes}</p> : null}
            </div>
          </section>
        </div>

        {selectedIds.size > 0 || hasSnappableIngredient ? (
          <div className="recipe-spread-bar">
            {selectedIds.size > 0 ? (
              <button className="app-theme-primary-button recipe-shop-submit" type="submit">
                Add {selectedIds.size} selected to groceries
              </button>
            ) : (
              <p className="recipe-shop-hint">Click dashed amounts to match a pack · check items to add to groceries.</p>
            )}
          </div>
        ) : null}
      </form>
    </>
  );
}
