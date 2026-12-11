import type { ModelAsset } from "@/types/scene";

/**
 * The binary files a model asset references: its sources (the model and its
 * animation files) and its saved weight repairs (weightOverride). Saving,
 * autosave and loading go through these two helpers so every kind of file is
 * embedded, stored once and restored the same way.
 */
export type ModelFileKind = "source" | "override";

export function modelFileSrcs(m: ModelAsset): { src: string; kind: ModelFileKind }[] {
  const out: { src: string; kind: ModelFileKind }[] = m.sources.map((s) => ({ src: s.src, kind: "source" }));
  if (m.weightOverride?.src) out.push({ src: m.weightOverride.src, kind: "override" });
  return out;
}

/** A copy of the asset with every file reference passed through `fn` (the asset itself is not changed). */
export async function mapModelFiles(m: ModelAsset, fn: (src: string, kind: ModelFileKind) => string | Promise<string>): Promise<ModelAsset> {
  const sources = await Promise.all(m.sources.map(async (s) => ({ ...s, src: await fn(s.src, "source") })));
  if (!m.weightOverride) return { ...m, sources };
  return { ...m, sources, weightOverride: { ...m.weightOverride, src: await fn(m.weightOverride.src, "override") } };
}
