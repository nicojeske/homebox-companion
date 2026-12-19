<script lang="ts">
	/**
	 * PROTOTYPE: the decided phone shell (header with BLE + Add, bottom tabs with centre Scan).
	 * Variant A marks a task with an amber banner; C swaps the whole shell for task chrome.
	 * Wide screens just centre the phone column: scanning is a touch-device thing.
	 */
	import type { Snippet } from 'svelte';
	import { House, Search, ScanLine, Plus, Brush, Menu, ChevronLeft, ArrowRightLeft, Camera, Undo2, Check } from 'lucide-svelte';
	import { ps } from './state.svelte';
	import Ble from './Ble.svelte';

	let { children }: { children: Snippet } = $props();
	const s = $derived(ps.screen);
	const title = $derived(
		{ home: 'Home', item: 'Item', location: 'Location', spare: 'Spare asset tag', tagExisting: 'Tag an existing item', barcode: 'Product barcode', search: 'Search', add: 'Add item', move: 'Move things' }[s.kind],
	);
	const taskChrome = $derived(ps.variant === 'C' && s.kind === 'move');
</script>

<div class="min-h-dvh bg-neutral-950">
	<div class="relative mx-auto min-h-dvh max-w-md border-x border-neutral-900 {ps.flash === 'ok' ? 'ring-4 ring-inset ring-success-500/60' : ps.flash === 'warn' ? 'ring-4 ring-inset ring-error-500/60' : ''} {ps.variant === 'A' && ps.inTask ? 'outline outline-2 -outline-offset-2 outline-warning-500/60' : ''}">
		{#if taskChrome}
			<header class="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-primary-500/40 bg-primary-950 px-3">
				<ArrowRightLeft size={18} class="text-primary-300" />
				<div class="flex-1 leading-tight">
					<div class="text-body-sm font-semibold text-neutral-100">Move things</div>
					<div class="text-xxs uppercase tracking-widest text-primary-300">scans go here · nothing else opens</div>
				</div>
				<Ble />
				<button class="flex min-h-touch items-center gap-1 rounded-full bg-primary-600 px-3 text-body-sm text-white" onclick={() => ps.home()}><Check size={16} /> Done</button>
			</header>
		{:else}
			<header class="glass sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-neutral-800 px-2">
				{#if ps.stack.length > 1}
					<button class="flex min-h-touch min-w-touch items-center justify-center text-neutral-400" aria-label="Back" onclick={() => ps.back()}><ChevronLeft size={22} /></button>
				{:else}<span class="w-2"></span>{/if}
				<h1 class="flex-1 text-h4 text-neutral-100">{title}</h1>
				<Ble />
				<button aria-label="Add item" class="flex min-h-touch min-w-touch items-center justify-center rounded-full bg-primary-600 text-white" onclick={() => ps.open({ kind: 'add', preset: '' })}><Plus size={22} /></button>
			</header>
			{#if ps.variant === 'A' && ps.inTask}
				<div class="sticky top-14 z-30 flex items-center gap-2 bg-warning-500 px-3 py-1.5 text-caption font-medium text-black">
					<ScanLine size={15} />
					<span class="flex-1">{s.kind === 'move' ? 'Moving' : 'Adding'}: scans go to this task</span>
					<button class="rounded-full bg-black/80 px-2.5 py-0.5 text-white" onclick={() => ps.home()}>Done</button>
				</div>
			{/if}
		{/if}

		<main class="px-4 pt-4 {taskChrome ? 'pb-32' : 'pb-36'}">{@render children()}</main>

		{#if taskChrome}
			<nav class="pb-safe fixed bottom-0 left-1/2 z-50 w-full max-w-md -translate-x-1/2 border-t border-primary-500/40 bg-primary-950">
				<div class="flex h-16 items-center justify-around px-2 text-caption text-neutral-300">
					<button class="flex flex-col items-center gap-0.5 {ps.taskCamera ? 'text-primary-300' : ''}" onclick={() => (ps.taskCamera = !ps.taskCamera)}><Camera size={22} />Camera {ps.taskCamera ? 'on' : 'off'}</button>
					<button class="flex flex-col items-center gap-0.5" onclick={() => (ps.destPicker = true)}><Plus size={22} />Destination</button>
					<button class="flex flex-col items-center gap-0.5 disabled:opacity-40" disabled={!ps.log.some((r) => r.status === 'done')} onclick={() => ps.undoLast()}><Undo2 size={22} />Undo last</button>
				</div>
			</nav>
		{:else}
			<nav class="glass pb-safe fixed bottom-0 left-1/2 z-50 w-full max-w-md -translate-x-1/2 border-t border-neutral-800">
				<ul class="flex h-16 items-end justify-around px-2 pb-1">
					{#snippet tab(label: string, Icon: typeof House, on: () => void, badge?: string)}
						<li class="flex-1">
							<button class="relative flex w-full flex-col items-center gap-0.5 py-1.5 text-caption text-neutral-400" onclick={on}>
								<Icon size={22} />{label}
								{#if badge}<span class="absolute right-3 top-0 rounded-full bg-warning-500 px-1.5 text-xxs font-bold text-black">{badge}</span>{/if}
							</button>
						</li>
					{/snippet}
					{@render tab('Home', House, () => ps.home())}
					{@render tab('Search', Search, () => ps.open({ kind: 'search', q: '' }))}
					<li class="flex-1">
						<button
							class="mx-auto -mt-6 flex h-16 w-16 flex-col items-center justify-center rounded-full text-white shadow-lg ring-4 ring-neutral-950 {ps.inTask && ps.variant !== 'A' ? 'bg-warning-500 text-black' : 'bg-primary-600'}"
							onclick={() => (ps.screen.kind === 'move' ? (ps.taskCamera = !ps.taskCamera) : (ps.cameraOpen = true))}
						>
							<ScanLine size={26} /><span class="text-xxs">{ps.screen.kind === 'move' ? (ps.taskCamera ? 'Cam off' : 'Cam on') : 'Scan'}</span>
						</button>
					</li>
					{@render tab('Cleanup', Brush, () => ps.toast('Cleanup is another ticket'), '37')}
					{@render tab('More', Menu, () => ps.startMove())}<!-- prototype: More jumps straight to Move things -->
				</ul>
			</nav>
		{/if}

		<!-- toasts sit above the tab bar -->
		<div class="fixed bottom-20 left-1/2 z-[60] flex w-[min(94vw,26rem)] -translate-x-1/2 flex-col gap-1.5">
			{#each ps.toasts.filter((x) => !(ps.variant === 'B' && ps.screen.kind === 'move' && ps.taskCamera && x.open)) as t (t.id)}
				<div class="flex items-center gap-2 rounded-xl border px-3 py-2 text-body-sm shadow-xl {t.tone === 'ok' ? 'border-success-500/40 bg-neutral-900 text-success-400' : t.tone === 'warn' ? 'border-warning-500/50 bg-neutral-900 text-warning-300' : 'border-neutral-700 bg-neutral-900 text-neutral-200'}">
					<span class="flex-1">{t.msg}</span>
					{#if t.open}<button class="rounded-full bg-neutral-700 px-2.5 py-0.5 text-neutral-100" onclick={() => { t.open?.(); ps.toasts = ps.toasts.filter((x) => x.id !== t.id); }}>Open</button>{/if}
					{#if t.undo}<button class="rounded-full bg-neutral-700 px-2.5 py-0.5 text-neutral-100" onclick={() => { t.undo?.(); ps.toasts = ps.toasts.filter((x) => x.id !== t.id); }}>Undo</button>{/if}
				</div>
			{/each}
		</div>
	</div>
</div>
