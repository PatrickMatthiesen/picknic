export type CookingTableIngredient = {
  id: string;
  name: string;
  notes: string | null;
  quantity: number | null;
  unit: string | null;
  unitId: string | null;
  component: string | null;
};

export type CookingTableStep = {
  id: string;
  position: number;
  instruction: string;
  component: string | null;
  durationMinutes: number | null;
  advanceNotice: boolean;
};

export type CookingTableItem = {
  itemId: string;
  recipeId: string;
  recipeRevisionId?: string;
  title: string;
  componentLabel: string | null;
  baseServings: number;
  multiplier: number;
  ingredients: CookingTableIngredient[];
  steps: CookingTableStep[];
};

export type CookingSession = {
  items: CookingTableItem[];
  checkedIngredients: string[];
  checkedSteps: string[];
  startedAt: string;
};

export const LEGACY_COOKING_SESSION_KEY = "picknic:cooking-table:v1";
export const COOKING_SESSION_PREFIX = "picknic:cooking-table:v2:";
const COOKING_SESSION_EVENT = "picknic:cooking-table-change";

const EMPTY_SESSION: CookingSession = {
  items: [],
  checkedIngredients: [],
  checkedSteps: [],
  startedAt: "",
};

let activeScope: string | null = null;
let cachedScope: string | null = null;
let cachedRaw: string | null | undefined;
let cachedSession: CookingSession = EMPTY_SESSION;

export function makeCookingScope(userId: string, householdId: string): string {
  return `${userId}:${householdId}`;
}

export function cookingStorageKeyForScope(scope: string): string {
  return `${COOKING_SESSION_PREFIX}${scope}`;
}

export function setActiveCookingScope(scope: string | null | undefined): void {
  const normalized = scope?.trim() || null;
  if (normalized === activeScope) return;
  activeScope = normalized;
  cachedScope = null;
  cachedRaw = undefined;
  cachedSession = EMPTY_SESSION;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(LEGACY_COOKING_SESSION_KEY);
    } catch {
      // Ignore storage errors in restricted environments.
    }
  }
}

export function getActiveCookingScope(): string | null {
  return activeScope;
}

export function parseCookingSession(raw: string | null | undefined): CookingSession {
  if (!raw) return EMPTY_SESSION;
  try {
    const parsed = JSON.parse(raw) as Partial<CookingSession> | null;
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) {
      return EMPTY_SESSION;
    }
    return {
      items: parsed.items.filter(
        (item): item is CookingTableItem =>
          Boolean(item)
          && typeof item.itemId === "string"
          && typeof item.recipeId === "string"
          && typeof item.title === "string"
          && Array.isArray(item.ingredients)
          && Array.isArray(item.steps),
      ),
      checkedIngredients: Array.isArray(parsed.checkedIngredients)
        ? parsed.checkedIngredients.filter((v): v is string => typeof v === "string")
        : [],
      checkedSteps: Array.isArray(parsed.checkedSteps)
        ? parsed.checkedSteps.filter((v): v is string => typeof v === "string")
        : [],
      startedAt: typeof parsed.startedAt === "string" ? parsed.startedAt : "",
    };
  } catch {
    return EMPTY_SESSION;
  }
}

export function getCookingSessionServerSnapshot(): CookingSession {
  return EMPTY_SESSION;
}

export function getCookingSessionSnapshot(scope?: string | null): CookingSession {
  if (typeof window === "undefined") return EMPTY_SESSION;
  const effectiveScope = scope === undefined ? activeScope : (scope?.trim() || null);
  if (!effectiveScope) return EMPTY_SESSION;
  try {
    const key = cookingStorageKeyForScope(effectiveScope);
    const raw = window.localStorage.getItem(key);
    if (effectiveScope === cachedScope && raw === cachedRaw) return cachedSession;
    cachedScope = effectiveScope;
    cachedRaw = raw;
    cachedSession = parseCookingSession(raw);
    return cachedSession;
  } catch {
    return EMPTY_SESSION;
  }
}

export function subscribeCookingSession(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  window.addEventListener(COOKING_SESSION_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(COOKING_SESSION_EVENT, onChange);
  };
}

function writeCookingSession(session: CookingSession, scope?: string | null): CookingSession {
  if (typeof window === "undefined") return session;
  const effectiveScope = scope?.trim() || activeScope;
  if (!effectiveScope) return EMPTY_SESSION;
  try {
    const key = cookingStorageKeyForScope(effectiveScope);
    window.localStorage.removeItem(LEGACY_COOKING_SESSION_KEY);
    if (session.items.length === 0) {
      window.localStorage.removeItem(key);
      cachedScope = effectiveScope;
      cachedRaw = null;
      cachedSession = EMPTY_SESSION;
    } else {
      const raw = JSON.stringify(session);
      window.localStorage.setItem(key, raw);
      cachedScope = effectiveScope;
      cachedRaw = raw;
      cachedSession = session;
    }
    window.dispatchEvent(new Event(COOKING_SESSION_EVENT));
  } catch {
    // Ignore storage quota / privacy mode errors cleanly.
  }
  return cachedSession;
}

export function clearAllCookingSessions(): void {
  activeScope = null;
  cachedScope = null;
  cachedRaw = undefined;
  cachedSession = EMPTY_SESSION;
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [LEGACY_COOKING_SESSION_KEY];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(COOKING_SESSION_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
    window.dispatchEvent(new Event(COOKING_SESSION_EVENT));
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export function makeCookingItemId(recipeId: string, componentKey: string | null): string {
  return componentKey ? `${recipeId}::${componentKey}` : recipeId;
}

export function assignComponentFilterKeys<T extends { component: string }>(
  groups: readonly T[],
): Array<T & { filterKey: string; displayLabel: string }> {
  const counts = new Map<string, number>();
  return groups.map((group) => {
    const displayLabel = group.component.trim() || "Main";
    const norm = displayLabel.toLocaleLowerCase();
    const occurrence = counts.get(norm) ?? 0;
    counts.set(norm, occurrence + 1);
    return {
      ...group,
      filterKey: `${norm}#${occurrence}`,
      displayLabel,
    };
  });
}

export function createNextSessionOnStart(item: CookingTableItem, now = new Date().toISOString()): CookingSession {
  return {
    items: [item],
    checkedIngredients: [],
    checkedSteps: [],
    startedAt: now,
  };
}

export function createNextSessionOnAdd(
  current: CookingSession,
  item: CookingTableItem,
  now = new Date().toISOString(),
): CookingSession {
  const existingIndex = current.items.findIndex((entry) => entry.itemId === item.itemId);
  const items = existingIndex >= 0
    ? current.items.map((entry, idx) => (idx === existingIndex ? item : entry))
    : [...current.items, item];
  return {
    ...current,
    items,
    startedAt: current.startedAt || now,
  };
}

export function createNextSessionOnRemove(current: CookingSession, itemId: string): CookingSession {
  const items = current.items.filter((entry) => entry.itemId !== itemId);
  if (items.length === 0) return EMPTY_SESSION;
  const ingredientKeys = new Set(items.flatMap((item) => item.ingredients.map((ingredient) => `${item.itemId}::${ingredient.id}`)));
  const stepKeys = new Set(items.flatMap((item) => item.steps.map((step) => `${item.itemId}::${step.id}`)));
  return {
    ...current,
    items,
    checkedIngredients: current.checkedIngredients.filter((key) => ingredientKeys.has(key)),
    checkedSteps: current.checkedSteps.filter((key) => stepKeys.has(key)),
  };
}

export function createNextSessionOnScale(current: CookingSession, itemId: string, multiplier: number): CookingSession {
  if (!Number.isFinite(multiplier) || multiplier <= 0) return current;
  return {
    ...current,
    items: current.items.map((entry) => (entry.itemId === itemId ? { ...entry, multiplier } : entry)),
  };
}

export function createNextSessionOnToggle(
  current: CookingSession,
  kind: "ingredient" | "step",
  key: string,
): CookingSession {
  const list = kind === "ingredient" ? current.checkedIngredients : current.checkedSteps;
  const next = list.includes(key) ? list.filter((entry) => entry !== key) : [...list, key];
  return kind === "ingredient"
    ? { ...current, checkedIngredients: next }
    : { ...current, checkedSteps: next };
}

export function startCookingItem(item: CookingTableItem, scope?: string | null): CookingSession {
  return writeCookingSession(createNextSessionOnStart(item), scope);
}

export function addCookingItem(item: CookingTableItem, scope?: string | null): CookingSession {
  return writeCookingSession(createNextSessionOnAdd(getCookingSessionSnapshot(scope), item), scope);
}

export function removeCookingItem(itemId: string, scope?: string | null): CookingSession {
  return writeCookingSession(createNextSessionOnRemove(getCookingSessionSnapshot(scope), itemId), scope);
}

export function setCookingItemMultiplier(itemId: string, multiplier: number, scope?: string | null): CookingSession {
  return writeCookingSession(createNextSessionOnScale(getCookingSessionSnapshot(scope), itemId, multiplier), scope);
}

export function toggleCookingCheck(kind: "ingredient" | "step", key: string, scope?: string | null): CookingSession {
  return writeCookingSession(createNextSessionOnToggle(getCookingSessionSnapshot(scope), kind, key), scope);
}

export function clearCookingSession(scope?: string | null): CookingSession {
  return writeCookingSession(EMPTY_SESSION, scope);
}
