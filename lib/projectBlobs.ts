/**
 * Helpers for projects that embed very large models (hundreds of MB).
 *
 * A browser string tops out around 512 MB, and a model as a base64 data URL
 * is a third bigger than the file, so a big project can't go through
 * JSON.stringify / JSON.parse / file.text() as one string. Instead:
 *  - saving writes each model as a sequence of small base64 pieces into a Blob;
 *  - opening a large file scans it for the embedded data URLs, turns each one
 *    back into a Blob and parses only the small remainder as JSON.
 */

/** Files above this are opened with the scanner instead of file.text(). */
export const LARGE_PROJECT_BYTES = 200 * 1024 * 1024;

const ENCODE_STEP = 3 * 1024 * 1024; // multiple of 3, so pieces join into valid base64
const DECODE_STEP = 4 * 1024 * 1024; // multiple of 4
const SCAN_STEP = 32 * 1024 * 1024;
const MARK = '"src":"data:';
const MARK_VALUE_OFFSET = '"src":"'.length;
const TOKEN = /^__DATAURL_(\d+)__$/;

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Could not read the file."));
    r.readAsDataURL(blob);
  });
}

/** `"data:<mime>;base64,<…>"` (quotes included) as small Blob parts, ready for a JSON file. */
export async function dataUrlJsonParts(blob: Blob): Promise<BlobPart[]> {
  const parts: BlobPart[] = [`"data:${blob.type || "application/octet-stream"};base64,`];
  for (let off = 0; off < blob.size; off += ENCODE_STEP) {
    const url = await readAsDataUrl(blob.slice(off, off + ENCODE_STEP));
    parts.push(url.slice(url.indexOf(",") + 1));
  }
  parts.push('"');
  return parts;
}

/** Byte ranges [start, end) of every `"src":"data:…"` value in the file. */
async function findDataUrlRanges(file: Blob): Promise<[number, number][]> {
  const ranges: [number, number][] = [];
  const decoder = new TextDecoder("latin1"); // one character per byte, so indexes are byte offsets
  let carry = "";
  let inValue = false;
  let valueStart = 0;

  for (let off = 0; off < file.size; off += SCAN_STEP) {
    const text = decoder.decode(new Uint8Array(await file.slice(off, off + SCAN_STEP).arrayBuffer()));
    const base = off - carry.length;
    const buf = carry + text;
    let i = 0;
    for (;;) {
      if (!inValue) {
        const p = buf.indexOf(MARK, i);
        if (p < 0) {
          // keep a tail in case the marker is split across two chunks
          carry = buf.slice(Math.max(i, buf.length - (MARK.length - 1)));
          break;
        }
        valueStart = base + p + MARK_VALUE_OFFSET;
        inValue = true;
        i = p + MARK.length;
      } else {
        const q = buf.indexOf('"', i);
        if (q < 0) {
          carry = "";
          break;
        }
        ranges.push([valueStart, base + q]);
        inValue = false;
        i = q + 1;
      }
    }
  }
  if (inValue) throw new Error("The project file is damaged (unterminated data).");
  return ranges;
}

/** Decode one embedded base64 data URL straight from the file into a Blob. */
async function rangeToBlob(file: Blob, [start, end]: [number, number]): Promise<Blob> {
  const head = await file.slice(start, Math.min(end, start + 256)).text();
  const comma = head.indexOf(",");
  const meta = comma < 0 ? "" : head.slice("data:".length, comma);
  if (!meta.endsWith(";base64")) throw new Error("The project file has an unsupported embedded file.");
  const mime = meta.split(";")[0] || "application/octet-stream";

  const chunks: Uint8Array<ArrayBuffer>[] = [];
  for (let pos = start + comma + 1; pos < end; pos += DECODE_STEP) {
    const bin = atob(await file.slice(pos, Math.min(end, pos + DECODE_STEP)).text());
    const bytes = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    chunks.push(bytes);
  }
  return new Blob(chunks, { type: mime });
}

function replaceTokens(value: unknown, urls: string[]): unknown {
  if (typeof value === "string") {
    const m = TOKEN.exec(value);
    return m ? urls[Number(m[1])] : value;
  }
  if (Array.isArray(value)) return value.map((v) => replaceTokens(v, urls));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, replaceTokens(v, urls)]));
  }
  return value;
}

/**
 * Read a project JSON file too big for file.text(). Embedded data URLs become
 * object URLs (the same form freshly imported models use).
 */
export async function readLargeProjectFile(file: Blob): Promise<unknown> {
  const ranges = await findDataUrlRanges(file);
  const parts: BlobPart[] = [];
  const urls: string[] = [];
  let prev = 0;
  try {
    for (const [i, range] of ranges.entries()) {
      urls.push(URL.createObjectURL(await rangeToBlob(file, range)));
      parts.push(file.slice(prev, range[0]), `__DATAURL_${i}__`);
      prev = range[1];
    }
    parts.push(file.slice(prev));
    return replaceTokens(JSON.parse(await new Blob(parts).text()), urls);
  } catch (err) {
    urls.forEach((u) => URL.revokeObjectURL(u));
    throw err;
  }
}
