// Browser only. Website pictures are shrunk here before upload, so a 6 MB phone photo goes up as a
// ~200 KB WebP (or JPEG where the browser cannot write WebP) and the restaurant website stays fast.

export type UploadedImage = { id: string; width: number; height: number };
type Result = { ok: true; image: UploadedImage } | { ok: false; error: string };

const MAX_SOURCE_BYTES = 20 * 1024 * 1024;

async function shrink(file: File, maxWidth: number, maxHeight: number) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.82));
  // Safari before 17 ignores the WebP request and hands back a PNG; JPEG is smaller then.
  let blob = await encode("image/webp");
  if (!blob || blob.type !== "image/webp") blob = await encode("image/jpeg");
  if (!blob) throw new Error("encode failed");
  return { blob, width, height };
}

/** Shrinks a picture to fit maxWidth × maxHeight and uploads it for the website. */
export async function uploadImage(file: File, maxWidth: number, maxHeight: number): Promise<Result> {
  if (!file.type.startsWith("image/")) return { ok: false, error: "Use a JPG, PNG or WebP picture." };
  if (file.size > MAX_SOURCE_BYTES) return { ok: false, error: "This picture is too large. Use one under 20 MB." };
  let shrunk: Awaited<ReturnType<typeof shrink>>;
  try {
    shrunk = await shrink(file, maxWidth, maxHeight);
  } catch {
    return { ok: false, error: "This picture could not be opened. Try a JPG or PNG." };
  }
  let res: Response;
  try {
    res = await fetch(`/api/site/images?w=${shrunk.width}&h=${shrunk.height}`, {
      method: "POST",
      headers: { "Content-Type": shrunk.blob.type },
      body: shrunk.blob,
    });
  } catch {
    return { ok: false, error: "Network error. Check your connection and try again." };
  }
  const data = (await res.json().catch(() => null)) as (UploadedImage & { error?: string }) | null;
  if (!res.ok || !data?.id) return { ok: false, error: data?.error ?? `Request failed (${res.status})` };
  return { ok: true, image: { id: data.id, width: data.width, height: data.height } };
}
