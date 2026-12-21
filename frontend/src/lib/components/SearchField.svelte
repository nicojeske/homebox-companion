<script lang="ts">
	/**
	 * The catalogue search field (DESIGN.md, Components > Bottom tabs and search; Desk layout > Top
	 * bar): raised oak, a 1px Card Edge border, 6px corners, a search icon, Faded Ink placeholder and
	 * the "/" key hint. Submitting opens Search with the query (or, for a query that is exactly a
	 * code, applies the scan rule; the Open row under the field does the same on a tap), and `/` anywhere focuses it
	 * (`$lib/navigation/shortcuts`).
	 * - `size="field"`: 50px, the phone and page field (Home).
	 * - `size="bar"`: 44px, the desktop top bar's field.
	 */
	import { Search } from 'lucide-svelte';
	import { goto } from '$app/navigation';
	import { resolveNavHref } from '$lib/navigation/config';
	import { registerSearchTarget, searchQuery } from '$lib/navigation/shortcuts';
	import OpenCodeRow from '$lib/components/OpenCodeRow.svelte';
	import { openTypedCode } from '$lib/scan/openTypedCode';
	import { typedCodeOf } from '$lib/scan/typedCode';

	interface Props {
		value?: string;
		size?: 'field' | 'bar';
		/** The top bar's field: `/` prefers it over a page's own field. */
		primary?: boolean;
		/** Show the "/" key hint while the field is empty and not focused. */
		hint?: boolean;
		class?: string;
	}

	let {
		value = $bindable(''),
		size = 'field',
		primary = false,
		hint = true,
		class: className = '',
	}: Props = $props();

	let input = $state<HTMLInputElement | null>(null);
	let focused = $state(false);

	$effect(() => (input ? registerSearchTarget(input, { primary }) : undefined));

	function submit(e: SubmitEvent) {
		e.preventDefault();
		// A query that is exactly a code applies the scan rule instead of searching.
		if (typedCodeOf(value)) {
			void openTypedCode(value);
			input?.blur();
			return;
		}
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved via resolveNavHref()
		void goto(resolveNavHref('/search') + searchQuery(value));
		input?.blur();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') input?.blur();
	}
</script>

<form role="search" class="relative {className}" onsubmit={submit}>
	<Search
		size={18}
		class="pointer-events-none absolute left-md top-1/2 -translate-y-1/2 text-ink-faded"
		aria-hidden="true"
	/>
	<input
		bind:this={input}
		bind:value
		type="text"
		enterkeyhint="search"
		autocomplete="off"
		placeholder="Search the catalogue"
		aria-label="Search the catalogue"
		aria-keyshortcuts="/"
		onfocus={() => (focused = true)}
		onblur={() => (focused = false)}
		onkeydown={handleKeydown}
		class="w-full rounded-control border border-card-edge bg-oak-raised pl-field-icon font-interface text-body text-ink placeholder:text-ink-faded focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-brass-ink {size ===
		'bar'
			? 'min-h-touch'
			: 'min-h-search-field'} {hint ? 'pr-touch' : 'pr-md'}"
	/>
	{#if hint && !focused && !value}
		<kbd
			class="kbd pointer-events-none absolute right-md top-1/2 -translate-y-1/2"
			aria-hidden="true">/</kbd
		>
	{/if}
	<!-- The Open row hangs under the field, above whatever follows. -->
	<OpenCodeRow query={value} class="absolute left-0 top-full z-40 mt-xs shadow-card-lift" />
</form>
