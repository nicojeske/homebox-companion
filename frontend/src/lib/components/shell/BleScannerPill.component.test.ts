import { fireEvent, render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));

import { goto } from '$app/navigation';
import {
	BleScannerService,
	type BleScannerStatus,
	type ScannerBluetooth,
} from '$lib/services/bleScanner.svelte';
import BleScannerPill from './BleScannerPill.svelte';

function setup(options: { status?: BleScannerStatus; touch?: boolean; supported?: boolean } = {}) {
	const bluetooth: ScannerBluetooth = {
		requestDevice: vi.fn(async () => {
			throw new DOMException('User cancelled', 'NotFoundError');
		}),
	};
	const scanner = new BleScannerService({
		bluetooth: options.supported === false ? null : bluetooth,
		storage: null,
	});
	scanner.deviceName = 'BCST-47';
	scanner.status = options.status ?? 'off';
	const connect = vi.spyOn(scanner, 'connect');
	render(BleScannerPill, { scanner, touch: options.touch ?? true });
	return { scanner, connect };
}

describe('BleScannerPill', () => {
	it('shows the connected scanner with the green dot, and opens Settings > Scanner on a tap', async () => {
		setup({ status: 'connected' });
		const pill = screen.getByRole('button', { name: /BCST-47 connected/ });
		expect(screen.getByTestId('ble-connected-dot')).toBeInTheDocument();
		await fireEvent.click(pill);
		expect(goto).toHaveBeenCalledWith('/settings#settings-scanner');
	});

	it.each([
		['connecting', /Connecting to BCST-47/],
		['reconnecting', /Reconnecting to BCST-47/],
	] as const)('pulses while %s', (status, name) => {
		setup({ status });
		const pill = screen.getByRole('button', { name });
		expect(pill.querySelector('.motion-safe\\:animate-pulse')).not.toBeNull();
	});

	it('says Tap to reconnect in red when the silent reconnect failed, and a tap reconnects', async () => {
		const { connect } = setup({ status: 'lost' });
		const pill = screen.getByRole('button', { name: /tap to reconnect/i });
		expect(pill).toHaveTextContent('Tap to reconnect');
		expect(pill.className).toContain('text-late-red');
		await fireEvent.click(pill);
		expect(connect).toHaveBeenCalled();
	});

	it('connects from off on a tap', async () => {
		const { connect } = setup({ status: 'off' });
		await fireEvent.click(screen.getByRole('button', { name: 'Connect BLE scanner' }));
		expect(connect).toHaveBeenCalled();
	});

	it('follows the scanner state as it changes', () => {
		const { scanner } = setup({ status: 'connected' });
		scanner.status = 'reconnecting';
		flushSync();
		expect(screen.getByRole('button', { name: /Reconnecting/ })).toBeInTheDocument();
	});

	it('is absent on mouse devices', () => {
		setup({ touch: false, status: 'connected' });
		expect(screen.queryByRole('button')).toBeNull();
	});

	it('is absent where the browser has no Web Bluetooth', () => {
		setup({ supported: false });
		expect(screen.queryByRole('button')).toBeNull();
	});
});
