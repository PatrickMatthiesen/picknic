"use client";

import Link from "next/link";
import { BookOpen, CalendarDays, ChefHat, LogOut, Plus, Settings, ShoppingBasket, SunMoon, Users } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { signOutAction } from "@/app/_actions/auth-actions";
import {
  clearAllCookingSessions,
  getCookingSessionServerSnapshot,
  getCookingSessionSnapshot,
  setActiveCookingScope,
  subscribeCookingSession,
} from "@/lib/cooking-session";
import {
  applyThemeChoice,
  getThemeChoiceServerSnapshot,
  getThemeChoiceSnapshot,
  setThemeChoice,
  subscribeThemeChoice,
  type ThemeChoice,
} from "@/lib/theme-choice";

const PRIMARY_NAV_ITEMS = [
  { href: "/recipes", label: "Recipes", icon: BookOpen },
  { href: "/planner", label: "This Week", icon: CalendarDays },
  { href: "/shopping-list", label: "Groceries", icon: ShoppingBasket },
];

const THEME_OPTIONS: readonly { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function isActive(currentPath: string, href: string) {
  if (href === "/shopping-list" && (currentPath === "/pantry" || currentPath.startsWith("/pantry/"))) {
    return true;
  }
  return currentPath === href || currentPath.startsWith(`${href}/`);
}

export function AppNav({ currentPath, cookingScope }: { currentPath: string; cookingScope?: string }) {
  const theme = useSyncExternalStore(subscribeThemeChoice, getThemeChoiceSnapshot, getThemeChoiceServerSnapshot);

  useEffect(() => {
    setActiveCookingScope(cookingScope ?? null);
  }, [cookingScope]);

  const cooking = useSyncExternalStore(
    subscribeCookingSession,
    () => (cookingScope ? getCookingSessionSnapshot(cookingScope) : getCookingSessionServerSnapshot()),
    getCookingSessionServerSnapshot,
  );

  useEffect(() => applyThemeChoice(theme), [theme]);

  const activeDish = cooking.items[0];
  const extraCount = Math.max(0, cooking.items.length - 1);
  const isCookingActive = isActive(currentPath, "/cook");

  return (
    <>
      <header className="app-topbar">
        <div className="app-topbar-inner">
          <Link className="app-wordmark" href="/recipes">Picknic</Link>

          <nav className="app-topbar-links" aria-label="Primary navigation">
            {PRIMARY_NAV_ITEMS.map(({ href, label }) => {
              const active = isActive(currentPath, href);
              return (
                <Link
                  aria-current={active ? "page" : undefined}
                  className={active ? "is-active" : undefined}
                  href={href}
                  key={href}
                >
                  {label}
                </Link>
              );
            })}
            {activeDish ? (
              <Link
                aria-current={isCookingActive ? "page" : undefined}
                aria-label={`Cooking Table: ${activeDish.title}${extraCount ? ` and ${extraCount} more` : ""}`}
                className={isCookingActive ? "app-cooking-pill is-active" : "app-cooking-pill"}
                href="/cook"
              >
                <ChefHat aria-hidden="true" size={14} />
                <span className="app-cooking-pill-title">{activeDish.title}</span>
                {extraCount > 0 ? <span className="app-cooking-pill-count">+{extraCount}</span> : null}
              </Link>
            ) : null}
          </nav>

          <div className="app-topbar-tools">
            <details
              className="app-settings-menu"
              onKeyDown={(event) => {
                if (event.key === "Escape" && event.currentTarget.open) {
                  event.preventDefault();
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary aria-label="Settings and account">
                <Settings aria-hidden="true" size={16} />
              </summary>
              <div className="app-settings-panel">
                <div className="app-settings-group">
                  <span className="app-settings-label">
                    <SunMoon aria-hidden="true" size={13} /> Theme
                  </span>
                  <div className="app-theme-pills" role="group" aria-label="UI theme">
                    {THEME_OPTIONS.map((opt) => (
                      <button
                        aria-pressed={theme === opt.value}
                        className={theme === opt.value ? "is-on" : undefined}
                        key={opt.value}
                        onClick={() => setThemeChoice(opt.value)}
                        type="button"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <Link
                  aria-current={isActive(currentPath, "/household") ? "page" : undefined}
                  className="app-settings-item"
                  href="/household"
                >
                  <Users aria-hidden="true" size={15} /> Household
                </Link>
                <form action={signOutAction} onSubmit={() => clearAllCookingSessions()}>
                  <button className="app-settings-item" type="submit">
                    <LogOut aria-hidden="true" size={15} /> Sign out
                  </button>
                </form>
              </div>
            </details>

            <Link aria-label="Add recipe" className="app-theme-primary-button app-topbar-add" href="/recipes/new">
              <Plus aria-hidden="true" size={15} strokeWidth={2.2} />
              <span>Add recipe</span>
            </Link>
          </div>
        </div>
      </header>

      <nav
        className={activeDish ? "app-mobile-nav has-cooking" : "app-mobile-nav"}
        aria-label="Mobile navigation"
      >
        {PRIMARY_NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(currentPath, href);
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={active ? "is-active" : undefined}
              href={href}
              key={href}
            >
              <Icon aria-hidden="true" size={20} strokeWidth={1.8} />
              <span>{label}</span>
            </Link>
          );
        })}
        {activeDish ? (
          <Link
            aria-current={isCookingActive ? "page" : undefined}
            className={isCookingActive ? "is-active" : undefined}
            href="/cook"
          >
            <ChefHat aria-hidden="true" size={20} strokeWidth={1.8} />
            <span>Cooking</span>
          </Link>
        ) : null}
      </nav>
    </>
  );
}
