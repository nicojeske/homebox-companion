<script lang="ts">
	/** A link to a location's page (`/locations/<id>`). */
	import type { Snippet } from 'svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { resolveNavHref } from '$lib/navigation/config';

	interface Props {
		id: string;
		class?: string;
		children: Snippet;
	}

	let { id, class: className = '', children }: Props = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
<a href={resolveNavHref(`/locations/${id}`)} class="rounded-tag {className} {FOCUS_RING}">
	{@render children()}
</a>
<!-- eslint-enable svelte/no-navigation-without-resolve -->
