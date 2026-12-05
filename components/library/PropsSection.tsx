"use client";

import { addProp, PROP_GROUPS, PROPS, propThumb } from "@/lib/models/propLibrary";
import { ModelGridSection } from "./ModelGridSection";

/** Props: ready-made objects (clouds, bombs…), shown with thumbnails. */
export function PropsSection() {
  return <ModelGridSection title="Props" groups={PROP_GROUPS} items={PROPS} thumb={propThumb} add={addProp} />;
}
