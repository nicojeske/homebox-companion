<script lang="ts">
	/**
	 * AssetIdInput - Input field with QR scanner for asset IDs
	 *
	 * Features:
	 * - Text input for manual entry
	 * - QR scan button to scan pre-printed QR codes
	 * - Parses the legacy QR URL format (https://homebox.duelion.com/a/{asset_id})
	 *   and the compact tag format (a{digits}, e.g. a123123)
	 * - Falls back to treating the scanned text as the raw asset ID (manual
	 *   entry, bare 1D barcodes, etc.)
	 */
	import { onMount, onDestroy } from 'svelte';
	import { QrCode } from 'lucide-svelte';
	import QrScanner from '$lib/components/QrScanner.svelte';
	import { resolveScannedCode } from '$lib/services/scanResolver';
	import { parseScannedCode } from '$lib/utils/scanCode';
	import { scanRouter } from '$lib/scan/scanRouter.svelte';
	import { showToast } from '$lib/stores/ui.svelte';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { browseWorkflow } from '$lib/workflows/browse.svelte';
	import { AssetIdRefusalCheck, type AssetIdHolder } from '$lib/workflows/assetIdRefusal.svelte';
	import { FOCUS_RING } from '$lib/components/partStyles';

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
		/**
		 * Notified whenever the built-in QR scanner overlay opens/closes.
		 * Lets a parent page (e.g. one with its own keyboard shortcuts) know
		 * an unrelated full-screen overlay is covering the page, since the
		 * scanner's open state otherwise lives entirely inside this component.
		 */
		onScannerToggle?: (open: boolean) => void;
	}

	let {
		value,
		disabled = false,
		placeholder = 'e.g., 000-001',
		showLabel = true,
		onChange,
		excludeItemId,
		onRefusalChange,
		onScannerToggle,
	}: Props = $props();

	let showScanner = $state(false);
	let unregisterScanTask: (() => void) | null = null;

	// While mounted, this field takes the scans over from the scan router (as a task), so a
	// BLE scan fills it instead of opening what was scanned. Task modes replace this later.
	onMount(() => {
		unregisterScanTask = scanRouter.registerTask({
			label: 'Adding',
			onCode: (_code, raw) => handleScan(raw),
		});
	});

	onDestroy(() => {
		unregisterScanTask?.();
	});

	$effect(() => {
		onScannerToggle?.(showScanner);
	});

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

	async function openLocationHolder(holder: AssetIdHolder) {
		await browseWorkflow.showLocation({ id: holder.id, name: holder.name });
		await goto(resolve('/browse'));
	}

	async function handleScan(scannedText: string) {
		const parsed = await resolveScannedCode(scannedText);

		if (parsed.kind === 'location') {
			// A location tag was scanned into an item field - reject rather than
			// silently storing the location's URL/tag as an asset ID.
			showToast("That's a location tag, not an item tag.", 'warning');
			showScanner = false;
			return;
		}

		// Bare 1D barcodes and manually-entered text won't match a known
		// pattern ('unknown') - fall back to treating the resolved text as
		// the raw asset ID.
		const assetId = parsed.kind === 'asset' ? parsed.assetId : parsed.raw;
		onChange(assetId || null);
		showScanner = false;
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

	function handleScannerClose() {
		showScanner = false;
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

		<button
			type="button"
			onclick={() => (showScanner = true)}
			{disabled}
			class="btn-icon-touch shrink-0 rounded-control border border-card-edge bg-oak-raised text-ink-faded transition-colors hover:border-ink-pencil hover:bg-oak-raised hover:text-ink disabled:opacity-50"
			aria-label="Scan QR code"
			title="Scan QR code"
		>
			<QrCode size={18} />
		</button>
	</div>

	{#if refusal}
		<p id="asset-id-refusal" class="mt-xs text-label text-late-red" role="alert">
			{#if refusal.holder}
				Already on
				{#if refusal.holder.isLocation}
					<button
						type="button"
						class="inline-flex min-h-touch min-w-touch items-center rounded-control font-semibold underline underline-offset-2 {FOCUS_RING}"
						onclick={() => refusal?.holder && openLocationHolder(refusal.holder)}
					>
						{refusal.holder.name}
					</button>
				{:else}
					<a
						href={resolve('/items/[id]', { id: refusal.holder.id })}
						class="inline-flex min-h-touch min-w-touch items-center rounded-control font-semibold underline underline-offset-2 {FOCUS_RING}"
					>
						{refusal.holder.name}
					</a>
				{/if}
			{:else}
				{refusal.message}
			{/if}
		</p>
	{/if}
</div>

{#if showScanner}
	<QrScanner onScan={handleScan} onClose={handleScannerClose} title="Scan Asset ID QR Code" />
{/if}
