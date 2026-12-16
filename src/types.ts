export type NodeType = 'frame' | 'text' | 'rectangle' | 'ellipse' | 'image' | 'icon' | 'component' | 'instance' | 'document' | 'path'
  // Phase 16 — input primitives: static, token-styled control renders.
  | 'toggle' | 'checkbox' | 'radio' | 'select'
  // Phase 24 slice B — loading-placeholder block (token-derived neutral;
  // pulses only in the live viewer, static in screenshots/exports/diffs).
  | 'skeleton'
  // Phase 22 slice F — data-driven chart (line/bar): the node does the
  // value→coordinate math, so a chart edit is a data edit.
  | 'chart'
  // Phase 30 slice D — mobile vocabulary: device chrome, navigation, and the
  // tappable content primitives (each carries its own hit area).
  | 'status-bar' | 'home-indicator' | 'nav-bar' | 'tab-bar' | 'button' | 'list-row' | 'sheet'
  // Phase 31 slice B — desktop-app vocabulary: links, inputs, navigation,
  // menus and inspector rows (each carries its own hit area), and a hairline.
  | 'link' | 'text-input' | 'nav-item' | 'tabs' | 'tree-row' | 'menu-row' | 'property-row' | 'divider'
  // Phase 31 slice E — overlays: lifted out of the tree into one layer after
  // the content, stacked by kind (popover/menu, scrim, modal/drawer, toast,
  // tooltip), positioned by authored x/y in root coordinates.
  | 'tooltip' | 'popover' | 'menu' | 'modal' | 'toast' | 'drawer';

/** Phase 31 slice G (FR-G1) — an element state, drawn by the renderer from
 * the `state` tokens: rest (the default), hover, focus, pressed, disabled.
 * `disabled: true` means "disabled" whatever `state` says. */
export type ElementState = 'rest' | 'hover' | 'focus' | 'pressed' | 'disabled';

/** Phase 30 slice D — one `nav-bar` action: an icon or a text label. */
export interface NavAction { icon?: string; label?: string; state?: ElementState; disabled?: boolean }

/** Phase 30 slice D — one `tab-bar` item. */
export interface TabItem { icon: string; label: string; active?: boolean; badge?: string | number; state?: ElementState; disabled?: boolean }

/** Phase 31 slice B — one `tabs` item (its own type: unlike a tab-bar item
 * it has no icon). */
export interface TabsItem { label: string; count?: string | number; active?: boolean; disabled?: boolean; state?: ElementState }

/** Phase 31 slice E — one `modal` action. No variant renders "secondary";
 * the filled ones (primary, destructive) render rightmost. Colours default by
 * variant as a button's do; explicit ones win. */
export interface ModalAction { label: string; variant?: 'primary' | 'secondary' | 'ghost' | 'destructive'; fill?: string; color?: string; stroke?: string; state?: ElementState; disabled?: boolean }

/** Phase 31 slice E — a `toast`'s action (a ghost text button). */
export interface ToastAction { label: string; color?: string; state?: ElementState; disabled?: boolean }

/** Phase 31 slice G — what resolution hands the renderer for an element
 * state (spec P3). Internal: set on the resolved clone, never authored or
 * stored. The disabled pair is present only when the design system sets it. */
export interface StateStyle {
  ring: string;
  /** The on-surface colour a disabled target with the token pair renders in
   * (spec change S10: `$text-primary`, Material's onSurface). */
  onSurface: string;
  /** What a mark, knob or badge numeral drawn on a disabled container takes
   * (`$bg-surface`), so it stays visible on the on-surface colour in both
   * themes (Material's disabled checkbox mark). */
  surface: string;
  hover: number;
  focus: number;
  pressed: number;
  disabledContent?: number;
  disabledContainer?: number;
}

/** Phase 31 slice B — an inline link inside a `text` node's content:
 * character offsets [start, end). */
export interface TextLink { start: number; end: number }

/** Phase 30 slice D — a `list-row`'s trailing accessory (one of). */
export interface ListRowTrailing { text?: string; chevron?: boolean; toggle?: boolean; badge?: string | number }

/** Phase 22 slice F (#129) — one plotted series of a `chart` node. X positions
 * are data indexes (0-based); a series shorter than the chart's x-range stops
 * early (e.g. 7 booked months against a 12-month target line). */
export interface ChartSeries {
  data: number[];
  /** Series name — reserved for a future legend; not rendered in v1. */
  label?: string;
  /** Line / bar color. `$token` refs resolve; defaults cycle a neutral ramp. */
  stroke?: string;
  strokeWidth?: number;
  /** Dash pattern ("6 4" or [6, 4]) — the projected/forecast convention. Lines only. */
  strokeDasharray?: string | number[];
  /** Fill under the line at ~12% opacity. Lines only. */
  area?: boolean;
  /** Dot markers on each data point. Lines only. */
  points?: boolean;
  /** Phase 28 — bar emphasis: these data indices render solid; the rest render
   * muted (~30% opacity). The reference-dashboard selected-bar treatment.
   * A single index `i` is shorthand for `[i]`. */
  highlight?: number | number[];
  /** Phase 28 — bars fill with a vertical fade of the series color, rendered
   * inside the SVG (invisible to the gradient-overuse tell by construction).
   * Highlighted bars stay solid. Bars only. */
  barGradient?: boolean;
}

/** Phase 28 — one slice of a donut chart. */
export interface ChartSegment {
  value: number;
  /** Segment color. `$token` refs resolve — `$chart-1`…`$chart-6` is the vocabulary. */
  color: string;
  /** Reserved for the agent-composed legend; not rendered by the chart. */
  label?: string;
}

/** Phase 22 slice A — a single border side. `style` defaults to "solid";
 * "dashed"/"dotted" cover the forecast/placeholder/draft conventions. */
export interface BorderSide {
  width: number;
  color: string;
  style?: 'solid' | 'dashed' | 'dotted';
}

/** One layer of a box shadow — used on nodes (`shadows`) and as the value
 * shape of `$elevation.*` tokens (Phase 27). */
export interface ShadowSpec {
  x: number; y: number; blur: number; spread?: number;
  color: string; inset?: boolean;
}

export type SizeName = 'tablet' | 'mobile';

export interface SceneNode {
  id: string;
  type: NodeType;
  name?: string;
  children?: SceneNode[];

  /** Leaves the node out of the design. With `at`, at some sizes only. */
  hidden?: boolean;
  /** What changes on a smaller screen (src/sizes.ts): any of the node's
   * properties but what it is and holds. `tablet` is below 1024px, `mobile`
   * below 768px, on top of the tablet's. */
  at?: Partial<Record<SizeName, Partial<SceneNode>>>;
  /** Internal (src/sizes.ts): properties given for the size being drawn, which
   * the render must not scale down again. Never author it. */
  exact?: string[];
  /** Internal (variables.ts resolveSizes): these changes are the whole node at
   * that size, resolved. Never author it. */
  settled?: true;

  // Layout
  width?: number | string;
  height?: number | string;
  minWidth?: number | string;
  maxWidth?: number | string;
  /** Phase 29 slice C — a height FLOOR. A fixed `height` clips when content
   * outgrows it (the bento tiles did, under hostile copy); `minHeight` holds
   * the intended proportion at rest and lets the box grow instead. */
  minHeight?: number | string;
  layout?: 'horizontal' | 'vertical' | 'grid' | 'none';
  gap?: number | string;              // number, or a "$space-*" token ref
  /** grid only (Phase 26 slice A) — row-axis gap override; `gap` covers both
   * axes otherwise. */
  rowGap?: number | string;
  /** grid container — the column template: a count (3 → three equal columns),
   * an array of fr weights and/or CSS lengths ([2, 1, "240px"]), or a raw
   * template string (sanitized; unsafe values fall back to equal columns). */
  gridColumns?: number | (number | string)[] | string;
  /** grid children — cell placement: a number means "span N"; strings accept
   * "span N" or "a / b" line syntax. */
  gridColumn?: number | string;
  gridRow?: number | string;
  padding?: number | string | Array<number | string>;  // values or "$space-*" refs (2 or 4 entries)
  /** Phase 30 slice B — document root only: the device insets the renderer
   * adds to the root's own top and bottom padding (canvas_create with
   * `type: "mobile"` writes the profile's). The root's fill paints them. */
  safeArea?: { top: number; bottom: number };
  alignItems?: 'start' | 'center' | 'end' | 'stretch';
  justifyContent?: 'start' | 'center' | 'end' | 'space-between' | 'space-around';
  wrap?: boolean;

  // Responsive layout hint. Authored desktop-first; the renderer adapts down.
  //   stack — horizontal layout flips to vertical below the mobile breakpoint
  //   wrap  — children wrap to the next line instead of overflowing
  //   fixed — never reflows (e.g. toolbars). Marker today; reserved for future
  //           opt-out of descendant fluid scaling.
  /** Responsive hint. Both values are opt-IN reflow behaviours: `stack` flips a
   * horizontal container to vertical below 768px, `wrap` lets children wrap.
   * A container with no hint already never reflows, which is why the former
   * third value `fixed` was withdrawn in Phase 29 slice E — it was documented
   * for four releases while nothing in the renderer ever read it, so it
   * promised an opt-out from a behaviour that was never opt-out in the first
   * place. Unknown values remain inert rather than throwing. */
  responsive?: 'stack' | 'wrap';

  // Position (when layout is 'none' on parent)
  x?: number;
  y?: number;
  /** Phase 30 slice D — offsets from the bottom / right edge (px). */
  bottom?: number;
  right?: number;
  /** `fixed` pins to the viewport (the root's width × height box); `sticky`
   * sticks within its scroll container at its `y` (or `bottom`) offset. */
  position?: 'absolute' | 'relative' | 'fixed' | 'sticky';

  // Visual
  fill?: string;
  /** Phase 22 slice A — one side of a per-side border (row rules, accent bars).
   * Composable with `stroke`: the all-sides border renders first, a per-side
   * entry wins on its side (CSS cascade order). */
  borderTop?: BorderSide;
  borderRight?: BorderSide;
  borderBottom?: BorderSide;
  borderLeft?: BorderSide;
  gradient?: {
    type: 'linear' | 'radial';
    angle?: number;
    stops: Array<{ color: string; position?: number }>;
  };
  stroke?: string;
  strokeWidth?: number;
  /** Line style for the all-sides `stroke` border (frames). Default "solid". */
  strokeStyle?: 'solid' | 'dashed' | 'dotted';
  cornerRadius?: number | string | Array<number | string>;  // values or "$radius-*" refs
  opacity?: number;
  overflow?: 'visible' | 'hidden' | 'auto';
  /** Designed single-line truncation (text nodes): nowrap + hidden +
   * text-overflow ellipsis, with min-width 0 so flex rows let it shrink.
   * canvas_stress reports a clip behind it as info ("designed truncation
   * engaged"), not a warning — the sanctioned fix for labels that must
   * survive hostile-length content. */
  textOverflow?: 'ellipsis';
  shadow?: string;
  shadows?: ShadowSpec[];
  blur?: number;
  backdropBlur?: number;
  /** Composable backdrop filter functions. Each field is numeric:
   * `blur` in px; `saturate`/`brightness`/`contrast` as percentage values
   * where `100` is the identity (`saturate: 180` → `saturate(180%)`).
   * If `backdropFilter` is set it takes precedence over `backdropBlur`. */
  backdropFilter?: {
    blur?: number;
    saturate?: number;
    brightness?: number;
    contrast?: number;
  };

  // Text
  content?: string;
  /** px number, or a CSS length expression string (e.g. the clamp() forms
   * generate_scale emits in fluid mode). */
  fontSize?: number | string;
  fontFamily?: string;
  fontWeight?: number | string;
  color?: string;
  textAlign?: 'left' | 'center' | 'right';
  lineHeight?: number | string;
  letterSpacing?: number;
  textDecoration?: string;
  textTransform?: string;
  /** Raw CSS font-variation-settings value, e.g. `"wght" 650, "opsz" 24`.
   * Needed for variable fonts and icon fonts whose axes aren't covered by fontWeight. */
  fontVariationSettings?: string;

  // Image
  src?: string;
  /** What the picture shows, for someone who can't see it; "" when it is
   * decoration. Rendered as the img's alt, so it only shows if the picture
   * cannot load. */
  alt?: string;
  objectFit?: 'cover' | 'contain' | 'fill' | 'none';

  // Icon — `icon` accepts a Lucide name ("search") or a Material Symbols
  // reference ("material:check"; "-fill" suffix = filled variant).
  icon?: string;
  iconSize?: number;
  iconColor?: string;
  /** Material Symbols style variant; ignored for Lucide. Default "outlined". */
  iconStyle?: 'outlined' | 'rounded' | 'sharp';

  // Input primitives (toggle / checkbox / radio / select) — static renders;
  // `checked` is a prop, not behavior. Colors default from design tokens
  // ($accent / $border / $bg-surface / $text-primary with neutral fallbacks);
  // fill / stroke / color override them.
  checked?: boolean;
  disabled?: boolean;
  /** Phase 31 slice G (FR-G1) — the element state the renderer draws on a
   * clickable primitive or control (a states sheet, a screenshot). The
   * evaluator never needs it. Other node types ignore it. */
  state?: ElementState;
  /** Internal (slice G, P3): resolved state colours and opacities. Set by
   * resolveVariables on its clone; never author it. */
  stateStyle?: StateStyle;
  /** select only: the displayed value; absent renders a muted placeholder. */
  value?: string;
  /** skeleton only: set false to opt a block out of the live-viewer pulse.
   * Screenshots/exports/diffs are ALWAYS static regardless (determinism). */
  pulse?: boolean;
  /** text only (Phase 25 slice A): render digits with tabular (fixed-width)
   * figures so number columns align vertically. Defaults on for chart tick
   * labels and the table scaffolds; harmless on non-numeric text. */
  tabularNums?: boolean;

  // SVG path (only for type: 'path'). Inherits fill/stroke/strokeWidth from
  // the standard SceneNode fields; viewBox defaults to `0 0 width height`.
  d?: string;
  viewBox?: string;
  strokeLinecap?: 'butt' | 'round' | 'square';
  strokeLinejoin?: 'miter' | 'round' | 'bevel';
  /** SVG dash pattern for path strokes — "6 4" or [6, 4]. The convention for
   * projected/forecast lines vs solid actuals. */
  strokeDasharray?: string | number[];

  // CSS animation, referencing a built-in keyframe. The renderer auto-emits
  // the `@keyframes` block only when any node references the name.
  animation?: {
    name: 'fadeIn' | 'slideUp' | 'slideDown' | 'scaleIn';
    duration?: number;   // ms, default 300
    delay?: number;      // ms, default 0
    easing?: 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'linear';
    iteration?: number | 'infinite';
  };

  // CSS transition. Note: transitions only fire on state change (hover, focus,
  // JS-driven property change). Inert in static renders today — included so a
  // future PR that adds pseudo-class or interactive state has a place to land.
  transition?: {
    property?: string;   // e.g. 'all', 'opacity', 'transform'. Identifier chars only.
    duration: number;    // ms
    easing?: string;     // named easing or cubic-bezier(...) — unsafe values fall back to 'ease'
    delay?: number;      // ms
  } | string;            // "$motion.<name>" — resolves to the motion token's { duration, easing }

  // Chart (only for type: 'chart'). Sized by width/height like any node;
  // fill/stroke/cornerRadius style the box, series carry the plot colors.
  kind?: 'line' | 'bar' | 'donut' | 'sparkline';
  /** Donut only — the slices, clockwise from 12 o'clock. */
  segments?: ChartSegment[];
  /** Donut only — hole radius as a fraction of the outer radius (default 0.72). */
  innerRatio?: number;
  /** Donut only — the big tabular figure rendered in the hole (uses `color`, default near-black). */
  centerValue?: string;
  /** Donut only — the muted caption under the center value. */
  centerLabel?: string;
  /** Sparkline only — bar (default) or line form. */
  sparkKind?: 'bar' | 'line';
  series?: ChartSeries[];
  /** Index range plotted on x (default [0, longestSeries - 1]). */
  xDomain?: [number, number];
  /** Value range on y (default: min/max across series; bars floor at 0). */
  yDomain?: [number, number];
  curve?: 'linear' | 'smooth';
  /** Count of horizontal hairlines spread evenly across the plot (incl. baseline + top when >= 2). */
  gridlines?: number;
  /** Tick labels spread evenly along the bottom / left edge. */
  xLabels?: string[];
  yLabels?: string[];

  // Phase 30 slice D — mobile primitives.
  /** status-bar: the clock (default "9:41"). */
  time?: string;
  /** status-bar / home-indicator: "dark" glyphs for a light screen, "light"
   * for a dark one; absent follows `color` ($text-primary). */
  appearance?: 'dark' | 'light';
  /** nav-bar / list-row / modal title; on a `text` node (Phase 31) the tooltip, rendered as the title attribute. */
  title?: string;
  /** list-row secondary line. */
  subtitle?: string;
  /** nav-bar: the back action `{ icon?, label? }`; list-row: `{ icon }` |
   * `{ initials }` | `{ image }`. */
  leading?: { icon?: string; label?: string; initials?: string; image?: string; state?: ElementState; disabled?: boolean };
  /** nav-bar: up to two actions; list-row: one accessory. */
  trailing?: NavAction[] | ListRowTrailing;
  /** nav-bar: the 96px large-title form. */
  largeTitle?: boolean;
  /** tab-bar items (2–5 on a phone); tabs items (Phase 31). */
  items?: TabItem[] | TabsItem[];
  /** tab-bar: standard | floating | fab; button: primary | secondary | ghost | destructive; tabs: line | contained. */
  variant?: 'standard' | 'floating' | 'fab' | 'primary' | 'secondary' | 'ghost' | 'destructive' | 'line' | 'contained';
  /** tab-bar (variant "fab"): the raised centre action. */
  fab?: { icon?: string };
  /** button label. */
  label?: string;
  iconPosition?: 'leading' | 'trailing';
  /** button: xs 24 / sm 32 / md 44 / lg 52; tabs: sm 32 / md 40; text-input:
   * sm 32 / md 40 / lg 44;
   * modal: sm 480 / md 640 / lg 960; popover: xs 192 / sm 320 / md 480 / lg 640;
   * drawer: sm 320 / md 480. */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** list-row: a hairline under the row from the 16px inset. */
  divider?: boolean;
  /** sheet: medium (half the screen) | large | auto (its content). */
  detent?: 'medium' | 'large' | 'auto';
  /** sheet: the grabber pill (default true). */
  grabber?: boolean;
  /** list-row subtitle / trailing text colour (default $text-secondary). */
  secondaryColor?: string;
  /** tab-bar item badge / list-row badge colour (tab-bar default $danger). */
  badgeColor?: string;

  // Phase 31 slice B — desktop-app primitives.
  /** button / link (icon-only) / nav-item (collapsed): the accessible name, rendered
   * as aria-label and title; never rendered as text. */
  ariaLabel?: string;
  /** link: it leaves the app (a trailing external-link glyph). */
  external?: boolean;
  /** text: inline links inside `content`, as character ranges. */
  links?: TextLink[];
  /** nav-item: a trailing count. */
  count?: string | number;
  /** nav-item: an identity dot's colour (a project, a label). Not an accent. */
  dotColor?: string;
  /** nav-item / tree-row: the current location. */
  active?: boolean;
  /** nav-item 0 | 1; tree-row 0, 1, 2, … — indents 16px per level. */
  depth?: number;
  /** nav-item: the rail form — icon only, 32×32, label as the name. */
  collapsed?: boolean;
  /** tree-row: true open, false closed, absent for a leaf. */
  expanded?: boolean;
  /** menu-row: a keyboard shortcut, right-aligned. */
  shortcut?: string;
  /** menu-row: a destructive action ($danger). */
  destructive?: boolean;
  /** menu-row: opens a submenu (trailing chevron). */
  submenu?: boolean;
  /** property-row: the label column's width (default 96). */
  labelWidth?: number;
  /** text-input: the hint shown when empty. */
  placeholder?: string;
  /** text-input: a multi-line field of this many lines. */
  rows?: number;
  /** text-input: an error message, shown below the field with an icon. */
  error?: string;
  /** divider: horizontal (default) or vertical. */
  orientation?: 'horizontal' | 'vertical';
  /** divider: inset from both ends (px). */
  inset?: number;

  // Phase 31 slice E — overlays.
  /** tooltip / toast: the message. */
  text?: string;
  /** Any overlay: the id of the node that opens it. Read by rules, never
   * rendered (overlays are positioned by x/y). */
  anchor?: string;
  /** modal: the header close button's accessible name (default "Close"). */
  closeLabel?: string;
  /** modal: the footer actions, right-aligned, the filled one rightmost. */
  actions?: ModalAction[];
  /** toast: neutral (default) | success | warning | danger. */
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  /** toast: one action, a ghost text button. */
  action?: ToastAction;
  /** Phase 32 FR-E2 — modal: the close button's and actions' button size
   * (default sm, 32); toast: the action's (default xs, 24). xs 24 / sm 32 /
   * md 44 / lg 52; "md" meets the 44px phone floor. Any other value is the
   * default. */
  controlSize?: 'xs' | 'sm' | 'md' | 'lg';
  /** drawer: a scrim behind it (default false; a modal always has one). */
  scrim?: boolean;

  // Component / Instance
  componentId?: string;
  overrides?: Record<string, Partial<SceneNode>>;
}

export interface DesignVariables {
  colors?: Record<string, string>;
  spacing?: Record<string, number>;
  radius?: Record<string, number>;
  typography?: Record<string, { fontSize: number | string; fontWeight?: string | number; fontFamily?: string; lineHeight?: number | string; letterSpacing?: number }>;
  /** Phase 25 slice D — the dark theme as a SPARSE override layer keyed by
   * token NAME: anything not overridden inherits the light value. Rendering
   * and evaluation merge it over `colors` when theme = "dark"; storage stays
   * one flat, diffable object per layer. */
  dark?: {
    colors?: Record<string, string>;
    /** Phase 27 — dark-theme elevation overrides (sparse, keyed by token
     * name): light-tuned shadows read wrong on dark surfaces, so the dark
     * layer re-states depth instead of inheriting it. */
    elevation?: Record<string, ShadowSpec[]>;
  };
  /** Phase 25 slice E — motion tokens (the Carbon/Atlassian pattern):
   * duration + easing packaged under a name, referenced from `transition`
   * as the string "$motion.<name>". */
  motion?: Record<string, { duration: number; easing: string }>;
  /** Phase 31 FR-A8 — element-state opacities: hover/focus/pressed are the
   * share of the ink layered over a control's fill, disabledContent and
   * disabledContainer the opacities a disabled control renders at (Material 3
   * state tokens). Layered workspace → project → canvas like motion. */
  state?: StateTokens;
  /** Phase 27 — elevation (shadow) tokens, referenced from a node as
   * `shadow: "$elevation.<name>"` (the `$motion` dotted pattern). Semantic
   * names by convention: flat / raised / floating / overlay. */
  elevation?: Record<string, ShadowSpec[]>;
}

/** Phase 31 FR-A8 — see DesignVariables.state. Each value is 0–1. */
export interface StateTokens {
  hover?: number;
  focus?: number;
  pressed?: number;
  disabledContent?: number;
  disabledContainer?: number;
}

/** Custom font face declaration. Renderer emits a single `@font-face` rule
 * per entry plus a `<link rel="preconnect">` per unique origin so the browser
 * can warm the connection before the first font request fires. */
export interface FontFace {
  /** Family name used in `fontFamily` (no quotes). */
  family: string;
  /** Direct binary URL (.woff2/.woff/.ttf/.otf) — `https://`, `http://`, or
   * `data:` URIs. (Google Fonts css2 stylesheet URLs are accepted by the
   * set_fonts tool, which extracts the binary faces before they land here.) */
  url: string;
  weight?: number | string;
  style?: 'normal' | 'italic';
}

/** Phase 11 — independent taxonomy axes a layout structure is tagged on, so
 * "differs from the last canvas" is a computable set diff, not a vibe. Every
 * structure sets all four; the diversification signal and Phase 13's "variety"
 * rubric axis both read them, so keep the names/values stable. */
export interface StructureAxes {
  heroTreatment: 'none' | 'marquee' | 'split' | 'stat-led' | 'editorial';
  density: 'airy' | 'balanced' | 'dense';
  rhythm: 'uniform' | 'alternating' | 'asymmetric';
  alignment: 'centered' | 'left' | 'split';
}

/** Phase 11 — a named page structure: a partial scene tree of labeled
 * placeholder children plus its taxonomy tags. Distinct from a preset — presets
 * carry tokens/components, structures carry the layout skeleton. Placeholders
 * are labeled neutral blocks (never fabricated data) and reference `$token`s so
 * an applied preset themes them. Registered in `src/structures.ts`. */
export interface Structure {
  name: string;
  description: string;
  /** Phase 16 — granularity: 'page' (default) stamps a whole-page scaffold at
   * the canvas root; 'component' stamps a reusable fragment (table, form
   * field, …) under any target node, repeatably, with re-keyed IDs. */
  kind?: 'page' | 'component';
  /** Taxonomy tags — page structures only (the diversification signal and the
   * "variety" rubric axis read them; component stamps don't shape the page). */
  axes?: StructureAxes;
  /** Phase 30 — the screen kind this structure realises (default `name`).
   * Structures sharing an anatomy are realisations of it for different surfaces. */
  anatomy?: string;
  /** Phase 30 — the canvas type this realisation is for (default `web`);
   * `any` stamps on every type. (anatomy, surface) is unique in the registry. */
  surface?: 'web' | 'mobile' | 'desktop-app' | 'any';
  /** Phase 31 slice D — props a page stamp writes onto `canvas.root` (the
   * desktop-app realisations set `overflow: "hidden"`, so the root keeps the
   * window's height and the panes scroll). A later page stamp with `replace`
   * removes the ones the root still holds unchanged. */
  root?: Partial<Pick<SceneNode, 'overflow'>>;
  /** Phase 35 — page structures only: what the page is for. Absent on a page
   * structure means `product` (structurePurpose). */
  purpose?: 'marketing' | 'product';
  /** Placeholder children inserted under `canvas.root` by `apply_structure`. */
  nodes: SceneNode[];
}

/** Phase 11 — provenance stamp recorded on `Canvas.metadata`: which structure /
 * preset / axes produced a canvas. Lives in the open metadata bag so Phases 12
 * (cliche flags) and 13 (rubric verdict) extend it without a further migration. */
export interface Provenance {
  structure?: string;
  preset?: string;
  /** Phase 30 — the evaluation genre (what the screen is FOR), written by
   * canvas_set_genre. Before Phase 30 it shared `preset`; the KEY is the
   * migration marker: when present (a string, or null for "no genre"),
   * `preset` is always a preset. When absent, a `preset` value that is not a
   * built-in preset name is read as a legacy genre (see resolveGenre). */
  genre?: string | null;
  axes?: Partial<StructureAxes>;
  /** Phase 17 — set when the canvas was imported from an implementation:
   * 'html' for snippets, or the source URL. Auth material is never recorded. */
  importedFrom?: string;
  /** Reserved for a future "pick a structure for me" auto-selector; unused in v1.1. */
  seed?: string;
  /** Phase 35 — what the canvas is for: `marketing` (landing, pricing) or
   * `product` (a screen people operate). Stamped from the structure, or set
   * with canvas_set_type; absent reads as `product`. */
  purpose?: 'marketing' | 'product';
  /** Phase 35 — the seed of the project direction in force when the page
   * structure was stamped (design_direction). */
  direction?: string;
  /** ISO-8601 timestamp when the stamp was written. */
  at: string;
}

/** Phase 34 slice C — how a generated picture was made, on
 * `Canvas.metadata.images` by image node id. */
export interface GeneratedImage {
  provider: string;
  model: string;
  /** What was sent: the agent's prompt plus the slot's shape, colours and style. */
  prompt: string;
  style?: string;
  width: number;
  height: number;
  bytes: number;
  /** Of the `src` as saved, so a picture put there later is not taken for ours. */
  hash: string;
  /** ISO-8601 timestamp. */
  at: string;
}

/** Phase 13 — rubric critique verdict stamped on `Canvas.metadata.critique`.
 * Distinct from `provenance` (what *produced* the canvas); this is *how good* it
 * is. The full rubric lives here; the build log keeps only a compact summary. */
export interface CritiqueVerdict {
  rubric: Record<string, { score: number; rationale: string }>;
  /** 0–100 derived from the rubric. */
  overall: number;
  needsRevision: boolean;
  /** Who judged (Phase 34 slice B); verdicts stamped before that lack it. */
  provider?: string;
  model: string;
  /** ISO-8601 timestamp. */
  at: string;
}

/** Phase 21 — a point-and-tell comment the user left in the viewer, anchored
 * to a node (or to the canvas as a whole when `nodeId` is absent). Lives on
 * `Canvas.metadata.feedback` so it travels with the canvas (git-diffable in
 * bound repos) and reaches a running server via the ensureFresh mtime reload.
 * `node` is a snapshot captured at comment time so the entry stays meaningful
 * after the node changes or is deleted (orphan resilience — C4). */
export interface FeedbackEntry {
  /** "fb-" + random suffix; unique within the canvas. */
  id: string;
  /** Anchor node. Absent = canvas-level note ("whole thing feels cramped"). */
  nodeId?: string;
  comment: string;
  /** ISO-8601 timestamp when the comment was written. */
  at: string;
  /** Who wrote it, when it came in a review file; absent for the user's own. */
  by?: string;
  /** The width it was written at ("mobile", "tablet", "w1024"), from a review
   * file; absent or "artboard" for the design's own. */
  size?: string;
  /** Snapshot of the anchor at comment time (text truncated to ~80 chars). */
  node?: { type: string; name?: string; text?: string };
  resolvedAt?: string;
  resolvedBy?: 'agent' | 'user';
  /** The agent's reply when resolving — tells the user what changed. */
  resolutionNote?: string;
}

/** Phase 11 — one per-project build-log entry: a provenance record plus the
 * canvas it describes. The diversification signal reads the last N entries to
 * steer the next canvas toward differing on >= 1 axis. */
export interface BuildLogEntry extends Provenance {
  canvasId: string;
  canvasName: string;
  /** Phase 13 — compact critique verdict for auditability across the build log
   * (the full rubric stays on the canvas's metadata). Optional / back-compat. */
  critiqueOverall?: number;
  needsRevision?: boolean;
}

export interface Canvas {
  id: string;
  name: string;
  root: SceneNode;
  variables: DesignVariables;
  /** Custom font faces emitted into the rendered document head. */
  fonts?: FontFace[];
  components: Record<string, SceneNode>;
  createdAt: string;
  lastModified: string;
  /**
   * Every canvas belongs to exactly one project. On migration, canvases
   * without `projectId` are assigned to the default project (`DEFAULT_PROJECT_ID`).
   */
  projectId: string;
  /** Soft-delete flag. Archived canvases stay in storage but are hidden from
   * the default gallery view. Permadelete is a separate action. */
  archived?: boolean;
  archivedAt?: string;
  /** Phase 11 — open metadata bag. `provenance` records which structure / preset
   * / axes produced this canvas (feeds the per-project build log + diversification
   * signal). Optional, so existing canvases load unchanged with no migration.
   * Phases 12/13 extend this bag (cliche flags, rubric verdict) in place. */
  metadata?: {
    provenance?: Provenance;
    /** Phase 13 — latest rubric critique verdict (LLM judge). */
    critique?: CritiqueVerdict;
    /** Phase 34 slice C — generated pictures by image node id, and the style
     * the last one was made in. */
    images?: Record<string, GeneratedImage>;
    imageStyle?: string;
    /** Phase 21 — point-and-tell comments from the viewer. */
    feedback?: FeedbackEntry[];
    /** Phase 24 slice A — marks this canvas as a STATE VARIANT (empty /
     * loading / error / …) of a base canvas. Variants are sibling canvases
     * cloned from the base; the viewer groups them and the coverage check
     * (slice C) counts them. */
    variant?: VariantLink;
    /** Phase 30 slice B — what medium the canvas is on (canvas_create `type`
     * / canvas_set_type). Absent means `web`, never declared. It selects
     * rules, generator defaults and presentation, never the render — the
     * insets a phone needs live on the root as `safeArea`. */
    surface?: { type: 'web' | 'mobile' | 'desktop-app'; device?: string };
    /** Figures the user supplied (canvas_set_facts): a price, a plan limit, a
     * trial length from the brief. honest-content does not flag text whose
     * figures are all listed. */
    facts?: string[];
    /** Phase 35 slice D — the review against the project's direction
     * (design_direction { canvasId, review }), with the versionHash and
     * direction seed it was given for. */
    directionReview?: import('./direction.js').DirectionReviewRecord;
    [key: string]: unknown;
  };
}

/** Phase 24 slice A — the link a state-variant canvas carries back to its base.
 * `state` is a free string; `empty` / `loading` / `error` are the recommended
 * (and, in slice C, demanded) vocabulary. */
export interface VariantLink {
  /** The base canvas this variant belongs to. */
  of: string;
  /** The state this canvas designs (e.g. "empty", "loading", "error"). */
  state: string;
  /** ISO-8601 timestamp when the variant was created. */
  at: string;
}

export interface Workspace {
  id: string;
  name: string;
  createdAt: string;
  /** Phase 9 — workspace-level design system inherited by every project +
   * canvas under it. Resolution order at render is canvas.variables (override)
   * → project.designSystem → workspace.designSystem → built-in defaults. */
  designSystem?: DesignVariables;
}

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  createdAt: string;
  /** Phase 9 — project-level overrides on top of the parent workspace's design
   * system. Sits between workspace and canvas in the resolution chain. */
  designSystem?: DesignVariables;
}

/** Stable IDs for the built-in defaults so migration is idempotent. */
export const DEFAULT_WORKSPACE_ID = 'default-workspace';
export const DEFAULT_PROJECT_ID = 'default-project';
