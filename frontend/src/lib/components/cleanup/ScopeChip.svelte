<script lang="ts">
	/** The scope chip (`?in=`): "In Kitchen › Shelf A" with × that drops the scope. */
	import { X } from 'lucide-svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';

	interface Props {
		/** Names from the Room down; null while they are unknown. */
		path: string[] | null;
		/** Where × goes: the same screen without the scope. */
		clearHref: string;
	}

	let { path, clearHref }: Props = $props();
	const label = $derived(path ? path.join(' › ') : 'one location');
</script>

<span
	class="inline-flex max-w-full items-center gap-xs rounded-control border border-card-edge bg-oak-raised pl-md font-interface text-label font-bold text-ink"
>
	<span class="min-w-0 truncate">In {label}</span>
	<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
	<a
		href={resolveNavHref(clearHref)}
		aria-label="Show everything, not only {label}"
		class="btn-icon-touch text-ink-faded hover:text-ink {FOCUS_RING}"
	>
		<X size={16} aria-hidden="true" />
	</a>
</span>
