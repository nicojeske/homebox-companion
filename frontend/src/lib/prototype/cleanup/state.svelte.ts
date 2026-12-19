/**
 * PROTOTYPE (throwaway, branch prototype/cleanup only): wayfinder ticket
 * "What does the Cleanup page look like?".
 *
 * Plan: three variants of a new Cleanup page on /prototype-cleanup (?variant=A|B|C,
 * ?device=touch|mouse), inside the decided shell (phone tabs, desktop sidebar). Behaviour is fixed by
 * "Which data-quality problems should the app surface, and where?", "How do we keep auto asset IDs
 * off unused pre-printed tags?" and "How do bulk actions work?"; only the shape differs:
 *   A  Kinds first: a list of problem kinds. A kind opens its list, item kinds grouped by room with
 *      select mode. Desktop: kinds | list | detail in three panes.
 *   B  Rooms first: room cards with per-kind counts. A room is walked as one card per item with all
 *      of its problems stacked and fixed in place. Desk problems are a separate section.
 *   C  One at a time: a queue of single problems with big fix buttons, Skip and Dismiss, narrowed by
 *      room and kind chips. Desktop: the queue on the left, the big card on the right.
 * Compare, Shared asset ID, tag/location merges, the sticking list and the photo fix are shared
 * sub-flows. Stub data only; nothing talks to Homebox. Simulate fakes scans during a room walk.
 */
import { browser } from '$app/environment';

export type Variant = 'A' | 'B' | 'C' | 'AC';
export const VARIANTS: { key: Variant; name: string }[] = [
	{ key: 'A', name: 'Kinds first' },
	{ key: 'B', name: 'Rooms first' },
	{ key: 'C', name: 'One at a time' },
	{ key: 'AC', name: 'A + one at a time' },
];

export type Kind = 'noPhoto' | 'notTagged' | 'catchAll' | 'vague' | 'duplicate' | 'sharedId' | 'tags' | 'locations';
export const WALK_KINDS: Kind[] = ['notTagged', 'noPhoto', 'catchAll'];
export const DESK_KINDS: Kind[] = ['duplicate', 'sharedId', 'vague', 'tags', 'locations'];
export const KIND: Record<Kind, { label: string; one: string; blurb: string; dismiss: string }> = {
	noPhoto: { label: 'No photo', one: 'No photo', blurb: 'Add a photo; the AI then suggests a better name and fields.', dismiss: 'No photo on purpose' },
	notTagged: { label: 'Not tagged', one: 'Not tagged', blurb: 'Print a tag (or scan a spare one) and stick it on.', dismiss: "Won't tag this" },
	catchAll: { label: 'In a catch-all', one: 'In a catch-all location', blurb: 'Give it a real home.', dismiss: 'Fine where it is' },
	vague: { label: 'Vague names', one: 'Vague name', blurb: 'Rename, or fix it from a photo.', dismiss: 'Name is fine' },
	duplicate: { label: 'Likely duplicates', one: 'Likely duplicate', blurb: 'Compare and keep one, or say they are different.', dismiss: 'Not duplicates' },
	sharedId: { label: 'Shared asset ID', one: 'Shared asset ID', blurb: 'Two items hold one number. Pick the one that carries the tag.', dismiss: 'Leave it' },
	tags: { label: 'Messy tags', one: 'Messy tags', blurb: 'Merge near-duplicates, delete unused tags.', dismiss: 'Leave it' },
	locations: { label: 'Messy locations', one: 'Messy locations', blurb: 'Merge near-duplicates, delete empty locations.', dismiss: 'Leave it' },
};

export type Loc = { id: string; name: string; parent: string | null; catchAll?: boolean };
export type Item = {
	id: string;
	name: string;
	aid: number; // asset ID as a number: 1281 = 001-281; 0 = none; >= 999000 = automatic zone
	loc: string;
	photos: number;
	hue: number;
	state: 'home' | 'lent' | 'gone';
	lentTo?: string;
	tags: string[];
	barcode?: string;
	serial?: string;
	manufacturer?: string;
	model?: string;
	description?: string;
};

export const fmtAid = (n: number) => {
	const s = String(n).padStart(6, '0');
	return `${s.slice(0, 3)}-${s.slice(3)}`;
};
export const isTagged = (n: number) => n >= 1 && n < 999000;

const seedLocs = (): Loc[] => [
	{ id: 'kit', name: 'Kitchen', parent: null },
	{ id: 'kit-d', name: 'Drawer by the stove', parent: 'kit' },
	{ id: 'kit-junk', name: 'Junk drawer', parent: 'kit', catchAll: true },
	{ id: 'kit-p', name: 'Pantry', parent: 'kit' },
	{ id: 'gar', name: 'Garage', parent: null },
	{ id: 'gar-s2', name: 'Shelf 2', parent: 'gar' },
	{ id: 'gar-s2b', name: 'Box B', parent: 'gar-s2' },
	{ id: 'gar-s3', name: 'Shelf 3', parent: 'gar' },
	{ id: 'gar-un', name: 'Unsorted', parent: 'gar', catchAll: true },
	{ id: 'off', name: 'Office', parent: null },
	{ id: 'off-d', name: 'Desk drawer', parent: 'off' },
	{ id: 'off-c', name: 'Cable box', parent: 'off' },
	{ id: 'off-c2', name: 'Cables box', parent: 'off' },
	{ id: 'bas', name: 'Basement', parent: null },
	{ id: 'bas-r1', name: 'Rack 1', parent: 'bas' },
	{ id: 'bas-r1x', name: 'Rack1', parent: 'bas' },
	{ id: 'bas-b4', name: 'Bin 4', parent: 'bas-r1' },
	{ id: 'bas-old', name: 'Old box', parent: 'bas' },
	{ id: 'att', name: 'Attic', parent: null },
	{ id: 'att-x', name: 'Christmas boxes', parent: 'att' },
];

const I = (id: string, name: string, aid: number, loc: string, photos: number, extra: Partial<Item> = {}): Item => ({
	id,
	name,
	aid,
	loc,
	photos,
	hue: (id.charCodeAt(1) * 47 + id.length * 31) % 360,
	state: 'home',
	tags: [],
	...extra,
});

const seedItems = (): Item[] => [
	// Kitchen
	I('k1', 'Hand blender', 1101, 'kit-d', 1, { tags: ['Kitchen'], manufacturer: 'Braun' }),
	I('k2', 'Box', 999301, 'kit-p', 0, { tags: ['Kitchen'] }),
	I('k3', 'Meat thermometer', 999302, 'kit-d', 1, { tags: ['Kitchen'] }),
	I('k4', 'Batteries AA', 999303, 'kit-junk', 0, { tags: ['Electronics'] }),
	I('k5', 'Spare keys', 1105, 'kit-junk', 1),
	I('k6', 'Cable', 999304, 'kit-junk', 0, { tags: ['Electronic'] }),
	I('k7', 'Pasta machine', 1107, 'kit-p', 0, { tags: ['Kitchen'], manufacturer: 'Marcato' }),
	I('k8', 'Kitchen scale', 164, 'kit-p', 1, { tags: ['Kitchen'] }),
	// Garage
	I('g1', 'Cordless drill', 1281, 'gar-s2', 2, { tags: ['Tools'], barcode: '0088381640187', manufacturer: 'Makita', model: 'DF333D' }),
	I('g2', 'Drill', 1290, 'gar-un', 0, { tags: ['Tool'], barcode: '0088381640187' }),
	I('g3', 'Glue gun', 999305, 'gar-s2b', 1, { tags: ['Tools'] }),
	I('g4', 'Bike pump', 999306, 'gar-un', 0),
	I('g5', 'Extension cord 10 m', 999307, 'gar-un', 1, { tags: ['Electronics'] }),
	I('g6', 'Item 3', 999308, 'gar-s2', 0),
	I('g7', 'Socket set', 164, 'gar-s2', 1, { tags: ['Tools'], manufacturer: 'Wera' }),
	I('g8', 'Old router', 77, 'gar-s2', 1, { state: 'gone', tags: ['Electronics'] }),
	// Office
	I('o1', 'USB-C cable, 2 m', 90, 'off-c', 1, { tags: ['Electronics'], barcode: '4006381333931' }),
	I('o2', 'USB-C Kabel 2m', 999309, 'off-c2', 0, { tags: ['electronics'], barcode: '4006381333931' }),
	I('o3', 'Label printer', 922, 'off-d', 1, { tags: ['Electronics'], serial: 'M110-88213' }),
	I('o4', 'Stapler', 922, 'off-d', 0),
	I('o5', 'Headphones', 999310, 'off-d', 1, { state: 'lent', lentTo: 'Jonas', tags: ['Electronics'] }),
	I('o6', 'Kabel', 999311, 'off-c', 0, { tags: ['Electronics'] }),
	// Basement
	I('b1', 'Camping stove', 140, 'bas-b4', 1, { tags: ['Camping'] }),
	I('b2', 'Tent, 3 person', 141, 'bas-b4', 0, { tags: ['Camping'] }),
	I('b3', 'Sleeping bag', 999312, 'bas-r1x', 1, { tags: ['Camping'] }),
	I('b4', 'Paint roller', 999313, 'bas-r1', 0, { tags: ['Tools'] }),
	// Attic
	I('a1', 'Fairy lights', 999314, 'att-x', 0, { tags: ['Christmas'] }),
	I('a2', 'Christmas tree stand', 999315, 'att-x', 1, { tags: ['Xmas'] }),
	I('a3', 'Stuff', 999316, 'att', 0),
];

const seedTags = (): string[] => ['Kitchen', 'Electronics', 'Electronic', 'electronics', 'Tools', 'Tool', 'Camping', 'Christmas', 'Xmas', 'Xmas 2019', 'Temp', 'Garden'];

// near-duplicate tag groups (what the spelling check would find) and location groups
const TAG_GROUPS = [['Electronics', 'Electronic', 'electronics'], ['Tools', 'Tool'], ['Christmas', 'Xmas']];
const LOC_GROUPS = [['bas-r1', 'bas-r1x'], ['off-c', 'off-c2']];
const PAIRS: { a: string; b: string; why: string }[] = [
	{ a: 'g1', b: 'g2', why: 'Same product barcode' },
	{ a: 'o1', b: 'o2', why: 'Same product barcode, similar names' },
	{ a: 'b1', b: 'b2', why: 'Similar names?' }, // a weak one, to show "Not duplicates"
];
const VAGUE_WORDS = ['box', 'karton', 'cable', 'kabel', 'stuff', 'zeug', 'thing', 'drill', 'item', 'bag'];

/** One fixable thing on the Cleanup page. Item kinds have one per item; desk kinds may group. */
export type Problem = {
	key: string; // also the dismissal key
	kind: Kind;
	room: string; // top-level location id ('' for desk groups that span rooms)
	itemIds: string[];
	title: string;
	sub: string;
	tagNames?: string[];
	locIds?: string[];
	why?: string;
};

export type Target = { kind: 'problem'; key: string } | { kind: 'item'; id: string };

let toastSeq = 0;
export type Toast = { id: number; msg: string; tone: 'ok' | 'warn' | 'info'; undo?: () => void; open?: () => void };

type Snap = { items: Item[]; locs: Loc[]; tags: string[]; dismissed: string[]; nextTag: number };

class ProtoCleanup {
	variant = $state<Variant>('A');
	device = $state<'touch' | 'mouse'>('touch');
	wide = $state(false);

	items = $state<Item[]>(seedItems());
	locs = $state<Loc[]>(seedLocs());
	tags = $state<string[]>(seedTags());
	dismissed = $state<string[]>([]);
	showDismissed = $state(false);
	nextTag = $state(1312);
	toasts = $state<Toast[]>([]);
	flash = $state<'ok' | 'warn' | null>(null);

	// navigation, shared by the variants: what list is open, what the detail shows
	kindOpen = $state<Kind | null>(null); // A: the open kind
	roomOpen = $state<string | null>(null); // B: the open room; A/C: room filter
	deskOpen = $state(false); // B: the desk section on phones
	focus = $state<Target | null>(null); // detail pane / pushed screen
	walking = $state<string | null>(null); // room id while a room walk holds the scans (touch)
	queueKinds = $state<Kind[]>([]); // C: kind filter, empty = all
	queuePos = $state(0); // C: index into the queue
	skipped = $state<string[]>([]); // C: skipped this session
	oneByOne = $state(false); // AC: A's lists, with C's one-at-a-time card started from any of them

	// select mode (bulk), one screen's worth
	selecting = $state(false);
	selected = $state<string[]>([]);

	// sheets / flows
	sheet = $state<
		| null
		| { kind: 'move'; ids: string[] }
		| { kind: 'print'; ids: string[] }
		| { kind: 'sticking'; rows: { id: string; aid: number; reprint: boolean }[] }
		| { kind: 'merge'; what: 'tags' | 'locs'; picked: string[]; step: 'pick' | 'name' | 'run' | 'done'; survivor: string; name: string; progress: number; total: number }
		| { kind: 'photo'; id: string; step: 'shoot' | 'diff' }
		| { kind: 'bulkDismiss'; kind2: Kind; ids: string[] }
		| { kind: 'spare'; id: string }
	>(null);

	undoSnap: Snap | null = null;

	get touch() {
		return this.device === 'touch';
	}
	/** on phones: does the focus push the detail screen? (B highlights item cards in place, C drives focus from its queue) */
	get pushed() {
		if (this.wide || !this.focus) return false;
		if (this.variant === 'C' || this.oneByOne) return false;
		if (this.variant === 'B') return this.focus.kind === 'problem' && !WALK_KINDS.includes(this.problem(this.focus.key)?.kind ?? 'noPhoto') && this.problem(this.focus.key)?.kind !== 'vague';
		return true;
	}

	init() {
		if (!browser) return;
		const mq = window.matchMedia('(min-width: 1024px)');
		this.wide = mq.matches;
		mq.addEventListener('change', (e) => (this.wide = e.matches));
	}

	// ---------- lookups ----------
	loc(id: string) {
		return this.locs.find((l) => l.id === id);
	}
	item(id: string) {
		return this.items.find((i) => i.id === id);
	}
	path(locId: string): string {
		const parts: string[] = [];
		let l = this.loc(locId);
		while (l) {
			parts.unshift(l.name);
			l = l.parent ? this.loc(l.parent) : undefined;
		}
		return parts.join(' › ');
	}
	roomOf(locId: string): string {
		let l = this.loc(locId);
		while (l?.parent) l = this.loc(l.parent);
		return l?.id ?? '';
	}
	inCatchAll(locId: string): boolean {
		let l = this.loc(locId);
		while (l) {
			if (l.catchAll) return true;
			l = l.parent ? this.loc(l.parent) : undefined;
		}
		return false;
	}
	get rooms() {
		return this.locs.filter((l) => !l.parent);
	}
	tagCount(t: string) {
		return this.items.filter((i) => i.tags.includes(t)).length;
	}

	// ---------- problems, recomputed from the snapshot ----------
	get allProblems(): Problem[] {
		const out: Problem[] = [];
		const live = this.items.filter((i) => i.state !== 'gone'); // gone items are never flagged
		for (const it of live) {
			const room = this.roomOf(it.loc);
			const base = { room, itemIds: [it.id], title: it.name, sub: this.path(it.loc) };
			if (!isTagged(it.aid)) out.push({ ...base, key: `notTagged:${it.id}`, kind: 'notTagged' });
			if (it.photos === 0) out.push({ ...base, key: `noPhoto:${it.id}`, kind: 'noPhoto' });
			if (this.inCatchAll(it.loc)) out.push({ ...base, key: `catchAll:${it.id}`, kind: 'catchAll' });
			const w = it.name.trim().toLowerCase();
			const shared = live.filter((x) => x.name.trim().toLowerCase() === w).length > 1;
			if (!w.includes(' ') || VAGUE_WORDS.includes(w) || /^item \d+$/.test(w) || shared)
				out.push({ ...base, key: `vague:${it.id}`, kind: 'vague', why: /^item \d+$/.test(w) ? 'Looks like a placeholder' : VAGUE_WORDS.includes(w) ? 'Generic word' : shared ? 'Several items share this name' : 'One-word name' });
		}
		for (const p of PAIRS) {
			const a = this.item(p.a);
			const b = this.item(p.b);
			if (!a || !b || a.state === 'gone' || b.state === 'gone') continue;
			out.push({ key: `duplicate:${p.a}+${p.b}`, kind: 'duplicate', room: '', itemIds: [p.a, p.b], title: `${a.name} · ${b.name}`, sub: p.why, why: p.why });
		}
		const byAid = new Map<number, Item[]>();
		for (const it of this.items) if (isTagged(it.aid)) byAid.set(it.aid, [...(byAid.get(it.aid) ?? []), it]);
		for (const [aid, its] of byAid)
			if (its.length > 1) out.push({ key: `sharedId:${aid}`, kind: 'sharedId', room: '', itemIds: its.map((i) => i.id), title: fmtAid(aid), sub: its.map((i) => i.name).join(' · ') });
		for (const g of TAG_GROUPS) {
			const present = g.filter((t) => this.tags.includes(t));
			if (present.length > 1) out.push({ key: `tags:near:${g[0]}`, kind: 'tags', room: '', itemIds: [], tagNames: present, title: present.join(' · '), sub: `Near-duplicates · ${present.map((t) => this.tagCount(t)).join(' + ')} items` });
		}
		for (const t of this.tags) if (this.tagCount(t) === 0) out.push({ key: `tags:unused:${t}`, kind: 'tags', room: '', itemIds: [], tagNames: [t], title: t, sub: 'Unused tag · on no items' });
		for (const g of LOC_GROUPS) {
			const present = g.filter((id) => this.loc(id));
			if (present.length > 1) out.push({ key: `locations:near:${g[0]}`, kind: 'locations', room: this.roomOf(g[0]), itemIds: [], locIds: present, title: present.map((id) => this.path(id)).join(' · '), sub: 'Near-duplicate names' });
		}
		for (const l of this.locs)
			if (l.parent && !this.items.some((i) => i.loc === l.id) && !this.locs.some((c) => c.parent === l.id))
				out.push({ key: `locations:empty:${l.id}`, kind: 'locations', room: this.roomOf(l.id), itemIds: [], locIds: [l.id], title: this.path(l.id), sub: 'Empty · no items, no sub-locations' });
		return out;
	}
	get problems(): Problem[] {
		return this.allProblems.filter((p) => this.showDismissed || !this.dismissed.includes(p.key));
	}
	isDismissed(p: Problem) {
		return this.dismissed.includes(p.key);
	}
	byKind(k: Kind, room?: string | null) {
		return this.problems.filter((p) => p.kind === k && (!room || p.room === room));
	}
	count(k: Kind, room?: string | null) {
		return this.byKind(k, room).filter((p) => !this.isDismissed(p)).length;
	}
	get total() {
		return this.problems.filter((p) => !this.isDismissed(p)).length;
	}
	roomCount(room: string) {
		return WALK_KINDS.reduce((n, k) => n + this.count(k, room), 0);
	}
	itemProblems(id: string) {
		return this.problems.filter((p) => p.itemIds.includes(id) && (WALK_KINDS.includes(p.kind) || p.kind === 'vague' || p.kind === 'duplicate' || p.kind === 'sharedId'));
	}
	/** items in a room with at least one item problem, for the walk (B) */
	walkItems(room: string) {
		const ids = new Set(this.problems.filter((p) => p.room === room && (WALK_KINDS.includes(p.kind) || p.kind === 'vague')).flatMap((p) => p.itemIds));
		return this.items.filter((i) => ids.has(i.id));
	}
	problem(key: string) {
		return this.allProblems.find((p) => p.key === key);
	}
	/** C: the queue: walk kinds room by room, then desk kinds */
	get queue(): Problem[] {
		const order: Kind[] = [...WALK_KINDS, ...DESK_KINDS];
		return this.problems
			.filter((p) => !this.isDismissed(p))
			.filter((p) => !this.queueKinds.length || this.queueKinds.includes(p.kind))
			.filter((p) => !this.roomOpen || p.room === this.roomOpen)
			.sort((a, b) => {
				const da = DESK_KINDS.includes(a.kind) ? 1 : 0;
				const db = DESK_KINDS.includes(b.kind) ? 1 : 0;
				if (da !== db) return da - db;
				if (!da && a.room !== b.room) return this.rooms.findIndex((r) => r.id === a.room) - this.rooms.findIndex((r) => r.id === b.room);
				return order.indexOf(a.kind) - order.indexOf(b.kind);
			});
	}

	// ---------- undo (one in-memory step, like bulk actions) ----------
	snap() {
		this.undoSnap = $state.snapshot({ items: this.items, locs: this.locs, tags: this.tags, dismissed: this.dismissed, nextTag: this.nextTag }) as Snap;
		const s = this.undoSnap;
		return () => {
			this.items = s.items;
			this.locs = s.locs;
			this.tags = s.tags;
			this.dismissed = s.dismissed;
			this.nextTag = s.nextTag;
			this.toast('Undone', 'info');
		};
	}
	toast(msg: string, tone: Toast['tone'] = 'ok', extra: Partial<Toast> = {}) {
		const t = { id: ++toastSeq, msg, tone, ...extra };
		this.toasts = [...this.toasts, t];
		setTimeout(() => (this.toasts = this.toasts.filter((x) => x.id !== t.id)), extra.undo || extra.open ? 6000 : 2800);
	}
	buzz(kind: 'ok' | 'warn') {
		this.flash = kind;
		setTimeout(() => (this.flash = null), 350);
	}

	// ---------- fixes (shared by Cleanup and the item page) ----------
	dismiss(keys: string[], label?: string) {
		const undo = this.snap();
		this.dismissed = [...this.dismissed, ...keys.filter((k) => !this.dismissed.includes(k))];
		this.toast(label ?? (keys.length > 1 ? `${keys.length} dismissed` : 'Dismissed'), 'ok', { undo });
		this.clearSel();
	}
	undismiss(key: string) {
		this.dismissed = this.dismissed.filter((k) => k !== key);
	}
	rename(id: string, name: string) {
		const it = this.item(id);
		if (!it || !name.trim()) return;
		const undo = this.snap();
		const old = it.name;
		it.name = name.trim();
		this.toast(`Renamed "${old}" → "${it.name}"`, 'ok', { undo });
	}
	move(ids: string[], locId: string) {
		const undo = this.snap();
		let ended = 0;
		for (const id of ids) {
			const it = this.item(id);
			if (!it) continue;
			if (it.state === 'lent') ended++;
			it.loc = locId;
			it.state = 'home';
			it.lentTo = undefined;
		}
		this.toast(`${ids.length === 1 ? this.item(ids[0])?.name : ids.length + ' items'} → ${this.path(locId)}${ended ? ` · ${ended} loan ended` : ''}`, 'ok', { undo });
		this.sheet = null;
		this.clearSel();
	}
	/** print new tags for untagged items in list order, reprint the tagged ones; opens the sticking list */
	print(ids: string[]) {
		const rows: { id: string; aid: number; reprint: boolean }[] = [];
		for (const id of ids) {
			const it = this.item(id);
			if (!it) continue;
			if (isTagged(it.aid)) rows.push({ id, aid: it.aid, reprint: true });
			else {
				it.aid = this.nextTag++;
				rows.push({ id, aid: it.aid, reprint: false });
			}
		}
		const spare = rows.length % 2 === 1 ? this.nextTag++ : null;
		this.toast(`Printed ${rows.length} tag${rows.length === 1 ? '' : 's'}${spare ? ` + spare ${fmtAid(spare)}` : ''} · rows of two`);
		this.sheet = { kind: 'sticking', rows };
		this.clearSel();
	}
	tagWithSpare(id: string, aid: number) {
		const it = this.item(id);
		if (!it) return;
		const holder = this.items.find((x) => x.aid === aid && x.id !== id);
		if (holder) {
			this.buzz('warn');
			this.toast(`${fmtAid(aid)} is on ${holder.name}: open it or move the tag`, 'warn', { open: () => (this.focus = { kind: 'item', id: holder.id }) });
			return;
		}
		const undo = this.snap();
		it.aid = aid;
		this.buzz('ok');
		this.toast(`${it.name} tagged ${fmtAid(aid)}`, 'ok', { undo });
		this.sheet = null;
	}
	addPhoto(id: string) {
		const it = this.item(id);
		if (!it) return;
		it.photos++;
		this.sheet = { kind: 'photo', id, step: 'diff' };
	}
	applyAi(id: string, field: 'name' | 'manufacturer' | 'model' | 'description', value: string) {
		const it = this.item(id);
		if (!it) return;
		it[field] = value;
	}
	keepDuplicate(key: string, keepId: string, aidFrom: string) {
		const p = this.problem(key);
		if (!p) return;
		const keep = this.item(keepId)!;
		const otherId = p.itemIds.find((x) => x !== keepId)!;
		const other = this.item(otherId)!;
		const copied: string[] = [];
		for (const f of ['barcode', 'serial', 'manufacturer', 'model', 'description'] as const)
			if (!keep[f] && other[f]) {
				keep[f] = other[f];
				copied.push(f);
			}
		if (other.photos) {
			keep.photos += other.photos;
			copied.push(`${other.photos} photo${other.photos > 1 ? 's' : ''}`);
		}
		for (const t of other.tags) if (!keep.tags.includes(t)) keep.tags.push(t);
		keep.aid = aidFrom === otherId ? other.aid : keep.aid;
		this.items = this.items.filter((x) => x.id !== otherId);
		this.toast(`Kept ${keep.name}${copied.length ? ` · copied ${copied.join(', ')}` : ''} · deleted the other`, 'ok');
		if (this.focus?.kind === 'problem' && this.focus.key === key) this.focus = { kind: 'item', id: keepId };
	}
	carrier(aid: number, carrierId: string) {
		const undo = this.snap();
		const losers = this.items.filter((i) => i.aid === aid && i.id !== carrierId);
		for (const l of losers) l.aid = 0; // drops to the automatic zone at Homebox's next sweep
		this.buzz('ok');
		this.toast(`${fmtAid(aid)} stays on ${this.item(carrierId)?.name}. ${losers.map((l) => l.name).join(', ')} now not tagged`, 'ok', { undo });
	}
	deleteTag(t: string) {
		const undo = this.snap();
		this.tags = this.tags.filter((x) => x !== t);
		this.toast(`Deleted tag "${t}"`, 'ok', { undo });
	}
	deleteLoc(id: string) {
		const undo = this.snap();
		const p = this.path(id);
		this.locs = this.locs.filter((l) => l.id !== id);
		this.toast(`Deleted ${p}`, 'ok', { undo });
	}
	renameLoc(id: string, name: string) {
		const l = this.loc(id);
		if (l && name.trim()) l.name = name.trim();
	}
	startMerge(what: 'tags' | 'locs', picked: string[]) {
		const counts = (x: string) => (what === 'tags' ? this.tagCount(x) : this.items.filter((i) => i.loc === x).length);
		const survivor = [...picked].sort((a, b) => counts(b) - counts(a))[0];
		this.sheet = { kind: 'merge', what, picked, step: picked.length >= 2 ? 'name' : 'pick', survivor, name: what === 'tags' ? survivor : (this.loc(survivor)?.name ?? ''), progress: 0, total: 0 };
	}
	runMerge() {
		const s = this.sheet;
		if (s?.kind !== 'merge') return;
		const losers = s.picked.filter((x) => x !== s.survivor);
		const affected = s.what === 'tags' ? this.items.filter((i) => i.tags.some((t) => losers.includes(t))) : this.items.filter((i) => losers.includes(i.loc));
		s.step = 'run';
		s.total = affected.length;
		s.progress = 0;
		let n = 0;
		const tick = () => {
			if (this.sheet !== s) return;
			if (n < affected.length) {
				const it = affected[n++];
				if (s.what === 'tags') it.tags = [...new Set(it.tags.map((t) => (losers.includes(t) ? s.name : t === s.survivor ? s.name : t)))];
				else it.loc = s.survivor;
				s.progress = n;
				setTimeout(tick, 180);
				return;
			}
			// losers deleted only after every item moved
			if (s.what === 'tags') {
				this.tags = this.tags.filter((t) => !losers.includes(t)).map((t) => (t === s.survivor ? s.name : t));
				for (const it of this.items) it.tags = it.tags.map((t) => (t === s.survivor ? s.name : t));
			} else {
				for (const l of this.locs) if (l.parent && losers.includes(l.parent)) l.parent = s.survivor; // re-parent sub-locations
				this.locs = this.locs.filter((l) => !losers.includes(l.id));
				this.renameLoc(s.survivor, s.name);
			}
			s.step = 'done';
		};
		setTimeout(tick, 250);
	}

	// ---------- selection ----------
	toggleSel(id: string) {
		this.selected = this.selected.includes(id) ? this.selected.filter((x) => x !== id) : [...this.selected, id];
	}
	clearSel() {
		this.selected = [];
		this.selecting = false;
	}

	// ---------- room walk: a task mode on touch ----------
	startWalk(room: string) {
		this.walking = room;
		this.roomOpen = room;
		this.toast(`Walking ${this.loc(room)?.name}: scans go to this walk`, 'info');
	}
	stopWalk() {
		this.walking = null;
	}
	/** a scan while walking: item → its card; spare tag → tag the focused untagged item; location → move the focused catch-all item */
	scan(code: { kind: 'item'; id: string } | { kind: 'spare'; aid: number } | { kind: 'location'; id: string } | { kind: 'barcode'; raw: string }) {
		if (!this.walking) {
			this.toast('Not walking a room: the global scan rule would open this', 'info');
			return;
		}
		const fid = this.focus?.kind === 'item' ? this.focus.id : this.focus?.kind === 'problem' ? this.problem(this.focus.key)?.itemIds[0] : undefined;
		if (code.kind === 'item') {
			const it = this.item(code.id)!;
			if (this.roomOf(it.loc) !== this.walking) {
				this.buzz('warn');
				this.toast(`${it.name} is in ${this.path(it.loc)}, not this room`, 'warn', { open: () => (this.focus = { kind: 'item', id: it.id }) });
				return;
			}
			const n = this.itemProblems(it.id).filter((p) => !this.isDismissed(p)).length;
			this.buzz(n ? 'ok' : 'warn');
			if (!n) this.toast(`${it.name}: nothing to fix ✓`, 'info');
			this.focus = { kind: 'item', id: it.id };
			if (this.variant === 'C' || this.oneByOne) {
				const i = this.queue.findIndex((p) => p.itemIds.includes(it.id));
				if (i >= 0) this.queuePos = i;
			}
			return;
		}
		if (code.kind === 'spare') {
			const target = fid ? this.item(fid) : undefined;
			if (!target || isTagged(target.aid)) {
				this.buzz('warn');
				this.toast(`Spare tag ${fmtAid(code.aid)}: scan or pick an untagged item first`, 'warn');
				return;
			}
			this.tagWithSpare(target.id, code.aid);
			return;
		}
		if (code.kind === 'location') {
			const target = fid ? this.item(fid) : undefined;
			if (target && this.inCatchAll(target.loc)) {
				this.buzz('ok');
				this.move([target.id], code.id);
				return;
			}
			this.buzz('warn');
			this.toast(`Location ${this.path(code.id)}: pick an item in a catch-all first`, 'warn');
			return;
		}
		this.buzz('warn');
		this.toast(`That's a product barcode (${code.raw}): not used while walking a room`, 'warn', { open: () => (this.walking = null) });
	}

	reset() {
		this.items = seedItems();
		this.locs = seedLocs();
		this.tags = seedTags();
		this.dismissed = [];
		this.nextTag = 1312;
		this.focus = null;
		this.sheet = null;
		this.walking = null;
		this.kindOpen = null;
		this.roomOpen = null;
		this.queuePos = 0;
		this.skipped = [];
		this.oneByOne = false;
		this.clearSel();
	}
	/** AC: start the one-at-a-time card over the current list's scope */
	startOneByOne(kinds: Kind[], room: string | null) {
		this.queueKinds = kinds;
		this.roomOpen = room;
		this.queuePos = 0;
		this.skipped = [];
		this.clearSel();
		this.oneByOne = true;
	}
	stopOneByOne() {
		this.oneByOne = false;
		this.focus = null;
		this.queueKinds = [];
		if (!this.walking) this.roomOpen = null;
	}
}

export const cp = new ProtoCleanup();
