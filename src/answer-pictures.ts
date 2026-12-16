// Pictures in a tool's answer. An MCP client closes the connection on an answer
// over its limit (10 MB in the official library), and every tool goes with it,
// so a picture too large to send goes as a JPEG, and smaller only if it must.

import { withPage } from './screenshot.js';

type ImagePart = { type: 'image'; data: string; mimeType: string };
type TextPart = { type: 'text'; text: string };

/** Characters of base64 an answer's pictures may take together. The rest of the
 * 10 MB is for the answer's text and for what else is on its way. */
export const PICTURES_LIMIT = 8 * 1024 * 1024;
/** Sent more than this in one message, Chrome hangs up, on every render. */
const CHROME_LIMIT = 100 * 1024 * 1024;
const JPEG_QUALITY = 0.9;

// A string, for the __name reason given in screenshot.ts. Returns the JPEG and
// how much of the picture's width it kept. Chrome's largest canvas is 32767px on
// a side and about 268 megapixels; past that it draws nothing and says nothing,
// and goes on doing so once resized, so each try starts within it on a new one.
const FIT_SOURCE = `(async function (src, limit, quality) {
  var img = new Image();
  img.src = src;
  await img.decode();
  var width = img.naturalWidth, height = img.naturalHeight;
  var kept = Math.min(1, 32000 / Math.max(width, height), Math.sqrt(200e6 / (width * height)));
  for (var tries = 0; tries < 8; tries++) {
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * kept));
    canvas.height = Math.max(1, Math.round(height * kept));
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    var url = canvas.toDataURL('image/jpeg', quality);
    var data = url.slice(url.indexOf(',') + 1);
    if (!data) return null;
    if (data.length <= limit) return { data: data, kept: kept };
    kept *= Math.min(0.9, Math.sqrt(limit / data.length) * 0.95);
  }
  return null;
})`;

const megabytes = (chars: number) => `${(chars / 1e6).toFixed(1)} MB`;

/** A tool's pictures (PNGs as base64) as parts of its answer, and a note when
 * one had to change to be sent. */
export async function pictureParts(pngs: string[], limit = PICTURES_LIMIT): Promise<(ImagePart | TextPart)[]> {
  const total = pngs.reduce((sum, png) => sum + png.length, 0);
  if (total <= limit) return pngs.map((data) => ({ type: 'image', data, mimeType: 'image/png' }));

  const share = Math.floor(limit / pngs.length);
  const sizes: number[] = [];
  const pictures: ImagePart[] = [];
  for (const png of pngs) {
    if (png.length <= share) {
      pictures.push({ type: 'image', data: png, mimeType: 'image/png' });
      continue;
    }
    const args = [`data:image/png;base64,${png}`, share, JPEG_QUALITY].map((arg) => JSON.stringify(arg)).join(',');
    const fitted = args.length < CHROME_LIMIT
      ? await withPage((page) => page.evaluate(`${FIT_SOURCE}(${args})`)) as { data: string; kept: number } | null
      : null;
    if (!fitted) throw new Error(`The picture is ${megabytes(png.length)}, too large to send. Capture less of it (a node, a smaller scale or size), or use export, which writes a file.`);

    sizes.push(Math.round(fitted.kept * 100));
    pictures.push({ type: 'image', data: fitted.data, mimeType: 'image/jpeg' });
  }

  const smallest = Math.min(...sizes);
  const one = pngs.length === 1;
  const which = one ? 'The picture was' : `${sizes.length} of ${pngs.length} pictures were`;
  const size = smallest === 100 ? 'at full size' : `${one ? 'at' : 'the smallest at'} ${smallest}% of its width and height`;
  return [...pictures, {
    type: 'text',
    text: `Large picture: ${which} sent as JPEG, ${size}. As PNG the answer would be ${megabytes(total)}, and clients drop the connection over 10 MB. export writes a canvas to a file as a full-size PNG.`,
  }];
}
