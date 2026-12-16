// The review page's script (pages/review.ts). It runs from a file on someone
// else's machine: no requests, and what they write stays in the page (and in the
// browser's storage, when it has any) until they send it.

export function reviewScript(deleteIcon: string): string {
  return `
(() => {
  const data = JSON.parse(document.getElementById('review').textContent);
  const $ = (id) => document.getElementById(id);
  const el = (tag, props, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
  const design = $('design'), sheet = $('sheet'), stage = $('stage');

  // Comments survive a reload where the browser allows storage.
  const KEY = 'framesmith-review-' + data.id;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const saved = load();
  const comments = saved.comments || [];
  $('name').value = saved.name || '';
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ comments, name: $('name').value })); } catch {} };

  let screen = data.screens[0], target = null, scale = 1;
  // On a phone, start with what a phone shows.
  let size = (window.innerWidth < 600 && screen.sizes.find((s) => s.key === 'mobile')) || screen.sizes[0];

  const unpack = (html) => html.split(data.assetMark).map((part, i) => {
    if (i === 0) return part;
    const dot = part.indexOf('.');
    return data.assets[Number(part.slice(0, dot))] + part.slice(dot + 1);
  }).join('');

  // ── the design ────────────────────────────────────────────────────────────
  function show() {
    target = null;
    design.style.width = size.w + 'px';
    design.style.height = size.h + 'px';
    design.srcdoc = unpack(size.html);
    drawTarget();
    drawSizes();
    drawComments();
    document.querySelectorAll('.screen').forEach((b) => b.setAttribute('aria-current', String(data.screens[b.dataset.screen] === screen)));
  }

  design.addEventListener('load', () => {
    const doc = design.contentDocument;
    if (!doc || !doc.body) return;
    // The whole screen, not one window of it.
    design.style.height = Math.max(size.h, doc.documentElement.scrollHeight) + 'px';
    // Words under an overlaid picture (a texture, a drawing) are what they mean.
    const nodeAt = (e) => {
      const nodes = doc.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest('[data-node-id]')).filter(Boolean);
      const typeOf = (n) => (screen.nodes[n.dataset.nodeId] || {}).type;
      return (typeOf(nodes[0] || doc.body) === 'image' && nodes.find((n) => ['text', 'button', 'link', 'text-input'].includes(typeOf(n)))) || nodes[0] || null;
    };
    doc.addEventListener('mousemove', (e) => place($('hover'), nodeAt(e)));
    doc.addEventListener('mouseleave', () => place($('hover'), null));
    doc.addEventListener('click', (e) => {
      e.preventDefault();
      const node = nodeAt(e);
      choose(node && node !== doc.body.firstElementChild ? node.dataset.nodeId : null);
      $('words').focus({ preventScroll: true });
    });
    doc.addEventListener('scroll', draw, true);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(fit);
    fit();
  });

  function fit() {
    const room = stage.clientWidth - parseFloat(getComputedStyle(stage).paddingLeft) * 2;
    scale = Math.min(1, room / size.w);
    design.style.transform = 'scale(' + scale + ')';
    sheet.style.width = size.w * scale + 'px';
    sheet.style.height = parseFloat(design.style.height) * scale + 'px';
    draw();
  }
  window.addEventListener('resize', fit);

  const nodeOf = (id) => design.contentDocument && id ? design.contentDocument.querySelector('[data-node-id="' + CSS.escape(id) + '"]') : null;

  function place(box, node) {
    box.hidden = !node;
    if (!node) return;
    const r = node.getBoundingClientRect();
    Object.assign(box.style, { left: r.left * scale + 'px', top: r.top * scale + 'px', width: r.width * scale + 'px', height: r.height * scale + 'px' });
  }

  function draw() {
    place($('chosen'), nodeOf(target));
    $('pins').replaceChildren(...here().flatMap((c, i) => {
      const node = nodeOf(c.nodeId);
      if (!node) return [];
      const r = node.getBoundingClientRect();
      const pin = el('button', { type: 'button', className: 'pin', textContent: String(i + 1), title: c.comment });
      pin.setAttribute('aria-label', 'Comment ' + (i + 1));
      pin.style.left = Math.min(sheet.clientWidth - 12, Math.max(12, r.right * scale)) + 'px';
      pin.style.top = Math.max(12, r.top * scale) + 'px';
      pin.onclick = () => choose(c.nodeId);
      return [pin];
    }));
  }

  // ── what a comment is about ───────────────────────────────────────────────
  const KINDS = { text: 'the text', button: 'the button', image: 'the picture', icon: 'the icon', link: 'the link', chart: 'the chart', 'text-input': 'the field' };
  const wordsOf = (id) => { const node = nodeOf(id); return node ? (node.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 80) : ''; };
  function describe(id) {
    const info = screen.nodes[id] || {};
    const words = wordsOf(id);
    if (words && words.length <= 40) return (KINDS[info.type] || 'the part with') + ' \\u201C' + words + '\\u201D';
    return KINDS[info.type] || (info.name ? '\\u201C' + info.name + '\\u201D' : 'this part');
  }

  function choose(id) {
    target = id;
    drawTarget();
    draw();
    const node = nodeOf(id);
    if (node) {
      const top = node.getBoundingClientRect().top * scale;
      if (top < stage.scrollTop || top > stage.scrollTop + stage.clientHeight - 80) stage.scrollTo({ top: Math.max(0, top - 80), behavior: 'smooth' });
    }
  }
  function drawTarget() {
    $('target').textContent = target ? describe(target) : 'the whole screen';
    $('untarget').hidden = !target;
  }
  $('untarget').onclick = () => { choose(null); $('words').focus(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && target && !$('words').value.trim()) choose(null); });

  // ── comments ──────────────────────────────────────────────────────────────
  const here = () => comments.filter((c) => c.canvasId === screen.canvasId && c.size === size.key);

  $('words').addEventListener('input', () => { $('add').disabled = !$('words').value.trim(); });
  $('words').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('compose').requestSubmit(); });
  $('compose').addEventListener('submit', (e) => {
    e.preventDefault();
    const comment = $('words').value.trim();
    if (!comment) return;
    const info = screen.nodes[target] || {};
    const id = 'fb-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
    comments.push({ id, canvasId: screen.canvasId, size: size.key, comment, at: new Date().toISOString(),
      ...(target ? { nodeId: target, about: describe(target), node: { type: info.type, name: info.name, text: wordsOf(target) } } : {}) });
    $('words').value = '';
    $('add').disabled = true;
    changed();
    choose(null);
  });

  function drawComments() {
    const list = here();
    $('comments').replaceChildren(...(list.length ? list.map((c, i) => {
      const about = el(c.nodeId ? 'button' : 'span', { className: 'about', textContent: 'About ' + (c.about || 'the whole screen') });
      if (c.nodeId) { about.type = 'button'; about.onclick = () => choose(c.nodeId); }
      const remove = el('button', { type: 'button', className: 'btn btn--ghost btn--icon' });
      remove.innerHTML = ${JSON.stringify(deleteIcon).replace(/</g, '\\u003c')};
      remove.setAttribute('aria-label', 'Delete comment ' + (i + 1));
      remove.onclick = () => { comments.splice(comments.indexOf(c), 1); changed(); };
      return el('li', {}, el('span', { className: 'num', textContent: String(i + 1) }), el('div', { className: 'said' }, about, el('p', { textContent: c.comment })), remove);
    }) : [el('li', { className: 'none', textContent: 'No comments on this screen yet.' })]));

    document.querySelectorAll('.screen').forEach((b) => {
      const n = comments.filter((c) => c.canvasId === data.screens[b.dataset.screen].canvasId).length;
      const count = b.querySelector('.screen-count');
      count.hidden = !n;
      count.textContent = n;
    });
    const n = comments.length;
    $('send').disabled = $('copy').disabled = !n;
    $('send').textContent = n ? 'Send ' + n + (n === 1 ? ' comment' : ' comments') : 'Send comments';
  }
  function changed() { save(); $('status').textContent = ''; drawComments(); drawSizes(); draw(); }

  // ── screens and sizes ─────────────────────────────────────────────────────
  document.querySelector('.screens').addEventListener('click', (e) => {
    const row = e.target.closest('.screen');
    if (!row) return;
    screen = data.screens[row.dataset.screen];
    size = screen.sizes.find((s) => s.key === size.key) || screen.sizes[0];
    stage.scrollTo(0, 0);
    show();
  });
  function drawSizes() {
    const focused = document.activeElement && document.activeElement.closest('#sizes');
    $('sizes').hidden = screen.sizes.length < 2;
    $('sizes').replaceChildren(...screen.sizes.map((s) => {
      const n = comments.filter((c) => c.canvasId === screen.canvasId && c.size === s.key).length;
      const tab = el('button', { type: 'button', className: 'tab', textContent: s.label }, ...(n ? [el('span', { className: 'tab-count', textContent: String(n) })] : []));
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(s === size));
      tab.tabIndex = s === size ? 0 : -1;
      tab.onclick = () => { if (s !== size) { size = s; stage.scrollTo(0, 0); show(); } };
      return tab;
    }));
    if (focused) $('sizes').querySelector('[aria-selected="true"]').focus();
  }
  $('sizes').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = screen.sizes;
    size = all[(all.indexOf(size) + step + all.length) % all.length];
    show();
  });

  // ── sending ───────────────────────────────────────────────────────────────
  const reviewer = () => $('name').value.trim();
  $('name').addEventListener('input', save);
  $('send').onclick = () => {
    const file = { framesmithReview: 1, reviewer: reviewer(), title: data.title, at: new Date().toISOString(),
      screens: data.screens.map((s) => ({ canvasId: s.canvasId, name: s.name, versionHash: s.versionHash,
        comments: comments.filter((c) => c.canvasId === s.canvasId).map(({ canvasId, about, ...c }) => c) })).filter((s) => s.comments.length) };
    const slug = (text) => text.toLowerCase().normalize('NFKD').replace(/\\p{M}/gu, '').normalize('NFC').replace(/[^\\p{L}\\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
    const name = [slug(data.title) || 'design', 'comments', slug(reviewer())].filter(Boolean).join('-') + '.json';
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const link = el('a', { href: url, download: name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    $('status').textContent = 'Saved as ' + name + ' in your downloads. Send that file back to the person who sent you this page.';
  };
  $('copy').onclick = async () => {
    const text = data.screens.flatMap((s) => {
      const list = comments.filter((c) => c.canvasId === s.canvasId);
      const label = (key) => (s.sizes.length > 1 ? ' (' + (s.sizes.find((z) => z.key === key) || s.sizes[0]).label.toLowerCase() + ')' : '');
      return list.length ? ['', s.name, ...list.map((c) => '- ' + (c.about ? 'About ' + c.about : 'Whole screen') + label(c.size) + ': ' + c.comment)] : [];
    });
    const all = ['Comments on ' + data.title + (reviewer() ? ' from ' + reviewer() : ''), ...text].join('\\n');
    let ok = false;
    try { await navigator.clipboard.writeText(all); ok = true; } catch {
      const field = el('textarea', { value: all });
      document.body.append(field); field.select();
      try { ok = document.execCommand('copy'); } catch {}
      field.remove();
    }
    $('status').textContent = ok ? 'Copied. Paste it into a message.' : 'Copying is blocked here. Use Send instead.';
  };

  show();
})();`;
}
