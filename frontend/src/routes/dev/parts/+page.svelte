<script lang="ts">
	/**
	 * Dev-only showcase of the night drawer shared parts (#51), Night and Day side by side.
	 * Not shipped: +page.ts answers 404 outside `npm run dev`. Open /dev/parts.
	 */
	import { Truck, Layers, Printer, Images, GitCompare, Wrench, Undo2, Tags } from 'lucide-svelte';
	import AttentionCard from '$lib/components/AttentionCard.svelte';
	import Button from '$lib/components/Button.svelte';
	import Card from '$lib/components/Card.svelte';
	import CardField from '$lib/components/CardField.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import DrawerEntry from '$lib/components/DrawerEntry.svelte';
	import DrawerField from '$lib/components/DrawerField.svelte';
	import DrawerList from '$lib/components/DrawerList.svelte';
	import FullCard from '$lib/components/FullCard.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import Loader from '$lib/components/Loader.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import NeedsLookNote from '$lib/components/NeedsLookNote.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import ShortcutDivider from '$lib/components/ShortcutDivider.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import Slip from '$lib/components/Slip.svelte';
	import Stamp from '$lib/components/Stamp.svelte';
	import { page } from '$app/state';
	import { showToast } from '$lib/stores/ui.svelte';
	import { themeStore } from '$lib/stores/theme.svelte';

	// A landscape stand-in "photo" (warm colours) so the square object-cover crop shows.
	const PHOTO =
		'data:image/svg+xml;utf8,' +
		encodeURIComponent(
			`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#5b7a99"/><rect y="120" width="320" height="80" fill="#7a5a3a"/><rect x="110" y="60" width="110" height="80" rx="8" fill="#2f8f4e"/><rect x="200" y="85" width="70" height="30" fill="#222"/><circle cx="60" cy="40" r="22" fill="#f4d35e"/></svg>`
		);

	// ?open=modal|confirm|toast opens an overlay on load (for headless screenshots).
	const opening = page.url.searchParams.get('open');
	let modalOpen = $state(opening === 'modal');
	let confirmOpen = $state(opening === 'confirm');
	if (opening === 'toast') showToast('Moved 3 items to Shelf B', 'success');
	let tagOn = $state(true);
</script>

<svelte:head><title>Shared parts (dev)</title></svelte:head>

{#snippet parts()}
	<SectionTab label="Buttons" flush />
	<div class="flex flex-wrap items-center gap-md">
		<Button>Returned</Button>
		<Button size="sm">Add</Button>
		<Button variant="line"><GitCompare size={15} /> Compare</Button>
		<Button variant="line" size="sm"><Undo2 size={14} /> Undo</Button>
		<Button variant="text">Not a duplicate</Button>
		<Button variant="danger">Delete item</Button>
		<Button loading>Saving</Button>
		<Button disabled>Disabled</Button>
	</div>

	<SectionTab label="Chips" />
	<div class="flex flex-wrap gap-sm">
		<Chip>Move</Chip>
		<Chip>Lend…</Chip>
		<Chip selected={tagOn} onclick={() => (tagOn = !tagOn)}>Power tools</Chip>
		<Chip variant="ai" icon={Images}>Fill empty fields from photos</Chip>
	</div>
	<div class="mt-sm flex flex-wrap gap-sm">
		<button type="button" class="label-chip">label-chip</button>
		<button type="button" class="label-chip-selected">label-chip-selected</button>
		<button type="button" class="label-chip-ai">label-chip-ai</button>
	</div>

	<SectionTab label="Inputs" />
	<div class="space-y-md">
		<label class="block">
			<span class="label">Name</span>
			<input class="input font-record" value="Cordless drill" />
		</label>
		<label class="block">
			<span class="label-sm">Compact, with error</span>
			<input class="input-sm input-error" placeholder="Required" />
		</label>
		<select class="input"><option>Garage › Shelf 2</option></select>
		<label class="flex items-center gap-sm text-label text-ink-faded">
			<input type="checkbox" checked /> Native checkbox takes brass
		</label>
		<p class="text-label text-ink-faded">Search with <kbd class="kbd">/</kbd></p>
	</div>

	<SectionTab label="Needs attention" count={2} />
	<div class="grid grid-cols-2 gap-[10px]">
		<AttentionCard
			title="Cleanup"
			count={12}
			breakdown="to fix · Basement 5 · Office 4 · 3 more"
			onclick={() => {}}
		/>
		<AttentionCard
			title="Loans"
			count={1}
			of={3}
			late
			breakdown="overdue · Drill · Jonas · 19 days"
			onclick={() => {}}
		>
			{#snippet aside()}<Stamp status="overdue" label="Overdue" mini />{/snippet}
		</AttentionCard>
	</div>

	<SectionTab label="Shortcuts" />
	<div class="grid grid-cols-3 gap-sm">
		<ShortcutDivider tab="Move" icon={Truck} label="Move things" onclick={() => {}} />
		<ShortcutDivider tab="Shelf" icon={Layers} label="Scan a shelf" onclick={() => {}} />
		<ShortcutDivider
			tab="Print"
			icon={Printer}
			label="Print tags"
			detail="next 001-312"
			onclick={() => {}}
		/>
	</div>

	<SectionTab label="Recently added" guideWords="Cable box — Wrench set" />
	<DrawerList>
		<DrawerEntry
			name="HDMI cable 2m"
			sub="Office › Cable box"
			callNumber="001-044"
			quantity={3}
			photo={PHOTO}
			href="#entry"
		/>
		<DrawerEntry
			name="Two-person dome tent with a long typed name that wraps"
			sub="Basement › Shelf B › Top › Left crate"
			callNumber="999-012"
			href="#entry"
		/>
		<DrawerEntry
			name="Broken photo falls back"
			sub="Garage"
			photo="blob:http://localhost/missing"
			photoIcon={Wrench}
			selected
			onclick={() => {}}
		/>
	</DrawerList>

	<SectionTab label="Item" />
	<FullCard
		name="Cordless drill 18V"
		callNumber="001-044"
		kind="Tools · Power tools"
		photo={PHOTO}
		onphoto={() => showToast('Opens the gallery', 'info')}
	>
		{#snippet path()}<span>Home › Basement › Workbench</span>{/snippet}
		<div class="mt-md">
			<CardField label="Manufacturer" value="Bosch" />
			<CardField label="Model" value="GSR 18V-55" />
		</div>
		{#snippet stamp()}<Stamp status="due" label="Due 1 Dec 2026" anchored />{/snippet}
	</FullCard>
	<div class="mt-lg">
		<FullCard name="Old radio" callNumber="999-301" kind="Electronics" withdrawn>
			{#snippet path()}<span>Attic</span>{/snippet}
			{#snippet stamp()}<Stamp status="withdrawn" label="Withdrawn · sold" anchored />{/snippet}
		</FullCard>
	</div>

	<div class="mt-lg space-y-md">
		<Slip status="lent">
			With <b>Jonas</b> since 12 Nov · due back 1 Dec
			{#snippet action()}<Button full>Returned</Button>{/snippet}
		</Slip>
		<Slip status="overdue">
			With <b>Jonas</b> since 12 Nov · <b class="text-late-red">19 days overdue</b>
			{#snippet action()}<Button full>Returned</Button>{/snippet}
		</Slip>
		<Slip status="withdrawn">
			Sold, 19 Dec 2026
			{#snippet action()}<Button full>Not gone after all</Button>{/snippet}
		</Slip>
	</div>

	<SectionTab label="Needs a look" count={1} />
	<NeedsLookNote>
		Likely duplicate of <b>Cordless drill 18V</b> in Garage › Toolbox
		{#snippet actions()}
			<Button variant="line"><GitCompare size={15} /> Compare</Button>
			<Button variant="text">Not a duplicate</Button>
		{/snippet}
	</NeedsLookNote>

	<SectionTab label="Details">
		{#snippet actions()}<Button variant="text" size="sm">Select all</Button>{/snippet}
	</SectionTab>
	<DrawerList>
		<DrawerField label="Asset tag" value="001-044">
			{#snippet action()}<Button variant="text">Reprint</Button>{/snippet}
		</DrawerField>
		<DrawerField label="Notes" value="Second battery in the case" />
	</DrawerList>

	<SectionTab label="Index card, cards, stamps" />
	<IndexCard title="A plain index card">
		{#snippet aside()}<span class="text-caption text-ink-pencil">Kind</span>{/snippet}
		<p class="text-label text-ink-faded">Head line, inset red rule, body.</p>
	</IndexCard>
	<div class="mt-md grid grid-cols-2 gap-sm">
		<Card>Card default</Card>
		<Card variant="elevated">Card elevated</Card>
		<Card variant="interactive" onclick={() => {}}>Card interactive</Card>
		<Card variant="selected">Card selected</Card>
	</div>
	<div class="mt-lg flex flex-wrap items-center gap-lg">
		<Stamp status="due" label="Due 1 Dec 2026" />
		<Stamp status="overdue" label="Overdue · 19 days" />
		<Stamp status="withdrawn" label="Withdrawn · sold" />
	</div>

	<SectionTab label="Loaders and skeletons" />
	<div class="flex items-center gap-section">
		<Loader size="sm" />
		<Loader message="Loading items…" />
		<div class="flex-1 space-y-sm">
			<Skeleton height="14px" width="70%" rounded="sm" />
			<Skeleton height="42px" />
		</div>
	</div>

	<SectionTab label="Overlays (current theme)" />
	<div class="flex flex-wrap gap-sm">
		<Button variant="line" onclick={() => (modalOpen = true)}>Modal</Button>
		<Button variant="line" onclick={() => (confirmOpen = true)}>Confirm</Button>
		<Button variant="line" onclick={() => showToast('Moved 3 items to Shelf B', 'success')}>
			Toast
		</Button>
	</div>
{/snippet}

<div class="font-interface">
	<div class="mb-lg flex flex-wrap items-center gap-sm">
		<span class="text-label">Page theme: {themeStore.theme}</span>
		<Button variant="text" onclick={() => themeStore.setPreference('night')}>Dark</Button>
		<Button variant="text" onclick={() => themeStore.setPreference('day')}>Light</Button>
		<Button variant="text" onclick={() => themeStore.setPreference('system')}>System</Button>
	</div>
	<div class="grid gap-lg lg:grid-cols-2">
		<div data-theme="night" class="rounded-card bg-oak p-gutter text-ink">{@render parts()}</div>
		<div data-theme="day" class="rounded-card bg-oak p-gutter text-ink">{@render parts()}</div>
	</div>
</div>

<Modal bind:open={modalOpen} title="Select tags">
	<p class="text-body text-ink-faded">A dialog is an index card on an oak scrim.</p>
	<div class="mt-md flex flex-wrap gap-sm">
		<Chip icon={Tags}>Tools</Chip>
		<Chip selected>Power tools</Chip>
	</div>
	{#snippet footer()}
		<Button variant="text" onclick={() => (modalOpen = false)}>Cancel</Button>
		<Button onclick={() => (modalOpen = false)}>Done</Button>
	{/snippet}
</Modal>

<ConfirmDialog
	open={confirmOpen}
	title="Delete item"
	message="Delete “Cordless drill 18V”? This cannot be undone."
	confirmLabel="Delete"
	danger
	onConfirm={() => (confirmOpen = false)}
	onCancel={() => (confirmOpen = false)}
/>
