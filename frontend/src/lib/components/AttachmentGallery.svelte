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
	import { onDestroy } from 'svelte';
	import { ImageIcon, Star, Trash2, Upload } from 'lucide-svelte';
	import { items as itemsApi, type BlobUrlResult } from '$lib/api';
	import { createLogger } from '$lib/utils/logger';
	import type { ItemAttachmentRef } from '$lib/types';
	import { FOCUS_RING, TOUCH_HIT_AREA } from './partStyles';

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
	});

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

<div class="space-y-md font-interface text-ink">
	<div class="flex items-center justify-between">
		<span class="label">Photos</span>
		{#if !disabled}
			<button
				type="button"
				class="relative inline-flex min-h-9 items-center gap-[6px] rounded-control border border-dashed border-ink-pencil bg-oak-raised px-gutter text-section-tab text-ink-faded transition-colors hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 {FOCUS_RING} {TOUCH_HIT_AREA}"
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
					{#if thumbnailUrls[attachment.id]}
						<img
							src={thumbnailUrls[attachment.id]}
							alt={attachment.title}
							class="h-full w-full rounded-tag object-cover"
						/>
					{:else}
						<div
							class="grid h-full w-full place-items-center rounded-tag bg-tab-ledge text-ink-faded"
							aria-hidden="true"
						>
							<ImageIcon size={24} />
						</div>
					{/if}

					{#if attachment.primary}
						<div
							data-theme="night"
							class="absolute left-xs top-xs rounded-round bg-oak/80 p-xs"
							title="Primary photo"
						>
							<Star size={12} class="fill-current text-brass-ink" />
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
