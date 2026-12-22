<script lang="ts">
	/**
	 * Takes a photo for the open item (`LabelledPhotoAdd`). The workflow uploads it and, for an
	 * item without photos, runs the Photo fix on it.
	 */
	import LabelledPhotoAdd from '$lib/components/photos/LabelledPhotoAdd.svelte';
	import { itemDetailWorkflow } from '$lib/workflows/item-detail.svelte';

	interface Props {
		/** The mouse button's text; on touch the line above the pair of tiles. */
		label: string;
	}

	let { label }: Props = $props();
</script>

<LabelledPhotoAdd
	{label}
	busy={itemDetailWorkflow.photosUploading}
	onfiles={(files) => void itemDetailWorkflow.addPhotos(files, { photoFix: true })}
/>
