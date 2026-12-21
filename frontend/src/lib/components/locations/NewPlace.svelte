<script lang="ts">
	/**
	 * The dashed "+ New" control (spec #43): a button that opens an inline name field in place with
	 * Create and Cancel, and creates the location at the top level (`parentId` null) or inside
	 * `parentId`. It leaves you where you are: `oncreated` lets the screen re-read its data. No
	 * description at creation; an empty name is refused.
	 */
	import { locations } from '$lib/api/locations';
	import Button from '$lib/components/Button.svelte';
	import { DASHED_CHIP_LOOK, FOCUS_RING } from '$lib/components/partStyles';
	import { searchState } from '$lib/search/searchState.svelte';
	import { locationNavigator } from '$lib/services/locationNavigator.svelte';
	import { showToast } from '$lib/stores/ui.svelte';

	interface Props {
		/** The button's text, e.g. "+ New inside Garage". */
		label: string;
		parentId: string | null;
		oncreated?: (id: string) => void | Promise<void>;
		/** Extra classes on the outer element (layout only). */
		class?: string;
	}

	let { label, parentId, oncreated, class: className = '' }: Props = $props();

	let open = $state(false);
	let name = $state('');
	let saving = $state(false);

	function close(): void {
		open = false;
		name = '';
	}

	function focusOnMount(node: HTMLInputElement): void {
		node.focus();
	}

	async function create(): Promise<void> {
		const trimmed = name.trim();
		if (!trimmed || saving) return;
		saving = true;
		try {
			const made = await locations.create({ name: trimmed, parent_id: parentId });
			// The location tree feeds the pickers; Search's tree and counts follow the write-through.
			await locationNavigator.loadTree();
			// eslint-disable-next-line no-restricted-syntax -- a location write, not an item write: only Search's tree and counts of places change
			searchState.revalidate();
			close();
			await oncreated?.(made.id);
		} catch {
			showToast('Could not create the location', 'error');
		} finally {
			saving = false;
		}
	}
</script>

{#if open}
	<form
		class="flex w-full flex-col gap-sm rounded-card border border-dashed border-ink-pencil p-md {className}"
		onsubmit={(event) => {
			event.preventDefault();
			void create();
		}}
	>
		<input
			use:focusOnMount
			bind:value={name}
			type="text"
			class="input"
			autocomplete="off"
			aria-label="Name"
			placeholder="Name"
			onkeydown={(event) => {
				if (event.key === 'Escape') close();
			}}
		/>
		<div class="flex items-center gap-sm">
			<Button type="submit" size="sm" loading={saving} disabled={!name.trim()}>Create</Button>
			<Button variant="text" size="sm" onclick={close}>Cancel</Button>
		</div>
	</form>
{:else}
	<button
		type="button"
		onclick={() => (open = true)}
		class="{DASHED_CHIP_LOOK} min-h-touch w-full justify-center rounded-card px-md font-semibold transition-colors hover:text-ink {FOCUS_RING} {className}"
	>
		{label}
	</button>
{/if}
