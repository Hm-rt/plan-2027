import { CONFIG } from './config';
import { today, addDays, type Milestone } from './scoring';

export type ItemType = 'habit' | 'initiative' | '';
export type Status = 'backlog' | 'active' | 'done' | 'cancelled';
export type Item = {
  id: string; type: ItemType; name: string; pillar: string; status: Status;
  frequency: string; minimum: string; start: string; end: string;
  done_definition: string;
  kind: 'number' | 'milestones' | ''; target: number; unit: string; current: number; milestones: Milestone[];
  created_at: string;
};
/** Sheet columns, in order. Code.gs uses the same list. */
export const COLUMNS = ['id', 'type', 'name', 'pillar', 'status', 'frequency', 'minimum', 'start', 'end', 'done_definition', 'kind', 'target', 'unit', 'current', 'milestones', 'created_at'] as const;
const parseMs = (v: unknown): Milestone[] => { try { const a = typeof v === 'string' ? JSON.parse(v || '[]') : v; return Array.isArray(a) ? a.map(m => ({ title: String(m.title ?? ''), due: String(m.due ?? ''), done: !!m.done })) : []; } catch { return []; } };
export type Checkin = { item_id: string; date: string };
type Op = { action: 'upsert'; item: Item } | { action: 'checkin_add' | 'checkin_remove'; item_id: string; date: string };

export const isDemo = !CONFIG.SCRIPT_URL;
const KEY_SLOT = 'plan2027.secret';
export function getKey(): string {
  if (CONFIG.SECRET_KEY) return CONFIG.SECRET_KEY;
  try { return localStorage.getItem(KEY_SLOT) || ''; } catch { return ''; }
}
export function setKey(k: string) { try { localStorage.setItem(KEY_SLOT, k); } catch { /* ignore */ } }
export function clearKey() { try { localStorage.removeItem(KEY_SLOT); } catch { /* ignore */ } }

export const state = { items: [] as Item[], checkins: [] as Checkin[], failed: false };
let listener = () => {};
export const onChange = (fn: () => void) => { listener = fn; };
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const norm = (r: Record<string, unknown>): Item => ({
  id: String(r.id ?? ''), type: (r.type as ItemType) || '', name: String(r.name ?? ''), pillar: String(r.pillar ?? ''),
  status: (r.status as Status) || 'backlog', frequency: String(r.frequency ?? ''), minimum: String(r.minimum ?? ''),
  start: String(r.start ?? ''), end: String(r.end ?? ''), done_definition: String(r.done_definition ?? ''),
  kind: r.kind === 'milestones' ? 'milestones' : r.kind === 'number' ? 'number' : '', target: Number(r.target) || 0, unit: String(r.unit ?? ''),
  current: Number(r.current) || 0, milestones: parseMs(r.milestones), created_at: String(r.created_at ?? ''),
});

export async function load() {
  if (isDemo) { Object.assign(state, demoData()); return; }
  const res = await fetch(`${CONFIG.SCRIPT_URL}?key=${encodeURIComponent(getKey())}`);
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || 'load_failed');
  state.items = (j.items || []).map(norm).filter((i: Item) => i.id);
  state.checkins = (j.checkins || []).map((c: Record<string, unknown>) => ({ item_id: String(c.item_id), date: String(c.date) }));
}

// Optimistic writes: the screen changes first, the queue saves in order in the background.
const queue: Op[] = [];
let busy = false;
function enqueue(op: Op) { if (isDemo) return; queue.push(op); pump(); }
async function pump() {
  if (busy || state.failed) return;
  busy = true;
  while (queue.length) {
    try {
      // text/plain body (fetch default for strings) avoids a CORS preflight to Apps Script
      const res = await fetch(CONFIG.SCRIPT_URL, { method: 'POST', body: JSON.stringify({ key: getKey(), ...queue[0] }) });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error);
      queue.shift();
    } catch { state.failed = true; break; }
  }
  busy = false;
  listener();
}
export function retry() { state.failed = false; listener(); pump(); }

export function upsert(item: Item) {
  const i = state.items.findIndex(x => x.id === item.id);
  if (i < 0) state.items.push(item); else state.items[i] = item;
  enqueue({ action: 'upsert', item: { ...item, milestones: JSON.stringify(item.milestones) } as unknown as Item });
}
export function toggleCheckin(item_id: string, date: string) {
  const i = state.checkins.findIndex(c => c.item_id === item_id && c.date === date);
  if (i < 0) { state.checkins.push({ item_id, date }); enqueue({ action: 'checkin_add', item_id, date }); }
  else { state.checkins.splice(i, 1); enqueue({ action: 'checkin_remove', item_id, date }); }
}

// Demo data, used only when no SCRIPT_URL is set. Nothing is saved in this mode.
function demoData() {
  const t = today(), s0 = addDays(t, -45);
  let a = 20270101;
  const rnd = () => { a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296; };
  const base: Omit<Item, 'id' | 'type' | 'name' | 'pillar' | 'status' | 'start'> = { frequency: '', minimum: '', end: '', done_definition: '', kind: '', target: 0, unit: '', current: 0, milestones: [], created_at: t };
  const items: Item[] = [], checkins: Checkin[] = [];
  const id = () => newId() + items.length;
  const habit = (pillar: string, name: string, frequency: string, minimum: string, p: number) => {
    const i = id(); items.push({ ...base, id: i, type: 'habit', name, pillar, status: 'active', frequency, minimum, start: s0 });
    for (let d = 0; d < 45; d++) if (rnd() < p) checkins.push({ item_id: i, date: addDays(s0, d) });
  };
  const num = (pillar: string, name: string, start: string, end: string, done_definition: string, target: number, unit: string, current: number) =>
    items.push({ ...base, id: id(), type: 'initiative', name, pillar, status: 'active', start, end, done_definition, kind: 'number', target, unit, current });
  const steps = (pillar: string, name: string, start: string, end: string, done_definition: string, milestones: Milestone[]) =>
    items.push({ ...base, id: id(), type: 'initiative', name, pillar, status: 'active', start, end, done_definition, kind: 'milestones', milestones });
  const idea = (pillar: string, name: string) => items.push({ ...base, id: id(), type: '', name, pillar, status: 'backlog', start: '' });
  habit('ibada', 'الورد اليومي من القرآن', 'daily', 'صفحة واحدة', 0.92);
  habit('ibada', 'قيام الليل', '2w', 'ركعتان', 0.25);
  num('ilm', 'حفظ مرتقى الوصول', addDays(t, -40), addDays(t, 325), 'تسميع النظم كاملًا على الشيخ', 200, 'بيت', 14);
  habit('ilm', 'مراجعة المحفوظ القديم', '3w', '10 دقائق', 0.4);
  habit('rahm', 'زيارة الوالدين', '1w', 'اتصال', 0.18);
  habit('rahm', 'وقت مخصص للأسرة', 'daily', '30 دقيقة', 0.78);
  steps('rizq', 'إتقان الدور الجديد في العمل', addDays(t, -30), addDays(t, 150), 'أنجز مهامي دون إشراف مباشر', [
    { title: 'فهم الأنظمة والإجراءات', due: addDays(t, -10), done: true },
    { title: 'أول مشروع كامل', due: addDays(t, 40), done: false },
    { title: 'تقييم الأداء الأول', due: addDays(t, 150), done: false },
  ]);
  habit('rizq', 'مراجعة أسبوعية للمصروفات', '1w', '10 دقائق', 0.14);
  habit('sihha', 'المشي', '3w', '15 دقيقة', 0.22);
  habit('sihha', 'النوم قبل 11 مساءً', 'daily', 'قبل 12', 0.55);
  habit('eng', 'تعلم يومي', 'daily', '10 دقائق', 0.45);
  idea('ilm', 'قراءة شرح الورقات');
  idea('sihha', 'الاشتراك في نادٍ رياضي');
  idea('eng', 'اختبار تحديد مستوى');
  idea('rahm', 'رحلة عائلية في الربيع');
  return { items, checkins, failed: false };
}
