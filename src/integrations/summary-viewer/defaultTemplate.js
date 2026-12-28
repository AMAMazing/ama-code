const BT = "`";
const FENCE = BT.repeat(3);
export const DEFAULT_SUMMARY_VIEWER_HTML = String.raw `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="light dark" />
<title>Summary</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Lexend:wght@300;400;500;600&display=swap" rel="stylesheet" />
<style>
:root {
  --bg: #fcfcfc;
  --ink: #161616;
  --muted: #6e6e6e;
  --line: #e8e8e8;
  --chip: #f0f0f0;
  --code-bg: #161616;
  --code-ink: #ececec;
  --sans: "Lexend", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #111111; --ink: #ececec; --muted: #a3a3a3; --line: #282828; --chip: #202020; --code-bg: #0c0c0c; }
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0; background: var(--bg); color: var(--ink);
  font: 15.5px/1.75 var(--sans); letter-spacing: -0.003em; -webkit-font-smoothing: antialiased;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
}
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; border-radius: 3px; }

/* Input state */
#input { min-height: 100vh; min-height: 100dvh; display: flex; flex-direction: column; padding: 28px 20px; max-width: 720px; margin: 0 auto; }
#input label { font-size: 15px; color: var(--muted); margin-bottom: 12px; }
#raw {
  flex: 1; width: 100%; min-height: 50vh; resize: none; border: 0; border-top: 1px solid var(--line);
  background: transparent; color: var(--ink); font: 14px/1.5 var(--mono); padding: 16px 0; outline: none;
}
#raw::placeholder { color: var(--muted); }
.err { color: var(--muted); font-size: 14px; padding-bottom: 8px; }

/* Preview state */
#view { display: none; max-width: 680px; margin: 0 auto; padding: 56px 22px 72px; }
body.parsed #input { display: none; }
body.parsed #view { display: block; }

#out > * + * { margin-top: 1.1em; }
#out p { margin: 0; overflow-wrap: anywhere; }
#out > p:first-child { font-size: 1.22rem; line-height: 1.5; font-weight: 500; letter-spacing: -0.02em; }
@media (min-width: 700px) { #out > p:first-child { font-size: 1.4rem; } }

#out h2, #out h3, #out h4, .label { margin: 2.2em 0 0; font-weight: 600; letter-spacing: -0.01em; line-height: 1.3; }
#out h2 { font-size: 1.2rem; } #out h3 { font-size: 1.05rem; } #out h4 { font-size: 1rem; color: var(--muted); }
.label { font-size: 1.05rem; margin-top: 2.6em; }
#out h2 + *, #out h3 + *, #out h4 + *, .label + * { margin-top: .6em; }

strong { font-weight: 600; }
a { color: inherit; text-decoration-color: var(--muted); text-underline-offset: 3px; overflow-wrap: anywhere; }
a:hover { text-decoration-color: var(--ink); }
code.i { font: 0.8em/1 var(--mono); background: var(--chip); border-radius: 6px; padding: 3px 7px; margin: 0 1px; overflow-wrap: anywhere; word-break: break-word; cursor: copy; box-decoration-break: clone; -webkit-box-decoration-break: clone; }

/* Lists */
ul.l, ol.l { list-style: none; margin: 0; padding: 0; }
ul.l > li, ol.l > li { padding: 16px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
ul.l > li:last-child, ol.l > li:last-child { border-bottom: 1px solid var(--line); }
ol.l { counter-reset: n; }
ol.l > li { counter-increment: n; display: grid; grid-template-columns: 2.2em 1fr; gap: 0 4px; }
ol.l > li::before { content: counter(n); color: var(--muted); font-weight: 500; font-variant-numeric: tabular-nums; }
ol.l > li > .b { grid-column: 2; }
ul.l ul.l, ul.l ol.l, ol.l ul.l, ol.l ol.l { margin-top: 8px; }
ul.l ul.l > li, ul.l ol.l > li, ol.l ul.l > li, ol.l ol.l > li { border: 0 !important; padding: 3px 0 3px 18px; position: relative; color: var(--muted); font-size: .95em; display: block; }
ul.l ul.l > li::before, ol.l ul.l > li::before { content: ""; position: absolute; left: 2px; top: .95em; width: 8px; height: 1px; background: var(--muted); }
ul.l ol.l > li::before, ol.l ol.l > li::before { content: counter(n) "."; position: absolute; left: 0; }
ul.l ol.l > li, ol.l ol.l > li { padding-left: 22px; }
.l .l strong { color: var(--ink); }

blockquote { margin: 0; padding-left: 16px; border-left: 2px solid var(--ink); color: var(--muted); }
hr { border: 0; border-top: 1px solid var(--line); margin: 2em 0; }

.cb { position: relative; background: var(--code-bg); border-radius: 8px; }
.cb pre { margin: 0; padding: 16px; overflow-x: auto; font: 13px/1.55 var(--mono); color: var(--code-ink); }
.cb button { position: absolute; top: 8px; right: 8px; font-size: 12px; color: #9a9a9a; padding: 4px 8px; border-radius: 6px; }
.cb button:hover { color: #fff; background: rgba(255,255,255,.1); }

#toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: var(--ink); color: var(--bg); font-size: 13px;
  padding: 7px 14px; border-radius: 999px; opacity: 0; pointer-events: none; transition: opacity .15s; }
#toast.on { opacity: 1; }

@media print { #toast { display: none; } #view { padding: 0; } }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
</style>
</head>
<body>

<section id="input">
  <label for="raw">Paste the full output</label>
  <textarea id="raw" spellcheck="false" autofocus placeholder="<attempt_completion> … --- Summary --- …"></textarea>
  <div id="err" class="err" role="status"></div>
</section>

<main id="view">
  <div id="out"></div>
</main>
<div id="toast" role="status"></div>

<script>
(() => {
  const vscodeApi = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;
  const $ = (id) => document.getElementById(id);
  const raw = $('raw'), out = $('out'), err = $('err'), toast = $('toast');
  let tt;

  const say = (m) => { toast.textContent = m; toast.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('on'), 1400); };
  const copy = async (t, m) => {
    if (vscodeApi) {
      vscodeApi.postMessage({ type: 'copy', text: t });
      say(m);
      return;
    }
    try { await navigator.clipboard.writeText(t); }
    catch { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); }
    say(m);
  };

  /* ---------- Extraction ---------- */
  function extract(src, isDirect) {
    let s = src.replace(/\r\n?/g, '\n');
    const open = /<attempt_completion\b[^>]*>/gi; let m, last = -1;
    while ((m = open.exec(s))) last = m.index + m[0].length;
    const hasAC = last !== -1;
    if (hasAC) { s = s.slice(last); const c = s.search(/<\/attempt_completion>/i); if (c !== -1) s = s.slice(0, c); }
    const r = s.match(/<result\b[^>]*>/i);
    if (r) { s = s.slice(r.index + r[0].length); const c = s.search(/<\/result>/i); if (c !== -1) s = s.slice(0, c); }
    else if (hasAC) { const t = s.search(/<task_progress\b[^>]*>/i); if (t !== -1) s = s.slice(0, t); }

    let end = -1;
    const own = /^[ \t]*-{2,}[ \t]*summary[ \t]*-{2,}[ \t]*$/gim;
    while ((m = own.exec(s))) end = m.index + m[0].length;
    if (end === -1) { const inl = /-{2,}\s*summary\s*-{2,}/gi; while ((m = inl.exec(s))) end = m.index + m[0].length; }
    if (end !== -1) {
      let t = s.slice(end); const x = t.search(/\n\s*<\/?(?:result|task_progress|attempt_completion)\b[^>]*>/i);
      if (x !== -1) t = t.slice(0, x);
      return { marker: true, text: t.trim() };
    }
    return { marker: false, text: (hasAC || r || isDirect) ? s.trim() : '' };
  }

  /* ---------- Inline ---------- */
  const AMP = '&';
  const esc = (s) => s
    .replace(/&/g, AMP + 'amp;')
    .replace(/</g, AMP + 'lt;')
    .replace(/>/g, AMP + 'gt;')
    .replace(/"/g, AMP + 'quot;');
  const emph = (e) => e
    .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+?)__/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*([^*\n]+?)\*(?=[^\w*]|$)/g, '$1<em>$2</em>');

  function plainSeg(seg) {
    const re = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"']+)/g;
    let html = '', i = 0, m;
    while ((m = re.exec(seg))) {
      html += emph(esc(seg.slice(i, m.index)));
      let label, url, tail = '';
      if (m[1]) { label = m[1]; url = m[2]; }
      else {
        url = m[3];
        while (/[.,;:!?)]$/.test(url)) {
          if (url.endsWith(')') && (url.match(/\)/g) || []).length <= (url.match(/\(/g) || []).length) break;
          tail = url.slice(-1) + tail; url = url.slice(0, -1);
        }
        label = url;
      }
      html += '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + emph(esc(label)) + '</a>' + esc(tail);
      i = re.lastIndex;
    }
    return html + emph(esc(seg.slice(i)));
  }
  function inline(t) {
    const codes = [];
    t = t.replace(/${BT}([^${BT}]+)${BT}/g, (_, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    return plainSeg(t).replace(/\u0000(\d+)\u0000/g, (_, n) => '<code class="i" title="Tap to copy">' + esc(codes[+n]) + '</code>');
  }

  /* ---------- Blocks ---------- */
  const FENCE_TOKEN = '${BT}'.repeat(3);
  const FENCE_RE = new RegExp('^' + FENCE_TOKEN + '(\\S*)');
  const ITEM = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/;
  const indentOf = (l) => l.match(/^\s*/)[0].replace(/\t/g, '  ').length;
  const isRule = (t) => /^(?:---+|===+|\*\*\*+)$/.test(t);

  function parseList(lines, i) {
    const first = lines[i].match(ITEM);
    const mk = (tok) => ({ ordered: /\d/.test(tok), items: [] });
    const root = mk(first[2]);
    const stack = [{ indent: indentOf(lines[i]), list: root }];
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
        if (j < lines.length && (ITEM.test(lines[j]) || indentOf(lines[j]) > 0)) { i = j; continue; }
        break;
      }
      const m = line.match(ITEM), ind = indentOf(line);
      if (m) {
        while (stack.length > 1 && ind < stack[stack.length - 1].indent) stack.pop();
        let top = stack[stack.length - 1];
        if (ind > top.indent) {
          const parent = top.list.items[top.list.items.length - 1];
          if (parent) { const nl = mk(m[2]); parent.children.push(nl); top = { indent: ind, list: nl }; stack.push(top); }
        }
        top.list.items.push({ text: m[3].trim(), children: [] });
        i++;
      } else if (ind > 0) {
        const items = stack[stack.length - 1].list.items;
        if (items.length) items[items.length - 1].text += ' ' + line.trim();
        i++;
      } else break;
    }
    return { list: root, next: i };
  }

  function parseBlocks(text) {
    const lines = text.split('\n'), blocks = []; let i = 0;
    while (i < lines.length) {
      const t = lines[i].trim();
      if (!t) { i++; continue; }
      const f = t.match(FENCE_RE);
      if (f) {
        const code = []; i++;
        while (i < lines.length && !lines[i].trim().startsWith(FENCE_TOKEN)) code.push(lines[i++]);
        i++; blocks.push({ k: 'code', code: code.join('\n') }); continue;
      }
      if (isRule(t)) { blocks.push({ k: 'hr' }); i++; continue; }
      const h = t.match(/^(#{1,4})\s+(.+)$/);
      if (h) { blocks.push({ k: 'h', level: Math.min(h[1].length + 1, 4), text: h[2] }); i++; continue; }
      if (t.startsWith('>')) {
        const q = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) q.push(lines[i++].trim().replace(/^>\s?/, ''));
        blocks.push({ k: 'quote', text: q.join('\n') }); continue;
      }
      if (ITEM.test(lines[i])) { const r = parseList(lines, i); blocks.push({ k: 'list', list: r.list }); i = r.next; continue; }
      const p = [];
      while (i < lines.length && lines[i].trim() && !ITEM.test(lines[i]) && !/^#{1,4}\s+/.test(lines[i].trim())
             && !lines[i].trim().startsWith(FENCE_TOKEN) && !lines[i].trim().startsWith('>') && !isRule(lines[i].trim())) p.push(lines[i++].trim());
      const joined = p.join(' ');
      blocks.push(/^\*\*[^*]+\*\*:?$/.test(joined) ? { k: 'label', text: joined } : { k: 'p', text: joined });
    }
    return blocks;
  }

  const listHtml = (l) => {
    const tag = l.ordered ? 'ol' : 'ul';
    return '<' + tag + ' class="l">' + l.items.map((it) =>
      '<li><div class="b">' + inline(it.text) + it.children.map(listHtml).join('') + '</div></li>').join('') + '</' + tag + '>';
  };

  function render(blocks) {
    return blocks.map((b) => {
      switch (b.k) {
        case 'p': return '<p>' + inline(b.text) + '</p>';
        case 'label': return '<div class="label">' + inline(b.text.replace(/^\*\*|\*\*:?$/g, '').replace(/:$/, '')) + '</div>';
        case 'h': return '<h' + b.level + '>' + inline(b.text) + '</h' + b.level + '>';
        case 'hr': return '<hr />';
        case 'quote': return '<blockquote>' + inline(b.text).replace(/\n/g, '<br />') + '</blockquote>';
        case 'code': return '<div class="cb"><button type="button" data-c="' + encodeURIComponent(b.code) + '">Copy</button><pre><code>' + esc(b.code) + '</code></pre></div>';
        case 'list': return listHtml(b.list);
      }
      return '';
    }).join('');
  }

  /* ---------- Flow ---------- */
  function parse(directValue, isDirect) {
    const v = typeof directValue === 'string' ? directValue : raw.value;
    if (!v.trim()) return;
    const r = extract(v, Boolean(isDirect));
    if (!r.text) { err.textContent = 'No “--- Summary ---” section or <attempt_completion> block found in what you pasted.'; return; }
    err.textContent = '';
    out.innerHTML = render(parseBlocks(r.text));
    document.body.classList.add('parsed');
    window.scrollTo(0, 0);
  }

  function renderPayload(payload) {
    if (!payload || typeof payload.raw !== 'string') return;
    raw.value = payload.raw;
    parse(payload.raw, payload.isDirectCompletion !== false);
  }

  raw.addEventListener('paste', () => setTimeout(() => parse(), 30));
  raw.addEventListener('input', () => { err.textContent = ''; });
  raw.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') parse(); });

  out.addEventListener('click', (e) => {
    const c = e.target.closest('code.i'); if (c) return copy(c.textContent, 'Copied');
    const b = e.target.closest('.cb button'); if (b) copy(decodeURIComponent(b.dataset.c), 'Copied');
  });

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (msg && msg.type === 'updateSummary' && msg.payload) {
      renderPayload(msg.payload);
    }
  });

  if (window.__AMA_SUMMARY_PAYLOAD__) {
    renderPayload(window.__AMA_SUMMARY_PAYLOAD__);
  }
})();
</script>
</body>
</html>
`;
export const SAMPLE_SUMMARY_TEXT = `--- Summary ---
Task completed cleanly and verified across all updated modules.

**What changed**
1. Added the automatic **Summary Viewer** panel so every ${BT}attempt_completion${BT} opens in a clean, distraction-free reading layout.
   - Click any inline ${BT}code${BT} snippet or code block button to copy immediately.
   - Adapts automatically to light and dark mode.
2. Added a toggle and **Edit Template Code** workflow in **Settings -> General**.
   - Edit ${BT}summary-viewer.html${BT} directly in VS Code and save to live-reload your custom CSS, typography, or layout.

${FENCE}css
/* Tip: Customize colors or fonts right inside summary-viewer.html */
:root {
  --bg: #fcfcfc;
  --ink: #161616;
}
${FENCE}

> Tip: Use **Edit Template Code** in **Settings -> General** to customize this page at any time.`;
//# sourceMappingURL=defaultTemplate.js.map