<script lang="ts">
	/** A tile's stored photo as an image: the blob's object URL, revoked when it changes or goes. */
	let { load, alt = '' }: { load: () => Promise<Blob | null>; alt?: string } = $props();

	let url = $state<string | null>(null);

	$effect(() => {
		let own: string | null = null;
		let live = true;
		void load().then((blob) => {
			if (!live || !blob) return;
			own = URL.createObjectURL(blob);
			url = own;
		});
		return () => {
			live = false;
			if (own) URL.revokeObjectURL(own);
			url = null;
		};
	});
</script>

{#if url}
	<img src={url} {alt} class="size-full object-cover" />
{/if}
