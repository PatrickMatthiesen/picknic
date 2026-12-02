import { RecipeVisibility } from "@prisma/client";
import { Bookmark, Camera, FolderPlus } from "lucide-react";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AppNav } from "@/app/_components/app-nav";
import { RecipeSearchForm } from "@/app/_components/recipe-search-form";
import { RecipeImage } from "@/app/_components/recipe-image";
import { RecipesFeatureStack, type FeaturedStackItem } from "@/app/recipes/recipes-feature-stack";
import { requireAppAuthContext, resolveActiveMembership } from "@/lib/auth-context";
import { makeCookingScope } from "@/lib/cooking-session";
import { prisma } from "@/lib/prisma";
import { getSupportedRecipeImageUrl } from "@/lib/recipe-display";
import { ensureRecipeRevision } from "@/lib/recipe-revisions";
import { loadRecipeSearchPage } from "@/lib/recipe-search-service";
import { readSearchFilters, type RecipeSearchParams } from "@/lib/recipe-search";
import "./recipes-home.css";

export type RecipeLibraryParams = RecipeSearchParams & { view?: string; collection?: string; page?: string };

const VIEWS = ["mine", "collections", "discover"] as const;
type View = (typeof VIEWS)[number];

function safeRecipesReturnTo(raw: string): string {
  return raw.startsWith("/recipes?") ? raw : "/recipes";
}

function hrefFor(values: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => value && params.set(key, value));
  return `/recipes${params.size ? `?${params}` : ""}`;
}

function formatRecipeMeta(recipe: {
  totalTimeMinutes: number | null;
  servings: number;
  ingredients: readonly unknown[];
  deletedAt: Date | null;
  visibility: RecipeVisibility;
}): string {
  const parts: string[] = [];
  if (recipe.totalTimeMinutes) parts.push(`${recipe.totalTimeMinutes} min`);
  else if (recipe.ingredients.length) parts.push(`${recipe.ingredients.length} ingredients`);
  parts.push(`Serves ${recipe.servings}`);
  if (recipe.deletedAt) parts.push("Original removed");
  else if (recipe.visibility === RecipeVisibility.PUBLIC) parts.push("Public");
  return parts.join(" · ");
}

export async function RecipesHomeBody({ searchParams }: { searchParams: Promise<RecipeLibraryParams> }) {
  const { userId, organizationId } = await requireAppAuthContext();
  const membership = await resolveActiveMembership(userId, organizationId);
  if (!membership) return <main className="app-theme-page grid min-h-screen place-items-center p-6">No household is connected to this account.</main>;

  const params = await searchParams;
  const search = { view: params.view, collection: params.collection, page: params.page, ...readSearchFilters(params) };
  const query = search.q ?? "";
  const view = VIEWS.includes(search.view as View) ? (search.view as View) : "mine";
  const hasActiveFilter = Boolean(query || search.maxMinutes || search.diet || search.exclude);

  async function createCollection(formData: FormData) {
    "use server";
    const name = String(formData.get("name") ?? "").trim();
    if (!name) throw new Error("Enter a collection name.");
    const context = await requireAppAuthContext();
    await prisma.recipeCollection.upsert({
      where: { userId_name: { userId: context.userId, name } },
      update: {},
      create: { userId: context.userId, name },
    });
    revalidatePath("/recipes");
    redirect("/recipes?view=collections");
  }

  async function toggleSavedRecipe(formData: FormData) {
    "use server";
    const recipeId = String(formData.get("recipeId") ?? "");
    const returnTo = safeRecipesReturnTo(String(formData.get("returnTo") ?? "/recipes"));
    const context = await requireAppAuthContext();
    const existing = await prisma.savedRecipe.findUnique({ where: { userId_recipeId: { userId: context.userId, recipeId } } });
    if (existing) await prisma.savedRecipe.delete({ where: { userId_recipeId: { userId: context.userId, recipeId } } });
    else {
      const activeMembership = await resolveActiveMembership(context.userId, context.organizationId);
      if (!activeMembership) throw new Error("No household is connected to this account.");
      const available = await prisma.recipe.findFirst({
        where: {
          id: recipeId,
          deletedAt: null,
          OR: [{ householdId: activeMembership.householdId }, { visibility: RecipeVisibility.PUBLIC }],
        },
        select: { id: true, createdById: true },
      });
      if (!available) throw new Error("This recipe cannot be saved.");
      const revision = await ensureRecipeRevision(prisma, available.id, available.createdById);
      await prisma.savedRecipe.create({ data: { userId: context.userId, recipeId, lastSeenRevisionId: revision.id } });
    }
    revalidatePath("/recipes");
    redirect(returnTo);
  }

  async function addToCollection(formData: FormData) {
    "use server";
    const recipeId = String(formData.get("recipeId") ?? "");
    const collectionId = String(formData.get("collectionId") ?? "");
    const returnTo = safeRecipesReturnTo(String(formData.get("returnTo") ?? "/recipes"));
    const context = await requireAppAuthContext();
    const activeMembership = await resolveActiveMembership(context.userId, context.organizationId);
    if (!activeMembership) throw new Error("No household is connected to this account.");
    const collection = await prisma.recipeCollection.findFirst({ where: { id: collectionId, userId: context.userId }, select: { id: true, _count: { select: { items: true } } } });
    if (!collection) throw new Error("Choose one of your collections.");
    const available = await prisma.recipe.findFirst({
      where: {
        id: recipeId,
        OR: [
          { householdId: activeMembership.householdId, deletedAt: null },
          { visibility: RecipeVisibility.PUBLIC, deletedAt: null },
          { saves: { some: { userId: context.userId } }, latestRevisionId: { not: null } },
        ],
      },
      select: { id: true, createdById: true, deletedAt: true, householdId: true, latestRevisionId: true, visibility: true },
    });
    if (!available) throw new Error("This recipe cannot be added to a collection.");
    if (available.householdId !== activeMembership.householdId) {
      const revision = available.visibility === RecipeVisibility.PUBLIC && available.deletedAt === null
        ? await ensureRecipeRevision(prisma, available.id, available.createdById)
        : available.latestRevisionId
          ? await prisma.recipeRevision.findUniqueOrThrow({ where: { id: available.latestRevisionId } })
          : null;
      if (!revision) throw new Error("The retained recipe version is no longer available.");
      await prisma.savedRecipe.upsert({
        where: { userId_recipeId: { userId: context.userId, recipeId } },
        update: {},
        create: { userId: context.userId, recipeId, lastSeenRevisionId: revision.id },
      });
    }
    await prisma.recipeCollectionItem.upsert({
      where: { collectionId_recipeId: { collectionId, recipeId } },
      update: {},
      create: { collectionId, recipeId, position: collection._count.items + 1 },
    });
    revalidatePath("/recipes");
    redirect(returnTo);
  }

  const [collections, recipes] = await Promise.all([
    prisma.recipeCollection.findMany({
      where: { userId },
      include: { _count: { select: { items: true } } },
      orderBy: { updatedAt: "desc" },
    }),
    loadRecipeSearchPage({ userId, householdId: membership.householdId, ...search, view, collectionId: search.collection, pageSize: 24, q: query }),
  ]);
  const visibleRecipes = recipes.items;
  const returnTo = hrefFor({ view, q: query || undefined, collection: search.collection, page: search.page, maxMinutes: search.maxMinutes, diet: search.diet, exclude: search.exclude });

  const deckKicker = search.maxMinutes === "15"
    ? "Quick 15-minute pick"
    : search.maxMinutes === "30"
      ? "Easy weeknight pick"
      : search.diet === "vegetarian"
        ? "Vegetarian pick"
        : view === "discover"
          ? "From the community"
          : "On the table tonight";

  const planHrefFor = (recipe: (typeof visibleRecipes)[number]) => {
    const params = new URLSearchParams({ q: recipe.title });
    if (recipe.householdId !== membership.householdId && (recipe.visibility !== RecipeVisibility.PUBLIC || recipe.deletedAt)) {
      params.set("view", "saved");
    }
    return `/planner?${params}`;
  };

  const featuredItems: FeaturedStackItem[] = visibleRecipes.slice(0, 5).map((recipe) => ({
    id: recipe.id,
    title: recipe.title,
    description: recipe.description?.trim() || null,
    imageUrl: getSupportedRecipeImageUrl(recipe.imageUrl),
    kicker: recipe.totalTimeMinutes ? `${recipe.totalTimeMinutes} min` : recipe.tags[0] ?? "Recipe",
    meta: formatRecipeMeta(recipe),
    planHref: planHrefFor(recipe),
  }));

  return (
    <div className="app-theme-page app-shell">
      <AppNav cookingScope={makeCookingScope(userId, membership.householdId)} currentPath="/recipes" />
      <main className="app-content max-w-6xl">
        <div className="app-page-body">
          {featuredItems.length > 0 ? (
            <RecipesFeatureStack
              deckKicker={deckKicker}
              items={featuredItems}
              key={returnTo}
            />
          ) : null}

          <div className="recipes-header-bar">
            <h1>Recipes</h1>
            <RecipeSearchForm action="/recipes" query={query} maxMinutes={search.maxMinutes} diet={search.diet} exclude={search.exclude} presetTimes>
              <input name="view" type="hidden" value={view} />
              {search.collection ? <input name="collection" type="hidden" value={search.collection} /> : null}
            </RecipeSearchForm>
          </div>

          <div className="recipes-subbar">
            <div className="recipe-quick-filters" role="group" aria-label="Quick filters">
              <Link
                aria-current={!search.maxMinutes && !search.diet && !search.exclude ? "true" : undefined}
                className={!search.maxMinutes && !search.diet && !search.exclude ? "recipe-quick-chip is-active" : "recipe-quick-chip"}
                href={hrefFor({ view, q: query || undefined, collection: search.collection })}
              >
                All
              </Link>
              <Link
                aria-current={search.maxMinutes === "30" ? "true" : undefined}
                className={search.maxMinutes === "30" ? "recipe-quick-chip is-active" : "recipe-quick-chip"}
                href={hrefFor({ view, q: query || undefined, collection: search.collection, maxMinutes: search.maxMinutes === "30" ? undefined : "30", diet: search.diet, exclude: search.exclude })}
              >
                ≤ 30 min
              </Link>
              <Link
                aria-current={search.maxMinutes === "15" ? "true" : undefined}
                className={search.maxMinutes === "15" ? "recipe-quick-chip is-active" : "recipe-quick-chip"}
                href={hrefFor({ view, q: query || undefined, collection: search.collection, maxMinutes: search.maxMinutes === "15" ? undefined : "15", diet: search.diet, exclude: search.exclude })}
              >
                ≤ 15 min
              </Link>
              <Link
                aria-current={search.diet === "vegetarian" ? "true" : undefined}
                className={search.diet === "vegetarian" ? "recipe-quick-chip is-active" : "recipe-quick-chip"}
                href={hrefFor({ view, q: query || undefined, collection: search.collection, maxMinutes: search.maxMinutes, diet: search.diet === "vegetarian" ? undefined : "vegetarian", exclude: search.exclude })}
              >
                Vegetarian
              </Link>
            </div>

            <div className="recipes-view-row">
              <nav className="recipe-library-tabs" aria-label="Recipe library views">
                <Link aria-current={view === "mine" ? "page" : undefined} className={view === "mine" ? "is-active" : undefined} href={hrefFor({ view: "mine", q: query || undefined, maxMinutes: search.maxMinutes, diet: search.diet, exclude: search.exclude })}>My recipes</Link>
                <Link aria-current={view === "collections" ? "page" : undefined} className={view === "collections" ? "is-active" : undefined} href={hrefFor({ view: "collections", q: query || undefined, maxMinutes: search.maxMinutes, diet: search.diet, exclude: search.exclude })}>Collections</Link>
                <Link aria-current={view === "discover" ? "page" : undefined} className={view === "discover" ? "is-active" : undefined} href={hrefFor({ view: "discover", q: query || undefined, maxMinutes: search.maxMinutes, diet: search.diet, exclude: search.exclude })}>Discover</Link>
              </nav>
              <Link className="recipes-inbox-link" href="/recipes/captures">
                <Camera aria-hidden="true" size={15} /> Photo inbox
              </Link>
            </div>
          </div>

          {view === "collections" ? (
            <section className="collection-strip">
              <form action={createCollection}>
                <FolderPlus aria-hidden="true" size={18} />
                <input aria-label="Collection name" name="name" placeholder="New collection" required />
                <button type="submit">Create</button>
              </form>
              {collections.map((collection) => (
                <Link
                  className={search.collection === collection.id ? "is-active" : undefined}
                  href={hrefFor({ view: "collections", collection: collection.id, q: query || undefined, maxMinutes: search.maxMinutes, diet: search.diet, exclude: search.exclude })}
                  key={collection.id}
                >
                  <span>{collection.name}</span><small>{collection._count.items}</small>
                </Link>
              ))}
            </section>
          ) : null}

          {visibleRecipes.length === 0 ? (
            <section className="library-empty">
              <BookOpenEmpty
                clearHref={hrefFor({ view, collection: search.collection })}
                hasActiveFilter={hasActiveFilter}
                view={view}
              />
            </section>
          ) : (
            <section className="recipe-library-grid">
              {visibleRecipes.map((recipe) => {
                const hasPhoto = Boolean(getSupportedRecipeImageUrl(recipe.imageUrl));
                const kicker = recipe.totalTimeMinutes ? `${recipe.totalTimeMinutes} min` : recipe.tags[0] ?? "Recipe";

                return (
                  <article className="library-recipe" key={recipe.id}>
                    <div className="library-recipe-media">
                      {hasPhoto ? (
                        <Link className="library-recipe-image" href={`/recipes/${recipe.id}`}>
                          <span className="library-recipe-photo-inner">
                            <RecipeImage alt={recipe.title} height={270} recipe={recipe} width={360} />
                          </span>
                        </Link>
                      ) : (
                        <Link className="library-recipe-plate" href={`/recipes/${recipe.id}`}>
                          <span className="library-recipe-plate-kicker">{kicker}</span>
                          <span className="library-recipe-plate-title">{recipe.title}</span>
                        </Link>
                      )}

                      <form action={toggleSavedRecipe} className="library-recipe-bookmark">
                        <input name="recipeId" type="hidden" value={recipe.id} />
                        <input name="returnTo" type="hidden" value={returnTo} />
                        <button
                          aria-label={recipe.saves.length ? `Unsave ${recipe.title}` : `Save ${recipe.title}`}
                          className={recipe.saves.length ? "is-saved" : undefined}
                          type="submit"
                        >
                          <Bookmark fill={recipe.saves.length ? "currentColor" : "none"} size={16} />
                        </button>
                      </form>
                    </div>

                    <div className="library-recipe-copy">
                      {hasPhoto ? <Link className="recipe-title" href={`/recipes/${recipe.id}`}>{recipe.title}</Link> : null}
                      <div className="library-recipe-meta-row">
                        <p>{formatRecipeMeta(recipe)}</p>
                        <Link
                          className="library-recipe-plan-link"
                          href={planHrefFor(recipe)}
                        >
                          + Plan
                        </Link>
                      </div>
                      {recipe.saves[0]?.lastSeenRevisionId && recipe.latestRevisionId !== recipe.saves[0].lastSeenRevisionId
                        ? <small className="recipe-update-badge">Updated by author</small>
                        : null}
                    </div>

                    {collections.length > 0 ? (
                      <div className="library-recipe-actions">
                        <form action={addToCollection} className="collection-add-form">
                          <input name="recipeId" type="hidden" value={recipe.id} />
                          <input name="returnTo" type="hidden" value={returnTo} />
                          <select aria-label={`Add ${recipe.title} to collection`} defaultValue="" name="collectionId" required>
                            <option disabled value="">Add to collection</option>
                            {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
                          </select>
                          <button type="submit">Add</button>
                        </form>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </section>
          )}
          {recipes.pageCount > 1 ? <nav className="search-pagination" aria-label="Recipe pages">
            {recipes.page > 1 ? <Link className="app-theme-secondary-button px-4 py-2" href={hrefFor({ ...search, view, page: String(recipes.page - 1) })}>Previous</Link> : null}
            <span>Page {recipes.page} of {recipes.pageCount}</span>
            {recipes.page < recipes.pageCount ? <Link className="app-theme-secondary-button px-4 py-2" href={hrefFor({ ...search, view, page: String(recipes.page + 1) })}>Next</Link> : null}
          </nav> : null}
        </div>
      </main>
    </div>
  );
}

function BookOpenEmpty({
  clearHref,
  hasActiveFilter,
  view,
}: {
  clearHref: string;
  hasActiveFilter: boolean;
  view: View;
}) {
  if (hasActiveFilter) {
    return (
      <>
        <Bookmark aria-hidden="true" size={24} />
        <h2>No matching recipes</h2>
        <p>Try a different search term or clear your active filters.</p>
        <Link className="app-theme-secondary-button px-4 py-2 text-sm" href={clearHref}>Clear filters</Link>
      </>
    );
  }
  const content = view === "discover"
    ? { title: "No public recipes found", body: "Try a broader search or publish one of your household recipes." }
    : view === "collections"
      ? { title: "This collection is ready", body: "Add recipes from My recipes or Discover when they are useful together." }
      : { title: "Start with tonight", body: "Create a recipe manually or paste one you already use." };
  return <><Bookmark aria-hidden="true" size={24} /><h2>{content.title}</h2><p>{content.body}</p><Link className="app-theme-primary-button px-4 py-2 text-sm" href="/recipes/new">Create recipe</Link></>;
}
