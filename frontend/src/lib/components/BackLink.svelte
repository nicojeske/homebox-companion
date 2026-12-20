<script lang="ts">
	import { ChevronLeft } from 'lucide-svelte';
	import { resolveNavHref } from '$lib/navigation/config';

	interface Props {
		href: string;
		label?: string;
		onclick?: () => void;
		disabled?: boolean;
	}

	let { href, label = 'Go back', onclick, disabled = false }: Props = $props();

	function handleClick(e: MouseEvent) {
		if (disabled) {
			e.preventDefault();
			return;
		}
		if (onclick) {
			e.preventDefault();
			onclick();
		}
	}
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved via resolveNavHref() -->
<a
	href={resolveNavHref(href)}
	class="group relative mb-lg inline-flex min-h-9 items-center gap-xs rounded-control px-md font-interface text-section-tab transition-colors after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink {disabled
		? 'cursor-not-allowed text-ink-pencil opacity-50'
		: 'text-ink-faded hover:bg-oak-raised hover:text-ink'}"
	onclick={handleClick}
	aria-disabled={disabled}
>
	<ChevronLeft
		class="transition-transform duration-200 {disabled ? '' : 'group-hover:-translate-x-0.5'}"
		size={16}
	/>
	<span>{label}</span>
</a>
