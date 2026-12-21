/**
 * What a selection bar's button does, shared by every screen that owns a `Selection` (Search, the
 * location page): one controller per screen, one `BulkActionSheets` beside it. A new bulk action
 * adds its open flag and its case in `handle` here, and its sheet in `BulkActionSheets.svelte`;
 * the screens stay as they are.
 */
import {
	moveSpec,
	notGoneSpec,
	returnedSpec,
	type BulkActionSpec,
	type BulkTarget,
} from '$lib/services/bulkActions';
import { bulkRunner } from '$lib/services/bulkRunner.svelte';
import { bulkPrintTags } from '$lib/workflows/bulkPrintTags.svelte';
import type { BulkActionHandler } from './actions';
import type { Selection } from './selection.svelte';

export class BulkActions<T extends { id: string }> {
	movePicking = $state(false);
	addTagPicking = $state(false);
	removeTagPicking = $state(false);
	deleting = $state(false);
	goneOpen = $state(false);
	lendOpen = $state(false);

	constructor(
		private readonly selection: Selection<T>,
		/** One ticked row as the runner's target: what the confirm sheet can say before any write. */
		private readonly targetOf: (item: T) => BulkTarget,
		/** The run is over (reload the screen's list); failed and not done items stay selected. */
		private readonly onsettled: () => void = () => {}
	) {}

	/** Propose the action to the runner; the failed and not done items stay selected. */
	propose = (spec: BulkActionSpec): void => {
		bulkRunner.propose(spec, this.selection.items.map(this.targetOf), (unresolved) => {
			this.selection.retain(unresolved);
			this.onsettled();
		});
	};

	/** The ticked items as targets (the Remove tag sheet lists what they carry). */
	get targets(): BulkTarget[] {
		return this.selection.items.map(this.targetOf);
	}

	proposeMove(location: { id: string; name: string }): void {
		this.propose(moveSpec(location));
	}

	/** The bars' `onaction`. */
	handle: BulkActionHandler = (id) => {
		if (bulkRunner.running) return;
		if (id === 'move') this.movePicking = true;
		if (id === 'addTag') this.addTagPicking = true;
		if (id === 'removeTag') this.removeTagPicking = true;
		if (id === 'gone') this.goneOpen = true;
		if (id === 'lend') this.lendOpen = true;
		if (id === 'returned') this.propose(returnedSpec());
		if (id === 'notGone') this.propose(notGoneSpec());
		if (id === 'delete') this.deleting = true;
		if (id === 'print') {
			void bulkPrintTags.start(
				this.targets.map((t) => ({
					id: t.id,
					name: t.name,
					photoId: t.photoId,
					assetId: t.assetId ?? null,
				}))
			);
		}
	};
}
