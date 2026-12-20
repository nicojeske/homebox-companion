<script lang="ts">
	// PROTOTYPE: a Data Matrix look-alike (12x12 modules, L finder + clock track). Not a decodable code.
	let { code, size = 48, color = 'currentColor' }: { code: string; size?: number; color?: string } = $props();
	const N = 12;
	const cells = $derived.by(() => {
		let h = 2166136261;
		for (const c of code) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
		const out: [number, number][] = [];
		for (let y = 0; y < N; y++)
			for (let x = 0; x < N; x++) {
				let on: boolean;
				if (x === 0 || y === N - 1) on = true;
				else if (y === 0) on = x % 2 === 0;
				else if (x === N - 1) on = y % 2 === 1;
				else {
					h = Math.imul(h ^ (x * 31 + y), 2654435761);
					on = ((h >>> 13) & 3) > 1;
				}
				if (on) out.push([x, y]);
			}
		return out;
	});
</script>

<svg width={size} height={size} viewBox="0 0 {N} {N}" shape-rendering="crispEdges" aria-hidden="true">
	{#each cells as [x, y] (x * N + y)}<rect {x} {y} width="1" height="1" fill={color} />{/each}
</svg>
