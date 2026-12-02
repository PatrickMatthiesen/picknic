"use client";

import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RecipeImage } from "@/app/_components/recipe-image";

export type FeaturedStackItem = {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  kicker: string;
  meta: string;
  planHref: string;
};

const CARD_TILTS = ["-0.45deg", "0.35deg", "-0.25deg", "0.5deg", "-0.35deg"] as const;

export function RecipesFeatureStack({
  deckKicker,
  items,
}: {
  deckKicker: string;
  items: FeaturedStackItem[];
}) {
  const [index, setIndex] = useState(0);

  if (items.length === 0) return null;

  const activeIndex = index % items.length;
  const featured = items[activeIndex];
  const tilt = CARD_TILTS[activeIndex % CARD_TILTS.length];
  const recipeHref = `/recipes/${featured.id}`;

  function step(delta: number) {
    setIndex((previous) => (previous + delta + items.length) % items.length);
  }

  return (
    <div className="recipes-feature-wrap">
      {items.length > 2 ? <div aria-hidden="true" className="recipes-stack-layer recipes-stack-back-2" /> : null}
      {items.length > 1 ? (
        <div aria-hidden="true" className="recipes-stack-layer recipes-stack-back-1" />
      ) : null}

      <section
        className="recipes-feature-card"
        style={{ "--card-tilt": tilt } as React.CSSProperties}
      >
        {featured.imageUrl ? (
          <Link aria-label={featured.title} className="recipes-feature-photo" href={recipeHref}>
            <RecipeImage alt="" height={320} preload={index === 0} recipe={featured} width={512} />
          </Link>
        ) : (
          <Link className="recipes-feature-plate" href={recipeHref}>
            <span className="library-recipe-plate-kicker">{featured.kicker}</span>
            <span className="recipes-feature-plate-title">{featured.title}</span>
          </Link>
        )}

        <div className="recipes-feature-copy">
          <div>
            <p className="recipes-feature-kicker">{deckKicker}</p>
            <h2 className="recipes-feature-title">
              <Link href={recipeHref}>{featured.title}</Link>
            </h2>
            {featured.description ? <p className="recipes-feature-desc">{featured.description}</p> : null}
            <p className="recipes-feature-meta">{featured.meta}</p>
            <div className="recipes-feature-actions">
              <Link className="app-theme-primary-button" href={recipeHref}>
                Open notebook page
              </Link>
              <Link className="app-theme-secondary-button" href={featured.planHref}>
                <CalendarPlus aria-hidden="true" size={15} /> + This week
              </Link>
            </div>
          </div>

          {items.length > 1 ? (
            <div className="recipes-slider-bar">
              <div className="recipes-slider-dots" role="group" aria-label="Featured recipes">
                {items.map((item, i) => (
                  <button
                    aria-label={`Show ${item.title}`}
                    aria-current={i === activeIndex ? "true" : undefined}
                    className="recipes-slider-dot"
                    key={item.id}
                    onClick={() => setIndex(i)}
                    type="button"
                  />
                ))}
              </div>
              <div className="recipes-slider-arrows">
                <span className="recipes-slider-count" role="status">
                  <span className="sr-only">{featured.title}, recipe </span>
                  {activeIndex + 1} / {items.length}
                </span>
                <button aria-label="Previous recipe" className="recipes-slider-btn" onClick={() => step(-1)} type="button">
                  <ChevronLeft aria-hidden="true" size={16} />
                </button>
                <button aria-label="Next recipe" className="recipes-slider-btn" onClick={() => step(1)} type="button">
                  <ChevronRight aria-hidden="true" size={16} />
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
