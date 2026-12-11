// Phase 35 slice C: what kind of face a family is, from a curated table.
//
// The default-look tell needs to know whether a page's display face is a
// serif. Guessing from a name ("… Display", "… Serif") misfires both ways, so
// the class comes from this table or not at all: a family it does not know is
// "unknown", and nothing that depends on the class fires on it.

export type FontClass = 'serif' | 'sans' | 'slab' | 'mono' | 'display' | 'unknown';

/** Lower-case family name → class. Covers every face framesmith's generator
 * ships (Space Grotesk, Inter, Fraunces, Source Sans 3, Plus Jakarta Sans,
 * JetBrains Mono), the CSS generic families, common system faces, and the
 * Google families agents reach for most often. */
const FONT_CLASSES: Record<string, FontClass> = {
  // Generic and system families
  serif: 'serif', 'ui-serif': 'serif', georgia: 'serif', times: 'serif', 'times new roman': 'serif', palatino: 'serif', garamond: 'serif',
  'iowan old style': 'serif', iowan: 'serif', charter: 'serif', 'hoefler text': 'serif', baskerville: 'serif', 'new york': 'serif', 'palatino linotype': 'serif', 'book antiqua': 'serif', cambria: 'serif',
  'sans-serif': 'sans', 'ui-sans-serif': 'sans', 'system-ui': 'sans', '-apple-system': 'sans', blinkmacsystemfont: 'sans',
  'segoe ui': 'sans', helvetica: 'sans', 'helvetica neue': 'sans', arial: 'sans', verdana: 'sans', tahoma: 'sans', 'trebuchet ms': 'sans',
  'sf pro': 'sans', 'sf pro text': 'sans', 'sf pro display': 'sans', roboto: 'sans',
  monospace: 'mono', 'ui-monospace': 'mono', courier: 'mono', 'courier new': 'mono', menlo: 'mono', monaco: 'mono', consolas: 'mono', 'sf mono': 'mono',
  impact: 'display', 'arial black': 'display',

  // Serif
  fraunces: 'serif', 'playfair display': 'serif', playfair: 'serif', cormorant: 'serif', 'cormorant garamond': 'serif', lora: 'serif',
  'crimson text': 'serif', 'crimson pro': 'serif', newsreader: 'serif', 'dm serif display': 'serif', 'dm serif text': 'serif',
  'libre baskerville': 'serif', 'libre caslon text': 'serif', merriweather: 'serif', 'eb garamond': 'serif', 'source serif 4': 'serif',
  'source serif pro': 'serif', 'pt serif': 'serif', 'noto serif': 'serif', 'instrument serif': 'serif', spectral: 'serif',
  literata: 'serif', 'young serif': 'serif', 'gloock': 'serif', 'bodoni moda': 'serif', 'libre bodoni': 'serif', 'abril fatface': 'serif',

  // Slab
  'roboto slab': 'slab', 'zilla slab': 'slab', bitter: 'slab', arvo: 'slab', 'josefin slab': 'slab', 'aleo': 'slab',

  // Sans
  inter: 'sans', 'source sans 3': 'sans', 'source sans pro': 'sans', 'plus jakarta sans': 'sans', 'space grotesk': 'sans',
  'dm sans': 'sans', 'instrument sans': 'sans', archivo: 'sans', manrope: 'sans', outfit: 'sans', 'work sans': 'sans',
  'ibm plex sans': 'sans', rubik: 'sans', nunito: 'sans', 'nunito sans': 'sans', poppins: 'sans', montserrat: 'sans', lato: 'sans',
  'open sans': 'sans', 'hanken grotesk': 'sans', 'host grotesk': 'sans', 'schibsted grotesk': 'sans', 'familjen grotesk': 'sans',
  'rethink sans': 'sans', geist: 'sans', geologica: 'sans', figtree: 'sans', 'public sans': 'sans', 'red hat display': 'sans',
  'red hat text': 'sans', karla: 'sans', 'albert sans': 'sans', 'onest': 'sans', 'sora': 'sans', 'lexend': 'sans', 'mulish': 'sans',

  // Mono
  'jetbrains mono': 'mono', 'ibm plex mono': 'mono', 'space mono': 'mono', 'fira code': 'mono', 'fira mono': 'mono',
  'source code pro': 'mono', 'roboto mono': 'mono', 'geist mono': 'mono', 'dm mono': 'mono',

  // Display (condensed, heavy or decorative faces made for large sizes)
  'big shoulders display': 'display', 'big shoulders stencil display': 'display', anybody: 'display', unbounded: 'display',
  'bebas neue': 'display', anton: 'display', oswald: 'display', 'funnel display': 'display', 'archivo black': 'display',
  'archivo narrow': 'display', 'league gothic': 'display', 'bricolage grotesque': 'display', syne: 'display',
};

/** The first family named in a CSS font-family value ("'Fraunces', serif" → "fraunces"). */
export function firstFamily(stack: string): string {
  return (stack.split(',')[0] ?? '').trim().replace(/^['"]|['"]$/g, '').trim().toLowerCase();
}

/** The class of the first family in a font-family value; "unknown" when the
 * table does not know it. Never guessed from the name. */
export function classifyFamily(stack: string | undefined): FontClass {
  if (!stack) return 'unknown';
  return FONT_CLASSES[firstFamily(stack)] ?? 'unknown';
}

/** Every family the table knows, for tests and docs. */
export function knownFamilies(): string[] {
  return Object.keys(FONT_CLASSES);
}
