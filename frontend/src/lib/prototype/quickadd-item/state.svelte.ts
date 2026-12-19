/**
 * PROTOTYPE (throwaway, branch prototype/quickadd-item only): quick-add + item page variants for the
 * wayfinder ticket "What do quick-add and the item page look like?".
 *
 * Plan: three variants of the quick-add screen (/prototype-qa/add) and the item page
 * (/prototype-qa/item), switchable via ?variant=A|B|C, rendered inside the decided shell (phone tabs
 * from nav variant A, desktop sidebar from nav variant C). The behaviour below is shared by every
 * variant (it was decided in "How do you quick-add one new thing?", "How do you record that
 * something is gone or lent out?" and "Should the companion print asset tags itself?"); only the
 * rendering differs. Everything is stub data, nothing talks to Homebox. The floating "Simulate"
 * panel fakes scans, photos and AI so the flows can be walked.
 */
import { browser } from '$app/environment';

export type Variant = 'W' | 'W1' | 'W2' | 'W3' | 'A' | 'B' | 'C';
export const VARIANTS: { key: Variant; name: string }[] = [
	{ key: 'W', name: 'Round 2: A form + B/C item page' },
	{ key: 'W1', name: 'W · Sentence' },
	{ key: 'W2', name: 'W · State switch' },
	{ key: 'W3', name: 'W · Fix-it' },
	{ key: 'A', name: 'One form' },
	{ key: 'B', name: 'Camera-led · status-first' },
	{ key: 'C', name: 'Checklist · ID card' },
];

export type Source = 'you' | 'lookup' | 'ai' | 'scan' | 'print' | 'context' | 'last';
export const SOURCE_LABEL: Record<Source, string> = {
	you: 'You',
	lookup: 'Lookup',
	ai: 'AI',
	scan: 'Scan',
	print: 'Printed',
	context: 'From location page',
	last: 'Last used',
};

export type FieldKey =
	| 'name'
	| 'location'
	| 'assetId'
	| 'quantity'
	| 'description'
	| 'tags'
	| 'manufacturer'
	| 'model'
	| 'serial'
	| 'price'
	| 'purchasedFrom'
	| 'notes'
	| 'barcode';

// Revised after round 1: description and tags are visible by default, not under More.
export const MAIN_FIELDS: FieldKey[] = ['name', 'location', 'assetId', 'quantity', 'description', 'tags'];
export const MORE_FIELDS: FieldKey[] = [
	'manufacturer',
	'model',
	'serial',
	'price',
	'purchasedFrom',
	'notes',
	'barcode',
];
export const FIELD_LABEL: Record<FieldKey, string> = {
	name: 'Name',
	location: 'Location',
	assetId: 'Asset tag',
	quantity: 'Quantity',
	description: 'Description',
	tags: 'Tags',
	manufacturer: 'Manufacturer',
	model: 'Model',
	serial: 'Serial',
	price: 'Price',
	purchasedFrom: 'Purchased from',
	notes: 'Notes',
	barcode: 'Product barcode',
};

export type Field = { value: string; source: Source | null; alt: { value: string; source: Source } | null };
export type Photo = { id: number; hue: number; label: string };
export type Toast = { msg: string; undo?: () => void; id: number };
export type DupPrompt = {
	kind: 'barcode' | 'name' | 'serial';
	item: { name: string; path: string; tag: string };
};
export type InUse = { tag: string; holder: string; path: string };

const blankFields = (): Record<FieldKey, Field> =>
	Object.fromEntries(
		[...MAIN_FIELDS, ...MORE_FIELDS].map((k) => [k, { value: '', source: null, alt: null }]),
	) as Record<FieldKey, Field>;

const LOCATIONS = ['Garage › Shelf 2', 'Garage › Shelf 2 › Box B', 'Office › Desk drawer', 'Basement › Rack 1 › Bin 4'];
const CATCH_ALL = ['Basement › Misc'];

let photoSeq = 0;
let toastSeq = 0;

class ProtoQA {
	variant = $state<Variant>('W');
	device = $state<'auto' | 'touch' | 'mouse'>('auto');
	coarse = $state(false);
	wide = $state(false);

	// ---------- quick-add draft ----------
	f = $state(blankFields());
	photos = $state<Photo[]>([]);
	ai = $state<'idle' | 'running' | 'done' | 'unavailable'>('idle');
	lookup = $state<'idle' | 'running' | 'found' | 'none' | 'limit'>('idle');
	preview = $state<{ title: string; brand: string } | null>(null);
	goneInfo = $state<string | null>(null);
	dup = $state<DupPrompt | null>(null);
	dupWhen = $state<'scan' | 'save' | null>(null);
	dupDismissed = $state(false);
	inUse = $state<InUse | null>(null);
	inUseCtx = $state<'add' | 'item'>('add');
	moreOpen = $state(false);
	saved = $state<{ name: string; location: string; assetId: string; hints: string[] } | null>(null);
	draftBanner = $state(false);
	presetAsk = $state<string | null>(null);
	errors = $state<string[]>([]);
	toasts = $state<Toast[]>([]);
	nextTag = $state(312);
	lastPrint = $state<string | null>(null);
	printing = $state(false);
	editMode = $state(false);
	tagSuggest = $state<string[]>([]);
	/** Tags already in Homebox (stub). Two near-duplicates on purpose: Cleanup's "messy tags". */
	allTags = $state(['Tools', 'Power tools', 'Power-tools', 'Hand tools', 'Electronics', 'Cables', 'Kitchen', 'Garden', 'Camping', 'Christmas', 'Board games', 'Makita batteries', 'Spare parts', 'Documents']);
	recentTags = ['Tools', 'Electronics', 'Cables', 'Spare parts'];

	get tagList(): string[] {
		return this.f.tags.value ? this.f.tags.value.split(',').map((t) => t.trim()).filter(Boolean) : [];
	}

	setTags(list: string[], source: Source = 'you'): void {
		this.f.tags = { value: list.join(', '), source: list.length ? source : null, alt: null };
		this.tagSuggest = this.tagSuggest.filter((t) => !list.includes(t));
	}

	// ---------- item page ----------
	itemState = $state<'home' | 'lent' | 'overdue' | 'gone'>('home');
	itemTagged = $state(true);
	itemAssetId = $state('001-281');
	lendOpen = $state(false);
	goneOpen = $state(false);
	editing = $state(false);
	lend = $state({ to: '', since: '2026-12-19', due: '' });
	gone = $state({ reason: '' as '' | 'Sold' | 'Given away' | 'Thrown away' | 'Lost', date: '2026-12-19', who: '', price: '', note: '' });
	borrowers = ['Jonas', 'Kurt (next door)', 'Mia', 'Lena', 'Papa'];

	get touch(): boolean {
		return this.device === 'auto' ? this.coarse : this.device === 'touch';
	}

	init(): void {
		if (!browser) return;
		const mq = window.matchMedia('(pointer: coarse)');
		this.coarse = mq.matches;
		mq.addEventListener('change', (e) => (this.coarse = e.matches));
		const wq = window.matchMedia('(min-width: 1024px)');
		this.wide = wq.matches;
		wq.addEventListener('change', (e) => (this.wide = e.matches));
	}

	toast(msg: string, undo?: () => void): void {
		const id = ++toastSeq;
		this.toasts = [...this.toasts, { msg, undo, id }];
		setTimeout(() => (this.toasts = this.toasts.filter((t) => t.id !== id)), 5000);
	}

	// ---------- merge rule: typed wins, sources only fill empty fields ----------
	type(k: FieldKey, v: string): void {
		this.f[k] = { value: v, source: v ? 'you' : null, alt: null };
	}

	fill(k: FieldKey, v: string, s: Source): void {
		const cur = this.f[k];
		if (!cur.value) this.f[k] = { value: v, source: s, alt: null };
		else if (cur.value !== v) this.f[k] = { ...cur, alt: { value: v, source: s } };
	}

	/** Scans and prints replace (with undo), they are not suggestions. */
	replace(k: FieldKey, v: string, s: Source): void {
		const before = { ...this.f[k] };
		this.f[k] = { value: v, source: s, alt: null };
		if (before.value && before.value !== v) {
			this.toast(`${FIELD_LABEL[k]}: ${before.value} → ${v}`, () => (this.f[k] = before));
		}
	}

	acceptAlt(k: FieldKey): void {
		const a = this.f[k].alt;
		if (a) this.f[k] = { value: a.value, source: a.source, alt: null };
	}

	dropAlt(k: FieldKey): void {
		this.f[k] = { ...this.f[k], alt: null };
	}

	get filledMore(): FieldKey[] {
		return MORE_FIELDS.filter((k) => this.f[k].value);
	}

	get canSave(): boolean {
		return !!this.f.name.value && !!this.f.location.value;
	}

	// ---------- simulated inputs ----------
	setPreset(from: string | null, draft: boolean): void {
		this.reset(false);
		this.f.location = { value: 'Garage › Shelf 2', source: 'last', alt: null };
		if (from === 'location') this.f.location = { value: 'Office › Desk drawer', source: 'context', alt: null };
		if (from === 'tag') this.f.assetId = { value: '001-298', source: 'scan', alt: null };
		if (from === 'barcode') {
			this.f.barcode = { value: '0088381661924', source: 'scan', alt: null };
			this.f.name = { value: 'Makita DTD153 Impact Driver 18V', source: 'lookup', alt: null };
			this.preview = { title: 'Makita DTD153Z 18V LXT Brushless Impact Driver', brand: 'Makita' };
			this.lookup = 'found';
		}
		if (from === 'edit') {
			this.editMode = true;
			const v: Partial<Record<FieldKey, string>> = {
				name: ITEM.name, location: ITEM.path.join(' › '), assetId: this.itemTagged ? this.itemAssetId : '', quantity: '1',
				description: ITEM.description, tags: ITEM.tags.join(', '), manufacturer: ITEM.manufacturer, model: ITEM.model,
				serial: ITEM.serial, price: ITEM.price, purchasedFrom: ITEM.purchasedFrom, barcode: ITEM.barcode,
			};
			for (const [k, val] of Object.entries(v)) this.f[k as FieldKey] = { value: val as string, source: 'you', alt: null };
			this.photos = [this.newPhoto('front'), this.newPhoto('side'), this.newPhoto('serial plate')];
			return;
		}
		if (draft) {
			this.f.name = { value: 'Makita impact driver', source: 'you', alt: null };
			this.photos = [this.newPhoto('front')];
			this.ai = 'done';
			this.draftBanner = true;
			if (from) this.presetAsk = from;
		}
	}

	newPhoto(label: string): Photo {
		return { id: ++photoSeq, hue: (photoSeq * 67) % 360, label };
	}

	addPhoto(label = this.photos.length ? 'serial plate' : 'front'): void {
		this.photos = [...this.photos, this.newPhoto(label)];
		this.ai = 'running';
		const n = this.photos.length;
		setTimeout(() => {
			if (this.ai === 'unavailable') return;
			this.ai = 'done';
			// AI gets the lookup hit as context; it may still disagree on wording.
			this.fill('name', this.preview ? 'Makita DTD153 impact driver' : 'Cordless impact driver', 'ai');
			this.fill('manufacturer', 'Makita', 'ai');
			this.fill('description', 'Blue/black 18V cordless impact driver, 1/4" hex chuck, no battery.', 'ai');
			const aiTags = ['Tools', 'Power tools', 'Makita batteries'];
			if (!this.f.tags.value) this.fill('tags', aiTags.slice(0, 2).join(', '), 'ai');
			else this.tagSuggest = aiTags.filter((t) => !this.tagList.includes(t));
			if (n >= 2) {
				this.fill('model', 'DTD153', 'ai');
				this.fill('serial', '0471123Y', 'ai');
			}
		}, 1100);
	}

	removePhoto(id: number): void {
		this.photos = this.photos.filter((p) => p.id !== id);
	}

	aiDown(): void {
		this.ai = 'unavailable';
		this.toast('AI unavailable: fill the fields by hand.');
	}

	scanBarcode(kind: 'new' | 'known' | 'gone' | 'miss' | 'limit'): void {
		const code = kind === 'known' ? '4006381333931' : '0088381661924';
		this.replace('barcode', code, 'scan');
		if (kind === 'known') {
			this.dup = { kind: 'barcode', item: { name: 'Stabilo Boss highlighter (4-pack)', path: 'Office › Desk drawer', tag: '001-122' } };
			this.dupWhen = 'scan';
			return;
		}
		this.lookup = 'running';
		setTimeout(() => {
			if (kind === 'miss' || kind === 'limit') {
				this.lookup = kind === 'miss' ? 'none' : 'limit';
				return;
			}
			this.lookup = 'found';
			this.preview = { title: 'Makita DTD153Z 18V LXT Brushless Impact Driver', brand: 'Makita' };
			this.fill('name', 'Makita DTD153 Impact Driver 18V', 'lookup');
			this.fill('manufacturer', 'Makita', 'lookup');
			this.fill('model', 'DTD153Z', 'lookup');
			if (kind === 'gone') this.goneInfo = 'You had one: gone, sold Mar 2025 (Makita impact driver, 999-014).';
		}, 700);
	}

	scanSpareTag(): void {
		this.replace('assetId', `001-${this.nextTag + 10}`, 'scan');
	}

	scanTagInUse(ctx: 'add' | 'item'): void {
		this.inUseCtx = ctx;
		this.inUse = { tag: '001-144', holder: 'Bosch drill (old box)', path: 'Garage › Shelf 1' };
	}

	moveTagHere(): void {
		const u = this.inUse;
		if (!u) return;
		this.inUse = null;
		if (this.inUseCtx === 'add') this.replace('assetId', u.tag, 'scan');
		else {
			this.itemAssetId = u.tag;
			this.itemTagged = true;
		}
		this.toast(`${u.tag} moved here. "${u.holder}" is now not tagged.`);
	}

	scanLocation(): void {
		const cur = this.f.location.value;
		const next = LOCATIONS.find((l) => l !== cur) ?? LOCATIONS[0];
		this.replace('location', next, 'scan');
	}

	typeAssetId(v: string): void {
		if (v === '001-144') return this.scanTagInUse('add');
		if (v >= '999-000') {
			this.errors = ['999-000 and up are automatic asset IDs, not tag numbers.'];
			return;
		}
		this.errors = [];
		this.type('assetId', v);
	}

	print(n: string, partner: string): void {
		this.printing = true;
		this.lastPrint = `${n} + ${partner}`;
		setTimeout(() => {
			this.printing = false;
			this.toast(`Printed ${n} (+ spare ${partner}). Stick it on.`);
		}, 900);
	}

	printTag(): void {
		const n = `001-${this.nextTag}`;
		const partner = `001-${this.nextTag + 1}`;
		this.nextTag += 2;
		this.replace('assetId', n, 'print');
		this.print(n, partner);
	}

	reprintLast(): void {
		if (this.lastPrint) this.toast(`Reprinting ${this.lastPrint} (counter unchanged).`);
	}

	// ---------- saving ----------
	save(): void {
		this.errors = [];
		if (!this.f.name.value) this.errors.push('Name is missing.');
		if (!this.f.location.value) this.errors.push('Location is missing.');
		if (this.errors.length) return;
		if (!this.dupDismissed && /impact driver/i.test(this.f.name.value)) {
			this.dup = { kind: 'name', item: { name: 'Makita impact driver (DTD152)', path: 'Garage › Shelf 1', tag: '001-077' } };
			this.dupWhen = 'save';
			return;
		}
		this.commit();
	}

	commit(): void {
		if (this.editMode) {
			this.toast('Changes saved.');
			if (browser) window.location.href = `/prototype-qa/item?variant=${this.variant}`;
			return;
		}
		const hints: string[] = [];
		if (!this.photos.length) hints.push('No photo');
		if (!this.f.assetId.value) hints.push('Not tagged');
		if (CATCH_ALL.includes(this.f.location.value)) hints.push('Catch-all location');
		if (/^(stuff|cable|box|misc)/i.test(this.f.name.value)) hints.push('Vague name');
		this.saved = {
			name: this.f.name.value,
			location: this.f.location.value,
			assetId: this.f.assetId.value || '999-231 (automatic)',
			hints,
		};
		this.draftBanner = false;
	}

	anotherOne(): void {
		this.dup = null;
		this.dupDismissed = true;
		if (this.dupWhen === 'save') this.commit();
	}

	thisIsIt(): void {
		this.dup = null;
		this.toast('Draft discarded. Opening the existing item…');
		this.reset(true);
	}

	addAnother(): void {
		const loc = { ...this.f.location };
		this.reset(true);
		this.f.location = loc;
	}

	reset(keepNothing: boolean): void {
		this.f = blankFields();
		this.photos = [];
		this.ai = 'idle';
		this.lookup = 'idle';
		this.preview = null;
		this.goneInfo = null;
		this.tagSuggest = [];
		this.dup = null;
		this.dupDismissed = false;
		this.inUse = null;
		this.saved = null;
		this.errors = [];
		this.draftBanner = false;
		this.presetAsk = null;
		this.editMode = false;
		if (keepNothing) this.moreOpen = false;
	}

	// ---------- item page ----------
	doLend(): void {
		if (!this.lend.to) return;
		this.itemState = this.lend.due && this.lend.due < '2026-12-19' ? 'overdue' : 'lent';
		this.lendOpen = false;
		this.toast(`Lent to ${this.lend.to}.`, () => (this.itemState = 'home'));
	}

	returned(): void {
		const prev = this.itemState;
		this.itemState = 'home';
		this.toast('Returned. Lending fields cleared.', () => (this.itemState = prev));
	}

	doGone(): void {
		if (!this.gone.reason) return;
		const prev = this.itemState;
		this.itemState = 'gone';
		this.goneOpen = false;
		this.toast(`Marked gone (${this.gone.reason}).${prev !== 'home' ? ' Loan ended.' : ''}`, () => (this.itemState = prev));
	}

	notGone(): void {
		this.itemState = 'home';
		this.gone.reason = '';
		this.toast('Not gone after all. Back in Garage › Shelf 2.', () => (this.itemState = 'gone'));
	}

	itemPrint(): void {
		if (this.itemTagged) {
			const partner = `001-${this.nextTag}`;
			this.nextTag += 1;
			this.print(this.itemAssetId, partner);
		} else {
			const n = `001-${this.nextTag}`;
			const partner = `001-${this.nextTag + 1}`;
			this.nextTag += 2;
			this.itemAssetId = n;
			this.itemTagged = true;
			this.print(n, partner);
		}
	}
}

export const qa = new ProtoQA();

export const ITEM = {
	name: 'Makita DTD153 impact driver',
	path: ['Garage', 'Shelf 2', 'Box B'],
	quantity: 1,
	description: 'Blue/black 18V cordless impact driver, 1/4" hex chuck, sold without battery.',
	tags: ['Tools', 'Power tools'],
	manufacturer: 'Makita',
	model: 'DTD153Z',
	serial: '0471123Y',
	price: '89.00 €',
	purchasedFrom: 'Amazon',
	barcode: '0088381661924',
	added: '2 Dec 2026',
	photos: 3,
	lentTo: 'Jonas',
	lentSince: '12 Nov',
	dueBack: '1 Dec',
	goneReason: 'Sold',
	goneDate: '19 Dec 2026',
};
