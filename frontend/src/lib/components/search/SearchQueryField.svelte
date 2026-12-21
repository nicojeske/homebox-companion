<script lang="ts">
	/**
	 * Search's field (spec #41, Search screen > Top): the catalogue field's look (raised oak, 50px,
	 * a search icon), typing searches after the debounce (`searchState.type`), `/` focuses it, and
	 * it is focused when Search opens with an empty query. On touch devices the Scan button sits
	 * beside it. The typed-code row hangs first under it: "Open 001-281 · what it is"; Enter on a
	 * query that is exactly a code applies the scan rule.
	 */
	import { ScanLine, Search, X } from 'lucide-svelte';
	import OpenCodeRow from '$lib/components/OpenCodeRow.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { registerSearchTarget } from '$lib/navigation/shortcuts';
	import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
	import { openTypedCode } from '$lib/scan/openTypedCode';
	import { typedCodeOf } from '$lib/scan/typedCode';
	import { device } from '$lib/stores/device.svelte';
	import { searchState } from '$lib/search/searchState.svelte';

	let input = $state<HTMLInputElement | null>(null);

	$effect(() => (input ? registerSearchTarget(input) : undefined));

	// Search opening with an empty query focuses the field: SvelteKit's focus reset after the
	// navigation honours `autofocus`.
	const autofocus = !searchState.text;

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			e.preventDefault();
			if (typedCodeOf(searchState.text)) void openTypedCode(searchState.text);
			else searchState.submit();
		} else if (e.key === 'Escape') {
			input?.blur();
		}
	}

	function clear() {
		searchState.clear();
		input?.focus();
	}
</script>

<div class="flex flex-col gap-sm">
	<div class="flex items-center gap-sm">
		<div role="search" class="relative min-w-0 flex-1">
			<Search
				size={18}
				class="pointer-events-none absolute left-md top-1/2 -translate-y-1/2 text-ink-faded"
				aria-hidden="true"
			/>
			<!-- svelte-ignore a11y_autofocus (the spec: Search opens with the field focused) -->
			<input
				bind:this={input}
				{autofocus}
				value={searchState.text}
				oninput={(e) => searchState.type(e.currentTarget.value)}
				onkeydown={handleKeydown}
				type="text"
				enterkeyhint="search"
				autocomplete="off"
				placeholder="Search the catalogue"
				aria-label="Search the catalogue"
				aria-keyshortcuts="/"
				class="min-h-search-field w-full rounded-control border border-card-edge bg-oak-raised pl-[42px] pr-touch font-interface text-body text-ink placeholder:text-ink-faded focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-brass-ink"
			/>
			{#if searchState.text}
				<button
					type="button"
					onclick={clear}
					class="absolute inset-y-0 right-0 flex min-w-touch items-center justify-center text-ink-faded hover:text-ink {FOCUS_RING}"
					aria-label="Clear search"
				>
					<X size={18} />
				</button>
			{/if}
		</div>
		{#if device.isTouch}
			<button
				type="button"
				onclick={() => cameraScan.open()}
				aria-label="Scan a code"
				title="Scan a code"
				class="flex min-h-search-field min-w-touch shrink-0 items-center justify-center rounded-control border border-card-edge bg-oak-raised text-ink transition-colors hover:border-ink-pencil {FOCUS_RING}"
			>
				<ScanLine size={20} />
			</button>
		{/if}
	</div>
	<OpenCodeRow query={searchState.text} />
</div>
