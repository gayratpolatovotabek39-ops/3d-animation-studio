"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { addVehicle, VEHICLE_GROUPS, VEHICLES, vehicleThumb, type VehicleDef } from "@/lib/models/vehicleLibrary";
import { LibrarySection } from "./LibrarySection";

/** Vehicles: cars and motorcycles, shown with thumbnails. */
export function VehiclesSection() {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const add = async (v: VehicleDef) => {
    setLoading(v.id);
    setError(null);
    try {
      await addVehicle(v);
    } catch {
      setError(`Could not load ${v.name}.`);
    } finally {
      setLoading(null);
    }
  };

  return (
    <LibrarySection title="Vehicles">
      <div className="flex flex-col gap-2">
        {VEHICLE_GROUPS.map((g) => (
          <LibrarySection key={g.id} title={g.title} defaultOpen>
            <div className="grid grid-cols-3 gap-1.5">
              {VEHICLES.filter((v) => v.group === g.id).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  disabled={loading !== null}
                  title={`Add ${v.name}`}
                  onClick={() => add(v)}
                  className="flex aspect-square flex-col items-center justify-center gap-1 rounded border border-ed-border bg-ed-field p-1 text-ed-text hover:border-ed-accent hover:bg-ed-hover disabled:opacity-60"
                >
                  {loading === v.id ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={vehicleThumb(v)} alt="" className="h-10 w-10 object-contain" />
                  )}
                  <span className="w-full truncate text-center text-[10px] leading-none">{v.name}</span>
                </button>
              ))}
            </div>
          </LibrarySection>
        ))}
        {error && <p className="text-[10px] text-red-300">{error}</p>}
      </div>
    </LibrarySection>
  );
}
