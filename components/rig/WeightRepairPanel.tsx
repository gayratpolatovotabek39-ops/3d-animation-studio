"use client";

import { useState, useSyncExternalStore } from "react";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Loader2, Redo2, RefreshCw, RotateCcw, Save, Square, Undo2 } from "lucide-react";
import { DEFAULT_PARAMS, type RepairKind, type RepairParams, type Persistence, type WeightRepairSession } from "@/lib/animation/weights/session";
import type { VizMode } from "@/lib/animation/weights/visualize";
import type { WeightIssueKind } from "@/lib/animation/weights/types";

const btn =
  "flex h-7 items-center justify-center gap-1 rounded bg-ed-field px-2 text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-50";
const on = "!bg-ed-accent !text-white";
const head = "text-[10px] font-semibold uppercase tracking-wider text-ed-muted";
const field = "h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none ring-ed-accent focus:ring-1";

const OPS: { kind: RepairKind; label: string; title: string }[] = [
  { kind: "removeInvalid", label: "Noto'g'rilarni olish", title: "NaN, cheksiz, manfiy og'irliklar va yo'q suyakka ta'sirlarni olib tashlaydi, qolganini 1 ga keltiradi" },
  { kind: "normalize", label: "Normallash", title: "Har cho'qqining og'irliklari yig'indisini aniq 1 qiladi" },
  { kind: "limit", label: "Ta'sirni cheklash", title: "Eng kuchli N ta suyakni qoldiradi va 1 ga keltiradi" },
  { kind: "zero", label: "Nol og'irlik", title: "Og'irligi yo'q cho'qqilarni faqat ishonchli qo'shnilardan tiklaydi (taxmin qilmaydi)" },
  { kind: "smooth", label: "Silliqlash", title: "Suyaklar orasidagi keskin o'tishlarni yumshatadi" },
  { kind: "mirror", label: "Ko'zgu", title: "Bir tomonning og'irliklarini suyak nomlari bo'yicha ikkinchi tomonga ko'chiradi" },
];

const MODES: { mode: VizMode; label: string }[] = [
  { mode: "boneWeight", label: "Suyak og'irligi" },
  { mode: "distribution", label: "Ta'sirlar soni" },
  { mode: "dominant", label: "Asosiy suyak" },
  { mode: "heatmap", label: "Issiqlik xaritasi" },
  { mode: "problems", label: "Muammolar" },
  { mode: "seams", label: "Choklar" },
];

const KIND_LABELS: Partial<Record<WeightIssueKind, string>> = {
  nan: "NaN",
  infinite: "Cheksiz",
  negative: "Manfiy",
  "zero-sum": "Nol og'irlik",
  "bad-sum": "Yig'indi ≠ 1",
  "bad-bone-index": "Yo'q suyak",
  "duplicate-bone": "Takror suyak",
  "too-many-influences": "4 dan ko'p ta'sir",
  "missing-skinIndex": "skinIndex yo'q",
  "missing-skinWeight": "skinWeight yo'q",
  "bad-format": "Format",
  "count-mismatch": "Soni mos emas",
  malformed: "Buzilgan",
  "bad-skeleton": "Skelet",
  "no-skinned-mesh": "Skinli mesh yo'q",
};

const PERSIST: Record<Persistence, { text: string; cls: string }> = {
  none: { text: "Saqlangan tuzatish yo'q", cls: "text-ed-muted" },
  saved: { text: "Saqlangan", cls: "text-[#9be22d]" },
  unsaved: { text: "Saqlanmagan o'zgarishlar bor", cls: "text-ed-orange" },
  "stale-recipe": { text: "Eskirgan: suyaklar yoki bo'yoq o'zgargan — qo'llanmadi", cls: "text-ed-orange" },
  "stale-base": { text: "Eskirgan: asosiy og'irliklar o'zgargan — qo'llanmadi", cls: "text-ed-orange" },
  invalid: { text: "Saqlangan tuzatishni qo'llab bo'lmadi", cls: "text-red-300" },
};

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * The Rig Studio "Tuzatish" (Weight Repair) tab. Everything it shows comes
 * from the WeightRepairSession; saving goes through `onSave` (the asset store).
 */
export function WeightRepairPanel({
  session,
  onSave,
  onApplyAnyway,
}: {
  session: WeightRepairSession;
  onSave: () => Promise<void>;
  onApplyAnyway: () => Promise<void>;
}) {
  const st = useSyncExternalStore(
    (f) => session.subscribe(f),
    () => session.state,
    () => session.state,
  );
  const [p, setP] = useState<RepairParams>(DEFAULT_PARAMS);
  const [saving, setSaving] = useState(false);
  const [showIssues, setShowIssues] = useState(false);
  // While the saved repairs are being built nothing may change the weights (see session.buildSave).
  const busy = !!st.job || st.saving;
  const rep = st.report;
  const persist = PERSIST[st.persistence];
  const anySelected = st.meshes.some((m) => m.selected);

  const save = async () => {
    setSaving(true);
    try {
      await onSave();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {/* ---- status / saving ---- */}
      <h3 className={head}>Holat</h3>
      <p className={`leading-snug ${persist.cls}`}>
        {st.persistence === "saved" ? <CheckCircle2 size={11} className="mr-1 inline" /> : st.persistence !== "none" ? <AlertTriangle size={11} className="mr-1 inline" /> : null}
        {persist.text}
      </p>
      {st.persistenceReason && st.persistence !== "unsaved" && <p className="leading-snug text-ed-muted">{st.persistenceReason}</p>}
      <div className="grid grid-cols-2 gap-1">
        <button type="button" className={`${btn} col-span-2 !bg-[#2f8a4a] !text-white`} disabled={busy || saving || st.persistence !== "unsaved"} onClick={() => void save()}>
          {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} Tuzatishlarni saqlash
        </button>
        {st.persistence === "stale-base" && (
          <button
            type="button"
            className={`${btn} col-span-2`}
            disabled={busy}
            onClick={() => {
              if (window.confirm("Saqlangan tuzatishlar boshqa asosiy og'irliklar ustida qilingan. Geometriya va skelet mos. Baribir qo'llansinmi?")) void onApplyAnyway();
            }}
          >
            Baribir qo&apos;llash…
          </button>
        )}
      </div>

      {/* ---- validation ---- */}
      <h3 className={head}>Tekshiruv</h3>
      {rep ? (
        <>
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 rounded bg-ed-field p-1.5">
            <span className="text-ed-muted">Meshlar</span>
            <span>{rep.meshes.length}</span>
            <span className="text-ed-muted">Cho&apos;qqilar</span>
            <span>{fmt(rep.totalVertices)}</span>
            <span className="text-ed-muted">To&apos;g&apos;ri</span>
            <span className="text-[#9be22d]">{fmt(rep.validVertices)}</span>
            <span className="text-ed-muted">Xatolar</span>
            <span className={rep.errorCount ? "text-red-300" : ""}>{fmt(rep.errorCount)}</span>
            <span className="text-ed-muted">Ogohlantirish</span>
            <span className={rep.warningCount ? "text-ed-orange" : ""}>{fmt(rep.warningCount)}</span>
          </div>
          {Object.keys(rep.byKind).length > 0 && (
            <div className="flex flex-wrap gap-1">
              {Object.entries(rep.byKind).map(([k, n]) => (
                <span key={k} className="rounded bg-ed-field px-1.5 py-0.5 text-[10px]">
                  {KIND_LABELS[k as WeightIssueKind] ?? k}: {fmt(n!)}
                </span>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-1">
            <button type="button" className={btn} disabled={busy || st.validating} onClick={() => void session.validate()}>
              {st.validating ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Qayta tekshirish
            </button>
            <button type="button" className={btn} disabled={!rep.issues.length} onClick={() => setShowIssues(!showIssues)}>
              {showIssues ? "Ro'yxatni yopish" : `Batafsil (${fmt(rep.issues.length)}${rep.truncated ? "+" : ""})`}
            </button>
          </div>
          {showIssues && (
            <div className="max-h-48 overflow-y-auto rounded bg-ed-field text-[10px]">
              {rep.issues.slice(0, 300).map((i, n) => (
                <div key={n} className="border-b border-ed-border/40 px-1.5 py-0.5" title={i.fix}>
                  <span className={i.severity === "error" ? "text-red-300" : i.severity === "warning" ? "text-ed-orange" : "text-ed-muted"}>●</span>{" "}
                  {i.mesh?.path ?? "model"}
                  {i.vertex !== null ? ` #${i.vertex}` : ""}
                  {i.bone !== null ? ` · suyak ${i.bone}` : ""} — {KIND_LABELS[i.kind] ?? i.kind}: {String(i.value)}
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="text-ed-muted">
          <Loader2 size={11} className="mr-1 inline animate-spin" /> Tekshirilmoqda…
        </p>
      )}

      {/* ---- meshes ---- */}
      {st.meshes.length > 1 && (
        <>
          <h3 className={head}>Meshlar</h3>
          <div className="max-h-28 overflow-y-auto rounded bg-ed-field">
            {st.meshes.map((m) => (
              <label key={m.path} className="flex items-center gap-1.5 px-2 py-0.5" title={m.sharedWith ? `Geometriyasi ${m.sharedWith} bilan umumiy — o'shasi orqali tuzatiladi` : m.path}>
                <input type="checkbox" checked={m.selected} disabled={!!m.sharedWith || busy} onChange={(e) => session.setSelected(m.path, e.target.checked)} />
                <span className="min-w-0 flex-1 truncate">{m.name || m.path}</span>
                <span className="text-[10px] text-ed-muted">{m.sharedWith ? "umumiy" : fmt(m.vertices)}</span>
              </label>
            ))}
          </div>
        </>
      )}

      {/* ---- repairs ---- */}
      <h3 className={head}>Tuzatish</h3>
      <div className="grid grid-cols-2 gap-1">
        {OPS.map((o) => (
          <button key={o.kind} type="button" className={btn} title={o.title} disabled={busy || !anySelected} onClick={() => void session.run(o.kind, p)}>
            {o.label}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-1.5" title="Ta'sirni cheklash: cho'qqi uchun eng ko'p suyak">
        Cheklash N
        <select className={field} value={p.limit} onChange={(e) => setP({ ...p, limit: +e.target.value })}>
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1.5">
        Silliq kuchi
        <input type="range" min={0.05} max={1} step={0.05} value={p.smoothStrength} className="flex-1" onChange={(e) => setP({ ...p, smoothStrength: +e.target.value })} />
        {p.smoothStrength.toFixed(2)}
      </label>
      <label className="flex items-center gap-1.5">
        Takror
        <input type="range" min={1} max={20} step={1} value={p.smoothIterations} className="flex-1" onChange={(e) => setP({ ...p, smoothIterations: +e.target.value })} />
        {p.smoothIterations}
      </label>
      <div className="flex items-center gap-1.5">
        Ko&apos;zgu
        <select className={field} value={p.mirrorAxis} onChange={(e) => setP({ ...p, mirrorAxis: e.target.value as RepairParams["mirrorAxis"] })}>
          <option value="x">X o&apos;qi</option>
          <option value="y">Y o&apos;qi</option>
          <option value="z">Z o&apos;qi</option>
        </select>
        <select className={field} value={p.mirrorDirection} onChange={(e) => setP({ ...p, mirrorDirection: e.target.value as RepairParams["mirrorDirection"] })}>
          <option value="+to-">+ → −</option>
          <option value="-to+">− → +</option>
        </select>
      </div>

      {/* ---- job ---- */}
      {st.job && (
        <div className="rounded bg-ed-field p-1.5">
          <div className="flex items-center gap-1">
            <Loader2 size={11} className="animate-spin" />
            <b className="min-w-0 flex-1 truncate">{st.job.label}</b>
            <span>{st.job.progress ? `${st.job.progress.percent.toFixed(0)}%` : "…"}</span>
          </div>
          <div className="my-1 h-1.5 overflow-hidden rounded bg-ed-bg">
            <div className="h-full bg-ed-accent transition-[width]" style={{ width: `${st.job.progress?.percent ?? 0}%` }} />
          </div>
          {st.job.progress && (
            <p className="text-[10px] leading-snug text-ed-muted">
              {st.job.progress.phase} · {st.job.progress.mesh} ({st.job.progress.meshIndex + 1}/{st.job.progress.meshCount}) · {fmt(st.job.progress.verticesDone)} /{" "}
              {fmt(st.job.progress.verticesTotal)} cho&apos;qqi
            </p>
          )}
          <button type="button" className={`${btn} mt-1 w-full`} onClick={() => session.cancel()}>
            <Square size={11} /> Bekor qilish
          </button>
        </div>
      )}
      {st.error && <p className="leading-snug text-red-300">{st.error}</p>}
      {st.last && !st.job && (
        <p className="leading-snug text-ed-muted">
          <b className="text-ed-text">{st.last.label}</b>: {fmt(st.last.changed)} cho&apos;qqi o&apos;zgardi
          {st.last.unrepaired > 0 && (
            <>
              , {fmt(st.last.unrepaired)} tasi o&apos;zgarishsiz qoldi ({st.last.reasons.join("; ")})
            </>
          )}
          .
        </p>
      )}

      {/* ---- history ---- */}
      <h3 className={head}>Tarix</h3>
      <div className="grid grid-cols-3 gap-1">
        <button type="button" className={btn} disabled={busy || !st.canUndo} onClick={() => void session.undo()} title={st.undoLabel ? `Bekor: ${st.undoLabel}` : ""}>
          <Undo2 size={12} /> Orqaga
        </button>
        <button type="button" className={btn} disabled={busy || !st.canRedo} onClick={() => void session.redo()} title={st.redoLabel ? `Qaytar: ${st.redoLabel}` : ""}>
          <Redo2 size={12} /> Oldinga
        </button>
        <button
          type="button"
          className={btn}
          disabled={busy}
          title="Asl (import qilingan / avto-rig) og'irliklarga qaytarish"
          onClick={() => {
            if (window.confirm("Barcha tuzatishlar olib tashlanib, asl og'irliklar tiklansinmi? (Orqaga bilan qaytarsa bo'ladi)")) void session.restoreOriginal();
          }}
        >
          <RotateCcw size={12} /> Asli
        </button>
      </div>

      {/* ---- visualization ---- */}
      <h3 className={head}>Ko&apos;rinish</h3>
      <button type="button" className={`${btn} ${st.viz.shown ? on : ""}`} disabled={st.viz.preparing} onClick={() => void session.showViz(!st.viz.shown)}>
        {st.viz.shown ? <EyeOff size={12} /> : <Eye size={12} />} {st.viz.shown ? "Asl materialga qaytish" : "Og'irliklarni ko'rsatish"}
      </button>
      {st.viz.preparing && (
        <div className="rounded bg-ed-field p-1.5">
          <p className="flex items-center gap-1.5 text-ed-muted">
            <Loader2 size={11} className="animate-spin" /> <span className="flex-1">Ko&apos;rinish hisoblanmoqda…</span>
            {st.viz.progress !== null && <span>{st.viz.progress}%</span>}
          </p>
          {st.viz.progress !== null && (
            <div className="my-1 h-1.5 overflow-hidden rounded bg-ed-bg">
              <div className="h-full bg-ed-accent transition-[width]" style={{ width: `${st.viz.progress}%` }} />
            </div>
          )}
          <button type="button" className={`${btn} mt-1 w-full`} onClick={() => session.cancelViz()}>
            <Square size={11} /> Bekor qilish
          </button>
        </div>
      )}
      {st.viz.shown && (
        <>
          <div className="grid grid-cols-2 gap-1">
            {MODES.map((m) => (
              <button key={m.mode} type="button" className={`${btn} ${st.viz.mode === m.mode ? on : ""}`} disabled={st.viz.preparing} onClick={() => void session.setViz({ mode: m.mode })}>
                {m.label}
              </button>
            ))}
          </div>
          {(st.viz.mode === "boneWeight" || st.viz.mode === "heatmap") && (
            <label className="flex items-center gap-1.5">
              Suyak
              <select className={field} value={st.viz.bone ?? ""} onChange={(e) => void session.setViz({ bone: e.target.value || null })}>
                <option value="">— tanlang —</option>
                {st.boneNames.map((b) => (
                  <option key={b} value={b}>
                    {b.replace(/^mixamorig:?/, "")}
                  </option>
                ))}
              </select>
            </label>
          )}
          {st.viz.mode === "heatmap" && (
            <>
              <label className="flex items-center gap-1.5">
                Past
                <input type="range" min={0} max={1} step={0.05} value={st.viz.range[0]} className="flex-1" onChange={(e) => void session.setViz({ range: [+e.target.value, st.viz.range[1]] })} />
                {st.viz.range[0].toFixed(2)}
              </label>
              <label className="flex items-center gap-1.5">
                Yuqori
                <input type="range" min={0} max={1} step={0.05} value={st.viz.range[1]} className="flex-1" onChange={(e) => void session.setViz({ range: [st.viz.range[0], +e.target.value] })} />
                {st.viz.range[1].toFixed(2)}
              </label>
            </>
          )}
          {st.viz.mode === "seams" && (
            <label className="flex items-center gap-1.5">
              Chegara
              <input type="range" min={0.05} max={1} step={0.05} value={st.viz.seamThreshold} className="flex-1" onChange={(e) => void session.setViz({ seamThreshold: +e.target.value })} />
              {st.viz.seamThreshold.toFixed(2)}
            </label>
          )}
          {st.viz.mode !== "problems" && (
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={st.viz.showProblems} onChange={(e) => void session.setViz({ showProblems: e.target.checked })} />
              Muammolarni ustidan ko&apos;rsatish
            </label>
          )}
        </>
      )}
    </>
  );
}

/** Small legend drawn over the viewport for the current view. */
export function WeightRepairLegend({ session }: { session: WeightRepairSession }) {
  const st = useSyncExternalStore(
    (f) => session.subscribe(f),
    () => session.state,
    () => session.state,
  );
  if (!st.viz.shown) return null;
  const m = st.viz.mode;
  return (
    <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap items-center gap-1.5 rounded bg-black/50 px-2 py-1 text-[10px]">
      {(m === "boneWeight" || m === "heatmap") && (
        <>
          0 <i className="inline-block h-2 w-28 rounded-sm bg-[linear-gradient(90deg,#00f,#0ff,#0f0,#ff0,#f00)]" /> 1 og&apos;irlik
        </>
      )}
      {m === "distribution" && <>1 <i className="inline-block h-2 w-3 bg-[#4073f2]" /> 2 <i className="inline-block h-2 w-3 bg-[#33cc59]" /> 3 <i className="inline-block h-2 w-3 bg-[#facc26]" /> 4 <i className="inline-block h-2 w-3 bg-[#f24033]" /> ta suyak</>}
      {m === "dominant" && <>Har rang — eng kuchli suyak</>}
      {(m === "problems" || st.viz.showProblems) && (
        <>
          <i className="inline-block h-2 w-3 bg-[#ff008c]" /> noto&apos;g&apos;ri <i className="inline-block h-2 w-3 bg-[#141414]" /> nol <i className="inline-block h-2 w-3 bg-[#ff8000]" /> yig&apos;indi≠1{" "}
          <i className="inline-block h-2 w-3 bg-[#9e33ff]" /> 4+ ta <i className="inline-block h-2 w-3 bg-white" /> takror
        </>
      )}
      {m === "seams" && (
        <>
          <i className="inline-block h-2 w-3 bg-[#ff5900]" /> keskin o&apos;tish (≥ {st.viz.seamThreshold.toFixed(2)})
        </>
      )}
    </div>
  );
}
