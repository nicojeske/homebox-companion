/**
 * PROTOTYPE (throwaway, branch prototype/scan-move only): wayfinder ticket
 * "What do scanning and the move task look like?".
 *
 * Plan: three variants (?variant=A|B|C) of the scan surfaces on one route, /prototype-scan,
 * inside the decided phone shell. Behaviour is fixed by "What happens when any code is scanned
 * anywhere?" and "How do you record that something is gone or lent out?"; only the shape differs:
 *   A  Banner + pages: full-screen camera, each code kind opens its own page, the move task is a
 *      destination card over a log, an amber banner marks the task.
 *   B  Camera-first + sheets: half-height camera over the current screen, unclear codes answer in
 *      a bottom sheet, the move task is a big continuous viewfinder with the destination on it.
 *   C  Task chrome + search hub: everything that is not an item or location lands in Search with a
 *      "Scanned" card, the move task swaps the whole shell for task chrome and sorts into bins.
 * Stub data only; nothing talks to Homebox. The Simulate panel fakes scans, BLE drops and bursts.
 */
import { browser } from '$app/environment';

export type Variant = 'A' | 'B' | 'C';
export const VARIANTS: { key: Variant; name: string }[] = [
	{ key: 'A', name: 'Banner + pages' },
	{ key: 'B', name: 'Camera-first + sheets' },
	{ key: 'C', name: 'Task chrome + search hub' },
];

export type ItemState = 'home' | 'lent' | 'gone';
export type Item = {
	id: string;
	name: string;
	tag: string | null; // asset ID like 001-281, null = not tagged
	path: string;
	state: ItemState;
	lentTo?: string;
	since?: string;
	goneReason?: string;
	barcode?: string;
};
export type Loc = { id: string; path: string };

export type Dest =
	| { kind: 'loc'; loc: Loc }
	| { kind: 'lend'; to: string; due: string | null }
	| { kind: 'gone'; reason: GoneReason };
export type GoneReason = 'Sold' | 'Given away' | 'Thrown away' | 'Lost';
export const REASONS: GoneReason[] = ['Sold', 'Given away', 'Thrown away', 'Lost'];

export type Code =
	| { kind: 'item'; raw: string; item: Item }
	| { kind: 'location'; raw: string; loc: Loc }
	| { kind: 'spare'; raw: string; tag: string }
	| { kind: 'barcode'; raw: string; outcome: 'one' | 'many' | 'none' | 'miss' }
	| { kind: 'text'; raw: string };

export const KIND_LABEL: Record<Code['kind'], string> = {
	item: 'item tag',
	location: 'location code',
	spare: 'spare asset tag',
	barcode: 'product barcode',
	text: 'unknown code',
};

export type LogRow = {
	id: number;
	status: 'queued' | 'done' | 'skipped' | 'undone' | 'error';
	raw: string;
	item?: Item;
	code?: Code;
	dest?: Dest;
	note?: string;
	before?: Item;
	bin?: number;
};

export type Screen =
	| { kind: 'home' }
	| { kind: 'item'; item: Item }
	| { kind: 'location'; loc: Loc }
	| { kind: 'spare'; tag: string }
	| { kind: 'tagExisting'; tag: string }
	| { kind: 'barcode'; raw: string; outcome: 'one' | 'many' | 'none' | 'miss' }
	| { kind: 'search'; q: string; scanned?: Code }
	| { kind: 'add'; preset: string }
	| { kind: 'move' };

export const LOCS: Loc[] = [
	{ id: 'l1', path: 'Garage › Shelf 2' },
	{ id: 'l2', path: 'Garage › Shelf 2 › Box B' },
	{ id: 'l3', path: 'Office › Desk drawer' },
	{ id: 'l4', path: 'Basement › Rack 1 › Bin 4' },
	{ id: 'l5', path: 'Attic › Christmas boxes' },
];

const seedItems = (): Item[] => [
	{ id: 'i1', name: 'Cordless drill', tag: '001-281', path: 'Garage › Shelf 2', state: 'home', barcode: '0088381640187' },
	{ id: 'i2', name: 'Bit set, 32 pcs', tag: '001-282', path: 'Garage › Shelf 2', state: 'home' },
	{ id: 'i3', name: 'Camping stove', tag: '001-140', path: 'Basement › Rack 1 › Bin 4', state: 'lent', lentTo: 'Jonas', since: '12 Nov' },
	{ id: 'i4', name: 'Tent, 3 person', tag: '001-141', path: 'Basement › Rack 1 › Bin 4', state: 'home' },
	{ id: 'i5', name: 'Old router', tag: '001-077', path: 'Office › Desk drawer', state: 'gone', goneReason: 'Given away' },
	{ id: 'i6', name: 'USB-C cable, 2 m', tag: '001-090', path: 'Office › Desk drawer', state: 'home', barcode: '4006381333931' },
	{ id: 'i7', name: 'USB-C cable, 1 m', tag: '001-091', path: 'Office › Desk drawer', state: 'home', barcode: '4006381333931' },
	{ id: 'i8', name: 'Fairy lights', tag: null, path: 'Attic › Christmas boxes', state: 'home' },
	{ id: 'i9', name: 'Glue gun', tag: null, path: 'Garage › Shelf 2 › Box B', state: 'home' },
	{ id: 'i10', name: 'Sleeping bag', tag: '001-143', path: 'Basement › Rack 1 › Bin 4', state: 'lent', lentTo: 'Anna', since: '2 Dec' },
];

let seq = 0;
let toastSeq = 0;
export type Toast = { id: number; msg: string; tone: 'ok' | 'warn' | 'info'; undo?: () => void; open?: () => void };

class ProtoScan {
	variant = $state<Variant>('A');
	device = $state<'auto' | 'touch' | 'mouse'>('touch');
	coarse = $state(true);
	source = $state<'ble' | 'camera'>('ble');
	ble = $state<'off' | 'connecting' | 'on' | 'reconnecting' | 'lost'>('on');

	items = $state<Item[]>(seedItems());
	stack = $state<Screen[]>([{ kind: 'home' }]);
	cameraOpen = $state(false); // the one-shot global camera (outside a task)
	sheet = $state<Screen | null>(null); // variant B answers unclear codes in a sheet
	toasts = $state<Toast[]>([]);
	flash = $state<'ok' | 'warn' | null>(null);
	queue = $state<Code[]>([]);
	busy = $state(false);
	lastScan = $state<string | null>(null);
	recentScans = $state<{ raw: string; label: string }[]>([]);
	confirmReplace = $state<{ item: Item; tag: string } | null>(null);

	// move task
	dest = $state<Dest | null>(null);
	bins = $state<Dest[]>([]); // variant C: several destinations at once
	activeBin = $state(0);
	log = $state<LogRow[]>([]);
	taskCamera = $state(true); // continuous camera inside the task
	destPicker = $state(false);
	borrowers = ['Jonas', 'Anna', 'Kurt (next door)', 'Mia'];

	get touch(): boolean {
		return this.device === 'auto' ? this.coarse : this.device === 'touch';
	}
	get screen(): Screen {
		return this.stack[this.stack.length - 1];
	}
	get inTask(): boolean {
		return this.screen.kind === 'move' || this.screen.kind === 'add';
	}

	init(): void {
		if (!browser) return;
		const mq = window.matchMedia('(pointer: coarse)');
		this.coarse = mq.matches;
		mq.addEventListener('change', (e) => (this.coarse = e.matches));
	}

	// ---------- navigation ----------
	open(s: Screen): void {
		this.sheet = null;
		this.stack = [...this.stack, s];
	}
	back(): void {
		if (this.sheet) return void (this.sheet = null);
		if (this.stack.length > 1) this.stack = this.stack.slice(0, -1);
	}
	home(): void {
		this.sheet = null;
		this.stack = [{ kind: 'home' }];
	}
	startMove(): void {
		this.open({ kind: 'move' });
	}

	toast(msg: string, tone: Toast['tone'] = 'info', extra: Partial<Toast> = {}): void {
		const id = ++toastSeq;
		this.toasts = [...this.toasts.slice(-2), { id, msg, tone, ...extra }];
		setTimeout(() => (this.toasts = this.toasts.filter((t) => t.id !== id)), 5000);
	}
	buzz(kind: 'ok' | 'warn'): void {
		this.flash = kind;
		if (browser && navigator.vibrate) navigator.vibrate(kind === 'ok' ? 40 : [60, 60, 60]);
		setTimeout(() => (this.flash = null), 450);
	}

	// ---------- fake codes ----------
	itemCode(id: string): Code {
		const item = this.items.find((i) => i.id === id)!;
		return { kind: 'item', raw: 'a' + item.tag!.replace('-', ''), item };
	}
	locCode(i: number): Code {
		return { kind: 'location', raw: '/location/' + LOCS[i].id + '…', loc: LOCS[i] };
	}
	spareCode(): Code {
		return { kind: 'spare', raw: 'a1312', tag: '001-312' };
	}
	barcodeCode(outcome: 'one' | 'many' | 'none' | 'miss'): Code {
		const raw = { one: '0088381640187', many: '4006381333931', none: '5011321345674', miss: '4250366812345' }[outcome];
		return { kind: 'barcode', raw, outcome };
	}
	textCode(): Code {
		return { kind: 'text', raw: 'https://example.com/warranty?id=88' };
	}

	// ---------- the scan pipeline: queue, then one global rule or the task ----------
	scan(code: Code): void {
		if (!this.touch) return this.toast('Mouse device: no scanning (decided).', 'warn');
		if (this.source === 'ble' && this.ble !== 'on') return this.toast('BLE scanner not connected: nothing arrives.', 'warn');
		if (this.source === 'camera' && this.screen.kind === 'move' && !this.taskCamera) return this.toast('Camera is off in this task.', 'warn');
		this.lastScan = code.raw;
		this.recentScans = [{ raw: code.raw, label: KIND_LABEL[code.kind] }, ...this.recentScans].slice(0, 6);
		if (this.screen.kind === 'move') {
			const row: LogRow = { id: ++seq, status: 'queued', raw: code.raw, code, item: code.kind === 'item' ? code.item : undefined };
			this.log = [row, ...this.log];
		}
		this.queue = [...this.queue, code];
		void this.drain();
	}
	burst(): void {
		for (const id of ['i1', 'i2', 'i3', 'i5', 'i4']) this.scan(this.itemCode(id));
	}

	async drain(): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		while (this.queue.length) {
			const code = this.queue[0];
			await new Promise((r) => setTimeout(r, 550));
			this.queue = this.queue.slice(1);
			if (this.screen.kind === 'move') this.task(code);
			else if (this.screen.kind === 'add') this.addTask(code);
			else this.global(code, this.queue.length > 0);
		}
		this.busy = false;
	}

	/** Outside a task: a scan opens what it is. Only the last navigation of a burst wins. */
	global(code: Code, moreQueued: boolean): void {
		this.cameraOpen = false;
		this.buzz('ok');
		if (moreQueued) return this.toast(`${KIND_LABEL[code.kind]} ${code.raw}: a later scan wins`, 'info');
		const target: Screen =
			code.kind === 'item'
				? { kind: 'item', item: code.item }
				: code.kind === 'location'
					? { kind: 'location', loc: code.loc }
					: code.kind === 'spare'
						? { kind: 'spare', tag: code.tag }
						: code.kind === 'barcode'
							? code.outcome === 'one'
								? { kind: 'item', item: this.items.find((i) => i.barcode === code.raw)! }
								: { kind: 'barcode', raw: code.raw, outcome: code.outcome }
							: { kind: 'search', q: code.raw, scanned: code };
		// C: every code that is not one thing lands in Search with a "Scanned" card
		if (this.variant === 'C' && (target.kind === 'spare' || target.kind === 'barcode'))
			return this.open({ kind: 'search', q: code.kind === 'spare' ? '' : code.raw, scanned: code });
		// B: unclear codes answer in a sheet over the current screen
		if (this.variant === 'B' && (target.kind === 'spare' || target.kind === 'barcode' || target.kind === 'search'))
			return void (this.sheet = target);
		this.open(target);
	}

	/** Quick-add stands in for "another task": it keeps the codes it understands. */
	addTask(code: Code): void {
		if (code.kind === 'spare' || code.kind === 'location' || code.kind === 'barcode') {
			this.buzz('ok');
			this.toast(`Quick-add took the ${KIND_LABEL[code.kind]} ${code.raw}`, 'ok');
		} else this.unhandled(code, 'not used while adding');
	}

	unhandled(code: Code, why: string): void {
		this.buzz('warn');
		const open = () => {
			this.stack = this.stack.filter((s) => s.kind !== 'move');
			this.global(code, false);
		};
		if (this.screen.kind === 'move' && this.variant === 'C') {
			this.patchRow(code.raw, { status: 'skipped', note: `${KIND_LABEL[code.kind]}: ${why}` });
			return;
		}
		this.dropRow(code.raw);
		this.toast(`That's a ${KIND_LABEL[code.kind]} (${code.raw}): ${why}`, 'warn', { open });
	}

	// ---------- move task ----------
	get activeDest(): Dest | null {
		return this.variant === 'C' ? (this.bins[this.activeBin] ?? null) : this.dest;
	}
	setDest(d: Dest): void {
		this.destPicker = false;
		if (this.variant === 'C') {
			const i = this.bins.findIndex((b) => destLabel(b) === destLabel(d));
			if (i >= 0) this.activeBin = i;
			else {
				this.bins = [...this.bins, d];
				this.activeBin = this.bins.length - 1;
			}
			// items waiting in "Unsorted" go to the first bin that appears
			const waiting = this.log.filter((r) => r.status === 'queued' && r.note === 'waiting for a destination');
			for (const r of waiting) this.apply(r, d);
		} else this.dest = d;
		this.buzz('ok');
	}

	task(code: Code): void {
		if (code.kind === 'location') {
			this.dropRow(code.raw);
			this.setDest({ kind: 'loc', loc: code.loc });
			return this.toast(`Destination: ${code.loc.path}`, 'ok');
		}
		if (code.kind !== 'item') return this.unhandled(code, 'not used while moving');
		const row = this.log.find((r) => r.raw === code.raw && r.status === 'queued')!;
		const d = this.activeDest;
		if (!d) {
			if (this.variant === 'C') return this.patchRow(code.raw, { note: 'waiting for a destination' });
			this.buzz('warn');
			this.dropRow(code.raw);
			return this.toast('Scan a location first, or pick Lend / Gone', 'warn');
		}
		this.apply(row, d);
	}

	apply(row: LogRow, d: Dest): void {
		const item = this.items.find((i) => i.id === row.item!.id)!;
		const before = { ...item };
		let note = '';
		if (d.kind === 'loc') {
			if (item.path === d.loc.path && item.state === 'home') note = 'already here';
			else if (item.state === 'lent') note = `returned from ${item.lentTo} and moved`;
			else if (item.state === 'gone') note = 'back and moved';
			else note = `from ${item.path}`;
			Object.assign(item, { path: d.loc.path, state: 'home', lentTo: undefined, goneReason: undefined });
		} else if (d.kind === 'lend') {
			if (item.state === 'lent' && item.lentTo === d.to) note = `already lent to ${d.to}`;
			else if (item.state === 'lent') note = `switched from ${item.lentTo}`;
			else if (item.state === 'gone') note = 'back, and lent';
			else note = `stays in ${item.path}`;
			Object.assign(item, { state: 'lent', lentTo: d.to, since: 'today', goneReason: undefined });
		} else {
			if (item.state === 'gone') note = 'already gone';
			else if (item.state === 'lent') note = `loan to ${item.lentTo} ended`;
			else note = `was in ${item.path}`;
			Object.assign(item, { state: 'gone', goneReason: d.reason, lentTo: undefined });
		}
		this.buzz(note.startsWith('already') ? 'warn' : 'ok');
		const bin = this.variant === 'C' ? this.bins.findIndex((b) => destLabel(b) === destLabel(d)) : undefined;
		this.log = this.log.map((r) => (r.id === row.id ? { ...r, status: 'done', dest: d, note, before, item: { ...item }, bin } : r));
	}

	undo(row: LogRow): void {
		const item = this.items.find((i) => i.id === row.item!.id)!;
		Object.assign(item, row.before);
		this.log = this.log.map((r) => (r.id === row.id ? { ...r, status: 'undone' } : r));
		this.toast(`Undone: ${item.name} is back in ${item.path}${item.state === 'lent' ? ' (lent to ' + item.lentTo + ')' : item.state === 'gone' ? ' (gone)' : ''}`, 'info');
	}
	undoLast(): void {
		const r = this.log.find((x) => x.status === 'done');
		if (r) this.undo(r);
	}
	patchRow(raw: string, p: Partial<LogRow>): void {
		const r = this.log.find((x) => x.raw === raw && x.status === 'queued');
		if (r) this.log = this.log.map((x) => (x.id === r.id ? { ...x, ...p } : x));
	}
	dropRow(raw: string): void {
		const r = this.log.find((x) => x.raw === raw && x.status === 'queued');
		if (r) this.log = this.log.filter((x) => x.id !== r.id);
	}
	get queued(): number {
		return this.log.filter((r) => r.status === 'queued' && r.note !== 'waiting for a destination').length;
	}

	// ---------- BLE ----------
	cycleBle(): void {
		if (this.ble === 'on') this.ble = 'off';
		else {
			this.ble = 'connecting';
			setTimeout(() => (this.ble = 'on'), 800);
		}
	}
	bleDrop(silent: boolean): void {
		this.ble = 'reconnecting';
		setTimeout(() => (this.ble = silent ? 'on' : 'lost'), 1500);
		if (silent) setTimeout(() => this.toast('Scanner back', 'ok'), 1500);
	}

	// ---------- spare tag ----------
	tagItem(item: Item, tag: string): void {
		if (item.tag && !this.confirmReplace) return void (this.confirmReplace = { item, tag });
		this.confirmReplace = null;
		const it = this.items.find((i) => i.id === item.id)!;
		const old = it.tag;
		it.tag = tag;
		this.home();
		this.open({ kind: 'item', item: it });
		this.toast(`${tag} is now on ${it.name}${old ? ` (was ${old})` : ''}`, 'ok', {
			undo: () => {
				it.tag = old;
			},
		});
	}
}

export function destLabel(d: Dest): string {
	return d.kind === 'loc' ? d.loc.path : d.kind === 'lend' ? `Lend to ${d.to}` : `Gone · ${d.reason}`;
}

export const ps = new ProtoScan();
