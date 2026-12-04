"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { addPerson, PEOPLE, PEOPLE_GROUPS, personThumb, type PersonDef } from "@/lib/models/peopleLibrary";
import { LibrarySection } from "./LibrarySection";

/** Characters → People: ready-made 3D people, shown with thumbnails. */
export function PeopleSection() {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const add = async (p: PersonDef) => {
    setLoading(p.id);
    setError(null);
    try {
      await addPerson(p);
    } catch {
      setError(`Could not load ${p.name}.`);
    } finally {
      setLoading(null);
    }
  };

  return (
    <LibrarySection title="Characters · People">
      <div className="flex flex-col gap-2">
        {PEOPLE_GROUPS.map((g) => (
          <LibrarySection key={g.id} title={g.title} defaultOpen={g.id === "own"}>
            <div className="grid grid-cols-3 gap-1.5">
              {PEOPLE.filter((p) => p.group === g.id).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={loading !== null}
                  title={`Add ${p.name}`}
                  onClick={() => add(p)}
                  className="flex aspect-square flex-col items-center justify-center gap-1 rounded border border-ed-border bg-ed-field p-1 text-ed-text hover:border-ed-accent hover:bg-ed-hover disabled:opacity-60"
                >
                  {loading === p.id ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={personThumb(p)} alt="" className="h-10 w-10 object-contain" />
                  )}
                  <span className="w-full truncate text-center text-[10px] leading-none">{p.name}</span>
                </button>
              ))}
            </div>
          </LibrarySection>
        ))}
        {error && <p className="text-[10px] text-red-300">{error}</p>}
        <p className="text-[9px] leading-snug text-ed-muted">
          To make them move: import Mixamo FBX motions in Motion Library, select a person and click a motion.
        </p>
      </div>
    </LibrarySection>
  );
}
