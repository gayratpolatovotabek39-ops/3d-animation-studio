"use client";

import { useState } from "react";

interface ColorFieldProps {
  label: string;
  value: string; // #rrggbb
  onChange: (value: string) => void;
}

const HEX = /^#?[0-9a-f]{6}$/i;

/** Color swatch (native picker, live updates) plus an editable hex value. */
export function ColorField({ label, value, onChange }: ColorFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft && HEX.test(draft)) onChange(`#${draft.replace("#", "").toLowerCase()}`);
    setDraft(null);
  };

  return (
    <div className="flex h-6 items-center gap-2">
      <span className="w-20 shrink-0 text-[11px] text-ed-muted">{label}</span>
      <label className="relative h-6 flex-1 cursor-pointer overflow-hidden rounded border border-ed-border">
        <span className="absolute inset-0" style={{ background: value }} />
        <input
          type="color"
          aria-label={`${label} color`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
      <input
        aria-label={`${label} hex`}
        className="h-6 w-[4.5rem] rounded bg-ed-field px-1.5 font-mono text-[11px] uppercase text-ed-text outline-none ring-ed-accent focus:ring-1"
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            const input = e.currentTarget;
            setDraft(null);
            requestAnimationFrame(() => input.blur());
          }
        }}
      />
    </div>
  );
}
