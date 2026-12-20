<script lang="ts">
	import { ExternalLink, ScanLine, Printer, Check, LoaderCircle } from 'lucide-svelte';
	import { onMount } from 'svelte';
	import Modal from './Modal.svelte';
	import ItemPhoto from './ItemPhoto.svelte';
	import { FOCUS_RING, TOUCH_HIT_AREA } from './partStyles';
	import { tagStore } from '$lib/stores/tags.svelte';
	import { settingsService } from '$lib/workflows/settings.svelte';
	import { getConfig } from '$lib/api/settings';
	import { items as itemsApi } from '$lib/api/index';

	interface CreatedItem {
		id: string;
		name: string;
		thumbnail?: string;
		tag_ids?: string[];
	}

	interface Props {
		items: CreatedItem[];
		open: boolean;
		onclose: () => void;
		/** Called when user wants to scan sub-items for a specific parent */
		onScanSubItems?: (id: string, name: string) => void;
	}

	let { items, open = $bindable(), onclose, onScanSubItems }: Props = $props();

	/** Homebox base URL for constructing item links */
	let homeboxUrl = $state<string | null>(null);

	/** Whether server-side label printing is enabled (HBC_PRINT_ENABLED) */
	let printEnabled = $state(false);

	/** Track print status per item: 'idle' | 'printing' | 'success' | 'error' */
	let printStatus = $state<Record<string, 'idle' | 'printing' | 'success' | 'error'>>({});

	onMount(async () => {
		// Use cached config if available, otherwise fetch
		if (settingsService.config?.homebox_url) {
			homeboxUrl = settingsService.config.homebox_url;
			printEnabled = settingsService.config.print_enabled;
		} else {
			try {
				const config = await getConfig();
				homeboxUrl = config.homebox_url;
				printEnabled = config.print_enabled;
			} catch {
				// Non-critical: links just won't work
			}
		}
		// Ensure tags are loaded for label resolution
		await tagStore.fetchTags();

		// Initialize print status for all items
		const initial: Record<string, 'idle' | 'printing' | 'success' | 'error'> = {};
		items.forEach((item) => {
			initial[item.id] = 'idle';
		});
		printStatus = initial;
	});

	/** Get the Homebox URL for an item */
	function getItemUrl(itemId: string): string | null {
		if (!homeboxUrl) return null;
		// Remove trailing slash if present
		const base = homeboxUrl.replace(/\/$/, '');
		return `${base}/item/${itemId}`;
	}

	/** Resolve a tag ID to its name */
	function getTagName(tagId: string): string | undefined {
		return tagStore.getTagName(tagId);
	}

	/** Print a label for an item */
	async function handlePrintLabel(itemId: string) {
		printStatus = { ...printStatus, [itemId]: 'printing' };

		try {
			await itemsApi.printLabel(itemId);
			printStatus = { ...printStatus, [itemId]: 'success' };

			// Reset to idle after 2.5 seconds so user can print again
			setTimeout(() => {
				printStatus = { ...printStatus, [itemId]: 'idle' };
			}, 2500);
		} catch {
			printStatus = { ...printStatus, [itemId]: 'error' };

			// Reset to idle after 3 seconds
			setTimeout(() => {
				printStatus = { ...printStatus, [itemId]: 'idle' };
			}, 3000);
		}
	}
</script>

<Modal bind:open title="Created items" {onclose}>
	<div class="font-interface">
		{#if items.length === 0}
			<p class="py-isolate text-center text-body text-ink-faded">No items created</p>
		{:else}
			<ul class="-mx-md max-h-80 divide-y divide-ruled-line overflow-y-auto">
				{#each items as item (item.id)}
					{@const itemUrl = getItemUrl(item.id)}
					<li class="px-md py-[10px]">
						<div class="flex items-center gap-md">
							<ItemPhoto src={item.thumbnail} alt={item.name} size="entry" />

							<!-- Name -->
							<div class="min-w-0 flex-1">
								<span class="line-clamp-2 font-record text-typed-entry text-ink">{item.name}</span>
							</div>

							<!-- Actions -->
							<div class="flex shrink-0 items-center">
								{#if printEnabled}
									<!-- Print Label -->
									<button
										type="button"
										class="flex min-h-touch min-w-touch items-center justify-center rounded-control transition-colors {FOCUS_RING}
										{printStatus[item.id] === 'success'
											? 'text-ok-green'
											: printStatus[item.id] === 'error'
												? 'text-late-red'
												: printStatus[item.id] === 'printing'
													? 'text-ink-pencil'
													: 'text-ink-faded hover:text-brass-ink'}"
										title={printStatus[item.id] === 'success'
											? 'Printed!'
											: printStatus[item.id] === 'error'
												? 'Print failed'
												: 'Print label'}
										aria-label={printStatus[item.id] === 'success'
											? 'Printed'
											: printStatus[item.id] === 'error'
												? 'Print failed'
												: 'Print label'}
										onclick={() => handlePrintLabel(item.id)}
										disabled={printStatus[item.id] === 'printing'}
									>
										{#if printStatus[item.id] === 'printing'}
											<LoaderCircle size={18} class="animate-spin" />
										{:else if printStatus[item.id] === 'success'}
											<Check size={18} />
										{:else}
											<Printer size={18} />
										{/if}
									</button>
								{/if}

								{#if itemUrl}
									<!-- eslint-disable svelte/no-navigation-without-resolve -- External URL, not an app route -->
									<a
										href={itemUrl}
										target="_blank"
										rel="noopener noreferrer"
										class="flex min-h-touch min-w-touch items-center justify-center rounded-control text-ink-faded transition-colors hover:text-brass-ink {FOCUS_RING}"
										title="Open in Homebox"
										aria-label="Open in Homebox"
									>
										<!-- eslint-enable svelte/no-navigation-without-resolve -->
										<ExternalLink size={18} />
									</a>
								{/if}
							</div>
						</div>

						<!-- Bottom row: tags + scan action -->
						<!-- pl-[54px] = 42px photo + 12px gap, aligns with item name -->
						{#if (item.tag_ids && item.tag_ids.length > 0) || onScanSubItems}
							<div class="mt-sm flex flex-wrap items-center gap-sm pl-[54px]">
								{#if item.tag_ids}
									{#each item.tag_ids as tagId (tagId)}
										{@const tagName = getTagName(tagId)}
										{#if tagName}
											<span
												class="rounded-tag border border-card-edge bg-oak-raised px-sm py-hairline text-label text-ink-faded"
											>
												{tagName}
											</span>
										{/if}
									{/each}
								{/if}
								{#if onScanSubItems}
									<button
										type="button"
										class="relative ml-auto flex items-center gap-xs rounded-control px-sm py-xs text-label font-bold text-brass-ink transition-colors hover:bg-brass-ink/10 {FOCUS_RING} {TOUCH_HIT_AREA}"
										onclick={() => onScanSubItems(item.id, item.name)}
									>
										<ScanLine size={14} />
										<span>Scan sub-items</span>
									</button>
								{/if}
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</Modal>
