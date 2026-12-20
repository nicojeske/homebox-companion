<script lang="ts">
	// PROTOTYPE: shared bottom tabs for the round-4 catalogue variations.
	import { House, Search, ScanLine, ListChecks, Ellipsis } from 'lucide-svelte';
	let { active = '' }: { active?: string } = $props();
</script>

<nav class="tabs">
	<button class:on={active === 'home'}><House size={22} strokeWidth={2} /><span>Home</span></button>
	<button><Search size={22} strokeWidth={2} /><span>Search</span></button>
	<button class="scan" aria-label="Scan"><span class="disc"><ScanLine size={28} strokeWidth={2.5} /></span></button>
	<button><span class="badge-wrap"><ListChecks size={22} strokeWidth={2} /><b class="count">12</b></span><span>Cleanup</span></button>
	<button><span class="badge-wrap"><Ellipsis size={22} strokeWidth={2} /><b class="dot"></b></span><span>More</span></button>
</nav>
