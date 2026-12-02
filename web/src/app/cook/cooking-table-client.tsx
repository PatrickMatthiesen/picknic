"use client";

import { BellRing, Check, Clock3, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { IngredientMeasurement, useMeasurementPreference } from "@/app/_components/ingredient-measurement";
import { IngredientUnitSelector } from "@/app/_components/ingredient-unit-selector";
import { CookLogClient } from "@/app/cook/cook-log-client";
import {
  clearCookingSession,
  getCookingSessionServerSnapshot,
  getCookingSessionSnapshot,
  removeCookingItem,
  setActiveCookingScope,
  setCookingItemMultiplier,
  subscribeCookingSession,
  toggleCookingCheck,
} from "@/lib/cooking-session";
import { getLocalDateKey } from "@/lib/meal-plan";
import { clampServings, formatEffectiveServings, getMaxServings, MIN_RECIPE_SERVINGS } from "@/lib/recipe-scaling";
import "./cooking-table.css";

const subscribeNoop = () => () => {};
const getServerLocalDateKey = () => null;

export function CookingTableClient({
  cookingScope,
}: {
  cookingScope: string;
}) {
  const router = useRouter();
  const [preference, setPreference] = useMeasurementPreference();
  const localDateKey = useSyncExternalStore(subscribeNoop, getLocalDateKey, getServerLocalDateKey);

  useEffect(() => {
    setActiveCookingScope(cookingScope);
  }, [cookingScope]);

  const session = useSyncExternalStore(
    subscribeCookingSession,
    () => getCookingSessionSnapshot(cookingScope),
    getCookingSessionServerSnapshot,
  );

  const uniqueRecipes = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ recipeId: string; recipeRevisionId: string; title: string }> = [];
    for (const item of session.items) {
      if (!seen.has(item.recipeId)) {
        seen.add(item.recipeId);
        list.push({
          recipeId: item.recipeId,
          recipeRevisionId: item.recipeRevisionId ?? item.recipeId,
          title: item.title,
        });
      }
    }
    return list;
  }, [session.items]);

  if (session.items.length === 0) {
    return (
      <section className="cooking-empty-table">
        <h1>Nothing on the cooking table</h1>
        <p>
          Open any recipe and hit <strong>Start cooking</strong> — then you can browse back to Recipes anytime to add a
          sauce, pickle, or side alongside it without altering your saved recipes.
        </p>
        <Link className="app-theme-primary-button mt-2 inline-flex min-h-10 items-center px-4 text-sm font-medium" href="/recipes">
          Browse recipes
        </Link>
      </section>
    );
  }

  const checkedIngSet = new Set(session.checkedIngredients);
  const checkedStepSet = new Set(session.checkedSteps);

  function finishCooking() {
    clearCookingSession(cookingScope);
    router.push("/recipes");
  }

  const totalIngredients = session.items.reduce((sum, item) => sum + item.ingredients.length, 0);
  const totalSteps = session.items.reduce((sum, item) => sum + item.steps.length, 0);

  return (
    <div className="cooking-table">
      <header className="cooking-table-header">
        <div>
          <p className="cooking-table-kicker">Open on the counter</p>
          <h1>{session.items.length === 1 ? session.items[0]!.title : "Cooking Notebook"}</h1>
          <p className="cooking-table-sub">
            {session.items.length === 1
              ? "Tap ingredients or steps to cross them off as you cook. Browse Recipes anytime to add a side or sauce."
              : `${session.items.length} dishes & components on the table — changes here never alter your saved recipes.`}
          </p>
        </div>
        <div className="cooking-table-actions">
          <Link className="app-theme-secondary-button" href="/recipes">
            <Plus aria-hidden="true" size={15} /> Add side or sauce
          </Link>
          <button className="app-theme-primary-button" onClick={finishCooking} type="button">
            <Check aria-hidden="true" size={15} /> Done cooking
          </button>
        </div>
      </header>

      <div className="cooking-table-dishes">
        <div className="cooking-dish-list">
          {session.items.map((item) => {
            const safeBase = item.baseServings > 0 ? item.baseServings : 1;
            const currentServings = Math.round(safeBase * item.multiplier * 10) / 10;
            const roundedServings = Math.round(currentServings);
            const maxServings = getMaxServings(safeBase, roundedServings);
            return (
              <div className="cooking-dish-pill" key={item.itemId}>
                <Link className="cooking-dish-name" href={`/recipes/${item.recipeId}`}>
                  {item.title}
                  {item.componentLabel ? (
                    <>
                      {" · "}
                      <span className="cooking-dish-comp">{item.componentLabel}</span>
                    </>
                  ) : null}
                </Link>
                <div className="cooking-dish-stepper" role="group" aria-label={`Servings for ${item.title}`}>
                  <button
                    aria-label={`Decrease servings for ${item.title}`}
                    disabled={currentServings <= MIN_RECIPE_SERVINGS}
                    onClick={() => {
                      const next = clampServings(roundedServings - 1, safeBase, maxServings);
                      setCookingItemMultiplier(item.itemId, next / safeBase, cookingScope);
                    }}
                    type="button"
                  >
                    −
                  </button>
                  <span>{formatEffectiveServings(safeBase, item.multiplier)}</span>
                  <button
                    aria-label={`Increase servings for ${item.title}`}
                    disabled={currentServings >= maxServings}
                    onClick={() => {
                      const next = clampServings(roundedServings + 1, safeBase, maxServings);
                      setCookingItemMultiplier(item.itemId, next / safeBase, cookingScope);
                    }}
                    type="button"
                  >
                    +
                  </button>
                </div>
                <button
                  aria-label={`Remove ${item.title} from cooking table`}
                  className="cooking-dish-remove"
                  onClick={() => removeCookingItem(item.itemId, cookingScope)}
                  type="button"
                >
                  <X aria-hidden="true" size={14} />
                </button>
              </div>
            );
          })}
        </div>

        <IngredientUnitSelector onChange={setPreference} preference={preference} />
      </div>

      <div className="paper-sheet cooking-table-spread">
        <aside className="cooking-page cooking-page-left">
          <header className="paper-sheet-header">
            <h2>Ingredients</h2>
            <span className="paper-sheet-count">
              {totalIngredients} {totalIngredients === 1 ? "item" : "items"}
            </span>
          </header>
          <div className="cooking-ruled cooking-ruled-ingredients">
            {session.items.map((item) => (
              <section className="cooking-ing-group" key={`ing-${item.itemId}`}>
                {session.items.length > 1 || item.componentLabel ? (
                  <h3 className="cooking-ing-group-heading">
                    {item.componentLabel ? `${item.componentLabel} (${item.title})` : item.title}
                  </h3>
                ) : null}
                <ul className="cooking-ing-list">
                  {item.ingredients.map((ing) => {
                    const key = `${item.itemId}::${ing.id}`;
                    const done = checkedIngSet.has(key);
                    return (
                      <li className="cooking-ing-item" key={key}>
                        <button
                          aria-pressed={done}
                          className={done ? "cooking-ing-btn is-done" : "cooking-ing-btn"}
                          onClick={() => toggleCookingCheck("ingredient", key, cookingScope)}
                          type="button"
                        >
                          <span className="cooking-ing-qty">
                            <IngredientMeasurement
                              interactive={false}
                              multiplier={item.multiplier}
                              preference={preference}
                              quantity={ing.quantity}
                              unit={ing.unit}
                              unitId={ing.unitId}
                            />
                          </span>
                          <span className="cooking-ing-name">
                            {ing.name}
                            {!item.componentLabel && ing.component ? <small> · {ing.component}</small> : null}
                            {ing.notes ? <small> · {ing.notes}</small> : null}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </aside>

        <section className="cooking-page cooking-page-right cooking-method-sheet">
          <header className="paper-sheet-header">
            <h2>Method</h2>
            <span className="paper-sheet-count">
              {totalSteps} {totalSteps === 1 ? "step" : "steps"}
            </span>
          </header>
          <div className="cooking-ruled cooking-ruled-steps-body">
            {session.items.map((item) => (
              <section className="cooking-step-group" key={`step-${item.itemId}`}>
                {session.items.length > 1 || item.componentLabel ? (
                  <h3 className="cooking-step-group-heading">
                    {item.componentLabel ? `${item.componentLabel} (${item.title})` : item.title}
                  </h3>
                ) : null}
                <ol className="cooking-step-list">
                  {item.steps.map((step, idx) => {
                    const key = `${item.itemId}::${step.id}`;
                    const done = checkedStepSet.has(key);
                    return (
                      <li className="cooking-step-item" key={key}>
                        <button
                          aria-pressed={done}
                          className={done ? "cooking-step-btn is-done" : "cooking-step-btn"}
                          onClick={() => toggleCookingCheck("step", key, cookingScope)}
                          type="button"
                        >
                          <span className="cooking-step-num">{idx + 1}</span>
                          <span className="cooking-step-content">
                            <span className="cooking-step-text">
                              {!item.componentLabel && step.component ? (
                                <span className="cooking-step-component">{step.component}: </span>
                              ) : null}
                              {step.instruction}
                            </span>
                            {step.advanceNotice || step.durationMinutes ? (
                              <span className="cooking-step-meta">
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
                              </span>
                            ) : null}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>
        </section>
      </div>

      {localDateKey ? (
        <section className="cooking-table-log-bar" aria-label="Log cooked meals">
          {uniqueRecipes.map((entry) => (
            <div className="cooking-table-log-item" key={entry.recipeId}>
              {uniqueRecipes.length > 1 ? <h3>{entry.title}</h3> : null}
              <CookLogClient
                dateKey={localDateKey}
                recipeId={entry.recipeId}
                recipeRevisionId={entry.recipeRevisionId}
              />
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}
