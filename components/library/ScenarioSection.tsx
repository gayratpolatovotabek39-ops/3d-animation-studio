"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { runScenario, SCENARIO_HELP, type ScenarioLog } from "@/lib/scenario";
import { LibrarySection } from "./LibrarySection";

/** Chizma Sahna scenario commands, written straight into the Studio timeline. */
export function ScenarioSection() {
  const [text, setText] = useState("");
  const [log, setLog] = useState<ScenarioLog[]>([]);

  return (
    <LibrarySection title="Ssenariy (Chizma)">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) setLog(runScenario(text));
        }}
        placeholder={SCENARIO_HELP.join("\n")}
        spellCheck={false}
        rows={6}
        className="w-full resize-y rounded border border-ed-border bg-ed-field p-1.5 font-mono text-[10px] leading-snug text-ed-text placeholder:text-ed-muted/60 focus:border-ed-accent focus:outline-none"
      />
      <button
        type="button"
        disabled={!text.trim()}
        onClick={() => setLog(runScenario(text))}
        title="Joriy kadrdan boshlab timeline'ga yozadi (Ctrl+Enter)"
        className="mt-1 flex h-7 w-full items-center justify-center gap-1 rounded bg-ed-accent text-[11px] text-white hover:brightness-110 disabled:opacity-40"
      >
        <Play size={12} />
        Timeline&apos;ga yozish
      </button>
      {log.length > 0 && (
        <ul className="mt-1 flex flex-col gap-0.5 text-[10px] leading-snug">
          {log.map((l, i) => (
            <li key={i} className={l.ok ? "text-ed-muted" : "text-red-300"}>
              {l.ok ? "✓" : "✗"} {l.line} — {l.msg}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-[9px] leading-snug text-ed-muted">
        Har qator — bitta buyruq, ketma-ket ijro bo&apos;ladi. «birga:» bilan boshlangan qator oldingisi bilan bir vaqtda.
        Natija oddiy keyframe&apos;lar: keyin qo&apos;lda tahrirlash mumkin.
      </p>
    </LibrarySection>
  );
}
