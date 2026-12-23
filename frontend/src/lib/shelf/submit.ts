/**
 * What Submit all reads off the session record (spec #46, #171), as plain data: which cards go
 * (all but the left-out ones), what blocks them, where each stands (waiting, added, failed, added
 * with photos left) and the words for the sticky bar. The runner (`shelfSubmit.svelte.ts`) acts
 * on these; the components only draw them.
 */
import { existingOf, lookalikeOf, type DuplicateResults } from '$lib/shelf/duplicates';
import { haveEntries, type HaveEntry } from '$lib/shelf/thisIsIt';
import { openTiles } from '$lib/shelf/tiles';
import type {
	ShelfCardRecord,
	ShelfSessionRecord,
	ShelfTileRecord,
} from '$lib/services/shelfSessionStore';

/** Why a card cannot be submitted yet; the order is the order the bar lists them in. */
export type BlockerKind = 'duplicate' | 'sameCard' | 'noName';

export const BLOCKER_LABELS: Record<BlockerKind, string> = {
	duplicate: 'Likely duplicate',
	sameCard: 'Looks like another card',
	noName: 'No name',
};

const BLOCKER_ORDER: BlockerKind[] = ['duplicate', 'sameCard', 'noName'];

export function hasName(card: ShelfCardRecord): boolean {
	return card.form.fields.name.value.trim() !== '';
}

/** What stops the card until the person resolves it on the card. */
export function cardBlockers(
	card: ShelfCardRecord,
	looksLikeAnother = false,
	likelyDuplicate = false
): BlockerKind[] {
	// A card whose item exists is past blocking.
	if (card.submit?.item) return [];
	const kinds: BlockerKind[] = [];
	if (likelyDuplicate) kinds.push('duplicate');
	if (looksLikeAnother) kinds.push('sameCard');
	if (!hasName(card)) kinds.push('noName');
	return kinds;
}

/** The cards that go: left-out cards have left `record.cards` (#172), so these are all of them, in list order. */
export function includedCards(record: ShelfSessionRecord): ShelfCardRecord[] {
	return record.cards;
}

export interface SubmitState {
	included: ShelfCardRecord[];
	/** No item yet (not tried, or failed): what a run does. */
	waiting: ShelfCardRecord[];
	/** The last try failed: the card shows its reason. */
	failed: ShelfCardRecord[];
	/** Item made, but some photos are still to upload. */
	photoIssues: ShelfCardRecord[];
	/** Left-out "already have it" entries (#177) with no item written yet: Submit all updates them. */
	haveWaiting: HaveEntry[];
	/** The last try on such an entry failed, or photos are owed. */
	haveFailed: HaveEntry[];
	havePhotoIssues: HaveEntry[];
	/** Cards with a blocker, and the kinds among them. */
	blocked: ShelfCardRecord[];
	blockerKinds: BlockerKind[];
	/** Tiles that gave no items yet: their photos are on no card, so nothing goes before them. */
	openTiles: ShelfTileRecord[];
	/** How many cards and tiles need a look. */
	needLook: number;
	/** Every included card has its item. */
	allAdded: boolean;
	/**
	 * Done opens (and the session with its photos goes): every item exists, no card (included or
	 * "already have it") owes photos and no tile waits.
	 */
	finished: boolean;
}

/** `duplicates` is the lookalike answer (#178): a card that still looks like an earlier one blocks. */
export function submitState(
	record: ShelfSessionRecord,
	duplicates: DuplicateResults = {}
): SubmitState {
	const included = includedCards(record);
	const waiting = included.filter((c) => !c.submit?.item);
	const blockersOf = (c: ShelfCardRecord) =>
		cardBlockers(
			c,
			lookalikeOf(record, duplicates, c.id) !== null,
			existingOf(record, duplicates, c.id) !== null
		);
	const have = haveEntries(record);
	const blocked = waiting.filter((c) => blockersOf(c).length > 0);
	const photoIssues = included.filter((c) => (c.submit?.photosLeft?.length ?? 0) > 0);
	const havePhotoIssues = have.filter((e) => (e.card.submit?.photosLeft?.length ?? 0) > 0);
	const allAdded =
		included.length + have.length > 0 &&
		waiting.length === 0 &&
		have.every((e) => e.card.submit?.item);
	const kinds = new Set(blocked.flatMap(blockersOf));
	const tiles = openTiles(record);
	return {
		included,
		waiting,
		failed: waiting.filter((c) => c.submit?.error),
		photoIssues,
		haveWaiting: have.filter((e) => !e.card.submit?.item),
		haveFailed: have.filter((e) => !e.card.submit?.item && e.card.submit?.error),
		havePhotoIssues,
		blocked,
		blockerKinds: BLOCKER_ORDER.filter((k) => kinds.has(k)),
		openTiles: tiles,
		needLook: blocked.length + tiles.length,
		allAdded,
		finished:
			allAdded && photoIssues.length === 0 && havePhotoIssues.length === 0 && tiles.length === 0,
	};
}

/** "2 need a look before Submit all (No name, Tile without items)", "1 needs …", or null. */
export function blockerLine(state: SubmitState): string | null {
	const count = state.needLook;
	if (count === 0) return null;
	const kinds = state.blockerKinds.map((k) => BLOCKER_LABELS[k]);
	if (state.openTiles.length > 0) kinds.push('Tile without items');
	// With every item made, a tile that still waits holds Done back.
	const next = state.allAdded ? 'Done' : 'Submit all';
	return `${count} ${count === 1 ? 'needs' : 'need'} a look before ${next} (${kinds.join(', ')})`;
}

/** "1 of 3 photos didn't upload". */
export function photoIssueText(card: ShelfCardRecord): string | null {
	const left = card.submit?.photosLeft?.length ?? 0;
	if (left === 0) return null;
	const total = card.submit?.photoTotal ?? left;
	return `${left} of ${total} ${total === 1 ? 'photo' : 'photos'} didn't upload`;
}
