import { canRunAsUser, navigateTo } from '@devvit/web/client';
import { DURATIONS, SWATCHES } from '../shared/poll';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const opts = $('opts');
let duration = '1d';

function addOption() {
  const n = opts.children.length;
  const wrap = document.createElement('div');
  wrap.innerHTML = '<div class="field"><button class="dot main" aria-label="Choose colour"></button><input maxlength="40"></div><div class="pal" hidden></div>';
  const dot = wrap.querySelector<HTMLButtonElement>('.dot')!;
  const input = wrap.querySelector('input')!;
  const pal = wrap.querySelector<HTMLElement>('.pal')!;
  const paint = (c: string) => { dot.style.background = c; dot.value = c; pal.hidden = true; };
  paint(SWATCHES[n]!);
  input.placeholder = `Option ${n + 1}${n > 1 ? ' (optional)' : ''}`;
  input.oninput = () => {
    if (input.value && wrap === opts.lastElementChild && opts.children.length < 10) addOption();
  };
  dot.onclick = () => {
    const open = pal.hidden;
    opts.querySelectorAll<HTMLElement>('.pal').forEach((p) => (p.hidden = true));
    pal.hidden = !open;
  };
  for (const c of SWATCHES) {
    const b = document.createElement('button');
    b.className = 'dot';
    b.style.background = c;
    b.onclick = () => paint(c);
    pal.append(b);
  }
  opts.append(wrap);
}

for (const d of Object.keys(DURATIONS)) {
  const b = document.createElement('button');
  b.textContent = d;
  if (d === duration) b.className = 'on';
  b.onclick = () => {
    duration = d;
    for (const x of $('dur').children) x.className = x === b ? 'on' : '';
  };
  $('dur').append(b, ' ');
}
addOption();
addOption();

const go = $<HTMLButtonElement>('go');
go.onclick = async (event) => {
  go.disabled = true;
  try {
    const asUser = await canRunAsUser(event);
    const res = await fetch('/api/polls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: $<HTMLInputElement>('q').value,
        options: [...opts.querySelectorAll('input')].map((i) => i.value),
        colors: [...opts.querySelectorAll<HTMLButtonElement>('.dot.main')].map((b) => b.value),
        duration,
        asUser,
      }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    navigateTo(body.url);
  } catch (e) {
    $('msg').textContent = e instanceof Error ? e.message : 'Could not create the poll';
    go.disabled = false;
  }
};
