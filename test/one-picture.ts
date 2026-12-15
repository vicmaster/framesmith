import type { PagePictures } from '../src/screenshot.js';

/** A page that fits in one picture, for tests that never look at it. */
export const onePicture = (png: string): PagePictures => ({ width: 1440, height: 900, screenHeight: 900, pictures: [png] });
