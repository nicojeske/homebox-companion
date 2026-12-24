<script lang="ts">
	/** Crop & rotate on the camera shot that waits for an answer (`cameraShot`). Mounted once, by the root layout. */
	import { cameraShot } from '$lib/photos/cameraShot.svelte';
	import CropRotateEditor from './CropRotateEditor.svelte';
</script>

{#if cameraShot.file}
	{@const shot = cameraShot.file}
	<CropRotateEditor
		file={shot}
		onsave={(file) => cameraShot.finish(file)}
		onkeep={() => cameraShot.finish(shot)}
		oncancel={() => cameraShot.finish(null)}
	/>
{/if}
