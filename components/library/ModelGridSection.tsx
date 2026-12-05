"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { LibrarySection } from "./LibrarySection";

export interface GridItem {
  id: string;
  name: string;
  group: string;
}

interface ModelGridSectionProps<T extends GridItem> {
  title: string;
  groups: { id: T["group"]; title: string }[];
  items: T[];
  thumb: (item: T) => string;
  add: (item: T) => Promise<void>;
  /** Hint under the grid. */
  note?: string;
}

/** A library section of bundled models in groups, shown as thumbnails (Vehicles, Props…). */
export function ModelGridSection<T extends GridItem>({ title, groups, items, thumb, add, note }: ModelGridSectionProps<T>) {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onAdd = async (item: T) => {
    setLoading(item.id);
    setError(null);
    try {
      await add(item);
    } catch {
      setError(`Could not load ${item.name}.`);
    } finally {
      setLoading(null);
    }
  };

  return (
    <LibrarySection title={title}>
      <div className="flex flex-col gap-2">
        {groups.map((g) => (
          <LibrarySection key={g.id} title={g.title} defaultOpen>
            <div className="grid grid-cols-3 gap-1.5">
              {items
                .filter((v) => v.group === g.id)
                .map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    disabled={loading !== null}
                    title={`Add ${v.name}`}
                    onClick={() => onAdd(v)}
                    className="flex aspect-square flex-col items-center justify-center gap-1 rounded border border-ed-border bg-ed-field p-1 text-ed-text hover:border-ed-accent hover:bg-ed-hover disabled:opacity-60"
                  >
                    {loading === v.id ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumb(v)} alt="" className="h-10 w-10 object-contain" />
                    )}
                    <span className="w-full truncate text-center text-[10px] leading-none">{v.name}</span>
                  </button>
                ))}
            </div>
          </LibrarySection>
        ))}
        {error && <p className="text-[10px] text-red-300">{error}</p>}
        {note && <p className="text-[9px] leading-snug text-ed-muted">{note}</p>}
      </div>
    </LibrarySection>
  );
}
