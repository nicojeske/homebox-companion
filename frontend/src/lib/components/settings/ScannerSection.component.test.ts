import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { ScanFeedback } from '$lib/scan/feedback.svelte';
import {
	BLE_SCANNER_STORAGE_KEY,
	BleScannerService,
	type ScannerBluetooth,
} from '$lib/services/bleScanner.svelte';
import ScannerSection from './ScannerSection.svelte';

function setup(
	options: { remembered?: boolean; canRestore?: boolean; supported?: boolean; touch?: boolean } = {}
) {
	const bluetooth: ScannerBluetooth = {
		requestDevice: vi.fn(async () => {
			throw new DOMException('User cancelled', 'NotFoundError');
		}),
	};
	if (options.canRestore) bluetooth.getDevices = async () => [];
	const store = new Map<string, string>();
	if (options.remembered) {
		store.set(BLE_SCANNER_STORAGE_KEY, JSON.stringify({ id: 's1', name: 'BCST-47' }));
	}
	const storage = {
		getItem: (k: string) => store.get(k) ?? null,
		setItem: (k: string, v: string) => void store.set(k, v),
		removeItem: (k: string) => void store.delete(k),
	};
	const scanner = new BleScannerService({
		bluetooth: options.supported === false ? null : bluetooth,
		storage,
	});
	const tone = vi.fn();
	const feedback = new ScanFeedback({ storage: null, tone });
	render(ScannerSection, { scanner, feedback, touch: options.touch ?? true });
	return { scanner, feedback, bluetooth, tone };
}

describe('Settings > Scanner', () => {
	it('names the remembered scanner and its state, and Forget removes it', async () => {
		const { scanner } = setup({ remembered: true });
		expect(screen.getByText('BCST-47')).toBeInTheDocument();
		expect(screen.getByTestId('scanner-state')).toHaveTextContent('Not connected.');

		await fireEvent.click(screen.getByRole('button', { name: 'Forget' }));

		expect(scanner.deviceName).toBeNull();
		expect(screen.queryByText('BCST-47')).toBeNull();
		expect(screen.getByText('Not set up')).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Forget' })).toBeNull();
	});

	it('Connect opens the scanner picker', async () => {
		const { bluetooth } = setup();
		await fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
		expect(bluetooth.requestDevice).toHaveBeenCalledTimes(1);
	});

	it('tells how to get the silent reconnect where the browser lacks it', () => {
		setup();
		expect(screen.getByText(/Web Bluetooth new permissions backend/)).toBeInTheDocument();
	});

	it('leaves the flag hint out where the browser can reconnect silently', () => {
		setup({ canRestore: true });
		expect(screen.queryByText(/Web Bluetooth new permissions backend/)).toBeNull();
	});

	it('Beep on scan starts off and switches the tone on', async () => {
		const { feedback } = setup();
		const box = screen.getByRole('checkbox', { name: /Beep on scan/ });
		expect(box).not.toBeChecked();
		await fireEvent.click(box);
		expect(feedback.beep).toBe(true);
	});

	it('says the scanner needs Web Bluetooth where there is none', () => {
		setup({ supported: false });
		expect(screen.getByText(/needs Chrome on Android/)).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
	});

	it('is absent on mouse devices', () => {
		setup({ touch: false });
		expect(screen.queryByText('Beep on scan')).toBeNull();
	});
});
