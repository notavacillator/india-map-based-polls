import { MAP } from './map';
import { requestExpandedMode } from '@devvit/web/client';
import { leader, STATES, SWATCHES, type PollView } from '../shared/poll';

let COLORS = SWATCHES;
let focus: number | null = null;
let revote = false;
let pinned = '';
let dragged = false;
const SMALL = ['CH', 'DL', 'PY', 'LD', 'DH', 'GA'];
const NS = 'http://www.w3.org/2000/svg';
const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const svg = $<SVGSVGElement>('map');
const home = $<HTMLSelectElement>('state');
const find = $<HTMLSelectElement>('find');

let data: PollView;
let peek = false;
let tab: 'map' | 'grid' = 'map';
let blend = false;
let box = { x: -4, y: -4, w: 362, h: 408 };

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const pct = (n: number, t: number) => (t ? Math.round((n / t) * 100) : 0);
const closed = () => !!data.endsAt && Date.now() > data.endsAt;

function color(v: number[] = []) {
  const total = sum(v);
  if (!total) return '#2a3550';
  if (focus !== null) return leader(v) === focus ? COLORS[focus]! : '#2a3550';
  if (blend) {
    const rgb = [1, 3, 5].map((at) =>
      Math.round(v.reduce((a, n, i) => a + parseInt(COLORS[i]!.slice(at, at + 2), 16) * n, 0) / total)
    );
    return `rgb(${rgb.join(',')})`;
  }
  const top = leader(v);
  return typeof top === 'number' ? COLORS[top]! : '#8a8f9c';
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', click?: () => void) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (click) node.onclick = click;
  return node;
}

function row(i: number, label: string, value: string) {
  const line = el('div');
  const name = el('span', label);
  const dot = el('i');
  dot.style.background = COLORS[i]!;
  name.prepend(dot);
  line.append(name, el('span', value));
  return line;
}

function show(code: string) {
  const v = data.counts[code] ?? [];
  const total = sum(v);
  const card = $('card');
  card.hidden = false;
  card.replaceChildren(
    el('button', '×', () => close()),
    el('b', ` ${STATES.find((s) => s.code === code)!.name}`),
    el('div', `${total} vote${total === 1 ? '' : 's'}`),
    ...data.options
      .map((o, i) => ({ o, i, n: v[i] ?? 0 }))
      .sort((a, b) => b.n - a.n)
      .map((r) => row(r.i, r.o, `${r.n} (${pct(r.n, total)}%)`))
  );
}

function drawMap() {
  const rank = (code: string) => (SMALL.includes(code) ? 1 : 0);
  svg.replaceChildren(
    ...[...STATES].sort((a, b) => rank(a.code) - rank(b.code)).map(({ code }) => {
      const [d, x, y] = MAP[code]!;
      const dot = SMALL.includes(code);
      const node = document.createElementNS(NS, dot ? 'circle' : 'path') as SVGElement;
      for (const [k, val] of Object.entries(dot ? { cx: x, cy: y, r: 6 } : { d })) node.setAttribute(k, String(val));
      node.style.fill = color(data.counts[code]);
      node.dataset.code = code;
      node.addEventListener('click', () => !dragged && pick(code));
      node.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && !pinned && (show(code), mark(code)));
      node.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && !pinned && close());
      return node;
    })
  );
}

function mark(code: string) {
  svg.querySelector('#hl')?.remove();
  const node = svg.querySelector(`[data-code="${code}"]`);
  if (!node) return;
  const copy = node.cloneNode() as SVGElement;
  copy.id = 'hl';
  delete copy.dataset.code;
  svg.append(copy);
}
function pick(code: string) {
  pinned = code;
  show(code);
  mark(code);
}
function close() {
  pinned = '';
  $('card').hidden = true;
  svg.querySelector('#hl')?.remove();
}

function render() {
  COLORS = data.colors ?? SWATCHES;
  const results = !revote && (data.voted !== null || peek || closed());
  if (!home.value) home.value = data.home ?? '';
  $('start').hidden = !data.starter;
  $('msg').textContent = '';
  if (data.starter) {
    $('total').textContent = '';
    $('time').textContent = '';
    $('add').hidden = true;
    $('tabs').replaceChildren();
    $('vote').hidden = $('results').hidden = true;
    return;
  }
  const totals = data.options.map((_, i) => sum(Object.values(data.counts).map((v) => v[i] ?? 0)));
  const all = sum(totals);
  const left = data.endsAt ? Math.max(0, data.endsAt - Date.now()) / 3_600_000 : null;
  $('total').textContent = `${all} vote${all === 1 ? '' : 's'}`;
  $('time').textContent = left === null ? '' : left === 0 ? 'Closed' : left >= 24 ? `${Math.ceil(left / 24)} days` : `${Math.ceil(left)}h`;
  $('vote').hidden = results;
  $('results').hidden = !results;
  $('back').hidden = closed() || (data.voted !== null && !data.canRevote);
  $('back').textContent = data.voted === null ? 'Vote' : 'Change vote';
  $('msg').textContent = data.loggedIn ? '' : 'Log in to Reddit to vote.';
  $('tabs').replaceChildren(
    ...(results ? (['map', 'grid'] as const) : []).map((t) => {
      const b = el('button', t[0]!.toUpperCase() + t.slice(1), () => { tab = t; render(); });
      if (t === tab) b.className = 'on';
      return b;
    })
  );
  if (!results) {
    $('choices').replaceChildren(
      ...data.options.map((o, i) => {
        const label = el('label');
        const radio = el('input');
        radio.type = 'radio';
        radio.name = 'o';
        radio.value = String(i);
        label.append(radio, o);
        return label;
      })
    );
    return;
  }
  $('bar').replaceChildren(
    ...totals.map((n, i) => {
      const part = el('span');
      part.style.cssText = `flex:${n};background:${COLORS[i]}`;
      return part;
    })
  );
  $('modes').replaceChildren(
    ...['Leads', 'Blend'].map((name, i) => {
      const b = el('button', name, () => { blend = i === 1; render(); });
      if (blend === (i === 1)) b.className = 'on';
      return b;
    })
  );
  $('legend').replaceChildren(
    ...data.options.map((o, i) => {
      const b = el('button', '', () => { focus = focus === i ? null : i; render(); });
      if (focus === i) b.className = 'on';
      else if (focus !== null) b.className = 'dim';
      b.append(row(i, `${o} `, `${pct(totals[i]!, all)}%`));
      return b;
    })
  );
  svg.style.display = tab === 'map' ? '' : 'none';
  $('zoom').hidden = tab !== 'map';
  $('pan').hidden = tab !== 'map' || box.w >= 362;
  $('grid').hidden = tab !== 'grid';
  drawMap();
  if (pinned) mark(pinned);
  $('grid').replaceChildren(
    ...STATES.map((s) => {
      const b = el('button', s.code, () => pick(s.code));
      b.dataset.code = s.code;
      b.style.gridArea = `${s.y + 1} / ${s.x + 1}`;
      b.style.background = color(data.counts[s.code]);
      return b;
    })
  );
}

async function request(url: string, init?: RequestInit) {
  try {
    const res = await fetch(url, init);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    data = body;
    revote = false;
    render();
  } catch (e) {
    $('msg').textContent = `${e instanceof Error ? e.message : 'Request failed'}. Try again.`;
  }
}

$('go').onclick = () => {
  const picked = document.querySelector<HTMLInputElement>('input[name=o]:checked');
  if (!picked) return void ($('msg').textContent = 'Pick an option.');
  const option = Number(picked.value);
  if (!home.value) return void ($('msg').textContent = 'Choose your home state first.');
  void request('/api/vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ option, state: home.value }),
  });
};
$('back').onclick = () => { if (data.voted !== null) revote = true; else peek = false; render(); };
$('add').onclick = $('make').onclick = (e) => requestExpandedMode(e, 'create');
$('see').onclick = () => { peek = true; render(); };
document.addEventListener('click', (e) => {
  if (!(e.target as Element).closest('[data-code],#card,#find')) close();
});
document.querySelectorAll<HTMLButtonElement>('[data-p]').forEach((b) => {
  b.onclick = () => {
    const [dx = 0, dy = 0] = b.dataset.p!.split(',').map(Number);
    box = { ...box, x: box.x + (dx * box.w) / 4, y: box.y + (dy * box.h) / 4 };
    view();
  };
});

function view() {
  svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
  svg.style.touchAction = box.w < 362 ? 'none' : 'auto';
}
document.querySelectorAll<HTMLButtonElement>('[data-z]').forEach((b) => {
  b.onclick = () => {
    const z = Number(b.dataset.z);
    const w = z ? Math.min(362, Math.max(60, box.w / z)) : 362;
    const h = (w * 408) / 362;
    box = w === 362 ? { x: -4, y: -4, w, h } : { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
    view();
    $('pan').hidden = w >= 362;
  };
});
let last: { x: number; y: number } | null = null;
svg.onpointerdown = (e) => {
  dragged = false;
  last = { x: e.clientX, y: e.clientY };
};
svg.onpointerup = svg.onpointerleave = () => (last = null);
svg.onpointermove = (e) => {
  if (!last || box.w >= 362) return;
  const dx = e.clientX - last.x;
  const dy = e.clientY - last.y;
  if (Math.abs(dx) + Math.abs(dy) < 4) return;
  dragged = true;
  const scale = Math.max(box.w / svg.clientWidth, box.h / svg.clientHeight);
  box = { ...box, x: box.x - dx * scale, y: box.y - dy * scale };
  last = { x: e.clientX, y: e.clientY };
  view();
};

const sorted = [...STATES].sort((a, b) => a.name.localeCompare(b.name));
for (const [select, first] of [[home, 'Your home state'], [find, 'Search']] as const) {
  select.add(new Option(first, ''));
  sorted.forEach((s) => select.add(new Option(s.name, s.code)));
}
find.onchange = () => find.value && pick(find.value);
void request('/api/poll');
