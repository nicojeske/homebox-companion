<script lang="ts">
	/**
	 * ScannerSection - Settings > Scanner (touch devices only): the BLE scanner set up in this
	 * browser (name and state, Connect, Forget) and Beep on scan. The header pill shows the same
	 * state and links here. State lives in `bleScanner` and `scanFeedback`; this is only the view.
	 */
	import Button from '$lib/components/Button.svelte';
	import IndexCard from '$lib/components/IndexCard.svelte';
	import SectionTab from '$lib/components/SectionTab.svelte';
	import { scanFeedback, type ScanFeedback } from '$lib/scan/feedback.svelte';
	import { bleScanner, type BleScannerService } from '$lib/services/bleScanner.svelte';
	import { device } from '$lib/stores/device.svelte';

	interface Props {
		scanner?: BleScannerService;
		feedback?: ScanFeedback;
		/** Overrides the device kind (tests). */
		touch?: boolean;
	}

	let { scanner = bleScanner, feedback = scanFeedback, touch }: Props = $props();

	const shown = $derived(touch ?? device.isTouch);
	const status = $derived(scanner.status);
	const name = $derived(scanner.deviceName);

	const stateLine = $derived.by(() => {
		switch (status) {
			case 'connected':
				return 'Connected. Its scans work on every screen.';
			case 'connecting':
				return 'Connecting…';
			case 'reconnecting':
				return 'The link dropped. Reconnecting on its own…';
			case 'lost':
				return "Didn't reconnect after the reload. Connect it again.";
			case 'off':
				return name
					? 'Not connected.'
					: 'No BLE scanner is set up in this browser. Switch it on, then connect it here or with the Bluetooth button in the header.';
		}
	});
</script>

{#if shown}
	<section aria-labelledby="settings-scanner" class="font-interface">
		<SectionTab id="settings-scanner" label="BLE scanner" />

		<IndexCard lift={false} title="Connection">
			{#snippet aside()}
				{#if name}
					<span class="shrink-0 font-record text-call-number text-ink">{name}</span>
				{:else if scanner.isSupported}
					<span class="shrink-0 text-caption text-ink-pencil">Not set up</span>
				{/if}
			{/snippet}

			{#if !scanner.isSupported}
				<p class="pt-xs text-label text-ink-faded">
					The BLE scanner needs Chrome on Android (Web Bluetooth). The camera still scans.
				</p>
			{:else}
				<p
					class="pt-xs text-label {status === 'lost' ? 'text-late-red' : 'text-ink-faded'}"
					data-testid="scanner-state"
				>
					{stateLine}
				</p>
				<div class="mt-sm flex flex-wrap items-center gap-sm">
					{#if status !== 'connected' && status !== 'reconnecting'}
						<Button
							variant="line"
							size="sm"
							onclick={() => scanner.connect()}
							loading={status === 'connecting'}
						>
							Connect
						</Button>
					{/if}
					{#if name}
						<Button variant="text" size="sm" onclick={() => scanner.forget()}>Forget</Button>
					{/if}
				</div>
				{#if scanner.error}
					<p class="mt-xs text-label text-late-red" role="alert">{scanner.error}</p>
				{/if}
				{#if !scanner.canRestore}
					<p class="mt-sm text-label text-ink-faded">
						After a reload, the BLE scanner needs a tap on the header button to reconnect. To have
						it reconnect by itself, open <span class="font-record">chrome://flags</span> on this
						phone and enable
						<span class="font-semibold">Web Bluetooth new permissions backend</span>.
					</p>
				{/if}
			{/if}
		</IndexCard>

		<div class="mt-sm">
			<IndexCard lift={false}>
				<label class="flex min-h-touch cursor-pointer items-center gap-md pt-xs">
					<input
						type="checkbox"
						class="h-5 w-5 shrink-0"
						checked={feedback.beep}
						onchange={(e) => feedback.setBeep(e.currentTarget.checked)}
					/>
					<span class="min-w-0 flex-1">
						<span class="block text-body text-ink">Beep on scan</span>
						<span class="block text-label text-ink-faded">
							A short tone with each successful scan, from the scanner or the camera. Saved on this
							device only.
						</span>
					</span>
				</label>
			</IndexCard>
		</div>
	</section>
{/if}
