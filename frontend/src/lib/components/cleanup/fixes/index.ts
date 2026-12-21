/**
 * The Needs a look block's fixes, one entry per problem (spec #45). Adding a problem's fix is
 * this entry plus its component: the sentence in `text`, the buttons in `fix`. The row, its
 * Dismissal (words from `lib/cleanup/kinds.ts`), the highlight and the refresh are the block's.
 */
import NotTaggedFix from './NotTaggedFix.svelte';
import NoPhotoFix from './NoPhotoFix.svelte';
import MoveFix from './MoveFix.svelte';
import RenameFix from './RenameFix.svelte';
import SharedAssetIdFix from './SharedAssetIdFix.svelte';
import type { FixRegistry } from './types';

export const FIXES: FixRegistry = {
	no_photo: { text: () => 'Nobody has photographed this yet.', fix: NoPhotoFix },
	not_tagged: { text: () => 'This has no asset tag yet.', fix: NotTaggedFix },
	vague_name: {
		text: (look) =>
			look.vagueReason
				? `The name does not say what it is (${look.vagueReason.text}).`
				: 'The name does not say what it is.',
		fix: RenameFix,
	},
	catch_all: {
		text: (look) =>
			look.catchAll
				? `Still in ${look.catchAll.name}, a catch-all location.`
				: 'Still in a catch-all location.',
		fix: MoveFix,
	},
	shared_asset_id: {
		text: (look) =>
			look.sharedAssetId
				? `${look.sharedAssetId.assetId} is on ${look.sharedAssetId.count} things, but only one carries the printed tag.`
				: 'This asset ID is on more than one thing.',
		fix: SharedAssetIdFix,
	},
};
