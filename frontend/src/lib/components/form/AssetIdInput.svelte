<script lang="ts">
	/**
	 * AssetIdInput - Input field for asset IDs that takes scans over as a task
	 *
	 * Features:
	 * - Text input for manual entry
	 * - While mounted, a scan task ("Adding" by default) with the scan router: a BLE or camera
	 *   scan of an asset tag (the legacy URL `/a/{asset_id}`, the compact `a{digits}`, the
	 *   printed `001-281`) fills the field; a refused number (held, automatic zone) counts as a
	 *   failed scan. Any other code or text gets the router's warning with Open.
	 * - A scan button (touch devices) opening the camera; inside the task it keeps reading
	 *   (continuous) until closed.
	 * - A number someone else holds is blocked, naming the holder, with Open that item and
	 *   Move tag here. On a saved item (`excludeItemId`) the move is written at once, with Undo
	 *   (`onMoved` tells the page). For an item not created yet (`onMoveFromChange`: Capture,
	 *   Review) nothing is written: the move is recorded and done when the item is created.
	 */
	import { onMount, onDestroy } from 'svelte';
	import { QrCode } from 'lucide-svelte';
	import { parseScannedCode, type ScannedCode } from '$lib/utils/scanCode';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import type { ScanTask } from '$lib/scan/router.svelte';
	import type { TaskTarget } from '$lib/scan/task';
	import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { resolveNavHref } from '$lib/navigation/config';
	import { searchHref } from '$lib/search/params';
	import { AssetIdRefusalCheck, type AssetIdHolder } from '$lib/workflows/assetIdRefusal.svelte';
	import type { HolderRef } from '$lib/api/entities';
	import Button from '$lib/components/Button.svelte';
	import { moveTag } from '$lib/services/moveTag';
	import { errorMessage } from '$lib/utils/errorMessage';

	interface Props {
		value: string | null;
		/** Whether the input is disabled */
		disabled?: boolean;
		placeholder?: string;
		/** Whether to show the label (default: true) */
		showLabel?: boolean;
		onChange: (value: string | null) => void;
		/** The item being edited, so its own Asset ID is not reported as held. */
		excludeItemId?: string;
		/** Notified when the typed Asset ID is (true) or stops being (false) refused. */
		onRefusalChange?: (refused: boolean) => void;
		/** What the task strip names while this field holds the scans (default "Adding"). */
		scanTaskLabel?: string;
		/** The task strip's "this task" (default) or "this field" (the item page's edit). */
		scanTaskTarget?: TaskTarget;
		/** Saved items: the Asset ID Homebox now holds for this item, after a move or its Undo. */
		onMoved?: (assetId: string | null) => void;
		/** Items not created yet: the holder the number will move from on create (null = none). */
		moveFrom?: HolderRef | null;
		/** Given for items not created yet: Move tag here records the move instead of writing. */
		onMoveFromChange?: (holder: HolderRef | null) => void;
		/** A scan set a number nothing refuses: the owner may save it at once. */
		onScanned?: (assetId: string) => void;
		/** Touch: open the camera as soon as the field mounts ("or scan a spare"). */
		scanOnOpen?: boolean;
		/** Focus the input when the field mounts (an inline edit just opened), unless the camera opens. */
		focusOnOpen?: boolean;
	}

	let {
		value,
		disabled = false,
		placeholder = 'e.g., 000-001',
		showLabel = true,
		onChange,
		excludeItemId,
		onRefusalChange,
		scanTaskLabel = 'Adding',
		scanTaskTarget = 'task',
		onMoved,
		moveFrom = null,
		onMoveFromChange,
		onScanned,
		scanOnOpen = false,
		focusOnOpen = false,
	}: Props = $props();

	let input = $state<HTMLInputElement | null>(null);

	/** A change of number forgets a recorded move (it was for the old number). */
	function setValue(next: string | null): void {
		if (next !== value && moveFrom) onMoveFromChange?.(null);
		onChange(next);
	}

	let unregisterScanTask: (() => void) | null = null;

	// While mounted, this field takes the scans over from the scan router (as a task), so a
	// scan fills it instead of opening what was scanned.
	function holdScans(): void {
		unregisterScanTask?.();
		const task: ScanTask = {
			label: scanTaskLabel,
			target: scanTaskTarget,
			handles: ['asset'],
			onCode: (code) => handleCode(code),
		};
		unregisterScanTask = scanRouter.registerTask(task);
	}

	onMount(() => {
		holdScans();
		if (scanOnOpen && device.isTouch) cameraScan.open();
		else if (focusOnOpen) input?.focus();
	});

	// The Undo toast outlives the field (the edit form may close first): once gone, Undo only
	// tells the page, without reading this field's props.
	let destroyed = false;
	onDestroy(() => {
		destroyed = true;
		unregisterScanTask?.();
	});

	/**
	 * Move tag here: take the number off its holder (an item or a location) and put it on the
	 * item being edited, with Undo putting the old holder, and this field, back. For an item not
	 * created yet it only records the move (see `onMoveFromChange`).
	 */
	let moving = $state(false);

	async function moveHere(): Promise<void> {
		const number = value;
		const holder = refusal?.holder;
		if (!number || !holder || moving) return;
		if (onMoveFromChange) {
			onMoveFromChange(holder);
			return;
		}
		if (!excludeItemId) return;
		moving = true;
		try {
			const tellPage = onMoved;
			await moveTag(number, excludeItemId, (previous) => {
				if (!destroyed && (value === number || previous !== null)) onChange(previous);
				tellPage?.(previous);
			});
			onMoved?.(number);
			refusalCheck.check(value, excludeItemId);
		} catch (err) {
			showToast(`Could not move the tag: ${errorMessage(err, 'something went wrong')}`, 'error');
		} finally {
			moving = false;
		}
	}

	/** The camera, reading into this field: it holds the scans first (a screen may have several). */
	function openCamera(): void {
		holdScans();
		cameraScan.open();
	}

	// Inline refusals (ADR 0002): the automatic zone at once, a held number once typing pauses.
	const refusalCheck = new AssetIdRefusalCheck();
	const refusal = $derived(refusalCheck.refusal);
	/** The refusal is this field's recorded move: shown as the move, not as a block. */
	const movePending = $derived(
		moveFrom !== null && refusal?.holder != null && refusal.holder.id === moveFrom.id
	);
	const blocked = $derived(refusal !== null && !movePending);

	$effect(() => {
		refusalCheck.check(value, excludeItemId);
		return () => refusalCheck.dispose();
	});

	$effect(() => {
		onRefusalChange?.(blocked);
	});

	async function openHolder(): Promise<void> {
		const holder: AssetIdHolder | undefined = refusal?.holder ?? undefined;
		if (!holder) return;
		if (holder.isLocation) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveNavHref wraps resolve()
			await goto(resolveNavHref(searchHref({ loc: holder.id })));
		} else {
			await goto(resolve('/items/[id]', { id: holder.id }));
		}
	}

	/**
	 * A scanned asset tag fills the field (the router hands over asset IDs only). A number that
	 * is refused (held by someone else, automatic zone) is a failed scan: the block shows why.
	 */
	async function handleCode(code: ScannedCode): Promise<boolean> {
		if (code.kind !== 'asset') return false;
		setValue(code.assetId);
		const accepted = (await refusalCheck.checkNow(code.assetId, excludeItemId)) === null;
		if (accepted) onScanned?.(code.assetId);
		return accepted;
	}

	function handleInputChange(e: Event) {
		const target = e.target as HTMLInputElement;
		const newValue = target.value;
		// Don't trim while typing - preserve exactly what user types
		// Empty string becomes null for consistency
		setValue(newValue || null);
	}

	/**
	 * Keyboard-wedge barcode scanners (and manual entry) type straight into
	 * the input rather than going through `handleScan`, so a compact tag
	 * like "a123123" would otherwise be stored with its leading "a" - that
	 * letter only exists on the printed tag to tell asset and location
	 * codes apart, it isn't part of the asset ID itself. Normalize once the
	 * full code has been typed/scanned in.
	 */
	function normalize(raw: string): void {
		if (!raw) return;

		const parsed = parseScannedCode(raw);
		if (parsed.kind === 'asset' && parsed.assetId !== raw) {
			setValue(parsed.assetId);
		} else if (parsed.kind === 'location') {
			showToast("That's a location tag, not an item tag.", 'warning');
			setValue(null);
		}
	}

	function handleBlur(e: Event) {
		normalize((e.target as HTMLInputElement).value);
	}

	// Most scanners (camera overlay aside) terminate a scan with an Enter
	// keystroke rather than moving focus elsewhere, so `blur` alone doesn't
	// catch it - Enter never inserts a character, so `oninput` misses it too.
	function handleKeydown(e: KeyboardEvent) {
		if (e.key !== 'Enter') return;
		e.preventDefault();
		normalize((e.target as HTMLInputElement).value);
	}
</script>

<div>
	{#if showLabel}
		<div class="mb-xs flex items-baseline gap-sm">
			<label for="asset-id-input" class="label">Asset ID</label>
			<span class="text-label text-ink-faded">Optional – auto-assigned if blank</span>
		</div>
	{/if}

	<div class="flex items-center gap-sm">
		<div class="relative flex-1">
			<input
				bind:this={input}
				type="text"
				id="asset-id-input"
				value={value ?? ''}
				oninput={handleInputChange}
				onblur={handleBlur}
				onkeydown={handleKeydown}
				{placeholder}
				{disabled}
				class="input w-full font-record {blocked ? 'border-late-red' : ''}"
				aria-invalid={blocked ? 'true' : undefined}
				aria-describedby={refusal ? 'asset-id-refusal' : undefined}
			/>
		</div>

		{#if device.isTouch}
			<button
				type="button"
				onclick={openCamera}
				{disabled}
				class="btn-icon-touch shrink-0 rounded-control border border-card-edge bg-oak-raised text-ink-faded transition-colors hover:border-ink-pencil hover:bg-oak-raised hover:text-ink disabled:opacity-50"
				aria-label="Scan asset tag"
				title="Scan asset tag"
			>
				<QrCode size={18} />
			</button>
		{/if}
	</div>

	{#if movePending && moveFrom}
		<p id="asset-id-refusal" class="mt-xs text-label text-ink-faded" role="status">
			Will move from <span class="font-semibold text-ink">{moveFrom.name}</span> when this item is
			created
			<span class="mt-xs flex flex-wrap gap-sm">
				<Button variant="line" size="sm" onclick={() => onMoveFromChange?.(null)}>
					Don't move
				</Button>
			</span>
		</p>
	{:else if refusal}
		<p id="asset-id-refusal" class="mt-xs text-label text-late-red" role="alert">
			{#if refusal.holder}
				Already on <span class="font-semibold">{refusal.holder.name}</span>
				<span class="mt-xs flex flex-wrap gap-sm">
					<Button variant="line" size="sm" onclick={openHolder}>
						{refusal.holder.isLocation ? 'Open that location' : 'Open that item'}
					</Button>
					{#if excludeItemId || onMoveFromChange}
						<Button variant="line" size="sm" onclick={moveHere} loading={moving}>
							Move tag here
						</Button>
					{/if}
				</span>
			{:else}
				{refusal.message}
			{/if}
		</p>
	{/if}
</div>
