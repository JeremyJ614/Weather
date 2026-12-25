/** A picture from the phone, no larger than a page can show, as WebP. */
export async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((ok, fail) =>
    canvas.toBlob(
      (b) => (b ? ok(b) : fail(new Error("Image could not be read"))),
      "image/webp",
      0.82,
    ),
  );
}

/** Sends a picture to the public "news" bucket, in its post's or page's own folder. */
export async function sendPicture(file: File, folder: string): Promise<string> {
  const body = await shrink(file);
  const r = await fetch(`/api/admin/news-image?post=${folder}`, {
    method: "POST",
    headers: { "content-type": body.type },
    body,
  });
  const got = (await r.json().catch(() => ({}))) as {
    url?: string;
    error?: string;
  };
  if (!r.ok || !got.url)
    throw new Error(got.error ?? "The picture couldn't be sent. Try again.");
  return got.url;
}
