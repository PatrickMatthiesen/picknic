"use client";

import { ChevronDown } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { MeasurementPreference } from "@/lib/units";

const UNIT_OPTIONS = { metric: "Metric", us: "US", original: "Original" } as const;
const UNIT_VALUES = Object.keys(UNIT_OPTIONS) as MeasurementPreference[];

export function IngredientUnitSelector({
  preference,
  onChange,
}: {
  preference: MeasurementPreference;
  onChange: (preference: MeasurementPreference) => void;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const optionsId = useId();

  function closeAndFocus() {
    setOpen(false);
    button.current?.focus();
  }

  return (
    <div
      className="ingredient-unit-selector"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          closeAndFocus();
        }
      }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse" && !event.currentTarget.contains(document.activeElement)) {
          setOpen(false);
        }
      }}
      role="group"
      aria-label="Ingredient units"
    >
      <button
        aria-controls={optionsId}
        aria-expanded={open}
        className="ingredient-unit-current"
        onClick={() => setOpen((previous) => !previous)}
        ref={button}
        type="button"
      >
        {UNIT_OPTIONS[preference]}
        <ChevronDown aria-hidden="true" size={12} />
      </button>
      <div className="ingredient-unit-options" id={optionsId} inert={!open}>
        <div>
          {UNIT_VALUES.filter((value) => value !== preference).map((value) => (
            <button
              key={value}
              onClick={() => {
                onChange(value);
                closeAndFocus();
              }}
              type="button"
            >
              {UNIT_OPTIONS[value]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
