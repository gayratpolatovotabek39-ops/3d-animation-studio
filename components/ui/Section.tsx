"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

interface SectionProps {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

/** Collapsible group inside a properties tab (like Blender's panels). */
export function Section({ title, defaultOpen = true, children }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <section className="rounded-md bg-ed-header/40">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-7 w-full items-center gap-1 px-2 text-left text-[11px] font-semibold text-ed-text"
      >
        <Chevron size={12} className="text-ed-muted" />
        {title}
      </button>
      {open && <div className="flex flex-col gap-2 px-2.5 pb-2.5">{children}</div>}
    </section>
  );
}

interface CheckboxProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Checkbox({ label, checked, onChange }: CheckboxProps) {
  return (
    <label className="flex h-6 cursor-pointer items-center gap-2 text-[11px] text-ed-text">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 accent-ed-accent"
      />
      {label}
    </label>
  );
}
