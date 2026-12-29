/**
 * The Quick-add form's state (spec #42, ticket #109): one item being typed, in the shape later
 * sources (lookup, AI, scans, a printed tag) fill too.
 *
 * - Every text field is `{ value, source, pills }`. `source` is the chip a filled field carries
 *   (`Lookup`, `AI`, `Scan`, `Printed`, `Last used`, `From location page`); a field you typed or
 *   edited has none. `pills` are the dashed "AI: ... · use" offers, at most one per source.
 * - Merge rule: `fill` only fills an empty field; a different value for a filled one becomes
 *   that source's pill. `set*` (scans, a pick) always sets. `type` is the user typing.
 * - Chips and pills live in the draft only: `request()` carries values, never sources.
 *
 * Pages stay thin views: they call these methods and read the getters.
 */
import { untrack } from 'svelte';
import type { BarcodeLookup } from '$lib/api/barcode';
import type { HolderRef } from '$lib/api/entities';
import type { DraftValues, QuickAddRequest } from '$lib/api/items';
import type { TagDirectory } from '$lib/services/tagCreate';
import { matchKey, resolveTagName, type TagLike } from '$lib/utils/tagMatch';

export type FieldSource = 'lookup' | 'ai' | 'scan' | 'printed' | 'lastUsed' | 'locationPage';

/** The sources that offer a pill instead of overwriting. */
export type PillSource = 'ai' | 'lookup';

export interface Pill {
	source: PillSource;
	value: string;
}

export interface FieldState {
	value: string;
	source: FieldSource | null;
	pills: Pill[];
}

export const FIELD_NAMES = [
	'name',
	'quantity',
	'description',
	'manufacturer',
	'model',
	'serial',
	'price',
	'purchasedFrom',
	'notes',
	'barcode',
	'assetTag',
] as const;
export type FieldName = (typeof FIELD_NAMES)[number];

/** Label of each field as the form and the More summary name it. */
export const FIELD_LABELS: Record<FieldName, string> = {
	name: 'Name',
	quantity: 'Quantity',
	description: 'Description',
	manufacturer: 'Manufacturer',
	model: 'Model',
	serial: 'Serial',
	price: 'Price',
	purchasedFrom: 'Purchased from',
	notes: 'Notes',
	barcode: 'Product barcode',
	assetTag: 'Asset tag',
};

/** The fields inside the More fold, in the order the fold shows them. */
export const MORE_FIELDS: readonly FieldName[] = [
	'manufacturer',
	'model',
	'serial',
	'price',
	'purchasedFrom',
	'notes',
	'barcode',
];

/**
 * The form fields whose text can fill an existing item's empty field (Update this item) and goes in the
 * one-call save, with the server's key for each; the order is the order Update this item names them.
 */
export const DRAFT_VALUE_FIELDS: readonly { name: FieldName; key: keyof DraftValues }[] = [
	{ name: 'description', key: 'description' },
	{ name: 'manufacturer', key: 'manufacturer' },
	{ name: 'model', key: 'modelNumber' },
	{ name: 'serial', key: 'serialNumber' },
	{ name: 'price', key: 'purchasePrice' },
	{ name: 'purchasedFrom', key: 'purchaseFrom' },
	{ name: 'notes', key: 'notes' },
];

export interface FormLocation {
	id: string;
	/** The full path ("Garage › Shelf A"). */
	path: string;
	source: FieldSource | null;
}

export type FillResult = 'filled' | 'pill' | 'ignored';

/**
 * What a tap on a "+ Tag" offer did. `pick`: an existing Tag is close, so the person chooses in
 * the Tag picker. `failed`: the offer stays.
 */
export type TagOfferResult = 'added' | 'pick' | 'failed' | 'ignored';

const DEFAULT_QUANTITY = '1';

/** The longest text Homebox takes per field (`server/schemas/limits.py`). */
export const FIELD_MAX_LENGTH: Partial<Record<FieldName, number>> = {
	name: 255,
	description: 1000,
	manufacturer: 255,
	model: 255,
	serial: 255,
	purchasedFrom: 255,
	notes: 1000,
};

/** The name is one line: a pasted or sent line break becomes a space. */
const oneLine = (name: FieldName, text: string): string =>
	name === 'name' ? text.replace(/\r\n|\r|\n/g, ' ') : text;

/**
 * `text` as field `name` can hold it. Homebox counts the UTF-8 bytes of these (an umlaut is two),
 * except Purchased from, where it counts characters.
 */
function clip(name: FieldName, text: string): string {
	const line = oneLine(name, text);
	const limit = FIELD_MAX_LENGTH[name];
	if (limit === undefined) return line;
	if (name === 'purchasedFrom') return line.slice(0, limit);
	const bytes = new TextEncoder().encode(line);
	if (bytes.length <= limit) return line;
	// A character cut in half decodes to U+FFFD: drop it.
	return new TextDecoder().decode(bytes.slice(0, limit)).replace(/\uFFFD+$/, '');
}

/**
 * Everything the form holds, as plain data: what the draft stores (#111). Later pieces of form
 * state (lookup result, pending tags, ...) join here so the draft carries them without knowing.
 */
export interface FormSnapshot {
	fields: Record<FieldName, FieldState>;
	location: FormLocation | null;
	tags: TagLike[];
	/** The last product barcode lookup (#114): the Lookup card and the AI's context read it. */
	lookup: BarcodeLookup | null;
	/** Ids in `tags` the AI filled (they carry the AI chip) and the "+ Tag" names it offered (#116). */
	aiTagIds?: string[];
	tagOffers?: string[];
	/** `matchKey`s of the "+ Tag" offers the person dismissed: the AI does not offer them again. */
	dismissedTagOffers?: string[];
	/** Who the Asset tag moves from on save (#118); absent in drafts from before. */
	moveFrom?: HolderRef | null;
	/** Quantity was typed or set by a scan (not just its untouched default 1). */
	quantityTouched?: boolean;
	/** Items the person turned down with "It's a different item" on the barcode sheet. */
	rejectedDuplicates?: string[];
	/** Tell the AI's note: goes with every AI run on this form; never saved to the item. */
	aiNote?: string;
}

function emptyField(name: FieldName): FieldState {
	return { value: name === 'quantity' ? DEFAULT_QUANTITY : '', source: null, pills: [] };
}

/**
 * Something was typed, scanned or filled: what the person is told about (a restored draft's
 * banner, Home's card, the preset question, the red missing text). A location alone is not, and
 * neither is the AI note. Photos are beside the form: callers add them.
 */
export function formHasContent(
	form: Partial<Pick<FormSnapshot, 'fields' | 'tags' | 'tagOffers' | 'lookup'>>
): boolean {
	const typed = FIELD_NAMES.some((n) => {
		const f = form.fields?.[n];
		return f !== undefined && (f.value !== emptyField(n).value || f.pills.length > 0);
	});
	return typed || !!form.tags?.length || !!form.tagOffers?.length || (form.lookup ?? null) !== null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export class QuickAddForm {
	private fields = $state<Record<FieldName, FieldState>>(
		Object.fromEntries(FIELD_NAMES.map((n) => [n, emptyField(n)])) as Record<FieldName, FieldState>
	);
	private _location = $state<FormLocation | null>(null);
	private _tags = $state<TagLike[]>([]);
	private _lookup = $state<BarcodeLookup | null>(null);
	private _aiTagIds = $state<string[]>([]);
	private _tagOffers = $state<string[]>([]);
	private _dismissedTagOffers = $state<string[]>([]);
	private _moveFrom = $state<HolderRef | null>(null);
	private _quantityTouched = $state(false);
	private _rejectedDuplicates = $state<string[]>([]);
	/**
	 * Tell the AI's note (what's wrong, or what the AI should know): whatever the box holds goes
	 * with every AI run on this form. It is kept with the draft or card, never written to the item.
	 */
	aiNote = $state('');
	private _tagsEditing = $state(false);
	/** The Tag ids when the picker opened: what a tapped offer added since is not the picker's to drop. */
	private tagsEditBase: string[] = [];
	private tagWaiters: (() => void)[] = [];
	/** `matchKey`s of the offers being accepted. */
	private _creatingTags = $state<string[]>([]);
	/** Bumped when the form becomes another item: a late answer then adds nothing. */
	private generation = 0;

	field(name: FieldName): FieldState {
		return this.fields[name];
	}

	get location(): FormLocation | null {
		return this._location;
	}

	get tags(): TagLike[] {
		return this._tags;
	}

	/** Existing items the person said this draft is not ("It's a different item"): Save's check skips them. */
	get rejectedDuplicates(): readonly string[] {
		return this._rejectedDuplicates;
	}

	rejectDuplicates(ids: readonly string[]): void {
		this._rejectedDuplicates = [
			...this._rejectedDuplicates,
			...ids.filter((id) => !this._rejectedDuplicates.includes(id)),
		];
	}

	/** The tag picker is open: its picked Tags reach the form only when it answers. */
	get tagsEditing(): boolean {
		return this._tagsEditing;
	}

	setTagsEditing(editing: boolean): void {
		if (editing && !untrack(() => this._tagsEditing))
			this.tagsEditBase = untrack(() => this._tags.map((t) => t.id));
		this._tagsEditing = editing;
		// Called from an effect: reading what was just written would make it run itself again.
		untrack(() => this.releaseTagWaiters());
	}

	/** Something on its way onto the form that a Save waits for, like a typed tag being checked. */
	private _held = 0;

	async holdSave<T>(pending: Promise<T>): Promise<T> {
		this._held++;
		try {
			return await pending;
		} finally {
			this._held--;
			this.releaseTagWaiters();
		}
	}

	private get tagsPending(): boolean {
		return this._tagsEditing || this._creatingTags.length > 0 || this._held > 0;
	}

	private releaseTagWaiters(): void {
		if (this.tagsPending) return;
		this.tagWaiters.splice(0).forEach((resolve) => resolve());
	}

	/**
	 * Resolves true once the tag picker is closed (a press on Save closes it, and it hands its
	 * Tags over first) and no tapped offer is still being added; false when that takes longer
	 * than `timeoutMs`.
	 */
	whenTagsSettled(timeoutMs: number): Promise<boolean> {
		if (!this.tagsPending) return Promise.resolve(true);
		return new Promise((resolve) => {
			const timer = setTimeout(() => resolve(false), timeoutMs);
			this.tagWaiters.push(() => {
				clearTimeout(timer);
				resolve(true);
			});
		});
	}

	/** AI Tag names that did not become chips: the dashed "+ Tag" chips (#116). */
	get tagOffers(): string[] {
		return this._tagOffers;
	}

	/** The Tag came from the AI (it carries the AI chip). */
	isAiTag(id: string): boolean {
		return this._aiTagIds.includes(id);
	}

	/**
	 * The AI's Tag names (#116). While Tags is empty, a name that matches an existing Tag (the
	 * picker's normalised match) fills as a chip with the AI mark; everything else, and every
	 * name once Tags holds anything, becomes a "+ Tag" offer. Nothing is created here, only by
	 * accepting an offer (`acceptTagOffer`). A name the person dismissed is skipped. Says what it
	 * did: 'filled' when a Tag joined the form, 'pill' when there are only new offers.
	 */
	offerAiTags(names: readonly string[], known: readonly TagLike[]): FillResult {
		const empty = this._tags.length === 0;
		const before = { tags: this._tags.length, offers: this._tagOffers.length };
		for (const name of names) {
			const key = matchKey(name);
			if (!key || this._dismissedTagOffers.includes(key)) continue;
			const resolved = resolveTagName(name, known);
			if (empty && resolved.kind === 'existing') {
				this.addAiTag(resolved.tag);
				continue;
			}
			const taken =
				this._tags.some((t) => matchKey(t.name) === key) ||
				this._tagOffers.some((o) => matchKey(o) === key);
			if (!taken) this._tagOffers = [...this._tagOffers, name.trim()];
		}
		if (this._tags.length > before.tags) return 'filled';
		return this._tagOffers.length > before.offers ? 'pill' : 'ignored';
	}

	/** x on a "+ Tag" chip: the offer goes, and a later AI answer does not bring it back. */
	dismissTagOffer(name: string): void {
		this.dropTagOffer(name);
		const key = matchKey(name);
		if (key && !this._dismissedTagOffers.includes(key))
			this._dismissedTagOffers = [...this._dismissedTagOffers, key];
	}

	private dropTagOffer(name: string): void {
		this._tagOffers = this._tagOffers.filter((o) => o !== name);
	}

	/** A tapped offer is being added; with no name, any of them. */
	isCreatingTag(name?: string): boolean {
		return name === undefined
			? this._creatingTags.length > 0
			: this._creatingTags.includes(matchKey(name));
	}

	/**
	 * A tap on a "+ Tag" offer (#187): an existing Tag is added at once, a new name close to no
	 * existing Tag is created and added, both with the AI mark. A second tap while that runs does
	 * nothing.
	 */
	async acceptTagOffer(name: string, directory: TagDirectory): Promise<TagOfferResult> {
		const key = matchKey(name);
		if (!key || this._creatingTags.includes(key)) return 'ignored';
		const generation = this.generation;
		// Dismissed, or the form moved on, while we were waiting.
		const stale = () => generation !== this.generation || !this._tagOffers.includes(name);
		this._creatingTags = [...this._creatingTags, key];
		try {
			const resolved = resolveTagName(name, await directory.fetch());
			if (stale() || resolved.kind === 'empty') return 'ignored';
			if (resolved.kind === 'create' && resolved.nearDuplicates.length > 0) return 'pick';
			const tag =
				resolved.kind === 'existing' ? resolved.tag : await directory.create(resolved.name);
			if (stale()) return 'ignored';
			this.addAiTag(tag);
			this.dropTagOffer(name);
			return 'added';
		} catch {
			return 'failed';
		} finally {
			this._creatingTags = this._creatingTags.filter((k) => k !== key);
			this.releaseTagWaiters();
		}
	}

	/** Add an AI Tag as a chip with the AI mark; a Tag already chosen stays as it is. */
	private addAiTag(tag: TagLike): void {
		if (this._tags.some((t) => t.id === tag.id)) return;
		this._tags = [...this._tags, { id: tag.id, name: tag.name }];
		this._aiTagIds = [...this._aiTagIds, tag.id];
	}

	/** The product barcode lookup the Lookup card shows; null until one ran. */
	get lookup(): BarcodeLookup | null {
		return this._lookup;
	}

	setLookup(lookup: BarcodeLookup | null): void {
		this._lookup = lookup ? $state.snapshot(lookup) : null;
	}

	/**
	 * A lookup answer arrives: keep it for the card and, on a hit, fill (merge rule) title to
	 * Name, brand to Manufacturer, model to Model and description to Description. Never Tags.
	 */
	applyLookup(lookup: BarcodeLookup): void {
		this.setLookup(lookup);
		const product = lookup.status === 'hit' ? lookup.product : null;
		if (!product) return;
		this.fill('name', product.title, 'lookup');
		this.fill('manufacturer', product.brand ?? '', 'lookup');
		this.fill('model', product.model ?? '', 'lookup');
		this.fill('description', product.description ?? '', 'lookup');
	}

	/**
	 * A different barcode replaces the one looked up: forget its answer and take back what it
	 * filled. Only a value still equal to what the lookup gave goes (a field you edited has no
	 * Lookup chip); Lookup pills of the old answer go too, so the new answer starts clean.
	 */
	dropLookupValues(): void {
		const old = this._lookup?.status === 'hit' ? this._lookup.product : null;
		const given: Partial<Record<FieldName, string | null | undefined>> = {
			name: old?.title,
			manufacturer: old?.brand,
			model: old?.model,
			description: old?.description,
		};
		for (const [name, value] of Object.entries(given) as [FieldName, string | null | undefined][]) {
			const f = this.fields[name];
			if (value && f.source === 'lookup' && f.value.trim() === value.trim()) {
				f.value = '';
				f.source = null;
			}
			f.pills = f.pills.filter((p) => p.source !== 'lookup');
		}
		this._lookup = null;
	}

	/** Take back a value a source gave (its field or pill), unless the field was edited since. */
	takeBack(name: FieldName, value: string, source: PillSource): void {
		const f = this.fields[name];
		f.pills = f.pills.filter((p) => p.source !== source || p.value !== value);
		if (f.source !== source || f.value !== value) return;
		f.value = emptyField(name).value;
		f.source = null;
	}

	/** Take back Tags and "+ Tag" offers the AI added; Tags picked by hand stay. */
	takeBackTags(ids: readonly string[], offers: readonly string[]): void {
		this._tags = this._tags.filter((t) => !ids.includes(t.id) || !this._aiTagIds.includes(t.id));
		this._aiTagIds = this._aiTagIds.filter((id) => !ids.includes(id));
		this._tagOffers = this._tagOffers.filter((o) => !offers.includes(o));
	}

	/**
	 * Who holds the Asset tag now and loses it on save (Move tag here, #118); null for a spare
	 * tag. Nothing is written to that holder before Save.
	 */
	get moveFrom(): HolderRef | null {
		return this._moveFrom;
	}

	setMoveFrom(holder: HolderRef | null): void {
		this._moveFrom = holder
			? { id: holder.id, name: holder.name, isLocation: holder.isLocation }
			: null;
	}

	/** The user typing: sets the value and drops the chip. */
	type(name: FieldName, value: string): void {
		const f = this.fields[name];
		f.value = clip(name, value);
		f.source = null;
		if (name === 'assetTag') this._moveFrom = null;
		if (name === 'quantity') this._quantityTouched = true;
	}

	/** A source's answer: fills an empty field, otherwise a different value becomes its pill. */
	fill(name: FieldName, value: string, source: FieldSource & PillSource): FillResult {
		const incoming = clip(name, value.trim());
		if (!incoming) return 'ignored';
		const f = this.fields[name];
		// Quantity still at its untouched default 1 counts as empty: the AI may fill it.
		const untouchedQuantity = name === 'quantity' && !this._quantityTouched && f.source === null;
		if (f.value.trim() === '' || untouchedQuantity) {
			f.value = incoming;
			f.source = source;
			f.pills = f.pills.filter((p) => p.source !== source);
			return 'filled';
		}
		if (same(f.value, incoming)) return 'ignored';
		f.pills = [...f.pills.filter((p) => p.source !== source), { source, value: incoming }];
		return 'pill';
	}

	/**
	 * The AI's answer to "Tell the AI what's wrong" (#174): replaces every field the person did not
	 * type (empty, or filled by the AI, a lookup, a scan), keeps what was typed and offers the
	 * answer as a pill on it. 'filled' means the value changed: an empty answer, or the value the
	 * field already has, changes nothing.
	 */
	correct(name: FieldName, value: string): FillResult {
		const incoming = clip(name, value.trim());
		if (!incoming) return 'ignored';
		const f = this.fields[name];
		const untouchedQuantity = name === 'quantity' && !this._quantityTouched && f.source === null;
		const typed = f.value.trim() !== '' && f.source === null && !untouchedQuantity;
		if (typed) return this.fill(name, incoming, 'ai');
		f.pills = f.pills.filter((p) => p.source !== 'ai');
		if (f.value.trim() === incoming) return 'ignored';
		f.value = incoming;
		f.source = 'ai';
		return 'filled';
	}

	/** A scan or a print: always sets the field, with its chip. */
	set(name: FieldName, value: string, source: FieldSource | null): void {
		const f = this.fields[name];
		f.value = clip(name, value);
		f.source = source;
		if (name === 'assetTag') this._moveFrom = null;
		if (name === 'quantity') this._quantityTouched = true;
	}

	/** "use" on a pill: its value goes in the field with that source's chip. */
	usePill(name: FieldName, source: PillSource): void {
		const f = this.fields[name];
		const pill = f.pills.find((p) => p.source === source);
		if (!pill) return;
		f.value = pill.value;
		f.source = source;
		f.pills = f.pills.filter((p) => p.source !== source);
	}

	/** x on a pill. */
	dismissPill(name: FieldName, source: PillSource): void {
		const f = this.fields[name];
		f.pills = f.pills.filter((p) => p.source !== source);
	}

	setLocation(location: { id: string; path: string }, source: FieldSource | null): void {
		this._location = { id: location.id, path: location.path, source };
	}

	/**
	 * The open picker's answer. The picker started from the Tags of when it opened, so a Tag a
	 * tapped offer added meanwhile (#187) stays, after the picked ones.
	 */
	takePickedTags(picked: readonly TagLike[]): void {
		const gained = this._tags.filter(
			(t) => !this.tagsEditBase.includes(t.id) && !picked.some((p) => p.id === t.id)
		);
		this.setTags([...picked, ...gained]);
	}

	setTags(tags: readonly TagLike[]): void {
		this._tags = tags.map(({ id, name }) => ({ id, name }));
		const keys = this._tags.map((t) => matchKey(t.name));
		this._aiTagIds = this._aiTagIds.filter((id) => this._tags.some((t) => t.id === id));
		this._tagOffers = this._tagOffers.filter((o) => !keys.includes(matchKey(o)));
	}

	/** What the Save button waits for, in the order the form asks. */
	get missing(): ('name' | 'location')[] {
		const missing: ('name' | 'location')[] = [];
		if (this.fields.name.value.trim() === '') missing.push('name');
		if (!this._location) missing.push('location');
		return missing;
	}

	/** "Name and location needed", "Name needed", "Location needed"; empty when nothing is. */
	get missingText(): string {
		const missing = this.missing;
		if (missing.length === 0) return '';
		const words = missing.join(' and ');
		return `${words[0].toUpperCase()}${words.slice(1)} needed`;
	}

	get canSave(): boolean {
		return this.missing.length === 0;
	}

	/** Why a typed value can't be saved as it stands (Quantity, Price); null when it can. */
	fieldError(name: FieldName): string | null {
		const text = this.fields[name].value.trim();
		if (!text) return null;
		if (name === 'quantity' && !(/^\d+$/.test(text) && Number(text) >= 1))
			return 'Quantity must be a whole number, at least 1';
		if (name === 'price' && !(Number(text.replace(',', '.')) >= 0 && this.price() !== undefined))
			return 'Price must be a number, such as 4.50';
		return null;
	}

	/** The closed More fold's summary line: "More · Model, Serial". */
	get moreSummary(): string {
		const filled = MORE_FIELDS.filter((n) => this.fields[n].value.trim() !== '').map(
			(n) => FIELD_LABELS[n]
		);
		return filled.length > 0 ? `More · ${filled.join(', ')}` : 'More';
	}

	/** The typed Price as a number, `undefined` when empty or not a number. */
	private price(): number | undefined {
		const text = this.fields.price.value.trim();
		const price = Number(text.replace(',', '.'));
		return text !== '' && Number.isFinite(price) ? price : undefined;
	}

	/** The one-call save's body. Throws while Name or Location is missing. */
	request(): QuickAddRequest {
		const location = this._location;
		if (!this.canSave || !location) throw new Error(this.missingText);
		const text = (n: FieldName) => this.fields[n].value.trim() || undefined;
		const quantity = Math.trunc(Number(this.fields.quantity.value));
		const body: QuickAddRequest = {
			name: this.fields.name.value.trim(),
			locationId: location.id,
			quantity: Number.isFinite(quantity) && quantity >= 1 ? quantity : 1,
			tagIds: this._tags.map((t) => t.id),
		};
		for (const { name, key } of DRAFT_VALUE_FIELDS) {
			const value = key === 'purchasePrice' ? this.price() : text(name);
			if (value !== undefined) Object.assign(body, { [key]: value });
		}
		for (const [key, value] of [
			['assetId', text('assetTag')],
			['barcode', text('barcode')],
		] as const) {
			if (value !== undefined) Object.assign(body, { [key]: value });
		}
		if (body.assetId && this._moveFrom) body.moveTagFrom = this._moveFrom.id;
		return body;
	}

	/** The whole form as plain, structured-cloneable data (the draft). */
	snapshot(): FormSnapshot {
		return $state.snapshot({
			fields: this.fields,
			location: this._location,
			tags: this._tags,
			lookup: this._lookup,
			aiTagIds: this._aiTagIds,
			tagOffers: this._tagOffers,
			dismissedTagOffers: this._dismissedTagOffers,
			moveFrom: this._moveFrom,
			quantityTouched: this._quantityTouched,
			rejectedDuplicates: this._rejectedDuplicates,
			aiNote: this.aiNote,
		}) as FormSnapshot;
	}

	/**
	 * Put a stored snapshot back. Fields the snapshot lacks (an older draft) stay at their
	 * defaults, so a draft survives the form growing a field.
	 */
	restore(snapshot: Partial<FormSnapshot>): void {
		this.generation++;
		for (const name of FIELD_NAMES) {
			const stored = snapshot.fields?.[name];
			this.fields[name] = stored
				? { ...emptyField(name), ...stored, pills: [...(stored.pills ?? [])] }
				: emptyField(name);
		}
		this._location = snapshot.location ? { ...snapshot.location } : null;
		this._tags = (snapshot.tags ?? []).map(({ id, name }) => ({ id, name }));
		this._lookup = snapshot.lookup ? { ...snapshot.lookup } : null;
		this._aiTagIds = [...(snapshot.aiTagIds ?? [])];
		this._tagOffers = [...(snapshot.tagOffers ?? [])];
		this._dismissedTagOffers = [...(snapshot.dismissedTagOffers ?? [])];
		this._moveFrom = snapshot.moveFrom ? { ...snapshot.moveFrom } : null;
		this._rejectedDuplicates = [...(snapshot.rejectedDuplicates ?? [])];
		this.aiNote = snapshot.aiNote ?? '';
		// Drafts from before the flag: a quantity other than the default was surely set.
		this._quantityTouched =
			snapshot.quantityTouched ??
			(snapshot.fields?.quantity?.value ?? DEFAULT_QUANTITY) !== DEFAULT_QUANTITY;
	}

	/** Anything to tell the person about (`formHasContent`). */
	get hasContent(): boolean {
		return formHasContent({
			fields: this.fields,
			tags: this._tags,
			tagOffers: this._tagOffers,
			lookup: this._lookup,
		});
	}

	/**
	 * Anything worth keeping for next time: content, or a location from a way in or a pick. The
	 * Last used location is only a default, so it does not count.
	 */
	get hasSomethingToKeep(): boolean {
		const picked = this._location !== null && this._location.source !== 'lastUsed';
		return picked || this.hasContent;
	}

	/** Back to a blank form; Add another keeps the location as "Last used". */
	reset(options: { keepLocation?: boolean } = {}): void {
		this.generation++;
		for (const name of FIELD_NAMES) this.fields[name] = emptyField(name);
		this._tags = [];
		this._aiTagIds = [];
		this._tagOffers = [];
		this._dismissedTagOffers = [];
		this._lookup = null;
		this._moveFrom = null;
		this._quantityTouched = false;
		this._rejectedDuplicates = [];
		this.aiNote = '';
		if (options.keepLocation && this._location) this._location.source = 'lastUsed';
		else this._location = null;
	}
}
