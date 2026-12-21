import { render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: { get: vi.fn(), setNextTagNumber: vi.fn(), reserve: vi.fn() },
}));

import type { PrinterState } from '$lib/api/printer';
import { PrinterDeviceService } from '$lib/workflows/printerDevice.svelte';
import { PrinterSettingsService } from '$lib/workflows/printerSettings.svelte';
import PrinterStatus from './PrinterStatus.svelte';

const roll = { x_offset: 58, gap: 16, row_height: 75, density: 6, speed: 1 };

function serverState(overrides: Partial<PrinterState> = {}): PrinterState {
	return {
		next_tag_number: 1281,
		is_set: true,
		hint: 1281,
		running_low: false,
		reserve_from: 1281,
		ceiling_warning: false,
		highest_asset_id: 999_234,
		roll,
		...overrides,
	};
}

function setup(options: { available?: boolean; paired?: boolean; state?: PrinterState } = {}) {
	const settings = new PrinterSettingsService({ printingAvailable: options.available ?? true });
	settings.state = options.state ?? serverState();
	const device = new PrinterDeviceService(
		{ storage: null, transport: null, renderTestRow: vi.fn(), renderRulerRow: vi.fn() },
		settings
	);
	if (options.paired ?? true) device.paired = { name: 'M110', transport: 'web-serial' };
	render(PrinterStatus, { settings, device });
	return { settings, device };
}

const statusLine = () => screen.getByLabelText('Printer');

describe('PrinterStatus', () => {
	it('shows M110 and the next tag number, typed, with a green dot when a printer is paired', () => {
		setup();
		expect(statusLine()).toHaveTextContent('M110 · next 001-281');
		expect(screen.getByText('001-281')).toHaveClass('font-record');
		expect(statusLine().querySelector('.bg-ok-green')).not.toBeNull();
		expect(screen.queryByRole('link')).not.toBeInTheDocument();
	});

	it('offers Set up printer, linking to Settings > Printer, when none is paired', () => {
		setup({ paired: false });
		const link = screen.getByRole('link', { name: 'Set up printer' });
		expect(link.getAttribute('href')).toMatch(/\/settings#settings-printer$/);
		expect(statusLine().querySelector('.bg-ok-green')).toBeNull();
	});

	it('is hidden in a browser without printing support', () => {
		const { settings } = setup({ available: false });
		expect(screen.queryByText(/M110|Set up printer/)).not.toBeInTheDocument();
		expect(settings.printingAvailable).toBe(false);
	});

	it.each([
		['unset', serverState({ next_tag_number: null, is_set: false, reserve_from: null })],
		[
			'running low',
			serverState({ next_tag_number: 990_000, reserve_from: 990_000, running_low: true }),
		],
	])('needs a look when the number is %s, paired or not, never in failure red', (_, state) => {
		for (const paired of [true, false]) {
			document.body.innerHTML = '';
			setup({ state, paired });
			expect(statusLine()).toHaveClass('border-dashed');
			expect(statusLine()).toHaveAccessibleDescription(/needs a look/i);
			expect(statusLine().querySelector('.text-late-red')).toBeNull();
			expect(statusLine().querySelector('.bg-ok-green')).toBeNull();
		}
	});

	it('shows the number the next print takes, past what Homebox already holds', () => {
		setup({ state: serverState({ next_tag_number: 1600, hint: 2001, reserve_from: 2001 }) });
		expect(statusLine()).toHaveTextContent(/M110 · next 002-001$/);
	});

	it('says none left, with a look, once the next print would reach 999-000', () => {
		for (const paired of [true, false]) {
			document.body.innerHTML = '';
			setup({
				paired,
				state: serverState({ next_tag_number: 999_000, reserve_from: 999_000, running_low: true }),
			});
			expect(statusLine()).toHaveClass('border-dashed');
			expect(statusLine()).toHaveAccessibleDescription(/no tag numbers are left/i);
		}
		document.body.innerHTML = '';
		setup({
			state: serverState({ next_tag_number: 999_000, reserve_from: 999_000, running_low: true }),
		});
		expect(statusLine()).toHaveTextContent(/M110 · none left$/);
	});

	it('shows the unset number in words', () => {
		setup({ state: serverState({ next_tag_number: null, is_set: false, reserve_from: null }) });
		expect(statusLine()).toHaveTextContent(/M110 · next not set$/);
	});

	it('needs no look otherwise', () => {
		setup();
		expect(statusLine()).not.toHaveClass('border-dashed');
	});

	it('shows the battery once known and not before', () => {
		const { device } = setup();
		expect(screen.queryByText(/%/)).not.toBeInTheDocument();
		device.battery = { percent: 80, at: 1 };
		flushSync();
		expect(screen.getByText('80%')).toBeInTheDocument();
	});

	it('follows the shared state: a reserved print, pairing and forgetting', () => {
		const { settings, device } = setup({ paired: false });
		expect(screen.getByText('Set up printer')).toBeInTheDocument();
		device.paired = { name: 'M110', transport: 'web-serial' };
		flushSync();
		expect(statusLine()).toHaveTextContent('M110 · next 001-281');
		settings.state = serverState({ next_tag_number: 1283, reserve_from: 1283 });
		flushSync();
		expect(statusLine()).toHaveTextContent('M110 · next 001-283');
		device.paired = null;
		flushSync();
		expect(screen.getByText('Set up printer')).toBeInTheDocument();
	});
});
