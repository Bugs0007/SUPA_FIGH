// Image file -> resized image Blob for upload: longest side at most 1024 px, WebP at quality 0.85.
// Browsers that cannot encode WebP (Safari) give JPEG instead. Rejects files that stay over 5 MB.

export const MAX_SIDE = 1024;
export const QUALITY = 0.85;
export const MAX_BYTES = 5 * 1024 * 1024;

export class ImageError extends Error {}

/** File extension for an uploaded blob type. */
export function imageExt(type: string): string {
  return type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : 'webp';
}

/** Scale (w, h) so the longest side is at most `max` (never scales up). */
export function fitSize(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const s = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageError('This file is not a picture we can read.'));
    };
    img.src = url;
  });
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, QUALITY));
}

export async function resizeImage(file: Blob): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new ImageError('Please choose a picture file.');
  const img = await loadImage(file);
  const { w, h } = fitSize(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageError('Could not read the picture.');
  ctx.drawImage(img, 0, 0, w, h);
  let blob = await toBlob(canvas, 'image/webp');
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg');
  if (!blob) throw new ImageError('Could not read the picture.');
  if (blob.size > MAX_BYTES) throw new ImageError('The picture is too big (max 5 MB).');
  return blob;
}
