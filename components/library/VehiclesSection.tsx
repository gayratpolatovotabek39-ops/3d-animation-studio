"use client";

import { addVehicle, VEHICLE_GROUPS, VEHICLES, vehicleThumb } from "@/lib/models/vehicleLibrary";
import { ModelGridSection } from "./ModelGridSection";

/** Vehicles: cars, motorcycles and aircraft, shown with thumbnails. */
export function VehiclesSection() {
  return <ModelGridSection title="Vehicles" groups={VEHICLE_GROUPS} items={VEHICLES} thumb={vehicleThumb} add={addVehicle} />;
}
