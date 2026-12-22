<script lang="ts">
	/** Test stand-in for the Crop & rotate editor: names the file it got; Save hands back an edit. */
	let {
		file,
		onsave,
		oncancel,
	}: { file: File; onsave: (file: File) => void; oncancel: () => void } = $props();
</script>

<div role="dialog" aria-label="Crop & rotate editor" data-file={file.name}>
	<button
		type="button"
		onclick={() => onsave(new File(['edited'], file.name, { type: 'image/jpeg' }))}>Save</button
	>
	<button type="button" onclick={oncancel}>Cancel</button>
</div>
