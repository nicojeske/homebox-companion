<script lang="ts">
	/**
	 * "Show n dismissed" at the bottom of Cleanup home: every Dismissal by kind, each with Restore.
	 * It reads the list when opened (the names of what was dismissed come with it, in one call).
	 */
	import Button from '$lib/components/Button.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';
	import { showToast } from '$lib/stores/ui.svelte';
	import { errorMessage } from '$lib/utils/errorMessage';
	import type { CleanupPage, DismissedEntry } from '$lib/workflows/cleanup.svelte';

	let { page }: { page: CleanupPage } = $props();

	let open = $state(false);
	let loading = $state(false);

	async function toggle(): Promise<void> {
		open = !open;
		if (!open) return;
		loading = true;
		try {
			await page.loadDismissed();
		} catch (err) {
			showToast(`Could not read the dismissed list: ${errorMessage(err, 'try again')}`, 'error');
			open = false;
		} finally {
			loading = false;
		}
	}

	async function restore(entry: DismissedEntry): Promise<void> {
		try {
			await page.restore(entry);
		} catch (err) {
			showToast(`Could not restore: ${errorMessage(err, 'try again')}`, 'error');
		}
	}

	const byKind = $derived.by(() => {
		const groups: { label: string; entries: DismissedEntry[] }[] = [];
		for (const entry of page.dismissedEntries) {
			const label = entry.kind?.label ?? 'Other';
			let group = groups.find((g) => g.label === label);
			if (!group) groups.push((group = { label, entries: [] }));
			group.entries.push(entry);
		}
		return groups;
	});
</script>

{#if page.dismissedCount > 0 || open}
	<div class="mt-section flex flex-col gap-sm">
		<button
			type="button"
			onclick={() => void toggle()}
			aria-expanded={open}
			class="self-start rounded-control px-md font-interface text-section-tab text-brass-ink hover:underline {FOCUS_RING} min-h-touch"
		>
			{open ? 'Hide dismissed' : `Show ${page.dismissedCount} dismissed`}
		</button>

		{#if open}
			{#if loading}
				<p class="text-label text-ink-faded" role="status">Reading the dismissed list…</p>
			{:else if byKind.length === 0}
				<p class="text-label text-ink-faded">Nothing is dismissed.</p>
			{:else}
				{#each byKind as group (group.label)}
					<section aria-label="Dismissed: {group.label}" class="flex flex-col">
						<h3 class="font-interface text-label font-bold text-ink-faded">{group.label}</h3>
						<ul
							class="divide-y divide-ruled-line rounded-card border border-card-edge bg-card-stock px-md"
						>
							{#each group.entries as entry (entry.dismissals
								.map((d) => d.kind + d.subject.join())
								.join('|'))}
								<li class="flex min-h-touch items-center justify-between gap-md py-xs">
									<span class="min-w-0 truncate font-record text-typed-entry text-ink"
										>{entry.name}</span
									>
									<Button variant="text" size="sm" onclick={() => void restore(entry)}
										>Restore<span class="sr-only"> {entry.name}</span></Button
									>
								</li>
							{/each}
						</ul>
					</section>
				{/each}
			{/if}
		{/if}
	</div>
{/if}
