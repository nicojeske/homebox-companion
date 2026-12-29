<script lang="ts">
	import { thumbCrop, type ThumbBox } from '$lib/shelf/thumbBox';

	/**
	 * A tile's stored photo as an image: the blob's object URL, revoked when it changes or goes.
	 * With `box`, the square around that part of it is shown (the frame must be square).
	 */
	interface Props {
		load: () => Promise<Blob | null>;
		alt?: string;
		box?: ThumbBox | null;
	}
	let { load, alt = '', box = null }: Props = $props();

	let natural = $state<{ width: number; height: number } | null>(null);
	const crop = $derived(box && natural ? thumbCrop(box, natural.width, natural.height) : null);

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
	<img
		src={url}
		{alt}
		class={crop ? 'relative h-auto max-w-none' : 'size-full object-cover'}
		style:width={crop ? `${crop.width}%` : null}
		style:left={crop ? `${crop.left}%` : null}
		style:top={crop ? `${crop.top}%` : null}
		onload={(e) => {
			const img = e.currentTarget as HTMLImageElement;
			natural = { width: img.naturalWidth, height: img.naturalHeight };
		}}
	/>
{/if}
