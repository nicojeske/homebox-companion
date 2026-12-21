<script lang="ts">
	/**
	 * AssetIdInput - Input field for asset IDs that takes scans over as a task
	 *
	 * Features:
	 * - Text input for manual entry
	 * - While mounted, a scan task ("Adding" by default) with the scan router: a BLE or camera
	 *   scan of an asset tag (the legacy URL `/a/{asset_id}`, the compact `a{digits}`, the
	 *   printed `001-281`) fills the field. Text that is no known code is put in as typed; any
	 *   other code (a location tag, a product barcode) gets the router's warning with Open.
	 * - A scan button (touch devices) opening the camera for one read into this field
	 */
	import { onMount, onDestroy } from 'svelte';
	import { QrCode } from 'lucide-svelte';
	import { parseScannedCode, type ScannedCode } from '$lib/utils/scanCode';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import type { ScanTask } from '$lib/scan/router.svelte';
	import { cameraScan } from '$lib/scan/camera/cameraScan.svelte';
	import { device } from '$lib/stores/device.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { browseWorkflow } from '$lib/workflows/browse.svelte';
	import { AssetIdRefusalCheck, type AssetIdHolder } from '$lib/workflows/assetIdRefusal.svelte';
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
	}: Props = $props();

	let unregisterScanTask: (() => void) | null = null;

	// While mounted, this field takes the scans over from the scan router (as a task), so a
	// scan fills it instead of opening what was scanned.
	function holdScans(): void {
		unregisterScanTask?.();
		const task: ScanTask = {
			label: scanTaskLabel,
			handles: ['asset', 'unknown'],
			onCode: (code) => handleCode(code),
		};
		unregisterScanTask = scanRouter.registerTask(task);
	}

	onMount(holdScans);

	onDestroy(() => {
		unregisterScanTask?.();
	});

	/**
	 * Move tag here: take the number off its holder (an item or a location) and put it on the
	 * item being edited; with no `excludeItemId` (an item not saved yet) it only frees the number
	 * and the field keeps it. Undo puts the old holder, and this field, back.
	 */
	let moving = $state(false);

	async function moveHere(): Promise<void> {
		const number = value;
		if (!number || !refusal?.holder || moving) return;
		moving = true;
		try {
			await moveTag(number, excludeItemId, (previous) => {
				if (value === number || previous !== null) onChange(previous);
			});
			refusalCheck.check(value, excludeItemId);
		} catch (err) {
			showToast(`Could not move the tag: ${errorMessage(err, 'something went wrong')}`, 'error');
		} finally {
			moving = false;
		}
	}

	/** One camera read into this field: it holds the scans first (a screen may have several). */
	function openCamera(): void {
		holdScans();
		cameraScan.open('single');
	}

	// Inline refusals (ADR 0002): the automatic zone at once, a held number once typing pauses.
	const refusalCheck = new AssetIdRefusalCheck();
	const refusal = $derived(refusalCheck.refusal);

	$effect(() => {
		refusalCheck.check(value, excludeItemId);
		return () => refusalCheck.dispose();
	});

	$effect(() => {
		onRefusalChange?.(refusal !== null);
	});

	async function openHolder(): Promise<void> {
		const holder: AssetIdHolder | undefined = refusal?.holder ?? undefined;
		if (!holder) return;
		if (holder.isLocation) {
			await browseWorkflow.showLocation({ id: holder.id, name: holder.name });
			await goto(resolve('/browse'));
		} else {
			await goto(resolve('/items/[id]', { id: holder.id }));
		}
	}

	/** A scanned asset tag fills the field (the router hands over asset IDs and unknown text). */
	function handleCode(code: ScannedCode): boolean {
		// Text that is no known code (a bare 1D code, say) is put in as the raw asset ID.
		if (code.kind === 'asset') onChange(code.assetId);
		else if (code.kind === 'unknown') onChange(code.raw || null);
		else return false;
		return true;
	}

	function handleInputChange(e: Event) {
		const target = e.target as HTMLInputElement;
		const newValue = target.value;
		// Don't trim while typing - preserve exactly what user types
		// Empty string becomes null for consistency
		onChange(newValue || null);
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
			onChange(parsed.assetId);
		} else if (parsed.kind === 'location') {
			showToast("That's a location tag, not an item tag.", 'warning');
			onChange(null);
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
				type="text"
				id="asset-id-input"
				value={value ?? ''}
				oninput={handleInputChange}
				onblur={handleBlur}
				onkeydown={handleKeydown}
				{placeholder}
				{disabled}
				class="input w-full font-record {refusal ? 'border-late-red' : ''}"
				aria-invalid={refusal ? 'true' : undefined}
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

	{#if refusal}
		<p id="asset-id-refusal" class="mt-xs text-label text-late-red" role="alert">
			{#if refusal.holder}
				Already on <span class="font-semibold">{refusal.holder.name}</span>
				<span class="mt-xs flex flex-wrap gap-sm">
					<Button variant="line" size="sm" onclick={openHolder}>
						{refusal.holder.isLocation ? 'Open that location' : 'Open that item'}
					</Button>
					<Button variant="line" size="sm" onclick={moveHere} loading={moving}>
						Move tag here
					</Button>
				</span>
			{:else}
				{refusal.message}
			{/if}
		</p>
	{/if}
</div>
