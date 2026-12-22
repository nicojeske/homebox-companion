<script lang="ts">
	import { tick } from 'svelte';
	import { ChevronLeft, ChevronRight, Crop, LoaderCircle, Star, Trash2, X } from 'lucide-svelte';
	import { items as itemsApi, type BlobUrlResult } from '$lib/api';
	import Loader from '$lib/components/Loader.svelte';
	import { stepPhoto } from '$lib/components/gallery';
	import { createLogger } from '$lib/utils/logger';
	import type { ItemAttachmentRef } from '$lib/types';
	import type { CropStatus } from '$lib/workflows/item-detail.svelte';

	/**
	 * One photo at a time, full screen on a dark ground (the photo is never tinted), opened from
	 * the photo strip or the card photo. Set as primary and Delete act on the photo shown (as the
	 * gallery's buttons did); the arrows and ←/→ step through the strip's order, Esc closes.
	 * Crop & rotate (spec #183) asks the owner to edit the photo shown; `cropStatus` says how far
	 * that got: while it runs no second edit starts. The editor, open over the viewer, keeps its
	 * keys to itself.
	 */
	interface Props {
		itemId: string;
		/** The photos in strip order. */
		photos: ItemAttachmentRef[];
		/** The photo shown; null closes the viewer. */
		viewingId: string | null;
		/** Small renditions already loaded, shown while the large one loads. */
		thumbnails: Record<string, string>;
		/** The photo whose Set as primary or Delete is running. */
		pendingId: string | null;
		onclose: () => void;
		onstep: (id: string) => void;
		onsetprimary: (id: string) => void;
		ondelete: (id: string) => void;
		/** Crop & rotate on the photo shown; without it the action isn't offered. */
		oncrop?: (id: string) => void;
		/** Crop & rotate: fetching the photo, the editor open, or the edited copy being saved. */
		cropStatus?: CropStatus;
	}

	let {
		itemId,
		photos,
		viewingId,
		thumbnails,
		pendingId,
		onclose,
		onstep,
		onsetprimary,
		ondelete,
		oncrop,
		cropStatus = 'idle',
	}: Props = $props();

	const log = createLogger({ prefix: 'PhotoViewer' });

	const ids = $derived(photos.map((p) => p.id));
	const index = $derived(viewingId ? ids.indexOf(viewingId) : -1);
	const viewing = $derived(index === -1 ? null : photos[index]);
	const cropBusy = $derived(cropStatus === 'loading' || cropStatus === 'saving');
	/** Photos only: the editor can't draw a PDF. An unknown type is tried. */
	const croppable = $derived(!viewing?.mimeType || viewing.mimeType.startsWith('image/'));

	let closeButton = $state<HTMLButtonElement | null>(null);
	let viewUrl = $state<string | null>(null);

	// Focus moves into the viewer when it opens.
	$effect(() => {
		if (viewing) void tick().then(() => closeButton?.focus());
	});

	// The viewer loads a larger rendition of the photo it shows; the thumbnail stands in meanwhile.
	$effect(() => {
		const id = viewing?.id;
		viewUrl = null;
		if (!id) return;
		let cancelled = false;
		let revoke: (() => void) | null = null;
		itemsApi
			.getThumbnail(itemId, id, { width: 1024 })
			.then((result: BlobUrlResult) => {
				if (cancelled) return result.revoke();
				revoke = result.revoke;
				viewUrl = result.url;
			})
			.catch((err) => log.debug(`Failed to load photo ${id} for the viewer:`, err));
		return () => {
			cancelled = true;
			revoke?.();
		};
	});

	function step(delta: number): void {
		if (!viewingId) return;
		const next = stepPhoto(ids, viewingId, delta);
		if (next) onstep(next);
	}

	function handleKeydown(e: KeyboardEvent): void {
		if (!viewing) return;
		if (e.key === 'Escape') onclose();
		else if (e.key === 'ArrowRight') step(1);
		else if (e.key === 'ArrowLeft') step(-1);
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if viewing}
	<!-- Stays dark in both themes around the photo, never on it -->
	<div
		data-theme="night"
		role="dialog"
		aria-modal="true"
		aria-label="Photo {index + 1} of {photos.length}"
		class="fixed inset-0 z-modal flex flex-col bg-oak font-interface text-ink"
	>
		<div class="pt-safe flex items-center justify-between gap-md border-b border-card-edge px-lg">
			<p class="min-h-touch truncate py-md text-label tabular-nums text-ink-faded">
				{#if cropStatus === 'saving'}
					Saving the edited photo…
				{:else}
					Photo {index + 1} of {photos.length}{viewing.primary ? ' · primary' : ''}
				{/if}
			</p>
			<button
				bind:this={closeButton}
				type="button"
				class="btn-icon-touch -mr-sm"
				onclick={onclose}
				aria-label="Close photo"
			>
				<X size={20} />
			</button>
		</div>
		<div class="grid min-h-0 flex-1 place-items-center p-lg">
			{#if viewUrl ?? thumbnails[viewing.id]}
				<img
					src={viewUrl ?? thumbnails[viewing.id]}
					alt={viewing.title}
					class="max-h-full max-w-full rounded-tag object-contain"
				/>
			{:else}
				<Loader message="Loading photo…" />
			{/if}
		</div>
		<div class="pb-safe border-t border-card-edge">
			<div class="flex items-center justify-center gap-section p-sm">
				{#if photos.length > 1}
					<button
						type="button"
						class="btn-icon-touch"
						onclick={() => step(-1)}
						aria-label="Previous photo"
					>
						<ChevronLeft size={22} />
					</button>
				{/if}
				{#if !viewing.primary}
					<button
						type="button"
						class="btn-icon-touch disabled:cursor-not-allowed disabled:opacity-50"
						onclick={() => onsetprimary(viewing.id)}
						disabled={pendingId === viewing.id}
						aria-label="Set as primary photo"
						title="Set as primary photo"
					>
						<Star size={20} />
					</button>
				{/if}
				{#if oncrop && croppable}
					<button
						type="button"
						class="btn-icon-touch disabled:opacity-50 {cropBusy
							? 'disabled:cursor-wait'
							: 'disabled:cursor-not-allowed'}"
						onclick={() => oncrop(viewing.id)}
						disabled={cropStatus !== 'idle' || pendingId === viewing.id}
						aria-label="Crop & rotate"
						aria-busy={cropBusy}
						title="Crop & rotate"
					>
						{#if cropBusy}
							<LoaderCircle size={20} class="animate-spin" aria-hidden="true" />
						{:else}
							<Crop size={20} aria-hidden="true" />
						{/if}
					</button>
				{/if}
				<button
					type="button"
					class="btn-icon-touch hover:text-late-red disabled:cursor-not-allowed disabled:opacity-50"
					onclick={() => ondelete(viewing.id)}
					disabled={pendingId === viewing.id}
					aria-label="Delete photo"
					title="Delete photo"
				>
					<Trash2 size={20} />
				</button>
				{#if photos.length > 1}
					<button
						type="button"
						class="btn-icon-touch"
						onclick={() => step(1)}
						aria-label="Next photo"
					>
						<ChevronRight size={22} />
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}
