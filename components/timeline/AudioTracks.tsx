"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { Volume2 } from "lucide-react";
import { addSoundClip, dragClip, importSoundFiles, isAudioFile } from "@/lib/audio/actions";
import { cachedBuffer, cachedPeaks, PEAK_RATE, soundInfo, useSoundsVersion } from "@/lib/audio/buffers";
import { envelopeAt } from "@/lib/audio/graph";
import { GROUP_COLOR } from "@/lib/audio/library";
import { useAudioStore } from "@/store/audioStore";
import { useEditorStore } from "@/store/editorStore";
import type { AudioClip } from "@/types/audio";
import { TimelineBar, type TimelineRange } from "./TimelineBar";

/** Drag type used by the Audio tab's library list. */
export const SOUND_DRAG_TYPE = "application/x-studio-sound";
const ROW_PX = 22;

/** Waveform of the part of the sound the clip plays (trim, loop and fades included). */
function Waveform({ clip }: { clip: AudioClip }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const version = useSoundsVersion();
  const fps = useEditorStore((s) => s.fps);

  useEffect(() => {
    const cv = ref.current, peaks = cachedPeaks(clip.sound), buf = cachedBuffer(clip.sound);
    if (!cv) return;
    const x = cv.getContext("2d");
    if (!x) return;
    const W = cv.width, H = cv.height, mid = H / 2;
    x.clearRect(0, 0, W, H);
    if (!peaks || !buf) return;
    const len = clip.length / fps, dur = buf.duration;
    x.fillStyle = "rgba(255,255,255,0.55)";
    for (let i = 0; i < W; i++) {
      const tc = (i / W) * len;
      let t = clip.offset + tc;
      if (clip.loop) t %= dur;
      else if (t >= dur) break;
      const v = peaks[Math.min(peaks.length - 1, Math.floor(t * PEAK_RATE))] * envelopeAt(clip, tc, len) * Math.min(1.5, clip.volume);
      const h = Math.max(0.5, v * (mid - 1));
      x.fillRect(i, mid - h, 1, h * 2);
    }
    if (clip.loop)
      for (let k = dur - (clip.offset % dur); k < len; k += dur) {
        x.fillStyle = "rgba(255,255,255,0.35)";
        x.fillRect(Math.round((k / len) * W), 0, 1, H);
      }
  }, [clip, version, fps]);

  return <canvas ref={ref} width={600} height={36} className="pointer-events-none absolute inset-0 h-full w-full" />;
}

function Clip({ clip, range }: { clip: AudioClip; range: TimelineRange }) {
  const selected = useAudioStore((s) => s.selectedClipId === clip.id);
  const selectClip = useAudioStore((s) => s.selectClip);
  const updateClip = useAudioStore((s) => s.updateClip);
  const startTrack = useRef<number | null>(null);
  const info = soundInfo(clip.sound);
  const tags = `${clip.loop ? " ⟳" : ""}${clip.source.kind !== "none" ? " 🔉" : ""}${clip.event ? " ◆" : ""}`;

  return (
    <TimelineBar
      start={clip.startFrame}
      length={clip.length}
      range={range}
      selected={selected}
      className={clip.muted ? "opacity-40" : ""}
      title={`${info.name}${tags} — drag to move (up/down = other lane); drag the left edge to cut the start of the sound, the right edge to cut its end. Click for settings.`}
      style={{ background: `linear-gradient(${GROUP_COLOR[info.group]}, ${GROUP_COLOR[info.group]}bb)` }}
      background={<Waveform clip={clip} />}
      onBegin={() => (startTrack.current = clip.track)}
      onChange={(s, len, edge) => dragClip(clip, s, len, edge)}
      onRows={(rows) => {
        const base = startTrack.current ?? clip.track;
        const track = Math.max(0, Math.min(15, base + rows));
        if (track !== clip.track) updateClip(clip.id, { track });
      }}
      onClick={() => selectClip(clip.id)}
    >
      {info.icon} {info.name}
      {tags}
    </TimelineBar>
  );
}

/** Audio lanes under the object tracks: sound clips, drop target for the library and for files. */
export function AudioTracks({ range }: { range: TimelineRange }) {
  const clips = useAudioStore((s) => s.clips);
  const selectClip = useAudioStore((s) => s.selectClip);
  const [hover, setHover] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const lanes = Math.max(2, ...clips.map((c) => c.track + 2));

  const frameAt = (e: DragEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.round(range.frameStart + ((e.clientX - r.left) / r.width) * range.span);
  };
  const accepts = (e: DragEvent) => e.dataTransfer.types.includes(SOUND_DRAG_TYPE) || e.dataTransfer.types.includes("Files");

  const onDrop = async (e: DragEvent<HTMLDivElement>, lane: number) => {
    e.preventDefault();
    setHover(null);
    const frame = frameAt(e);
    const id = e.dataTransfer.getData(SOUND_DRAG_TYPE);
    if (id) {
      await addSoundClip(id, frame, lane);
      return;
    }
    const files = [...e.dataTransfer.files].filter(isAudioFile);
    if (!files.length) return setMsg("Only sound files (MP3, WAV, OGG) can be dropped here.");
    const { ids, errors } = await importSoundFiles(files);
    let f = frame;
    for (const sid of ids) {
      const c = await addSoundClip(sid, f, lane);
      if (c) f = c.startFrame + c.length;
    }
    setMsg(errors.length ? errors.join(" · ") : null);
  };

  return (
    <div className="flex flex-col gap-1 pb-1">
      {Array.from({ length: lanes }, (_, lane) => (
        <div
          key={lane}
          data-track
          className={`relative rounded-sm ${hover === lane ? "bg-ed-accent/25" : "bg-[#2a3340]/40"}`}
          style={{ height: ROW_PX }}
          onPointerDown={() => selectClip(null)}
          onDragOver={(e) => {
            if (!accepts(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            setHover(lane);
          }}
          onDragLeave={() => setHover((h) => (h === lane ? null : h))}
          onDrop={(e) => void onDrop(e, lane)}
        >
          <span className="pointer-events-none absolute right-1 top-0 z-10 flex items-center gap-0.5 text-[9px] leading-[22px] text-ed-muted/50">
            <Volume2 size={9} /> A{lane + 1}
          </span>
          {lane === 0 && !clips.length && (
            <span className="pointer-events-none pl-1 text-[9px] leading-[22px] text-ed-muted/70">
              Drag sounds here from Properties → Audio, or drop MP3/WAV files
            </span>
          )}
          {clips.filter((c) => c.track === lane).map((c) => (
            <Clip key={c.id} clip={c} range={range} />
          ))}
        </div>
      ))}
      {msg && <div className="text-[9px] text-red-300">{msg}</div>}
    </div>
  );
}
