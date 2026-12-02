---
name: Picknic
description: A warm, tactile, lined-paper modern cookbook for recipes, composable cooking, weekly planning, and groceries.
colors:
  canvas: "#eae2d2"
  surface: "#f6f1e6"
  surface-subtle: "#dfd5c2"
  paper: "#fffdf7"
  paper-stack: "#f4ede0"
  paper-edge: "#d5c9b6"
  rule-line: "rgba(48, 86, 142, 0.18)"
  margin-rule: "rgba(176, 52, 36, 0.32)"
  ink: "#1d1712"
  text-secondary: "#564b41"
  muted: "#6e6054"
  divider: "#d6cbb8"
  oxblood: "#a62d1f"
  oxblood-hover: "#872216"
  oxblood-soft: "#f3e0da"
---

# Design System: Picknic

## Overview

**Creative North Star: "The Open Lined-Paper Cookbook"**

Picknic feels like opening a beloved, lived-in physical recipe notebook flat on a warm linen kitchen table: rich oat-linen tabletop (`#eae2d2`), bright cotton-ivory lined paper (`#fffdf7`) with a stacked-sheet edge and subtle book-fold spine shadow, classic fountain-pen blue-slate horizontal ruling (`--rule-line`), coral-red vertical margin rules and double top header rules (`--margin-rule`, `--rule-line-strong`), deep espresso ink, and a gentle touch of handwritten `Caveat` annotations.

**What Picknic is NOT:**
- Never generic beige-on-beige SaaS tables with uppercase table header bars (`INGREDIENTS | 2 items`) or shrink-wrapped 2-row boxes.
- Never kitschy scrapbook clip-art or chaotic novelty typography.

**Key Characteristics:**
- **Distinct tabletop vs. physical paper contrast:** Warm oat-linen canvas (`#eae2d2` light / `#14110e` dark) lifts crisp cotton paper (`#fffdf7` light / `#231d19` dark) with stacked-page shadows (`--notebook-shadow`) and subtle organic paper grain.
- **Unified open two-page spread:** On Recipe Detail and Cooking Table, Ingredients (left page) and Method (right page) meet across a soft center spine fold with `min-height: 448px` so short recipes still feel like full lined pages, and exact `32px` blue-slate ruled lines run seamlessly across both pages.
- **Strict-yet-playful typography:** Soft Fraunces (italic for notebook page headers, component names, and step numbers; roman for recipe titles and wordmark), Inter for crisp UI and readable instructions, and Caveat for authentic handwritten touches (`recipe.notes` directly on the ruled page, subtle `"for 5"` / `"25 min"` margin annotations).
- **Streamlined navigation:** Desktop header carries `Recipes · This Week · Groceries`, plus a dynamic `Cooking` pill only when dishes are active on the Cooking Table. Theme, Household, and Sign out sit in Settings alongside `+ Add recipe`.

## Pages

- **Recipes Home (`/recipes`):** Warm linen tabletop (`#ede5d6`) anchored by a physical **tilted stack of featured recipe cards** (with peeking back cards, per-card subtle angle, `← 1 / N →` + progress dots, and dynamic handwritten kicker that stays visible across filter switches), clean search bar + **editorial underline quick filters** (`All · ≤ 30 min · ≤ 15 min · Vegetarian`), `My recipes | Collections | Discover` + `Photo inbox`, and a 3-column gallery where real photos sit in archival matte print frames (`7px 7px 11px`) and photo-less recipes render as lined-paper index cards with coral top rules.
- **Recipe Detail (`/recipes/[recipeId]`) & Cooking Table (`/cook`):** Editorial hero with a **tilted pinned dish photo** (`2.6deg`, oxblood enamel pushpin at top center) when a real photo exists, underline component tabs, a compact **unfolding unit selector** (`Metric ▾` that smoothly unfolds inline on hover/click to `Metric | US | Original`) paired with the `− N servings +` stepper and supermarket package-size snapping, and the unified **open two-page lined-paper notebook spread** (`min-height: 448px`) with aligned `32px` blue-slate ruling, coral-red margin & double header rules, custom ivory-and-stone stationery checkboxes, and `Caveat` personal notes written directly onto the Method page.
- **This Week (`/planner`):** Printed 7-day weekly menu sheet on `--paper` with coral double header rules and stacked-sheet elevation.
- **Groceries (`/shopping-list`) & Pantry (`/pantry`):** Ruled tear-off kitchen notepad on `--paper` with coral double header rule, blue-slate ruled lines, left red margin rule for checkboxes, and Fraunces italic category headings.

## Elevation & Radius

- **Flat by default:** Structure comes from whitespace, hairline rules (`1px solid var(--divider)`), and subtle paper-tint shifts (`--surface-subtle`).
- **Softened corners:** `6px` on buttons, inputs, and segmented controls; `5px` on recipe photography. Never use oversized bubbly pill cards or heavy drop shadows.
- **Overlays only:** Popovers and menus may use a compact warm shadow (`0 6px 18px rgb(29 23 18 / 0.14)`).

## Do's and Don'ts

### Do:
- **Do** put Recipes first as the landing route and primary navigation anchor.
- **Do** let real food photography carry the visual richness on the warm linen canvas.
- **Do** keep spacing generous and typography hierarchical so pages breathe.
- **Do** preserve WCAG AA contrast, visible focus outlines, and touch-friendly targets.

### Don't:
- **Don't** wrap every recipe or page section in bordered white cards.
- **Don't** add decorative badges, fake book numbers, or hardcoded tabs that don't reflect real user data.
- **Don't** use generic SaaS gradients, glassmorphism, or muted low-contrast gray-on-gray text.
