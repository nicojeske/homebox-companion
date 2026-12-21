<script lang="ts">
	/**
	 * The fix pane of a Messy locations group (spec #45, #162): the sibling locations of a set, or
	 * the one empty location. Each place shows where it is and what is in it, links to its page,
	 * renames inline (Enter or leaving the box saves) and, when nothing is in it, deletes after a
	 * confirm. Both go through the CleanupPage workflow (the location service behind `PATCH` /
	 * `DELETE /api/locations/<id>`); a refusal is shown as the server words it. Merging opens the
	 * merge flow (`onmerge`). The kind's dismissal ("Leave it") is above, as in every group pane.
	 */
	import { Trash2, X } from 'lucide-svelte';
	import type { GroupPlace, ProblemGroup } from '$lib/api/cleanup';
	import Button from '$lib/components/Button.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { groupReasonText } from '$lib/cleanup/groups';
	import { resolveNavHref } from '$lib/navigation/config';
	import { undoableToast } from '$lib/services/undoableToast';
	import { showToast } from '$lib/stores/ui.svelte';
	import { errorMessage } from '$lib/utils/errorMessage';

	interface Props {
		group: ProblemGroup;
		dismissLabel: string;
		/** The desk's ×. */
		onclose?: () => void;
		ondismiss: (group: ProblemGroup) => void;
		/** Rename / delete through the CleanupPage workflow (it reads the list again); they throw the server's refusal. */
		onrename: (id: string, name: string) => Promise<unknown>;
		ondelete: (id: string) => Promise<unknown>;
		/** A write went through or was refused: the open group may be gone, or changed. */
		onchanged: () => void | Promise<void>;
		/** Open the merge flow with these locations ticked. */
		onmerge: (ids: string[]) => void;
	}

	let { group, dismissLabel, onclose, ondismiss, onrename, ondelete, onchanged, onmerge }: Props =
		$props();

	/** Typed names by place id; a place not typed in shows its own. */
	let typed = $state<Record<string, string>>({});
	let busyId = $state<string | null>(null);
	let deleting = $state<GroupPlace | null>(null);

	const isEmpty = (place: GroupPlace) =>
		place.itemCount === 0 && place.goneCount === 0 && place.subCount === 0;

	async function reload(): Promise<void> {
		await onchanged();
	}

	async function rename(place: GroupPlace): Promise<void> {
		const next = (typed[place.id] ?? place.name).trim();
		if (busyId || next === place.name) {
			delete typed[place.id];
			return;
		}
		if (!next) {
			showToast('A location needs a name', 'error');
			delete typed[place.id];
			return;
		}
		busyId = place.id;
		try {
			await onrename(place.id, next);
		} catch (err) {
			showToast(errorMessage(err, 'Could not rename the location'), 'error');
			return;
		} finally {
			busyId = null;
		}
		delete typed[place.id];
		await reload();
		undoableToast(`Renamed to ${next}`, {
			run: async () => {
				await onrename(place.id, place.name);
				await reload();
			},
			undone: `Undone: renamed back to ${place.name}`,
		});
	}

	async function remove(place: GroupPlace): Promise<void> {
		busyId = place.id;
		try {
			await ondelete(place.id);
			showToast(`Deleted ${place.name}`, 'success');
		} catch (err) {
			showToast(errorMessage(err, 'Could not delete the location'), 'error');
		} finally {
			busyId = null;
			deleting = null;
		}
		await reload();
	}

	function counts(place: GroupPlace): string {
		if (isEmpty(place)) return 'Empty';
		const subs = `${place.subCount} ${place.subCount === 1 ? 'sub-location' : 'sub-locations'}`;
		if (place.itemCount === 0 && place.goneCount === 0) return subs;
		const items = `${place.itemCount} ${place.itemCount === 1 ? 'item' : 'items'}`;
		const gone = place.goneCount > 0 ? `${items}, ${place.goneCount} gone` : items;
		return place.subCount > 0 ? `${gone}, ${subs}` : gone;
	}
</script>

<div class="flex flex-col gap-md">
	<div class="flex items-center justify-between gap-md">
		<Button variant="line" size="sm" onclick={() => ondismiss(group)}>{dismissLabel}</Button>
		{#if onclose}
			<button
				type="button"
				onclick={onclose}
				class="btn-icon-touch text-ink-faded hover:text-ink"
				aria-label="Close"
				title="Close (Esc)"
			>
				<X size={20} />
			</button>
		{/if}
	</div>
	<p class="text-label text-ink-faded">{groupReasonText(group)}</p>
	<div class="flex flex-wrap gap-sm">
		{#if group.places.length > 1}
			<Button size="sm" onclick={() => onmerge(group.places.map((p) => p.id))}
				>Merge these {group.places.length}</Button
			>
		{/if}
		<Button
			variant="line"
			size="sm"
			onclick={() => onmerge(group.places.slice(0, 1).map((p) => p.id))}
			>Merge with another location…</Button
		>
	</div>
	<ul class="flex flex-col gap-sm" aria-label="Locations in this group">
		{#each group.places as place (place.id)}
			<li class="flex flex-col gap-xs rounded-card border border-card-edge bg-card-stock p-md">
				<label class="flex flex-col gap-xs font-interface text-label text-ink-faded">
					Name
					<input
						class="input"
						type="text"
						value={typed[place.id] ?? place.name}
						oninput={(e) => (typed[place.id] = e.currentTarget.value)}
						onkeydown={(e) => {
							if (e.key !== 'Enter') return;
							e.preventDefault();
							void rename(place);
						}}
						onblur={() => void rename(place)}
						disabled={busyId === place.id}
					/>
				</label>
				<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
				<a
					href={resolveNavHref(`/locations/${encodeURIComponent(place.id)}`)}
					class="truncate rounded-control text-label text-brass-ink hover:underline {FOCUS_RING}"
					>{place.path.join(' › ')}</a
				>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
				<div class="flex items-center justify-between gap-md">
					<span class="text-label text-ink-faded">{counts(place)}</span>
					{#if isEmpty(place)}
						<Button
							variant="danger"
							size="sm"
							disabled={busyId === place.id}
							onclick={() => (deleting = place)}
						>
							<Trash2 size={16} />
							Delete<span class="sr-only"> {place.name}</span>
						</Button>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
</div>

<ConfirmDialog
	open={deleting !== null}
	title="Delete {deleting?.name ?? ''}?"
	message="It's empty."
	confirmLabel="Delete location"
	danger
	onConfirm={() => deleting && void remove(deleting)}
	onCancel={() => (deleting = null)}
/>
