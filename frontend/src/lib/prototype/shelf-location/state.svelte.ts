/**
 * PROTOTYPE (throwaway, branch prototype/onboarding-location only): wayfinder ticket
 * "What do onboarding and the location page look like?".
 *
 * Plan: three variants of onboarding ("Scan a shelf") and of the location page on /prototype-shelf
 * (?variant=A|B|C, ?screen=onboard|location, ?device=touch|mouse), inside the decided shell.
 * Behaviour is fixed by earlier tickets (one Review list, items included by default, duplicates and
 * nameless items block Submit all, cards open the quick-add form, Print tags in list order, done
 * state with "Scan another shelf"; location page with breadcrumb, sub-locations, items, gone hidden,
 * Rename / Move / Delete-when-empty, select mode). Only the shape differs:
 *   Onboarding
 *     A  Steps: Location → Capture → Review → Done as pushed screens. Review is a card list with an
 *        explicit "scans go to" card that moves on to the next untagged one.
 *     B  One live page: location card, camera strip and the review list on one screen. Each photo
 *        is analysed as soon as it's taken and its items appear under it. Spare tag scans go to the
 *        next untagged item in list order.
 *     C  Triage + tag step: Review splits into "Needs you" / "Ready" / "Left out", then a separate
 *        Tags step (print or scan spares down a sticking list) before Submit all.
 *   Location page
 *     A  Plain list: header with path + actions, sub-location rows, items with Directly here /
 *        Everything inside. Desktop: list | item detail.
 *     B  Grouped: everything inside by default, grouped by sub-location, sticky action bar, inline
 *        Edit for rename/move/delete. Desktop: tree | grouped list | detail.
 *     C  Visual: hero card with stats, sub-location tiles with photo mosaics, items as a photo grid,
 *        management in a settings sheet. Desktop: grid | detail.
 * Stub data only; nothing talks to Homebox. Simulate fakes scans.
 */

export type Variant = 'A' | 'B' | 'C';
export type Screen = 'onboard' | 'location';
export const VARIANTS: { key: Variant; onboard: string; location: string }[] = [
	{ key: 'A', onboard: 'Steps', location: 'Plain list' },
	{ key: 'B', onboard: 'One live page', location: 'Grouped by sub-location' },
	{ key: 'C', onboard: 'Triage + tag step', location: 'Visual tiles' },
];

export type Loc = { id: string; name: string; parent: string | null; catchAll?: boolean };
export type Item = {
	id: string;
	name: string;
	aid: number; // 1281 = 001-281; >= 999000 = automatic (not tagged)
	loc: string;
	hue: number;
	photos: number;
	state: 'home' | 'lent' | 'gone';
	lentTo?: string;
	overdue?: boolean;
	goneWhy?: string;
	barcode?: string;
	tags: string[];
	problems?: number;
};

export type Photo = { id: string; hue: number; analysing: boolean };
export type Draft = {
	id: string;
	photo: string;
	name: string;
	aiName: string;
	loc: string | null; // null = follows the onboarding location
	aid: number; // 0 = none
	hue: number;
	include: boolean;
	leftOut?: 'removed' | 'have it';
	dup?: { itemId: string; why: string };
	dupOk?: boolean; // "It's another one"
	barcode?: string;
	tags: string[];
	description: string;
	qty: number;
};

export const fmtAid = (n: number) => {
	const s = String(n).padStart(6, '0');
	return `${s.slice(0, 3)}-${s.slice(3)}`;
};
export const isTagged = (n: number) => n >= 1 && n < 999000;

const seedLocs = (): Loc[] => [
	{ id: 'gar', name: 'Garage', parent: null },
	{ id: 'gar-s2', name: 'Shelf 2', parent: 'gar' },
	{ id: 'gar-s2a', name: 'Box A · screws', parent: 'gar-s2' },
	{ id: 'gar-s2b', name: 'Box B · electrical', parent: 'gar-s2' },
	{ id: 'gar-s3', name: 'Shelf 3', parent: 'gar' },
	{ id: 'gar-wall', name: 'Pegboard', parent: 'gar' },
	{ id: 'gar-un', name: 'Unsorted', parent: 'gar', catchAll: true },
	{ id: 'gar-empty', name: 'Old cabinet', parent: 'gar' },
	{ id: 'kit', name: 'Kitchen', parent: null },
	{ id: 'kit-d', name: 'Drawer by the stove', parent: 'kit' },
	{ id: 'kit-p', name: 'Pantry', parent: 'kit' },
	{ id: 'off', name: 'Office', parent: null },
	{ id: 'off-d', name: 'Desk drawer', parent: 'off' },
	{ id: 'bas', name: 'Basement', parent: null },
	{ id: 'bas-r', name: 'Rack', parent: 'bas' },
];

let hueSeq = 7;
const h = () => (hueSeq = (hueSeq * 47 + 31) % 360);
const it = (id: string, name: string, aid: number, loc: string, extra: Partial<Item> = {}): Item => ({ id, name, aid, loc, hue: h(), photos: 1, state: 'home', tags: [], ...extra });

const seedItems = (): Item[] => [
	it('i1', 'Bosch cordless drill', 1203, 'gar-s2', { tags: ['Tools', 'Power tools'], barcode: '3165140761611' }),
	it('i2', 'Orbital sander', 1204, 'gar-s2', { tags: ['Power tools'], state: 'lent', lentTo: 'Jonas', overdue: true }),
	it('i3', 'Wood screws assortment', 1210, 'gar-s2a', { tags: ['Hardware'] }),
	it('i4', 'Wall plugs 6 mm', 999112, 'gar-s2a', { photos: 0, problems: 2 }),
	it('i5', 'Extension cord 5 m', 1188, 'gar-s2b', { tags: ['Electrical'] }),
	it('i6', 'Power strip', 1189, 'gar-s2b', { tags: ['Electrical'] }),
	it('i7', 'Cable', 999140, 'gar-s2b', { problems: 2 }),
	it('i8', 'Old jigsaw', 1150, 'gar-s2', { state: 'gone', goneWhy: 'Sold' }),
	it('i9', 'Hedge trimmer', 1222, 'gar-s3', { tags: ['Garden'] }),
	it('i10', 'Leaf blower', 1223, 'gar-s3', { tags: ['Garden'], state: 'lent', lentTo: 'Anna' }),
	it('i11', 'Claw hammer', 1230, 'gar-wall', { tags: ['Tools'] }),
	it('i12', 'Spirit level 60 cm', 1231, 'gar-wall', { tags: ['Tools'], barcode: '4000896012345' }),
	it('i13', 'Pliers set', 1232, 'gar-wall', { tags: ['Tools'] }),
	it('i14', 'Box of stuff', 999150, 'gar-un', { photos: 0, problems: 3 }),
	it('i15', 'Bike pump', 1240, 'gar', { tags: ['Bike'] }),
	it('i16', 'Winter tyres (set)', 1241, 'gar', { tags: ['Car'] }),
	it('i17', 'Broken lawnmower', 1100, 'gar', { state: 'gone', goneWhy: 'Thrown away' }),
	it('i18', 'Kettle', 1301, 'kit', { tags: ['Kitchen'] }),
	it('i19', 'Hand blender', 1302, 'kit-d', { tags: ['Kitchen'] }),
	it('i20', 'Label printer', 1401, 'off-d', { tags: ['Office'] }),
];

/** What the stub AI "finds" on each photo, in order. Empty name = the AI couldn't name it. */
const DETECT: { name: string; barcode?: string; dupOf?: string; why?: string; tags?: string[]; desc?: string }[][] = [
	[
		{ name: 'Cordless drill', dupOf: 'i1', why: 'very similar name', tags: ['Power tools'], desc: '18 V, two batteries' },
		{ name: 'Drill bit set', tags: ['Tools'], desc: 'HSS, 19 pieces' },
	],
	[
		{ name: 'Safety glasses', tags: ['Safety'] },
		{ name: 'Work gloves', tags: ['Safety'] },
		{ name: '', desc: 'Small grey plastic case' },
	],
	[{ name: 'Stud finder', tags: ['Tools'] }],
	[
		{ name: 'Hot glue gun', tags: ['Tools'] },
		{ name: 'Glue sticks', tags: ['Hardware'] },
	],
	[{ name: 'Tape measure 5 m', tags: ['Tools'] }],
];

export type Toast = { id: number; msg: string; tone: 'ok' | 'warn' | 'info'; undo?: () => void; open?: () => void };
let seq = 0;
const nid = (p: string) => `${p}${++seq}`;

export type ObStep = 'location' | 'capture' | 'review' | 'tags' | 'done';
export type LocSheet = null | 'menu' | 'rename' | 'move' | 'delete' | 'settings';

class State {
	variant = $state<Variant>('A');
	screen = $state<Screen>('onboard');
	device = $state<'touch' | 'mouse'>('touch');
	get touch() {
		return this.device === 'touch';
	}
	locs = $state<Loc[]>(seedLocs());
	items = $state<Item[]>(seedItems());
	nextTag = $state(1281);
	lastAddLoc = $state('gar-s2');
	toasts = $state<Toast[]>([]);
	flash = $state<'ok' | 'warn' | null>(null);

	// ---- onboarding ----
	step = $state<ObStep>('location');
	obLoc = $state<string | null>('gar-s2');
	photos = $state<Photo[]>([]);
	drafts = $state<Draft[]>([]);
	current = $state<string | null>(null); // explicit scan target (A, C)
	formOpen = $state<string | null>(null);
	printedOnce = $state(false);
	done = $state<{ n: number; tagged: number; loc: string; names: string[] } | null>(null);
	locPicker = $state(false);

	// ---- location page ----
	locId = $state('gar');
	nested = $state(false); // A: Directly here | Everything inside
	showGone = $state(false);
	selecting = $state(false);
	sel = $state<Set<string>>(new Set());
	detail = $state<string | null>(null);
	sheet = $state<LocSheet>(null);
	editing = $state(false); // B: inline edit mode
	collapsed = $state<Set<string>>(new Set());

	// ---------- helpers ----------
	loc(id: string | null) {
		return this.locs.find((l) => l.id === id);
	}
	item(id: string | null) {
		return this.items.find((i) => i.id === id);
	}
	draft(id: string | null) {
		return this.drafts.find((d) => d.id === id);
	}
	chain(id: string | null): Loc[] {
		const out: Loc[] = [];
		let l = this.loc(id);
		while (l) {
			out.unshift(l);
			l = this.loc(l.parent);
		}
		return out;
	}
	path(id: string | null) {
		return this.chain(id)
			.map((l) => l.name)
			.join(' › ');
	}
	children(id: string | null) {
		return this.locs.filter((l) => l.parent === id);
	}
	descendants(id: string): string[] {
		return this.children(id).flatMap((c) => [c.id, ...this.descendants(c.id)]);
	}
	itemsIn(id: string, nested: boolean, gone = this.showGone) {
		const ids = nested ? [id, ...this.descendants(id)] : [id];
		return this.items.filter((i) => ids.includes(i.loc) && (gone || i.state !== 'gone'));
	}
	goneCount(id: string, nested: boolean) {
		return this.itemsIn(id, nested, true).filter((i) => i.state === 'gone').length;
	}
	isEmpty(id: string) {
		return this.children(id).length === 0 && this.items.filter((i) => i.loc === id).length === 0;
	}
	draftLoc(d: Draft) {
		return d.loc ?? this.obLoc;
	}

	toast(msg: string, tone: Toast['tone'] = 'ok', extra: Partial<Toast> = {}) {
		const t = { id: ++seq, msg, tone, ...extra };
		this.toasts = [...this.toasts, t];
		setTimeout(() => (this.toasts = this.toasts.filter((x) => x.id !== t.id)), extra.undo || extra.open ? 6000 : 2800);
	}
	buzz(kind: 'ok' | 'warn') {
		this.flash = kind;
		setTimeout(() => (this.flash = null), 350);
	}

	// ---------- onboarding ----------
	get included() {
		return this.drafts.filter((d) => d.include);
	}
	get leftOut() {
		return this.drafts.filter((d) => !d.include);
	}
	blocker(d: Draft): string | null {
		if (!d.include) return null;
		if (d.dup && !d.dupOk) return 'Likely duplicate';
		if (!d.name.trim()) return 'No name';
		return null;
	}
	get blocked() {
		return this.included.filter((d) => this.blocker(d));
	}
	get untagged() {
		return this.included.filter((d) => !d.aid);
	}
	get analysing() {
		return this.photos.some((p) => p.analysing);
	}
	get taskActive() {
		return this.screen === 'onboard' && this.touch && this.step !== 'done';
	}

	startOnboarding(locId: string | null = null) {
		this.screen = 'onboard';
		this.photos = [];
		this.drafts = [];
		this.current = null;
		this.formOpen = null;
		this.done = null;
		this.printedOnce = false;
		this.obLoc = locId ?? this.lastAddLoc;
		this.step = this.variant === 'B' || locId ? 'capture' : 'location';
	}
	takePhoto() {
		const p: Photo = { id: nid('p'), hue: h(), analysing: false };
		this.photos = [...this.photos, p];
		if (this.variant === 'B') this.analysePhoto(p.id, 1400);
	}
	removePhoto(id: string) {
		this.photos = this.photos.filter((p) => p.id !== id);
		this.drafts = this.drafts.filter((d) => d.photo !== id);
	}
	private analysePhoto(id: string, ms: number) {
		const p = this.photos.find((x) => x.id === id);
		if (!p) return;
		p.analysing = true;
		const idx = this.photos.findIndex((x) => x.id === id);
		setTimeout(() => {
			const ph = this.photos.find((x) => x.id === id);
			if (!ph) return;
			ph.analysing = false;
			const found = DETECT[idx % DETECT.length];
			const fresh: Draft[] = found.map((f) => ({
				id: nid('d'),
				photo: id,
				name: f.name,
				aiName: f.name,
				loc: null,
				aid: 0,
				hue: (ph.hue + Math.random() * 60) % 360,
				include: true,
				dup: f.dupOf ? { itemId: f.dupOf, why: f.why ?? '' } : undefined,
				barcode: f.barcode,
				tags: f.tags ?? [],
				description: f.desc ?? '',
				qty: 1,
			}));
			this.drafts = [...this.drafts, ...fresh];
			if (!this.current) this.current = this.untagged[0]?.id ?? null;
		}, ms);
	}
	analyseAll() {
		const todo = this.photos.filter((p) => !this.drafts.some((d) => d.photo === p.id));
		todo.forEach((p, i) => this.analysePhoto(p.id, 900 + i * 250));
		setTimeout(() => (this.step = 'review'), 900 + todo.length * 250 + 50);
	}
	setInclude(id: string, on: boolean, why: Draft['leftOut'] = 'removed') {
		const d = this.draft(id);
		if (!d) return;
		d.include = on;
		d.leftOut = on ? undefined : why;
		if (!on && this.current === id) this.advanceCurrent();
		if (!on) this.toast(`${d.name || 'Unnamed item'} left out`, 'info', { undo: () => this.setInclude(id, true) });
	}
	resolveDup(id: string, how: 'another' | 'have it') {
		const d = this.draft(id);
		if (!d) return;
		if (how === 'another') d.dupOk = true;
		else this.setInclude(id, false, 'have it');
	}
	advanceCurrent() {
		const list = this.untagged;
		const i = list.findIndex((d) => d.id === this.current);
		this.current = list[i + 1]?.id ?? list.find((d) => d.id !== this.current)?.id ?? null;
	}
	/** Who a scan in Review goes to. */
	scanTarget(): Draft | undefined {
		if (this.formOpen) return this.draft(this.formOpen);
		if (this.variant === 'B') return this.untagged[0];
		return this.draft(this.current) ?? this.untagged[0];
	}
	printTags(ids?: string[]) {
		const targets = ids ? this.included.filter((d) => ids.includes(d.id)) : this.untagged;
		if (!targets.length) return this.toast('Every included item already has a tag', 'info');
		const first = this.nextTag;
		for (const d of targets) d.aid = this.nextTag++;
		let spare = 0;
		if (targets.length % 2) spare = this.nextTag++;
		this.printedOnce = true;
		this.current = this.untagged[0]?.id ?? null;
		this.toast(`Printed ${fmtAid(first)} to ${fmtAid(this.nextTag - 1 - (spare ? 1 : 0))} in list order${spare ? ` · ${fmtAid(spare)} goes in the drawer` : ''}`);
	}
	submitAll() {
		if (this.blocked.length) return;
		const inc = this.included;
		for (const d of inc) {
			this.items.push({ id: nid('i'), name: d.name, aid: d.aid || 999200 + seq, loc: this.draftLoc(d)!, hue: d.hue, photos: 1, state: 'home', tags: d.tags });
		}
		this.done = { n: inc.length, tagged: inc.filter((d) => d.aid).length, loc: this.obLoc!, names: inc.map((d) => d.name) };
		this.lastAddLoc = this.obLoc!;
		this.step = 'done';
		this.formOpen = null;
	}
	quickFill() {
		if (this.step === 'location' || this.step === 'done') this.startOnboarding(this.obLoc);
		this.step = 'capture';
		for (let i = 0; i < 3; i++) this.takePhoto();
		if (this.variant !== 'B') this.analyseAll();
	}
	scanAnother() {
		this.startOnboarding(this.obLoc);
	}

	// ---------- scans ----------
	scan(code: { kind: 'spare'; aid: number } | { kind: 'used'; itemId: string } | { kind: 'location'; id: string } | { kind: 'barcode'; raw: string } | { kind: 'item'; id: string }) {
		if (this.screen === 'location' || !this.taskActive) return this.globalScan(code);
		if (code.kind === 'location') {
			const target = this.step === 'review' || this.step === 'tags' || (this.variant === 'B' && this.formOpen) ? this.scanTarget() : undefined;
			if (target && this.variant !== 'B') {
				const old = target.loc;
				target.loc = code.id;
				this.buzz('ok');
				return this.toast(`${target.name || 'Unnamed item'} → ${this.path(code.id)}`, 'ok', { undo: () => (target.loc = old) });
			}
			if (target && this.variant === 'B' && this.formOpen) {
				const old = target.loc;
				target.loc = code.id;
				this.buzz('ok');
				return this.toast(`${target.name || 'Unnamed item'} → ${this.path(code.id)}`, 'ok', { undo: () => (target.loc = old) });
			}
			const old = this.obLoc;
			this.obLoc = code.id;
			this.buzz('ok');
			if (this.step === 'location') this.step = 'capture';
			return this.toast(`Scanning ${this.path(code.id)}`, 'ok', { undo: () => (this.obLoc = old) });
		}
		if (code.kind === 'used') {
			this.buzz('warn');
			const holder = this.item(code.itemId);
			return this.toast(`${fmtAid(holder!.aid)} is on ${holder!.name}: open it or move the tag`, 'warn', { open: () => this.globalScan({ kind: 'item', id: holder!.id }) });
		}
		if (code.kind === 'item') {
			this.buzz('warn');
			return this.toast(`That's ${this.item(code.id)?.name}: not used while scanning a shelf`, 'warn', { open: () => this.globalScan(code) });
		}
		const target = this.step === 'review' || this.step === 'tags' || (this.variant === 'B' && this.drafts.length) ? this.scanTarget() : undefined;
		if (!target) {
			this.buzz('warn');
			return this.toast(code.kind === 'spare' ? 'Take photos first: a tag goes on an item in the list' : 'Take photos first', 'warn');
		}
		if (code.kind === 'spare') {
			if (this.drafts.some((d) => d.aid === code.aid)) {
				this.buzz('warn');
				return this.toast(`${fmtAid(code.aid)} is already on ${this.drafts.find((d) => d.aid === code.aid)?.name} in this list`, 'warn');
			}
			const old = target.aid;
			target.aid = code.aid;
			this.buzz('ok');
			const wasCurrent = this.current === target.id;
			if (wasCurrent || !this.current) this.advanceCurrent();
			return this.toast(old ? `${target.name}: ${fmtAid(old)} → ${fmtAid(code.aid)}` : `${target.name || 'Unnamed item'} tagged ${fmtAid(code.aid)}`, 'ok', {
				undo: () => {
					target.aid = old;
					this.current = target.id;
				},
			});
		}
		// product barcode
		const match = this.items.find((i) => i.barcode === code.raw);
		target.barcode = code.raw;
		this.buzz('ok');
		if (match) {
			target.dup = { itemId: match.id, why: 'same barcode' };
			target.dupOk = false;
			return this.toast(`${target.name}: barcode already on ${match.name} · likely duplicate`, 'warn');
		}
		this.toast(`${target.name || 'Unnamed item'}: barcode stored`);
	}
	globalScan(code: Parameters<State['scan']>[0]) {
		if (code.kind === 'location') {
			this.screen = 'location';
			this.locId = code.id;
			this.detail = null;
			this.buzz('ok');
			return this.toast(`Opened ${this.path(code.id)}`, 'info');
		}
		if (code.kind === 'item' || code.kind === 'used') {
			const i = this.item(code.kind === 'item' ? code.id : code.itemId);
			this.buzz('ok');
			return this.toast(`(would open the item page of ${i?.name})`, 'info');
		}
		this.buzz('ok');
		this.toast(code.kind === 'spare' ? `(would open the spare asset tag page for ${fmtAid(code.aid)})` : '(would open the barcode page)', 'info');
	}

	// ---------- location page ----------
	openLoc(id: string) {
		this.locId = id;
		this.detail = null;
		this.selecting = false;
		this.sel = new Set();
		this.editing = false;
		this.sheet = null;
	}
	renameLoc(id: string, name: string) {
		const l = this.loc(id);
		if (!l || !name.trim() || name === l.name) return;
		const old = l.name;
		l.name = name.trim();
		this.toast(`Renamed "${old}" → "${l.name}"`, 'ok', { undo: () => (l.name = old) });
	}
	moveLoc(id: string, parent: string | null) {
		const l = this.loc(id);
		if (!l) return;
		const old = l.parent;
		l.parent = parent;
		this.toast(`${l.name} now in ${parent ? this.path(parent) : 'top level'}`, 'ok', { undo: () => (l.parent = old) });
	}
	deleteLoc(id: string) {
		const l = this.loc(id);
		if (!l || !this.isEmpty(id)) return;
		this.locs = this.locs.filter((x) => x.id !== id);
		this.openLoc(l.parent ?? 'gar');
		this.toast(`Deleted ${l.name}`);
	}
	toggleSel(id: string) {
		const s = new Set(this.sel);
		if (s.has(id)) s.delete(id);
		else s.add(id);
		this.sel = s;
		if (!this.selecting) this.selecting = true;
	}
	selectAll(ids: string[]) {
		const pick = ids.filter((id) => this.showGone || this.item(id)?.state !== 'gone');
		this.sel = new Set(pick);
		this.selecting = true;
	}
	clearSel() {
		this.sel = new Set();
		this.selecting = false;
	}
	bulk(action: string) {
		this.toast(`(${action} on ${this.sel.size} item${this.sel.size === 1 ? '' : 's'}: the decided bulk sheet opens here)`, 'info');
		this.clearSel();
	}

	reset() {
		this.locs = seedLocs();
		this.items = seedItems();
		this.nextTag = 1281;
		this.startOnboarding();
		this.openLoc('gar');
	}
}

export const ps = new State();
