<script lang="ts">
	// PROTOTYPE: a number built from square modules on a 5x7 grid; modules assemble one by one.
	let { text, m = 6, color = 'currentColor', animate = true }: { text: string; m?: number; color?: string; animate?: boolean } = $props();
	const G: Record<string, string[]> = {
		'0': ['11111', '10001', '10001', '10001', '10001', '10001', '11111'],
		'1': ['01100', '00100', '00100', '00100', '00100', '00100', '01110'],
		'2': ['11111', '00001', '00001', '11111', '10000', '10000', '11111'],
		'3': ['11111', '00001', '00001', '01111', '00001', '00001', '11111'],
		'4': ['10001', '10001', '10001', '11111', '00001', '00001', '00001'],
		'5': ['11111', '10000', '10000', '11111', '00001', '00001', '11111'],
		'6': ['11111', '10000', '10000', '11111', '10001', '10001', '11111'],
		'7': ['11111', '00001', '00001', '00001', '00001', '00001', '00001'],
		'8': ['11111', '10001', '10001', '11111', '10001', '10001', '11111'],
		'9': ['11111', '10001', '10001', '11111', '00001', '00001', '11111'],
		'-': ['000', '000', '000', '111', '000', '000', '000'],
		'/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
		' ': ['00', '00', '00', '00', '00', '00', '00']
	};
	const cells = $derived.by(() => {
		const out: { x: number; y: number; i: number }[] = [];
		let ox = 0;
		let i = 0;
		for (const ch of text) {
			const g = G[ch] ?? G[' '];
			for (let y = 0; y < 7; y++) for (let x = 0; x < g[y].length; x++) if (g[y][x] === '1') out.push({ x: ox + x, y, i: i++ });
			ox += g[0].length + 1;
		}
		return { out, w: Math.max(ox - 1, 1) };
	});
</script>

<svg class="modnum" class:animate width={cells.w * m} height={7 * m} viewBox="0 0 {cells.w} 7" shape-rendering="crispEdges" role="img" aria-label={text}>
	{#each cells.out as c (c.x * 10 + c.y)}
		<rect x={c.x} y={c.y} width="1" height="1" fill={color} style="animation-delay:{(c.i * 9) % 420}ms" />
	{/each}
</svg>

<style>
	.modnum { display: inline-block; vertical-align: baseline; }
	.animate rect { animation: on 260ms cubic-bezier(0.16, 1, 0.3, 1) both; transform-box: fill-box; transform-origin: center; }
	@keyframes on { from { opacity: 0; transform: scale(0.2); } }
	@media (prefers-reduced-motion: reduce) { .animate rect { animation: none; } }
</style>
