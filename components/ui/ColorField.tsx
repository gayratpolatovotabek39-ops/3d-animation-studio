"use client";

import { useState, useSyncExternalStore } from "react";
import { Pipette } from "lucide-react";

/** Chromium's screen colour picker (window.EyeDropper). */
interface EyeDropperApi {
  open: () => Promise<{ sRGBHex: string }>;
}
const eyeDropper = () =>
  (globalThis as unknown as { EyeDropper?: new () => EyeDropperApi }).EyeDropper ?? null;

const noSubscribe = () => () => {};

/** "rgb(12, 34, 56)" or "#abc" → "#rrggbb". */
function toHex(c: string): string | null {
  const m = c.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (m) return `#${m.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(c)) return `#${[...c.slice(1)].map((ch) => ch + ch).join("")}`.toLowerCase();
  return null;
}

interface ColorFieldProps {
  label: string;
  value: string; // #rrggbb
  onChange: (value: string) => void;
}

const HEX = /^#?[0-9a-f]{6}$/i;

/** Color swatch (native picker, live updates) plus an editable hex value. */
export function ColorField({ label, value, onChange }: ColorFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  // Known only in the browser (after mount), so server and client markup match.
  const canPick = useSyncExternalStore(noSubscribe, () => !!eyeDropper(), () => false);

  /** Eyedropper: pick any colour on the screen (viewport, a texture, a photo…). */
  const pick = async () => {
    const Ctor = eyeDropper();
    if (!Ctor) return;
    try {
      const hex = toHex((await new Ctor().open()).sRGBHex);
      if (hex) onChange(hex);
    } catch {
      // Cancelled with Esc.
    }
  };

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
      {canPick && (
        <button
          type="button"
          aria-label={`${label}: ekrandan rang olish`}
          title="Rang aniqlovchi (Eyedropper): ekrandagi istalgan nuqtani bosing — o'sha rang olinadi"
          onClick={pick}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-ed-field text-ed-muted hover:bg-ed-hover hover:text-ed-text"
        >
          <Pipette size={12} />
        </button>
      )}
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
