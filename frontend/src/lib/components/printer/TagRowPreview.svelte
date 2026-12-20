<script lang="ts">
	/**
	 * TagRowPreview - what a printed row will look like: the real label renderer's bitmap drawn
	 * dot for dot on a canvas. Takes the tag numbers (or the sample) and the roll geometry; it
	 * knows nothing about printers.
	 */
	import { DEFAULT_ROLL, type RollGeometry } from '$lib/printer/rollGeometry';
	import { SAMPLE_TAG } from '$lib/printer/tagNumber';
	import { renderTagRow, renderTestRow } from '$lib/printer/tagRow';

	interface Props {
		/** Tag values for the two labels; omit both for the Test print row (frames + sample). */
		left?: number;
		right?: number;
		roll?: RollGeometry;
	}

	let { left, right, roll = DEFAULT_ROLL }: Props = $props();

	let canvas: HTMLCanvasElement | undefined = $state();
	let failed = $state(false);

	$effect(() => {
		const target = canvas;
		const rollNow = roll;
		const isTest = left === undefined && right === undefined;
		const leftNow = left ?? SAMPLE_TAG;
		const rightNow = right ?? SAMPLE_TAG;
		if (!target) return;
		let stale = false;
		const render = isTest
			? renderTestRow(rollNow)
			: renderTagRow({ left: leftNow, right: rightNow, roll: rollNow });
		render
			.then((row) => {
				if (stale) return;
				failed = false;
				target.width = row.width;
				target.height = row.height;
				const ctx = target.getContext('2d');
				if (!ctx) return;
				const image = ctx.createImageData(row.width, row.height);
				for (let i = 0; i < row.dots.length; i++) {
					const shade = row.dots[i] ? 0 : 255;
					image.data.set([shade, shade, shade, 255], i * 4);
				}
				ctx.putImageData(image, 0, 0);
			})
			.catch(() => {
				if (!stale) failed = true;
			});
		return () => {
			stale = true;
		};
	});
</script>

{#if failed}
	<p class="font-interface text-label text-late-red" role="alert">The preview did not render.</p>
{:else}
	<canvas
		bind:this={canvas}
		class="block w-full max-w-[384px] rounded-control border border-card-edge bg-white [image-rendering:pixelated]"
		style="aspect-ratio: 384 / {roll.height}"
		aria-label="Preview of the printed row, two labels with the sample tag"
	></canvas>
{/if}
