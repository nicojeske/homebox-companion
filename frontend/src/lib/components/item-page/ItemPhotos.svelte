<script lang="ts">
	import AttachmentGallery from '$lib/components/AttachmentGallery.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';
	import type { ItemDetail } from '$lib/types';

	/**
	 * The item's photos (today's gallery, moved as is): add, set primary, delete, and the viewer.
	 * The page opens the viewer from the card photo (`openViewer`), or brings this section into
	 * view when there is no photo yet (`reveal`).
	 */
	interface Props {
		item: ItemDetail;
	}

	let { item }: Props = $props();

	let section = $state<HTMLElement | null>(null);
	let gallery = $state<AttachmentGallery | null>(null);

	/** Open the viewer on `attachmentId` (the first photo when it is not one of the item's). */
	export function openViewer(attachmentId?: string | null): void {
		gallery?.openViewer(attachmentId);
	}

	/** Scroll the section into view and focus it (where photos are added). */
	export function reveal(): void {
		section?.scrollIntoView({ behavior: 'smooth', block: 'center' });
		section?.focus({ preventScroll: true });
	}
</script>

<section bind:this={section} tabindex="-1" class="outline-none" aria-label="Photos">
	<AttachmentGallery
		bind:this={gallery}
		itemId={item.id}
		attachments={item.attachments}
		onUpload={(file) => itemDetailWorkflow.uploadAttachment(file)}
		onSetPrimary={(id) => itemDetailWorkflow.setPrimaryAttachment(id)}
		onDelete={(id) => itemDetailWorkflow.deleteAttachment(id)}
	/>
</section>
