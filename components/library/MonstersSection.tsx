"use client";

import { addMonster, MONSTER_GROUPS, MONSTERS, monsterThumb } from "@/lib/models/monsterLibrary";
import { ModelGridSection } from "./ModelGridSection";

/** Monsters: fantasy warriors, beasts and dragons. */
export function MonstersSection() {
  return <ModelGridSection title="Monsters" groups={MONSTER_GROUPS} items={MONSTERS} thumb={monsterThumb} add={addMonster} />;
}
