import { PILLARS } from './config';
import * as sc from './scoring';
import { state, load, upsert, toggleCheckin, retry, onChange, newId, isDemo, getKey, setKey, clearKey, type Item } from './store';
import { scene } from './pictures';

type PView = { k: 'home' } | { k: 'pillar'; id: string } | { k: 'backlog' } | { k: 'overall' };
let pv: PView = { k: 'home' };
let tab: 'habit' | 'initiative' = 'habit';
let menu: string | null = null;
let form: Record<string, string> = {};
let phase: 'loading' | 'key' | 'error' | 'ready' = 'loading';
let sheetFn: (() => void) | null = null; // re-opens the current form sheet after a change

const app = document.getElementById('app')!, panelEl = document.getElementById('panel')!, sheet = document.getElementById('sheet')!, toast = document.getElementById('toast')!;
const T = sc.today();
const IC: Record<string, string> = {
  check: '<path d="M20 6 9 17l-5-5"/>', plus: '<path d="M5 12h14"/><path d="M12 5v14"/>', x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
};
const svg = (k: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const st = (s: sc.Score) => (s == null ? 'n' : s >= 0.8 ? 'g' : s >= 0.5 ? 'a' : 'r');
const pname = (id: string) => PILLARS.find(p => p.id === id)?.name ?? id;
const fmtD = (s: string) => { try { return new Intl.DateTimeFormat('ar-u-nu-latn-ca-gregory', { day: 'numeric', month: 'long', year: 'numeric' }).format(sc.parseDate(s)); } catch { return s; } };
const fmtM = (y: number, m: number) => { try { return new Intl.DateTimeFormat('ar-u-nu-latn-ca-gregory', { month: 'long', year: 'numeric' }).format(new Date(y, m, 1)); } catch { return `${m + 1}/${y}`; } };
const WD = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س']; // Sunday..Saturday
const freqL = (f: string) => { const q = sc.parseFreq(f); return q.kind === 'daily' ? 'يومي' : q.n === 1 ? 'مرة أسبوعيًا' : q.n === 2 ? 'مرتان أسبوعيًا' : `${q.n} مرات أسبوعيًا`; };
const num = (s: sc.Score) => (s == null ? '—' : `<bdi dir="ltr">${Math.round(s * 100)}%</bdi>`);
const n0 = (n: number) => `<bdi dir="ltr">${n}</bdi>`;

/* ---------- scores ---------- */
const active = (p?: string) => state.items.filter(i => i.status === 'active' && (!p || i.pillar === p));
const ideas = () => state.items.filter(i => i.status === 'backlog');
const checks = (id: string) => state.checkins.filter(c => c.item_id === id).map(c => c.date);
const habitR = (it: Item) => sc.habitStrength(it.start, sc.parseFreq(it.frequency), checks(it.id), T);
const initR = (it: Item) => it.kind === 'milestones' ? sc.milestoneProgress(it.start, it.milestones, T) : sc.numericProgress(it.start, it.end, it.current, it.target, T);
const initActual = (it: Item) => it.kind === 'milestones' ? (it.milestones.length ? it.milestones.filter(m => m.done).length / it.milestones.length : 0) : (it.target > 0 ? Math.min(1, it.current / it.target) : 0);
const itemScore = (it: Item): sc.Score => (it.type === 'habit' ? habitR(it)?.score : initR(it)?.score) ?? null;
function pillar(p: string) {
  const a = active(p), h = a.filter(i => i.type === 'habit').map(itemScore), n = a.filter(i => i.type === 'initiative').map(itemScore);
  return { h: sc.average(h), i: sc.average(n), all: sc.pillarScore(h, n) };
}
const overall = () => sc.overallScore(PILLARS.map(p => pillar(p.id).all));

/* ---------- home ---------- */
function home() {
  const o = overall(), n = ideas().length;
  return `<div class="page">
  <header class="top"><b class="logo">خطتي 2027</b><span class="sm dt">${esc(fmtD(T))}</span><button class="tl" data-a="backlog">قائمة الانتظار ${n0(n)}</button></header>
  <section class="t1"><div class="scene">${scene()}</div></section>
  <section class="t2"><button class="ovr" data-a="overall" aria-label="النسبة العامة، اضغط للتفاصيل"><span class="ovn" ${o == null ? '' : `data-count="${Math.round(o * 100)}"`}>${num(o)}</span></button></section>
  <section class="t3"><div class="cells">${PILLARS.map((p, i) => { const x = pillar(p.id); return `<button class="cell" data-a="open" data-p="${p.id}" style="--i:${i}" aria-label="${p.name}"><span class="tt"><span class="ps">${num(x.all)}</span><span class="stw ${st(x.all)}"><i></i></span></span><span class="cw">${p.short}</span></button>`; }).join('')}</div></section>
  </div>`;
}

/* ---------- panels ---------- */
const phead = (label: string, title: string) => `<div class="phd"><div><p class="lab">${label}</p><h2 class="pname">${title}</h2></div><button class="x" data-a="pclose" aria-label="إغلاق">${svg('x')}</button></div>`;
const statRow = (label: string, val: string) => `<div class="sr"><span class="lab">${label}</span><span class="sn">${val}</span></div>`;
function itemMenu(it: Item) {
  return `<div class="mw"><button class="mb" data-a="menu" data-id="${it.id}" aria-label="خيارات" aria-expanded="${menu === it.id}">${svg('more')}</button>${menu === it.id ? `<div class="mn">${it.status === 'active' ? `<button data-a="status" data-s="done" data-id="${it.id}">تم الإنجاز</button>` : ''}<button class="danger" data-a="status" data-s="cancelled" data-id="${it.id}">إلغاء</button></div>` : ''}</div>`;
}
function strip(it: Item) {
  const set = new Set(checks(it.id));
  let h = '';
  for (let k = 6; k >= 0; k--) {
    const d = sc.addDays(T, -k), dt = sc.parseDate(d), before = d < it.start, on = set.has(d);
    h += `<button class="day${on ? ' on' : ''}${k === 0 ? ' today' : ''}" data-a="day" data-id="${it.id}" data-d="${d}" ${before ? 'disabled' : ''} aria-pressed="${on}" aria-label="${esc(fmtD(d))}"><span>${WD[dt.getDay()]}</span><b>${n0(dt.getDate())}</b></button>`;
  }
  return `<div class="strip">${h}</div>`;
}
function initSummary(it: Item) {
  return it.kind === 'milestones'
    ? `${n0(it.milestones.filter(m => m.done).length)} من ${n0(it.milestones.length)} مراحل`
    : `${n0(it.current)} من ${n0(it.target)} ${esc(it.unit)}`;
}
function pview(pid: string) {
  const x = pillar(pid), list = active(pid).filter(i => i.type === tab);
  const rows = list.map((it, i) => {
    if (it.type === 'habit') {
      const r = habitR(it);
      return `<div class="hrow" style="--i:${i}"><div class="hh"><button class="ib tap" data-a="hist" data-id="${it.id}"><b>${esc(it.name)}</b><small>${freqL(it.frequency)} · الحد الأدنى: ${esc(it.minimum)} · السجل ←</small></button><span class="ps" title="قوة العادة">${num(r?.score ?? null)}</span>${itemMenu(it)}</div>${strip(it)}</div>`;
    }
    const r = initR(it), act = initActual(it);
    return `<div class="hrow" style="--i:${i}"><div class="hh"><button class="ib tap" data-a="init" data-id="${it.id}"><b>${esc(it.name)}</b><small>${initSummary(it)} · حتى ${esc(fmtD(it.end))}</small><span class="line"><i style="width:${act * 100}%"></i>${r ? `<em style="right:${r.expected * 100}%"></em>` : ''}</span><small>المنجز ${num(act)} · المتوقع حتى اليوم ${r ? num(r.expected) : '—'} · تحديث ←</small></button><span class="ps">${r ? num(r.score) : '—'}</span>${itemMenu(it)}</div></div>`;
  }).join('');
  return `${phead('الركن', pname(pid))}
  <div class="trio">${statRow('الركن', num(x.all))}${statRow('العادات', num(x.h))}${statRow('المبادرات', num(x.i))}</div>
  <div class="tabs" role="tablist"><button role="tab" aria-selected="${tab === 'habit'}" data-a="tab" data-t="habit">العادات</button><button role="tab" aria-selected="${tab === 'initiative'}" data-a="tab" data-t="initiative">المبادرات</button></div>
  <div class="rows">${rows || `<p class="empty">لا ${tab === 'habit' ? 'عادات' : 'مبادرات'} نشطة في هذا الركن.</p>`}</div>
  <div class="pfoot"><button class="b1" data-a="add">${svg('plus')}إضافة ${tab === 'habit' ? 'عادة' : 'مبادرة'}</button></div>`;
}
function overallView() {
  return `${phead('كيف تُحسب', 'النسبة العامة')}
  <div class="trio one">${statRow('النسبة العامة', num(overall()))}</div>
  <p class="sm" style="margin-bottom:16px">متوسط الأركان التي فيها بنود نشطة. الركن = متوسط العادات والمبادرات بالتساوي، وإن خلا أحدهما احتُسب الآخر وحده. العادة تُقاس بقوتها، والمبادرة بإنجازها مقارنةً بالمخطط حتى اليوم.</p>
  <div class="rows">${PILLARS.map(p => { const x = pillar(p.id); return `<button class="irow" data-a="open" data-p="${p.id}"><span class="ib"><b>${p.name}</b><small>العادات ${num(x.h)} · المبادرات ${num(x.i)}</small></span><span class="ps">${num(x.all)}</span></button>`; }).join('')}</div>`;
}
const demoNote = isDemo ? '<p class="demo">وضع تجريبي: البيانات للعرض ولا تُحفظ.</p>' : '';
function backlog() {
  const list = ideas().sort((a, b) => b.created_at.localeCompare(a.created_at));
  return `${phead('كل فكرة تنتظر وقتها', 'قائمة الانتظار')}${demoNote}
  <form id="idea" class="idea" novalidate><input name="name" placeholder="فكرة جديدة…" aria-label="فكرة جديدة" value="${esc(form.idea ?? '')}"><select name="pillar" aria-label="الركن">${PILLARS.map(p => `<option value="${p.id}" ${form.ideaP === p.id ? 'selected' : ''}>${p.name}</option>`).join('')}</select><button class="b1" type="submit">${svg('plus')}أضف</button></form>
  <div class="rows">${list.map(it => `<div class="irow"><div class="ib"><b>${esc(it.name)}</b><small>${esc(pname(it.pillar))}</small></div><button class="tl" data-a="start" data-id="${it.id}">ابدأ ←</button>${itemMenu(it)}</div>`).join('') || '<p class="empty">لا أفكار بعد. اكتب أول فكرة في الحقل أعلاه.</p>'}</div>`;
}
function keyScreen(err = '') {
  return `<main class="page solo"><div><h1 class="h2">المفتاح السري</h1><p class="sm">أدخل المفتاح الذي وضعته في Code.gs. يُحفظ في هذا الجهاز فقط.</p><form id="keyf" class="f" novalidate><input name="k" type="password" autocomplete="off" aria-label="المفتاح السري">${err ? `<span class="err">${err}</span>` : ''}<button class="b1" type="submit" style="margin-top:12px">دخول</button></form></div></main>`;
}

/* ---------- render ---------- */
let lastKey = '', homeAnimated = false;
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function countUp() {
  document.querySelectorAll<HTMLElement>('[data-count]').forEach(el => {
    const target = +el.dataset.count!; let t0 = 0;
    const step = (ts: number) => { if (!t0) t0 = ts; const p = Math.min((ts - t0) / 1400, 1); el.innerHTML = `<bdi dir="ltr">${Math.floor((1 - Math.pow(1 - p, 3)) * target)}%</bdi>`; if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
function render() {
  if (phase === 'loading') { app.innerHTML = '<p class="page solo">جارٍ التحميل…</p>'; return; }
  if (phase === 'key') { app.innerHTML = keyScreen(form.keyErr); return; }
  if (phase === 'error') { app.innerHTML = `<main class="page solo"><div><h1 class="h2">تعذّر تحميل البيانات</h1><p class="sm">تأكد من الاتصال ومن رابط Apps Script.</p><button class="b1" data-a="reload">إعادة المحاولة</button></div></main>`; return; }
  app.innerHTML = home();
  if (!homeAnimated && !reduce()) { homeAnimated = true; app.classList.add('anim'); setTimeout(() => app.classList.remove('anim'), 1300); countUp(); }
  const key = pv.k === 'home' ? '' : pv.k + (pv.k === 'pillar' ? pv.id + tab : '');
  if (!key) { panelEl.innerHTML = ''; document.body.classList.remove('lock'); }
  else {
    const fresh = key !== lastKey, prevScroll = panelEl.querySelector('.pn')?.scrollTop ?? 0;
    const body = pv.k === 'pillar' ? pview(pv.id) : pv.k === 'backlog' ? backlog() : overallView();
    panelEl.innerHTML = `<div class="pov${fresh && !lastKey ? ' in' : ''}" data-a="povclose"><div class="pn${fresh && !reduce() ? ' anim' : ''}" role="dialog" aria-modal="true">${body}</div></div>`;
    if (!fresh) panelEl.querySelector('.pn')!.scrollTop = prevScroll;
    document.body.classList.add('lock');
  }
  lastKey = key;
  toast.innerHTML = state.failed ? `<div class="toast" role="alert"><span>تعذّر الحفظ</span><button data-a="retry">إعادة المحاولة</button></div>` : '';
}

/* ---------- form sheets ---------- */
const close = () => { sheet.innerHTML = ''; sheetFn = null; };
function open(html: string, focus = true) {
  const keep = sheet.querySelector('.sh')?.scrollTop ?? 0, had = !!sheet.innerHTML;
  sheet.innerHTML = `<div class="ov${had ? '' : ' in'}" data-a="ovclose"><div class="sh" role="dialog" aria-modal="true">${html}</div></div>`;
  if (had) sheet.querySelector('.sh')!.scrollTop = keep;
  else if (focus) (sheet.querySelector('input:not([type=hidden]),select') as HTMLElement | null)?.focus({ preventScroll: true });
}
const head = (t: string) => `<div class="shh"><h2>${t}</h2><button class="x" data-a="close" aria-label="إغلاق">${svg('x')}</button></div>`;

/** Habit history: strength, streaks and a full calendar since the start date. Tap any day to change it. */
function histSheet(it: Item) {
  sheetFn = () => histSheet(it);
  const f = sc.parseFreq(it.frequency), set = new Set(checks(it.id)), r = sc.habitStrength(it.start, f, [...set], T), s = sc.streaks(it.start, f, [...set], T);
  const unit = s.unit === 'day' ? 'يوم' : 'أسبوع';
  const sd = sc.parseDate(it.start), td = sc.parseDate(T);
  let months = '';
  for (let y = td.getFullYear(), m = td.getMonth(); y > sd.getFullYear() || (y === sd.getFullYear() && m >= sd.getMonth()); m === 0 ? (y--, m = 11) : m--) {
    const firstDow = (new Date(y, m, 1).getDay() + 1) % 7, len = new Date(y, m + 1, 0).getDate();
    let cells = '<span></span>'.repeat(firstDow), count = 0;
    for (let d = 1; d <= len; d++) {
      const ds = sc.toDateStr(new Date(y, m, d)), on = set.has(ds), out = ds < it.start || ds > T;
      if (on) count++;
      cells += `<button class="cd${on ? ' on' : ''}${ds === T ? ' today' : ''}" data-a="day" data-id="${it.id}" data-d="${ds}" ${out ? 'disabled' : ''} aria-pressed="${on}" aria-label="${esc(fmtD(ds))}">${n0(d)}</button>`;
    }
    months += `<section class="month"><div class="mh"><b>${esc(fmtM(y, m))}</b><span class="sm">${n0(count)} مرة</span></div><div class="cal">${['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'].map(w => `<span class="wd">${w}</span>`).join('')}${cells}</div></section>`;
  }
  open(`${head(esc(it.name))}<p class="sm" style="margin:-8px 0 14px">${freqL(it.frequency)} · الحد الأدنى: ${esc(it.minimum)} · منذ ${esc(fmtD(it.start))}</p>
  <div class="trio">${statRow('قوة العادة', num(r?.score ?? null))}${statRow('السلسلة الحالية', `${n0(s.current)} <small>${unit}</small>`)}${statRow('أطول سلسلة', `${n0(s.best)} <small>${unit}</small>`)}</div>
  <p class="sm" style="margin-bottom:8px">اضغط على أي يوم لتسجيله أو إلغائه.</p>${months}`, false);
}

/** Initiative detail: update the number, or tick milestones and add new ones. */
function initSheet(it: Item, err = '') {
  sheetFn = () => initSheet(state.items.find(i => i.id === it.id) ?? it);
  const r = initR(it), act = initActual(it);
  const body = it.kind === 'milestones'
    ? `<div class="rows">${it.milestones.map((m, i) => `<div class="msr"><button class="chk${m.done ? ' on' : ''}" data-a="ms" data-id="${it.id}" data-i="${i}" aria-pressed="${m.done}" aria-label="${esc(m.title)}">${svg('check')}</button><span class="ib"><b>${esc(m.title)}</b><small>${m.due ? esc(fmtD(m.due)) : 'بلا تاريخ'}${!m.done && m.due && m.due < T ? ' · متأخرة' : ''}</small></span></div>`).join('')}</div>
       <form id="msf" class="msadd" novalidate><input name="t" placeholder="مرحلة جديدة" aria-label="مرحلة جديدة"><input name="d" type="date" aria-label="تاريخ المرحلة" value="${esc(it.end)}"><button class="b2" type="submit">${svg('plus')}أضف</button></form>${err ? `<p class="err">${err}</p>` : ''}`
    : `<form id="numf" novalidate><div class="f"><label for="u-v">المنجز حتى الآن (${esc(it.unit)})</label><div class="stepper"><button type="button" class="b2" data-a="nstep" data-v="-1">−</button><input id="u-v" name="v" type="number" min="0" max="${it.target}" inputmode="decimal" value="${it.current}"><button type="button" class="b2" data-a="nstep" data-v="1">+</button></div></div><div class="acts"><button class="b1" type="submit">حفظ</button><button class="b2" type="button" data-a="close">إغلاق</button></div></form>`;
  open(`${head(esc(it.name))}<p class="sm" style="margin:-8px 0 14px">الإنجاز: ${esc(it.done_definition)} · من ${esc(fmtD(it.start))} إلى ${esc(fmtD(it.end))}</p>
  <div class="trio">${statRow('المنجز', num(act))}${statRow('المتوقع حتى اليوم', r ? num(r.expected) : '—')}${statRow('الأداء', r ? num(r.score) : '—')}</div>
  <p class="sm" style="margin-bottom:12px">${it.kind === 'milestones' ? 'المتوقع = المراحل التي حلّ موعدها.' : `المستهدف ${n0(it.target)} ${esc(it.unit)}، والمتوقع يسير مع الأيام بين البداية والنهاية.`}</p>${body}`, false);
}

/** Add an item, or start an idea from the backlog (then only the missing fields are asked). */
function itemSheet(errs: Record<string, string> = {}) {
  sheetFn = null;
  const t = form.type, fromIdea = !!form.id, kind = form.kind || 'number', msN = +(form.msN || 1);
  const F = (k: string, l: string, inp: string) => `<div class="f"><label for="f-${k}">${l}</label>${inp}${errs[k] ? `<span class="err">${errs[k]}</span>` : ''}</div>`;
  const I = (k: string, type = 'text', extra = '') => `<input id="f-${k}" name="${k}" type="${type}" value="${esc(form[k] ?? '')}" ${extra}>`;
  let ms = '';
  for (let i = 0; i < msN; i++) ms += `<div class="msin"><input name="ms_t_${i}" placeholder="المرحلة ${i + 1}" aria-label="اسم المرحلة ${i + 1}" value="${esc(form[`ms_t_${i}`] ?? '')}"><input name="ms_d_${i}" type="date" aria-label="تاريخ المرحلة ${i + 1}" value="${esc(form[`ms_d_${i}`] ?? '')}"></div>`;
  open(`${head(fromIdea ? 'بدء الفكرة' : 'إضافة')}${fromIdea ? `<p class="meta" style="margin-bottom:12px"><b>${esc(form.name)}</b> <span class="sm">· ${esc(pname(form.pillar))}</span></p>` : ''}
  <div class="seg"><button data-a="type" data-t="habit" aria-pressed="${t === 'habit'}">عادة</button><button data-a="type" data-t="initiative" aria-pressed="${t === 'initiative'}">مبادرة</button></div>
  <form id="itf" novalidate>${fromIdea ? '' : F('name', 'الاسم', I('name')) + F('pillar', 'الركن', `<select id="f-pillar" name="pillar">${PILLARS.map(p => `<option value="${p.id}" ${form.pillar === p.id ? 'selected' : ''}>${p.name}</option>`).join('')}</select>`)}
  ${t === 'habit'
    ? `<div class="two">${F('fk', 'التكرار', `<select id="f-fk" name="fk"><option value="d" ${form.fk !== 'w' ? 'selected' : ''}>يومي</option><option value="w" ${form.fk === 'w' ? 'selected' : ''}>أسبوعي</option></select>`)}${F('fn', 'مرات في الأسبوع', I('fn', 'number', 'min="1" max="7" inputmode="numeric"' + (form.fk !== 'w' ? ' disabled' : '')))}</div>${F('minimum', 'الحد الأدنى', I('minimum', 'text', 'placeholder="مثل: 10 دقائق"'))}${F('start', 'تاريخ البدء', I('start', 'date'))}`
    : `<div class="two">${F('start', 'تاريخ البدء', I('start', 'date'))}${F('end', 'تاريخ الانتهاء', I('end', 'date'))}</div>${F('done_definition', 'تعريف الإنجاز', I('done_definition', 'text', 'placeholder="متى أعدّها منجزة؟"'))}
       <p class="lab" style="margin-bottom:6px">كيف يُقاس الإنجاز؟</p><div class="seg small"><button data-a="kind" data-k="number" aria-pressed="${kind === 'number'}">رقم مستهدف</button><button data-a="kind" data-k="milestones" aria-pressed="${kind === 'milestones'}">مراحل بتواريخ</button></div>
       ${kind === 'number'
         ? `<div class="two">${F('target', 'المستهدف', I('target', 'number', 'min="1" inputmode="decimal" placeholder="200"'))}${F('unit', 'الوحدة', I('unit', 'text', 'placeholder="بيت، كتاب، ريال…"'))}</div>`
         : `<div class="f"><label>المراحل</label>${ms}${errs.ms ? `<span class="err">${errs.ms}</span>` : ''}<button type="button" class="tl" data-a="addms" style="align-self:flex-start">+ مرحلة أخرى</button></div>`}`}
  <div class="acts"><button class="b1" type="submit">${fromIdea ? 'ابدأ' : 'حفظ'}</button><button class="b2" type="button" data-a="close">إلغاء</button></div></form>`);
}
function readForm(id: string) { const f = document.getElementById(id) as HTMLFormElement | null; if (f) for (const el of Array.from(f.elements) as HTMLInputElement[]) if (el.name) form[el.name] = el.value; }
function submitItem() {
  readForm('itf');
  const t = form.type as 'habit' | 'initiative', kind = (form.kind || 'number') as 'number' | 'milestones', e: Record<string, string> = {};
  const req = (t === 'habit' ? ['minimum', 'start'] : ['start', 'end', 'done_definition'].concat(kind === 'number' ? ['target', 'unit'] : [])).concat(form.id ? [] : ['name']);
  for (const k of req) if (!String(form[k] ?? '').trim()) e[k] = 'هذا الحقل مطلوب';
  if (t === 'habit' && form.fk === 'w' && !(+form.fn >= 1 && +form.fn <= 7)) e.fn = 'من 1 إلى 7';
  if (t === 'initiative' && form.start && form.end && form.end <= form.start) e.end = 'يجب أن يكون بعد تاريخ البدء';
  if (t === 'initiative' && kind === 'number' && form.target && !(+form.target > 0)) e.target = 'رقم أكبر من صفر';
  const milestones: sc.Milestone[] = [];
  if (t === 'initiative' && kind === 'milestones') {
    for (let i = 0; i < +(form.msN || 1); i++) { const title = (form[`ms_t_${i}`] ?? '').trim(); if (title) milestones.push({ title, due: form[`ms_d_${i}`] ?? '', done: false }); }
    if (!milestones.length) e.ms = 'أضف مرحلة واحدة على الأقل';
    else if (milestones.some(m => !m.due)) e.ms = 'لكل مرحلة تاريخ';
  }
  if (Object.keys(e).length) return itemSheet(e);
  const prev = form.id ? state.items.find(i => i.id === form.id) : undefined;
  milestones.sort((a, b) => a.due.localeCompare(b.due));
  const item: Item = {
    id: prev?.id ?? newId(), type: t, name: (prev?.name ?? form.name).trim(), pillar: prev?.pillar ?? form.pillar, status: 'active',
    frequency: t === 'habit' ? (form.fk === 'w' ? `${+form.fn}w` : 'daily') : '', minimum: t === 'habit' ? form.minimum.trim() : '',
    start: form.start, end: t === 'initiative' ? form.end : '', done_definition: t === 'initiative' ? form.done_definition.trim() : '',
    kind: t === 'initiative' ? kind : '', target: t === 'initiative' && kind === 'number' ? +form.target : 0, unit: t === 'initiative' && kind === 'number' ? form.unit.trim() : '',
    current: 0, milestones, created_at: prev?.created_at ?? T,
  };
  upsert(item); close(); pv = { k: 'pillar', id: item.pillar }; tab = t; render();
}

/* ---------- events ---------- */
document.addEventListener('click', ev => {
  const b = (ev.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
  if (!b) { if (menu) { menu = null; render(); } return; }
  const a = b.dataset.a!, id = b.dataset.id, it = id ? state.items.find(i => i.id === id) : undefined;
  if (a === 'ovclose' && ev.target !== b) return;
  if (a !== 'menu') menu = null;
  switch (a) {
    case 'open': close(); pv = { k: 'pillar', id: b.dataset.p! }; tab = 'habit'; render(); break;
    case 'pclose': pv = { k: 'home' }; render(); break;
    case 'povclose': if (ev.target === b) { pv = { k: 'home' }; } render(); break;
    case 'overall': pv = { k: 'overall' }; render(); break;
    case 'backlog': pv = { k: 'backlog' }; form = {}; render(); break;
    case 'tab': tab = b.dataset.t as typeof tab; render(); break;
    case 'menu': menu = menu === id ? null : id!; render(); break;
    case 'status': if (it) upsert({ ...it, status: b.dataset.s as Item['status'] }); render(); break;
    case 'day': if (it && b.dataset.d) { toggleCheckin(it.id, b.dataset.d); render(); sheetFn?.(); } break;
    case 'hist': if (it) histSheet(it); break;
    case 'init': if (it) initSheet(it); break;
    case 'ms': if (it) { const ms = it.milestones.map((m, i) => (i === +b.dataset.i! ? { ...m, done: !m.done } : m)); upsert({ ...it, milestones: ms }); render(); sheetFn?.(); } break;
    case 'nstep': { const inp = document.getElementById('u-v') as HTMLInputElement; inp.value = String(Math.max(0, (+inp.value || 0) + +b.dataset.v!)); break; }
    case 'add': form = { type: tab, pillar: pv.k === 'pillar' ? pv.id : 'ibada', start: T, end: '', fk: 'd', fn: '3', kind: 'number', msN: '1' }; itemSheet(); break;
    case 'start': if (it) { form = { id: it.id, name: it.name, pillar: it.pillar, type: 'habit', start: T, end: '', fk: 'd', fn: '3', kind: 'number', msN: '1' }; itemSheet(); } break;
    case 'type': readForm('itf'); form.type = b.dataset.t!; itemSheet(); break;
    case 'kind': readForm('itf'); form.kind = b.dataset.k!; itemSheet(); break;
    case 'addms': readForm('itf'); form.msN = String(+(form.msN || 1) + 1); itemSheet(); break;
    case 'retry': retry(); break;
    case 'reload': start(); break;
    case 'close': case 'ovclose': close(); break;
    default: render();
  }
});
document.addEventListener('submit', ev => {
  const f = ev.target as HTMLFormElement; ev.preventDefault();
  const val = (n: string) => (f.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '';
  if (f.id === 'itf') submitItem();
  if (f.id === 'numf') {
    const cur = state.items.find(i => i.id === currentInit);
    if (cur) { const v = +val('v'); upsert({ ...cur, current: Math.max(0, isNaN(v) ? 0 : v) }); close(); render(); }
  }
  if (f.id === 'msf') {
    const cur = state.items.find(i => i.id === currentInit); if (!cur) return;
    const title = val('t').trim(), due = val('d');
    if (!title || !due) return initSheet(cur, 'اكتب اسم المرحلة وتاريخها');
    const ms = [...cur.milestones, { title, due, done: false }].sort((a, b) => a.due.localeCompare(b.due));
    upsert({ ...cur, milestones: ms }); render(); initSheet(state.items.find(i => i.id === cur.id)!);
  }
  if (f.id === 'idea') {
    const name = val('name').trim(), p = val('pillar');
    form.ideaP = p; form.idea = '';
    if (!name) return;
    upsert({ id: newId(), type: '', name, pillar: p, status: 'backlog', frequency: '', minimum: '', start: '', end: '', done_definition: '', kind: '', target: 0, unit: '', current: 0, milestones: [], created_at: new Date().toISOString() });
    render(); (document.querySelector('#idea input') as HTMLInputElement | null)?.focus();
  }
  if (f.id === 'keyf') { const k = val('k').trim(); if (!k) return; setKey(k); start(); }
});
let currentInit = '';
document.addEventListener('click', ev => { const b = (ev.target as HTMLElement).closest('[data-a="init"]') as HTMLElement | null; if (b) currentInit = b.dataset.id!; }, true);
document.addEventListener('input', ev => {
  const t = ev.target as HTMLInputElement;
  if (t.id === 'f-fk') { const n = document.getElementById('f-fn') as HTMLInputElement | null; if (n) n.disabled = t.value !== 'w'; }
});
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { if (sheet.innerHTML) close(); else if (menu) { menu = null; render(); } else if (pv.k !== 'home') { pv = { k: 'home' }; render(); } } });
onChange(() => { render(); });
if (isDemo) document.body.classList.add('demo-mode');

async function start() {
  if (!isDemo && !getKey()) { phase = 'key'; render(); return; }
  phase = 'loading'; render();
  try { await load(); phase = 'ready'; }
  catch (e) {
    if (String((e as Error)?.message) === 'unauthorized') { clearKey(); form.keyErr = 'المفتاح غير صحيح'; phase = 'key'; }
    else phase = 'error';
  }
  render();
}
start();
