"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** Change per pixel when drag-scrubbing the label. */
  step?: number;
  precision?: number;
  suffix?: string;
  /** With both min and max set, the field shows a Blender-style fill bar. */
  min?: number;
  max?: number;
  /** Width class for the label area (default fits a single axis letter). */
  labelWidthClass?: string;
  /** Tailwind text color class for the label (e.g. axis colors). */
  labelClassName?: string;
}

/**
 * Blender-style numeric field: drag the label left/right to scrub,
 * or click the value to type. Enter commits, Escape cancels.
 */
export function NumberField({
  label,
  value,
  onChange,
  step = 0.01,
  precision = 3,
  suffix = "",
  min,
  max,
  labelWidthClass = "w-6",
  labelClassName = "text-ed-muted",
}: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelRef = useRef(false);
  const scrubRef = useRef<{ startX: number; startValue: number } | null>(null);

  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
  const emit = (n: number) => onChange(clamp(n));
  const hasRange = min !== undefined && max !== undefined;
  const fill = hasRange ? ((value - min) / (max - min)) * 100 : 0;

  const commit = () => {
    if (!cancelRef.current && draft !== null) {
      const n = Number.parseFloat(draft);
      if (Number.isFinite(n)) emit(n);
    }
    cancelRef.current = false;
    setDraft(null);
  };

  const onScrubStart = (e: ReactPointerEvent<HTMLSpanElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubRef.current = { startX: e.clientX, startValue: value };
  };
  const onScrubMove = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const s = scrubRef.current;
    if (!s) return;
    const factor = e.shiftKey ? 0.1 : 1; // Shift = fine control
    emit(s.startValue + (e.clientX - s.startX) * step * factor);
  };
  const onScrubEnd = () => {
    scrubRef.current = null;
  };

  return (
    <div className="relative flex h-6 items-stretch overflow-hidden rounded bg-ed-field text-xs ring-ed-accent focus-within:ring-1">
      {hasRange && draft === null && (
        <div className="pointer-events-none absolute inset-y-0 left-0 bg-ed-accent/45" style={{ width: `${fill}%` }} />
      )}
      <span
        className={`relative flex shrink-0 cursor-ew-resize touch-none select-none items-center px-1.5 font-semibold ${labelWidthClass} ${labelClassName}`}
        title="Drag to adjust (Shift for fine)"
        onPointerDown={onScrubStart}
        onPointerMove={onScrubMove}
        onPointerUp={onScrubEnd}
        onPointerCancel={onScrubEnd}
      >
        {label}
      </span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        className="relative min-w-0 flex-1 bg-transparent pr-2 text-right font-mono text-[11px] text-ed-text outline-none"
        value={draft ?? `${value.toFixed(precision)}${suffix}`}
        onFocus={(e) => {
          setDraft(value.toFixed(precision));
          requestAnimationFrame(() => e.target.select());
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            cancelRef.current = true;
            e.currentTarget.blur();
          }
        }}
      />
    </div>
  );
}
