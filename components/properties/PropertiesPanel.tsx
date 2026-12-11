"use client";

import { useState, type ReactNode } from "react";
import { Bone, Box, Circle, Film, Globe, Lightbulb, SlidersHorizontal, Video, Volume2, type LucideIcon } from "lucide-react";
import { CameraTab } from "./CameraTab";
import { AudioTab } from "./AudioTab";
import { useAudioStore } from "@/store/audioStore";
import { AnimationTab } from "./AnimationTab";
import { BonesTab } from "./BonesTab";
import { FaceTab, FaceTabIcon } from "./FaceTab";
import { BoneSection } from "@/components/rig/BoneSection";
import { Panel } from "@/components/ui/Panel";
import { useSelectedObject } from "@/hooks/useSelectedObject";
import type { SceneObject } from "@/types/scene";
import { LightTab } from "./LightTab";
import { MaterialTab } from "./MaterialTab";
import { ObjectTab } from "./ObjectTab";
import { WorldTab } from "./WorldTab";

type TabId = "object" | "material" | "light" | "animation" | "bones" | "face" | "camera" | "audio" | "world";

interface TabDef {
  id: TabId;
  label: string;
  icon: LucideIcon;
  className: string;
  render: () => ReactNode;
}

/** Tabs available for the current selection (Audio and World are always there). */
function getTabs(obj: SceneObject | undefined): TabDef[] {
  const tabs: TabDef[] = [];
  if (obj) {
    // key resets local drafts when the selection changes
    tabs.push({
      id: "object",
      label: "Object",
      icon: Box,
      className: "text-ed-orange",
      render: () => <ObjectTab key={obj.id} obj={obj} />,
    });
    if (obj.type === "mesh") {
      tabs.push({
        id: "material",
        label: "Material",
        icon: Circle,
        className: "text-[#e5636f]",
        render: () => <MaterialTab key={obj.id} obj={obj} />,
      });
      tabs.push({
        id: "animation",
        label: "Animation",
        icon: Film,
        className: "text-[#7fd1ff]",
        // 🦴 Bones on basic shapes too, posed on the timeline.
        render: () => (
          <div key={obj.id} className="flex flex-col gap-2 p-2">
            <BoneSection obj={obj} />
          </div>
        ),
      });
    } else if (obj.type === "camera") {
      tabs.push({
        id: "camera",
        label: "Camera",
        icon: Video,
        className: "text-[#9ad48a]",
        render: () => <CameraTab key={obj.id} obj={obj} />,
      });
    } else if (obj.type === "model") {
      tabs.push({
        id: "animation",
        label: "Animation",
        icon: Film,
        className: "text-[#7fd1ff]",
        render: () => <AnimationTab key={obj.id} obj={obj} />,
      });
      // 🦴 Blender's Armature tab: the bone studio and every bone setting.
      tabs.push({
        id: "bones",
        label: "Suyaklar (Armature)",
        icon: Bone,
        className: "text-[#9be22d]",
        render: () => <BonesTab key={obj.id} obj={obj} />,
      });
      // 🙂 Facial animation: expressions, blinking, expression editor.
      tabs.push({
        id: "face",
        label: "Yuz (Face)",
        icon: FaceTabIcon,
        className: "text-[#f7b267]",
        render: () => <FaceTab key={obj.id} obj={obj} />,
      });
    } else {
      tabs.push({
        id: "light",
        label: "Light",
        icon: Lightbulb,
        className: "text-[#f5d76e]",
        render: () => <LightTab key={obj.id} obj={obj} />,
      });
    }
  }
  tabs.push({ id: "audio", label: "Audio", icon: Volume2, className: "text-[#5fc9a8]", render: () => <AudioTab /> });
  tabs.push({ id: "world", label: "World", icon: Globe, className: "text-[#e05555]", render: () => <WorldTab /> });
  return tabs;
}

/** Right panel: properties of the selection and the world, in Blender-style vertical tabs. */
export function PropertiesPanel() {
  const obj = useSelectedObject();
  const [preferred, setPreferred] = useState<TabId>("object");
  // Picking a sound clip on the timeline opens the Audio tab.
  const focusTick = useAudioStore((s) => s.focusTick);
  const [seenTick, setSeenTick] = useState(focusTick);
  if (focusTick !== seenTick) {
    setSeenTick(focusTick);
    setPreferred("audio");
  }
  const tabs = getTabs(obj);
  // Keep the user's last choice when it exists for this selection; otherwise fall back to the first tab.
  const active = tabs.find((t) => t.id === preferred) ?? tabs[0];

  return (
    <Panel title="Properties" icon={SlidersHorizontal} className="flex-1">
      <div className="flex h-full">
        <nav
          className="flex w-8 shrink-0 flex-col items-center gap-1 border-r border-ed-border bg-ed-bg py-1.5"
          role="tablist"
          aria-orientation="vertical"
        >
          {tabs.map(({ id, label, icon: Icon, className }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active.id === id}
              aria-label={label}
              title={label}
              onClick={() => setPreferred(id)}
              className={`flex h-7 w-7 items-center justify-center rounded ${
                active.id === id ? "bg-ed-panel" : "opacity-60 hover:bg-ed-hover hover:opacity-100"
              }`}
            >
              <Icon size={14} className={className} />
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1 overflow-auto" role="tabpanel" aria-label={active.label}>
          {active.render()}
        </div>
      </div>
    </Panel>
  );
}
