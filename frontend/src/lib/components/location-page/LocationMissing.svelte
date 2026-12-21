<script lang="ts">
	/** An unknown or deleted location. */
	import { MapPin } from 'lucide-svelte';
	import EmptyDrawer from '$lib/components/EmptyDrawer.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';
</script>

<EmptyDrawer icon={MapPin}>
	<p class="text-body text-ink">This location doesn't exist any more</p>
	<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
	<a
		href={resolveNavHref('/locations')}
		class="rounded-tag px-sm py-xs text-section-tab font-bold text-brass-ink underline underline-offset-2 {FOCUS_RING}"
		>All locations</a
	>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
</EmptyDrawer>
