<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { Check, Plus, Tag as TagIcon, X } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import { DASHED_CHIP, FOCUS_RING, TOUCH_HIT_AREA } from '$lib/components/partStyles';
	import { createTag } from '$lib/services/tagCreate';
	import { device } from '$lib/stores/device.svelte';
	import { tagStore } from '$lib/stores/tags.svelte';
	import { loadRecentTags, recordRecentTags } from '$lib/utils/recentTags';
	import { pickerRows, resolveTagName, type TagLike } from '$lib/utils/tagMatch';

	/**
	 * The Tag picker (spec #40, Tag picker): removable chips and a type-ahead over the Tags that
	 * exist in Homebox. The box empty shows Recent (the last 8 saved or picked on this device), filled
	 * up to 8 with Most used (by number of items). A typed name
	 * that normalises to an existing Tag picks it (no Create row); Create appears only when nothing
	 * matches, flagged when an existing Tag is close. Create adds a chip only: the new Tags are made
	 * in Homebox when the picker saves, so Esc leaves nothing behind. Enter picks the top row,
	 * Backspace in an empty box removes the last chip, Esc cancels (a hint says so on mouse devices). The check, Enter in an empty box
	 * or a press outside creates the new Tags and calls `onsave` with the exact list of Tag ids. A name
	 * still typed in the box is kept: it picks the existing Tag it normalises to, else becomes a new
	 * chip (filter mode: only the existing Tag). Only Esc and Cancel drop it. In one-Tag mode a press
	 * outside never takes typed text: it would write a half-typed name to every ticked item.
	 *
	 * Offering a suggested Tag name (quick-add, "Suggest from photos" later): pass
	 * `suggestions` (shown as dashed "+ name" chips), or call the exported `addByName(name)`. A name
	 * that normalises to an existing Tag adds it; otherwise it is typed into the box, so the Create
	 * row shows with its near-duplicate flag and one press (Enter) creates it.
	 */
	interface Props {
		/** The Tags chosen when the picker opens. */
		selected: TagLike[];
		/** Suggested Tag names, as dashed "+ name" chips. */
		suggestions?: string[];
		/** A suggested name to apply as soon as the picker opens (see `addByName`). */
		initialName?: string;
		/**
		 * Filter mode (Search's Tags filter): only Tags that exist can be picked, no Create row.
		 * Everything else, Recent and keys included, is as in the item page.
		 */
		filter?: boolean;
		/**
		 * One Tag only (bulk Add tag): picking or creating a Tag replaces the chip and saves at
		 * once, so `onsave` gets a single id.
		 */
		single?: boolean;
		saving?: boolean;
		error?: string | null;
		/** The chosen Tag ids, in order (check, Enter on a closed box with no rows, press outside). */
		onsave: (ids: string[]) => void;
		/** Esc or Cancel: discard. */
		oncancel: () => void;
	}

	let {
		selected,
		suggestions = [],
		initialName,
		filter = false,
		single = false,
		saving = false,
		error = null,
		onsave,
		oncancel,
	}: Props = $props();

	// The chosen Tags start from `selected` once; a reload of the item keeps what was picked.
	// svelte-ignore state_referenced_locally
	let chosen = $state<TagLike[]>([...selected]);
	// svelte-ignore state_referenced_locally
	const initialIds = new Set(selected.map((tag) => tag.id));
	let query = $state('');
	let creating = $state(false);
	let createError = $state<string | null>(null);
	let recent = $state<TagLike[]>(loadRecentTags());
	/** Tags picked in this session, in order, for Recent. */
	let picked: TagLike[] = [];
	let input = $state<HTMLInputElement | null>(null);
	let root = $state<HTMLDivElement | null>(null);
	/** The row Enter would pick. */
	let active = $state(0);

	/** Chips for Tags to create on save carry this id prefix (never a Homebox id). */
	const NEW_PREFIX = 'new:';
	const isNew = (tag: TagLike) => tag.id.startsWith(NEW_PREFIX);

	const chosenIds = $derived(new Set(chosen.map((tag) => tag.id)));
	// A new chip counts as a Tag while typing, so typing its name again offers no second Create.
	const known = $derived([...tagStore.tags, ...chosen.filter(isNew)]);
	const rows = $derived(
		pickerRows(query, known, chosenIds, recent).filter((row) => !filter || row.kind === 'tag')
	);
	const openSuggestions = $derived(
		suggestions.filter((name) => {
			const r = resolveTagName(name, tagStore.tags);
			return !(r.kind === 'existing' && chosenIds.has(r.tag.id));
		})
	);

	$effect(() => {
		// Keep the highlighted row inside the list as it changes.
		if (active >= rows.length) active = Math.max(0, rows.length - 1);
	});

	// Phone: opening and typing bring the box and its rows into view, clear of the header and
	// the bottom bar (the root's scroll padding, app.css). In a sheet only the sheet scrolls.
	$effect(() => {
		void [query, rows.length];
		if (!device.isWide) root?.scrollIntoView?.({ block: 'nearest' });
	});

	onMount(() => {
		input?.focus();
		if (!tagStore.fetched || tagStore.uncounted) {
			void tagStore.fetchTags(tagStore.uncounted).catch(() => undefined);
		}
		if (initialName) void addByName(initialName);
		const outside = (event: PointerEvent) => {
			if (root && event.target instanceof Node && !root.contains(event.target)) void save(!single);
		};
		document.addEventListener('pointerdown', outside, true);
		return () => document.removeEventListener('pointerdown', outside, true);
	});

	function pick(tag: TagLike): void {
		if (single) {
			chosen = [tag];
			picked = [tag];
			void save();
			return;
		}
		if (!chosenIds.has(tag.id)) {
			chosen = [...chosen, tag];
			picked = [...picked.filter((p) => p.id !== tag.id), tag];
		}
		query = '';
		createError = null;
		active = 0;
		input?.focus();
	}

	function remove(tag: TagLike): void {
		chosen = chosen.filter((t) => t.id !== tag.id);
		picked = picked.filter((p) => p.id !== tag.id);
		input?.focus();
	}

	function choose(row: (typeof rows)[number]): void {
		pick(row.kind === 'tag' ? row.tag : { id: `${NEW_PREFIX}${row.name}`, name: row.name });
	}

	/** Make the new chips' Tags in Homebox, in order; false (with the reason) when one fails. */
	async function createNewTags(): Promise<boolean> {
		for (const pending of chosen.filter(isNew)) {
			try {
				const tag = await createTag(pending.name);
				chosen = chosen.map((t) => (t.id === pending.id ? tag : t));
				picked = picked.map((t) => (t.id === pending.id ? tag : t));
			} catch {
				createError = `Could not create "${pending.name}". Try again.`;
				return false;
			}
		}
		return true;
	}

	/**
	 * Offer a suggested Tag name: an existing Tag it normalises to is added; otherwise the name is
	 * typed into the box so the Create row (with its near-duplicate flag) is one Enter away.
	 * Returns what happened.
	 */
	export async function addByName(name: string): Promise<'added' | 'typed' | 'ignored'> {
		if (!tagStore.fetched) await tagStore.fetchTags().catch(() => undefined);
		const result = resolveTagName(name, tagStore.tags);
		if (result.kind === 'empty') return 'ignored';
		if (result.kind === 'existing') {
			pick(result.tag);
			return 'added';
		}
		query = result.name;
		await tick();
		input?.focus();
		return 'typed';
	}

	/** Turn the name still typed in the box into its chip, before the picker hands over. */
	async function takeTyped(): Promise<void> {
		if (!query.trim()) return;
		if (!tagStore.fetched) await tagStore.fetchTags().catch(() => undefined);
		const result = resolveTagName(query, [...tagStore.tags, ...chosen.filter(isNew)]);
		if (result.kind === 'empty' || (filter && result.kind === 'create')) return;
		const tag =
			result.kind === 'existing'
				? result.tag
				: { id: `${NEW_PREFIX}${result.name}`, name: result.name };
		if (single) {
			chosen = [tag];
			picked = [tag];
		} else if (!chosenIds.has(tag.id)) {
			chosen = [...chosen, tag];
			picked = [...picked.filter((p) => p.id !== tag.id), tag];
		}
		query = '';
	}

	async function save(keepTyped = true): Promise<void> {
		if (saving || creating) return;
		creating = true;
		createError = null;
		if (keepTyped) await takeTyped();
		if (single && chosen.length === 0) {
			creating = false;
			return;
		}
		const made = await createNewTags();
		creating = false;
		if (!made) return;
		recent = recordRecentTags(picked.filter((tag) => !initialIds.has(tag.id)));
		onsave(chosen.map((tag) => tag.id));
	}

	function onkeydown(event: KeyboardEvent): void {
		if (event.key === 'Escape') {
			event.preventDefault();
			oncancel();
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const row = rows[active];
			if (row) choose(row);
			else if (!query.trim()) void save();
		} else if (event.key === 'Backspace' && query === '' && chosen.length > 0) {
			event.preventDefault();
			remove(chosen[chosen.length - 1]);
		} else if (event.key === 'ArrowDown' && rows.length > 0) {
			event.preventDefault();
			active = (active + 1) % rows.length;
		} else if (event.key === 'ArrowUp' && rows.length > 0) {
			event.preventDefault();
			active = (active - 1 + rows.length) % rows.length;
		}
	}

	const chipClass =
		'my-xs inline-flex items-center gap-xs rounded-tag border border-card-edge bg-oak-raised py-hairline pl-sm pr-xs text-label text-ink';
</script>

<div bind:this={root} class="flex flex-col gap-xs py-sm">
	<div class="flex items-start gap-sm">
		<div
			class="input flex min-h-touch min-w-0 flex-1 flex-wrap items-center gap-x-xs !py-0 {error ||
			createError
				? 'input-error'
				: ''}"
		>
			{#each chosen as tag (tag.id)}
				<span class={chipClass}>
					<TagIcon size={12} class="text-ink-faded" />
					{tag.name}
					<button
						type="button"
						class="relative inline-flex size-6 items-center justify-center rounded-tag text-ink-faded hover:text-ink {FOCUS_RING} {TOUCH_HIT_AREA}"
						onclick={() => remove(tag)}
						aria-label="Remove {tag.name}"
						disabled={saving}
					>
						<X size={12} />
					</button>
				</span>
			{/each}
			<input
				bind:this={input}
				bind:value={query}
				{onkeydown}
				oninput={() => (active = 0)}
				type="text"
				role="combobox"
				aria-expanded={rows.length > 0}
				aria-controls="tag-picker-rows"
				aria-label="Add a tag"
				aria-autocomplete="list"
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				placeholder={chosen.length === 0 ? 'Type a tag' : ''}
				class="min-h-touch min-w-[8ch] flex-1 bg-transparent font-record text-typed-entry text-ink outline-none"
				disabled={saving}
			/>
		</div>
		<Button variant="primary" size="sm" onclick={() => void save()} loading={saving || creating}>
			<Check size={16} strokeWidth={2.5} />
			<span class="sr-only">{filter ? 'Apply tags' : 'Save tags'}</span>
		</Button>
	</div>

	{#if rows.length > 0 || (query.trim() === '' && !tagStore.loading) || (filter && query.trim() !== '')}
		<div class="rounded-card border border-card-edge bg-oak-raised">
			<ul id="tag-picker-rows" role="listbox" aria-label="Tags" class="flex flex-col">
				{#each rows as row, index (row.kind === 'tag' ? row.tag.id : `create:${row.name}`)}
					{@const before = rows[index - 1]}
					{#if row.kind === 'tag' && row.group && (before?.kind !== 'tag' || before.group !== row.group)}
						<li role="presentation" class="px-md pt-sm text-caption uppercase text-ink-faded">
							{row.group}
						</li>
					{/if}
					<li role="presentation">
						<button
							type="button"
							role="option"
							aria-selected={index === active}
							class="flex min-h-touch w-full flex-wrap items-center gap-x-sm px-md py-sm text-left text-label text-ink hover:bg-card-stock {index ===
							active
								? 'bg-card-stock'
								: ''} {FOCUS_RING}"
							onclick={() => choose(row)}
							disabled={saving || creating}
						>
							{#if row.kind === 'tag'}
								<TagIcon size={14} class="shrink-0 text-ink-faded" />
								<span class="min-w-0 break-words">{row.tag.name}</span>
							{:else}
								<Plus size={14} class="shrink-0 text-ink-faded" />
								<span class="min-w-0 flex-1 break-words">Create "{row.name}"</span>
								{#if row.nearDuplicates.length > 0}
									<span class="basis-full pl-gutter text-caption text-late-red">
										already exists · did you mean {row.nearDuplicates[0].name}?
									</span>
								{/if}
							{/if}
						</button>
					</li>
				{/each}
			</ul>
			{#if rows.length === 0 && filter && query.trim() !== ''}
				<p class="px-md py-sm text-caption text-ink-pencil">No tag matches “{query.trim()}”.</p>
			{:else if rows.length === 0}
				<p class="px-md py-sm text-caption text-ink-pencil">
					{tagStore.tags.length > 0
						? 'Every tag is on. Type to search.'
						: 'No recent tags yet. Type to search.'}
				</p>
			{/if}
		</div>
	{/if}

	{#if openSuggestions.length > 0}
		<ul class="flex flex-wrap gap-xs" aria-label="Suggested tags">
			{#each openSuggestions as name (name)}
				<li>
					<button
						type="button"
						class={DASHED_CHIP}
						onclick={() => void addByName(name)}
						disabled={saving}
					>
						<Plus size={14} />
						{name}
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="flex items-center justify-between gap-sm">
		{#if error || createError}
			<p role="alert" class="text-label text-late-red">{error ?? createError}</p>
		{:else if device.isMouse}
			<p class="text-caption text-ink-pencil">Enter adds · Backspace removes · Esc cancels</p>
		{/if}
		<div class="ml-auto">
			<Button variant="text" size="sm" onclick={oncancel} disabled={saving}>Cancel</Button>
		</div>
	</div>
</div>
