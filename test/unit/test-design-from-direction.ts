import '../env.js';
// Phase 35 slice B — the design system follows the direction: a fonts
// override replaces the personality's pair (and nothing else), the ground and
// ink land on $bg-primary / $text-primary only at AA, and the faces reach the
// rendered page.
//
// Usage: npx tsx test/unit/test-design-from-direction.ts

import { generateDesignSystem, applyGroundInk } from '../../src/design-language.js';
import { renderToHtml } from '../../src/renderer.js';
import { createCanvas } from '../../src/scene-graph.js';
import { parseAndExecute } from '../../src/operations.js';
import { resolveVariables } from '../../src/variables.js';
import { bodyFontFamilyFromTokens } from '../../src/fonts.js';

let allPass = true;
function check(name: string, cond: boolean, extra?: string) {
  if (!cond) allPass = false;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const SEED = '#1E3A9E';
const fonts = { display: 'Big Shoulders Display', body: 'Archivo' };

{
  const plain = generateDesignSystem(SEED, 'technical');
  const own = generateDesignSystem(SEED, 'technical', { fonts });
  const t = own.variables.typography!;
  check('display, heading and title take the display face', ['display', 'heading', 'title'].every((r) => t[r]?.fontFamily === fonts.display));
  check('body, label and caption take the body face', ['body', 'label', 'caption'].every((r) => t[r]?.fontFamily === fonts.body));
  check('the result reports the faces used', own.fonts.display === fonts.display && own.fonts.body === fonts.body);
  check('radii, spacing and motion are the personality\'s', JSON.stringify(own.variables.radius) === JSON.stringify(plain.variables.radius)
    && JSON.stringify(own.variables.spacing) === JSON.stringify(plain.variables.spacing)
    && JSON.stringify(own.variables.motion) === JSON.stringify(plain.variables.motion));
  check('the type scale is the personality\'s', t['display']?.fontSize === plain.variables.typography!['display']?.fontSize && t['display']?.fontWeight === plain.variables.typography!['display']?.fontWeight);
  check('without fonts nothing changes', plain.fonts.display === 'Space Grotesk' && plain.variables.typography!['display']?.fontFamily === 'Space Grotesk');
}
{
  const dense = generateDesignSystem(SEED, 'data-dense', { fonts });
  check('a missing mono keeps the personality\'s figures face', dense.variables.typography!['figures']?.fontFamily === 'JetBrains Mono');
  const mono = generateDesignSystem(SEED, 'data-dense', { fonts: { ...fonts, mono: 'IBM Plex Mono' } });
  check('a given mono replaces it', mono.variables.typography!['figures']?.fontFamily === 'IBM Plex Mono');
  check('a personality with no mono gets no figures role from a pair without one', !generateDesignSystem(SEED, 'technical', { fonts }).variables.typography!['figures']);
}
{
  const vars = generateDesignSystem(SEED, 'technical').variables;
  const generatedBg = vars.colors!['bg-primary'];
  const kept = applyGroundInk(vars, '#D2AE82', '#C9A273');
  check('a pair under 4.5:1 is not applied', !kept.applied && kept.contrast < 4.5 && vars.colors!['bg-primary'] === generatedBg, String(kept.contrast));
  const used = applyGroundInk(vars, '#D2AE82', '#14204A');
  check('a pair at 4.5:1 or better becomes $bg-primary and $text-primary', used.applied && vars.colors!['bg-primary'] === '#D2AE82' && vars.colors!['text-primary'] === '#14204A', String(used.contrast));
  check('the dark layer is untouched', vars.dark?.colors?.['bg-primary'] !== '#D2AE82');
}
{
  // The faces reach the page: the roles resolve to the direction's families.
  const canvas = createCanvas('render');
  canvas.variables = generateDesignSystem(SEED, 'technical', { fonts }).variables;
  parseAndExecute(canvas.root, `I("document", { type: "text", content: "Kiln", fontSize: "$display" })
I("document", { type: "text", content: "Body copy" })`);
  // As prepareRender in index.ts does: the body role's face is the document default.
  const html = renderToHtml(resolveVariables(canvas.root, canvas.variables), 900, 300, canvas, { bodyFontFamily: bodyFontFamilyFromTokens(canvas.variables) });
  check('the display role renders in the direction\'s display face', html.includes('Big Shoulders Display'));
  check('body text renders in the direction\'s body face', html.includes('Archivo'));
}

console.log(allPass ? '\nall passed' : '\nFAILED');
process.exit(allPass ? 0 : 1);
