<script lang="ts">
	/**
	 * TagRowPreview - what a printed row will look like: the real label renderer's bitmap drawn
	 * dot for dot on a canvas. Takes the tag numbers (or the sample) and the roll geometry; it
	 * knows nothing about printers. The renderer loads on demand (it brings the Data Matrix
	 * encoder and the font), as it does for printing.
	 */
	import { DEFAULT_ROLL, HEAD_DOTS, type RollGeometry } from '$lib/printer/rollGeometry';
	import { SAMPLE_TAG } from '$lib/printer/tagNumber';
	import { formatAssetId } from '$lib/utils/assetId';

	interface Props {
		/** Tag values for the two labels; omit both for the Test print row (frames + sample). */
		left?: number;
		right?: number;
		roll?: RollGeometry;
	}

	let { left, right, roll = DEFAULT_ROLL }: Props = $props();

	let canvas: HTMLCanvasElement | undefined = $state();
	let failed = $state(false);

	const label = $derived(
		left === undefined && right === undefined
			? 'Preview of the printed row: two labels with the sample tag'
			: `Preview of the printed row: tags ${formatAssetId(left ?? SAMPLE_TAG)} and ${formatAssetId(right ?? SAMPLE_TAG)}`
	);

	/**
	 * The label paper, not a theme surface: printed dots are black on white in both themes, like
	 * the roll itself (the same exception as CANVAS_COLORS for drawing on a canvas).
	 */
	const PAPER = 255;
	const DOT = 0;

	$effect(() => {
		const target = canvas;
		const rollNow = roll;
		const leftNow = left;
		const rightNow = right;
		if (!target) return;
		let stale = false;
		import('$lib/printer/tagRow')
			.then(({ renderTagRow, renderTestRow }) =>
				leftNow === undefined && rightNow === undefined
					? renderTestRow(rollNow)
					: renderTagRow({
							left: leftNow ?? SAMPLE_TAG,
							right: rightNow ?? SAMPLE_TAG,
							roll: rollNow,
						})
			)
			.then((row) => {
				if (stale) return;
				failed = false;
				target.width = row.width;
				target.height = row.height;
				const ctx = target.getContext('2d');
				if (!ctx) return;
				const image = ctx.createImageData(row.width, row.height);
				for (let i = 0; i < row.dots.length; i++) {
					const shade = row.dots[i] ? DOT : PAPER;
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
	<!-- bg-white: the label paper (see PAPER above), deliberately the same in both themes. -->
	<!-- eslint-disable design/no-raw-colour -->
	<canvas
		bind:this={canvas}
		class="block w-full max-w-print-head rounded-control border border-card-edge bg-white [image-rendering:pixelated]"
		style="aspect-ratio: {HEAD_DOTS} / {roll.height}"
		aria-label={label}
	></canvas>
	<!-- eslint-enable design/no-raw-colour -->
{/if}
