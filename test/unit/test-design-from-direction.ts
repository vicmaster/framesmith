import '../env.js';
// Phase 35 slice B — the design system follows the direction: a fonts
// override replaces the personality's pair (and nothing else), the ground and
// ink land on $bg-primary / $text-primary only at AA, and the faces reach the
// rendered page.
//
// Usage: npx tsx test/unit/test-design-from-direction.ts

import { generateDesignSystem } from '../../src/design-language.js';
import { contrastRatio, parseColor } from '../../src/color-math.js';
import { renderToHtml } from '../../src/renderer.js';
import { createCanvas } from '../../src/scene-graph.js';
import { evaluateCanvas } from '../../src/evaluate.js';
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
  const generated = generateDesignSystem(SEED, 'technical');
  const kept = generateDesignSystem(SEED, 'technical', { page: { ground: '#D2AE82', ink: '#C9A273' } });
  check('a pair under 4.5:1 is not applied', kept.groundInk?.applied === false && kept.groundInk.contrast < 4.5 && JSON.stringify(kept.variables) === JSON.stringify(generated.variables), String(kept.groundInk?.contrast));
  const used = generateDesignSystem(SEED, 'technical', { page: { ground: '#D2AE82', ink: '#14204A' } });
  const colors = used.variables.colors!;
  check('a pair at 4.5:1 or better becomes $bg-primary and $text-primary', used.groundInk?.applied === true && colors['bg-primary'] === '#D2AE82' && colors['text-primary'] === '#14204A', String(used.groundInk?.contrast));
  check('a light page keeps the generated dark theme', JSON.stringify(used.variables.dark) === JSON.stringify(generated.variables.dark));
}
{
  // The whole palette is built for the direction's page, not for a near-white
  // one: these are directions agents really rolled, dark, coloured and pale.
  const pages: Array<[name: string, ground: string, ink: string, accent: string]> = [
    ['chalk on steel', '#22292C', '#EFF2EC', '#FF5B22'],
    ['near black', '#0E1111', '#E6E8E3', '#9BE564'],
    ['blueprint', '#123A63', '#EAF2FB', '#FFD447'],
    ['drafting vellum', '#1D3F8F', '#F3F6FB', '#FFD34D'],
    ['cutting mat', '#0E5A46', '#EDF7EF', '#FFD84A'],
    ['job ticket', '#F7C325', '#1C170C', '#9E1B0A'],
    ['corner samples', '#D5DFD9', '#16211C', '#B4321A'],
    ['carbon copy', '#F6C9D2', '#13305A', '#B3122B'],
    ['press proof', '#F3F4F1', '#17191E', '#C8235F'],
  ];
  const ratio = (a: string, b: string) => contrastRatio(parseColor(a)!, parseColor(b)!);
  const SURFACES = ['bg-primary', 'bg-surface', 'bg-elevated'];
  const TEXT = ['text-primary', 'text-secondary', 'success', 'warning', 'danger'];

  for (const [name, ground, ink, accent] of pages) {
    const { variables } = generateDesignSystem(accent, 'technical', { page: { ground, ink } });
    const isDark = ratio(ink, '#000000') > ratio(ground, '#000000');
    const c = variables.colors!;
    const darkTheme = { ...c, ...variables.dark!.colors };

    // A light page's dark theme is the generated one, whatever the direction.
    for (const [theme, colors] of Object.entries({ light: c, ...(isDark ? { dark: darkTheme } : {}) })) {
      const low: string[] = [];
      const need = (fg: string, bg: string, min: number) => {
        if (ratio(colors[fg], colors[bg]) < min) low.push(`${fg} on ${bg} ${ratio(colors[fg], colors[bg]).toFixed(2)}`);
      };
      for (const bg of SURFACES) {
        for (const fg of TEXT) need(fg, bg, 4.5);
        need('focus-ring', bg, 3);
      }
      for (const bg of ['bg-primary', 'bg-surface']) {
        need('accent', bg, 4.5);
        need('border-strong', bg, 3);
        for (const chart of Object.keys(colors).filter((t) => t.startsWith('chart-'))) need(chart, bg, 3);
      }
      for (const status of ['accent', 'success', 'warning', 'danger']) need(status, `${status}-tint`, 4.5);
      need('text-secondary', 'neutral-tint', 4.5);
      check(`${name}, ${theme} theme: everything reads`, low.length === 0, low.join('; '));
    }

    const accentReads = ['bg-primary', 'bg-surface'].every((bg) => ratio(accent, c[bg]) >= 4.6);
    check(`${name}: the accent is the direction's own when it reads`, !accentReads || c.accent === accent, `${accent} → ${c.accent}`);
    if (isDark) {
      check(`${name}: cards and borders belong to the dark page`, ratio(c['bg-surface'], ground) < 1.6 && ratio(c.border, ground) < 3 && c['bg-surface'] !== ground, `${c['bg-surface']} ${c.border}`);
      check(`${name}: the dark theme is the same design`, JSON.stringify(darkTheme) === JSON.stringify(c));
      check(`${name}: shadows are the ones for dark surfaces`, JSON.stringify(variables.elevation) === JSON.stringify(variables.dark!.elevation));
    }
  }
}
{
  // A dark page's two themes are one design: a finding is reported once.
  const canvas = createCanvas('one theme');
  canvas.variables = generateDesignSystem('#FF5B22', 'technical', { page: { ground: '#22292C', ink: '#EFF2EC' } }).variables;
  parseAndExecute(canvas.root, `U("document", { fill: "$bg-primary" })
I("document", { type: "text", content: "Too faint", fontSize: 16, color: "$border" })
I("document", { type: "text", content: "Readable", fontSize: 16, color: "$text-secondary" })`);
  const errors = async () => (await evaluateCanvas(canvas, { mode: 'fast', categories: ['color'] })).issues.filter((i) => i.severity === 'error' && /contrast/i.test(i.message));
  const once = await errors();
  check('a contrast error on a dark page is reported once', once.length === 1, once.map((i) => i.message).join(' | '));
  canvas.variables.dark!.colors!['bg-primary'] = '#000000';
  const both = await errors();
  check('...and in each theme once they differ', both.length === 2 && both.some((i) => i.theme === 'dark'), both.map((i) => `${i.theme ?? 'light'}: ${i.message}`).join(' | '));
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
