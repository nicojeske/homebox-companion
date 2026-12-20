<script lang="ts">
	/**
	 * AttachmentGallery - photo gallery for an existing Homebox item
	 *
	 * Unlike ImagesPanel (built for in-progress capture sessions, binding a local
	 * `File[]`), this operates on server-side attachments that already have IDs -
	 * upload/set-primary/delete are each a round trip, delegated to the parent via
	 * callbacks (matching the workflow-owns-state rule: this component never talks
	 * to the API directly).
	 */
	import { onDestroy, tick } from 'svelte';
	import { ChevronLeft, ChevronRight, ImageIcon, Star, Trash2, Upload, X } from 'lucide-svelte';
	import { items as itemsApi, type BlobUrlResult } from '$lib/api';
	import { createLogger } from '$lib/utils/logger';
	import type { ItemAttachmentRef } from '$lib/types';
	import Loader from './Loader.svelte';
	import { stepPhoto } from './gallery';
	import { FOCUS_RING } from './partStyles';

	const log = createLogger({ prefix: 'AttachmentGallery' });

	interface Props {
		itemId: string;
		attachments: ItemAttachmentRef[];
		disabled?: boolean;
		onUpload: (file: File) => Promise<boolean>;
		onSetPrimary: (attachmentId: string) => Promise<boolean>;
		onDelete: (attachmentId: string) => Promise<boolean>;
	}

	let { itemId, attachments, disabled = false, onUpload, onSetPrimary, onDelete }: Props = $props();

	// Thumbnail blob URLs, keyed by attachment ID (revoked on destroy / when an attachment is gone)
	let thumbnailUrls = $state<Record<string, string>>({});
	let thumbnailRevokes: Record<string, () => void> = {};

	let fileInput: HTMLInputElement | undefined = $state();
	let uploading = $state(false);
	/** Attachment ID currently being set-primary'd or deleted, to disable its own buttons only. */
	let pendingId = $state<string | null>(null);

	onDestroy(() => {
		for (const revoke of Object.values(thumbnailRevokes)) revoke();
		viewRevoke?.();
	});

	// ---------------------------------------------------------------------------
	// Viewer: one photo at a time, full screen on a dark ground (the photo is never tinted).
	// Opened from a thumbnail here, or by the page (`openViewer`) from the card photo.
	// ---------------------------------------------------------------------------

	let viewingId = $state<string | null>(null);
	let viewUrl = $state<string | null>(null);
	let viewRevoke: (() => void) | null = null;
	let closeButton = $state<HTMLButtonElement | null>(null);
	let returnFocus: HTMLElement | null = null;

	const photoIds = $derived(attachments.map((a) => a.id));
	const viewIndex = $derived(viewingId ? photoIds.indexOf(viewingId) : -1);
	const viewing = $derived(viewIndex === -1 ? null : attachments[viewIndex]);

	/** Open the viewer on `attachmentId` (the first photo when it is not in the gallery). */
	export function openViewer(attachmentId?: string | null): void {
		const id =
			attachmentId && photoIds.includes(attachmentId) ? attachmentId : (photoIds[0] ?? null);
		if (!id) return;
		returnFocus = document.activeElement as HTMLElement | null;
		viewingId = id;
		void tick().then(() => closeButton?.focus());
	}

	function closeViewer(): void {
		viewingId = null;
		returnFocus?.focus();
		returnFocus = null;
	}

	function step(delta: number): void {
		if (viewingId) viewingId = stepPhoto(photoIds, viewingId, delta);
	}

	// The viewer loads a larger rendition of the photo it shows; the thumbnail stands in meanwhile.
	$effect(() => {
		const id = viewingId;
		viewRevoke?.();
		viewRevoke = null;
		viewUrl = null;
		if (!id) return;
		let cancelled = false;
		itemsApi
			.getThumbnail(itemId, id, { width: 1024 })
			.then((result: BlobUrlResult) => {
				if (cancelled) return result.revoke();
				viewRevoke = result.revoke;
				viewUrl = result.url;
			})
			.catch((err) => log.debug(`Failed to load photo ${id} for the viewer:`, err));
		return () => {
			cancelled = true;
		};
	});

	// A deleted photo closes the viewer
	$effect(() => {
		if (viewingId && !photoIds.includes(viewingId)) viewingId = null;
	});

	function handleViewerKeydown(e: KeyboardEvent): void {
		if (!viewingId) return;
		if (e.key === 'Escape') closeViewer();
		else if (e.key === 'ArrowRight') step(1);
		else if (e.key === 'ArrowLeft') step(-1);
	}

	// Load thumbnails for newly-seen attachments; revoke ones that disappeared (e.g. after delete).
	$effect(() => {
		const currentIds = new Set(attachments.map((a) => a.id));

		for (const attachment of attachments) {
			if (!(attachment.id in thumbnailUrls)) loadThumbnail(attachment.id);
		}

		for (const id of Object.keys(thumbnailUrls)) {
			if (!currentIds.has(id)) {
				thumbnailRevokes[id]?.();
				delete thumbnailRevokes[id];
				const next = { ...thumbnailUrls };
				delete next[id];
				thumbnailUrls = next;
			}
		}
	});

	function loadThumbnail(attachmentId: string): void {
		itemsApi
			.getThumbnail(itemId, attachmentId, { width: 512 })
			.then((result: BlobUrlResult) => {
				thumbnailRevokes[attachmentId]?.();
				thumbnailUrls = { ...thumbnailUrls, [attachmentId]: result.url };
				thumbnailRevokes[attachmentId] = result.revoke;
			})
			.catch((err) => {
				log.debug(`Failed to load thumbnail for attachment ${attachmentId}:`, err);
			});
	}

	function handleFileSelect(e: Event): void {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0];
		input.value = ''; // allow re-selecting the same file later
		if (!file) return;
		void handleUpload(file);
	}

	async function handleUpload(file: File): Promise<void> {
		uploading = true;
		try {
			await onUpload(file);
		} finally {
			uploading = false;
		}
	}

	async function handleSetPrimary(attachmentId: string): Promise<void> {
		pendingId = attachmentId;
		try {
			await onSetPrimary(attachmentId);
		} finally {
			pendingId = null;
		}
	}

	async function handleDelete(attachmentId: string): Promise<void> {
		pendingId = attachmentId;
		try {
			await onDelete(attachmentId);
		} finally {
			pendingId = null;
		}
	}
</script>

<svelte:window onkeydown={handleViewerKeydown} />

<div class="space-y-md font-interface text-ink">
	<div class="flex items-center justify-between">
		<span class="label">Photos</span>
		{#if !disabled}
			<button
				type="button"
				class="label-chip-ai"
				onclick={() => fileInput?.click()}
				disabled={uploading}
			>
				<Upload size={14} />
				{uploading ? 'Uploading…' : 'Add Photo'}
			</button>
			<input
				bind:this={fileInput}
				type="file"
				accept="image/*"
				class="hidden"
				onchange={handleFileSelect}
			/>
		{/if}
	</div>

	{#if attachments.length === 0}
		<div
			class="flex flex-col items-center justify-center gap-sm rounded-card border border-dashed border-ink-pencil py-section text-ink-faded"
		>
			<ImageIcon size={28} />
			<p class="text-label">No photos yet</p>
		</div>
	{:else}
		<div class="grid grid-cols-3 gap-sm sm:grid-cols-4">
			{#each attachments as attachment (attachment.id)}
				<div class="group relative aspect-square">
					<button
						type="button"
						class="block h-full w-full rounded-tag {FOCUS_RING}"
						onclick={() => openViewer(attachment.id)}
						aria-label="View photo {attachment.title}"
					>
						{#if thumbnailUrls[attachment.id]}
							<img
								src={thumbnailUrls[attachment.id]}
								alt={attachment.title}
								class="h-full w-full rounded-tag object-cover"
							/>
						{:else}
							<span
								class="grid h-full w-full place-items-center rounded-tag bg-tab-ledge text-ink-faded"
								aria-hidden="true"
							>
								<ImageIcon size={24} />
							</span>
						{/if}
					</button>

					{#if attachment.primary}
						<div
							data-theme="night"
							class="absolute left-xs top-xs rounded-round bg-oak/80 p-xs"
							title="Primary photo"
						>
							<Star size={12} class="fill-current text-ink" />
						</div>
					{/if}

					{#if !disabled}
						<div
							data-theme="night"
							class="absolute inset-x-0 bottom-0 flex items-center justify-center gap-xs rounded-b-tag bg-oak/80 p-xs opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100"
						>
							{#if !attachment.primary}
								<button
									type="button"
									class="btn-icon-touch disabled:cursor-not-allowed disabled:opacity-50"
									onclick={() => handleSetPrimary(attachment.id)}
									disabled={pendingId === attachment.id}
									aria-label="Set as primary photo"
									title="Set as primary photo"
								>
									<Star size={16} />
								</button>
							{/if}
							<button
								type="button"
								class="btn-icon-touch hover:text-late-red disabled:cursor-not-allowed disabled:opacity-50"
								onclick={() => handleDelete(attachment.id)}
								disabled={pendingId === attachment.id}
								aria-label="Delete photo"
								title="Delete photo"
							>
								<Trash2 size={16} />
							</button>
						</div>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
</div>

{#if viewing}
	<!-- Photo viewer: stays dark in both themes around the photo, never on it -->
	<div
		data-theme="night"
		role="dialog"
		aria-modal="true"
		aria-label="Photo {viewIndex + 1} of {attachments.length}"
		class="fixed inset-0 z-modal flex flex-col bg-oak font-interface text-ink"
	>
		<div class="pt-safe flex items-center justify-between gap-md border-b border-card-edge px-lg">
			<p class="min-h-touch truncate py-md text-label tabular-nums text-ink-faded">
				Photo {viewIndex + 1} of {attachments.length}
			</p>
			<button
				bind:this={closeButton}
				type="button"
				class="btn-icon-touch -mr-sm"
				onclick={closeViewer}
				aria-label="Close photo"
			>
				<X size={20} />
			</button>
		</div>
		<div class="grid min-h-0 flex-1 place-items-center p-lg">
			{#if viewUrl ?? thumbnailUrls[viewing.id]}
				<img
					src={viewUrl ?? thumbnailUrls[viewing.id]}
					alt={viewing.title}
					class="max-h-full max-w-full rounded-tag object-contain"
				/>
			{:else}
				<Loader message="Loading photo…" />
			{/if}
		</div>
		{#if attachments.length > 1}
			<div
				class="pb-safe flex items-center justify-center gap-section border-t border-card-edge p-sm"
			>
				<button
					type="button"
					class="btn-icon-touch"
					onclick={() => step(-1)}
					aria-label="Previous photo"
				>
					<ChevronLeft size={22} />
				</button>
				<button
					type="button"
					class="btn-icon-touch"
					onclick={() => step(1)}
					aria-label="Next photo"
				>
					<ChevronRight size={22} />
				</button>
			</div>
		{/if}
	</div>
{/if}
