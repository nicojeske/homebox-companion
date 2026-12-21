<script lang="ts">
	import { X } from 'lucide-svelte';
	import { borrowers } from '$lib/api/borrowers';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { visibleSuggestions } from '$lib/utils/lendForm';

	/**
	 * The Borrower field of the Lend forms: the typed name plus the past Borrowers as chips (from
	 * the shared Borrower list, most recently used first; × removes one from the list). The
	 * spelling rule (a known Borrower's spelling wins) is the server's, applied when the loan is
	 * written. Used by the Lend sheet and the Move task's Lend to tab.
	 */
	interface Props {
		value: string;
		/** Suggestions are read while the form is showing. */
		active: boolean;
		id: string;
		label?: string;
	}

	let { value = $bindable(), active, id, label = 'Lent to' }: Props = $props();

	let suggestions = $state<string[]>([]);
	const shown = $derived(visibleSuggestions(suggestions, value));

	// Suggestions follow what is typed (names containing it, most recently used first).
	$effect(() => {
		if (!active) {
			suggestions = [];
			return;
		}
		const typed = value;
		const controller = new AbortController();
		const timer = setTimeout(() => {
			borrowers
				.suggest(typed.trim(), controller.signal)
				.then((names) => {
					if (!controller.signal.aborted) suggestions = names;
				})
				.catch(() => {
					// No suggestions is fine: the name can still be typed.
				});
		}, 120);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});

	async function removeSuggestion(name: string): Promise<void> {
		suggestions = suggestions.filter((n) => n !== name);
		await borrowers.remove(name).catch(() => {
			// Offered again on the next read; nothing else to undo.
		});
	}
</script>

<div class="space-y-xs">
	<label for={id} class="block text-label font-bold">{label}</label>
	<input {id} class="input" type="text" autocomplete="off" placeholder="Who has it?" bind:value />
	{#if shown.length > 0}
		<ul class="flex flex-wrap gap-sm pt-xs" aria-label="Past borrowers">
			{#each shown as name (name)}
				<li
					class="inline-flex items-center rounded-control border border-card-edge bg-oak-raised font-interface text-section-tab font-bold text-ink"
				>
					<button
						type="button"
						class="min-h-touch rounded-control pl-gutter pr-xs {FOCUS_RING}"
						onclick={() => (value = name)}>{name}</button
					>
					<button
						type="button"
						class="flex min-h-touch min-w-touch items-center justify-center rounded-control text-ink-faded hover:text-ink {FOCUS_RING}"
						aria-label="Remove {name} from the list"
						onclick={() => void removeSuggestion(name)}
					>
						<X size={14} aria-hidden="true" />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>
