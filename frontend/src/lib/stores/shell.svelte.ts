/**
 * State of the app shell (spec #37): the header title a page asked for and the phone's More sheet.
 *
 * The header shows `headerTitle(path)` from `$lib/navigation/config` unless a page overrides it:
 *
 * ```svelte
 * <script lang="ts">
 * 	import { setHeaderTitle } from '$lib/stores/shell.svelte';
 * 	$effect(() => setHeaderTitle(item?.name ?? 'Item')); // cleared when the page leaves
 * </script>
 * ```
 */

let titleOverride = $state<string | null>(null);
let titleToken = 0;
let moreOpen = $state(false);

/**
 * Show `title` in the header instead of the route's title. Returns the cleanup that removes it,
 * so `$effect(() => setHeaderTitle(...))` clears it when the page unmounts or the title changes.
 */
export function setHeaderTitle(title: string): () => void {
	const token = ++titleToken;
	titleOverride = title;
	return () => {
		// A newer page (or a newer title from the same page) may have set its own since.
		if (token === titleToken) titleOverride = null;
	};
}

export const shell = {
	/** The title a page set with `setHeaderTitle`, or `null` to use the route's title. */
	get titleOverride(): string | null {
		return titleOverride;
	},
	/** Whether the phone's More sheet is open. */
	get moreOpen(): boolean {
		return moreOpen;
	},
	openMore(): void {
		moreOpen = true;
	},
	closeMore(): void {
		moreOpen = false;
	},
};
