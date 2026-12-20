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

describe('PrinterStatus', () => {
	it('shows M110 and the next tag number when a printer is paired', () => {
		setup();
		expect(screen.getByText('M110 · next 001-281')).toBeInTheDocument();
		expect(screen.queryByRole('link')).not.toBeInTheDocument();
	});

	it('offers Set up printer, linking to Settings > Printer, when none is paired', () => {
		setup({ paired: false });
		const link = screen.getByRole('link', { name: 'Set up printer' });
		expect(link.getAttribute('href')).toMatch(/\/settings#settings-printer$/);
	});

	it('is hidden in a browser without printing support', () => {
		const { settings } = setup({ available: false });
		expect(screen.queryByText(/M110|Set up printer/)).not.toBeInTheDocument();
		expect(settings.printingAvailable).toBe(false);
	});

	it('uses warning ink when the next tag number is unset', () => {
		setup({ state: serverState({ next_tag_number: null, is_set: false }) });
		const line = screen.getByText('M110 · next not set');
		expect(line).toHaveClass('text-late-red');
	});

	it('uses warning ink when fewer than 10,000 tag numbers remain', () => {
		setup({ state: serverState({ next_tag_number: 990_000, running_low: true }) });
		expect(screen.getByText('M110 · next 990-000')).toHaveClass('text-late-red');
	});

	it('uses plain ink otherwise', () => {
		setup();
		expect(screen.getByText('M110 · next 001-281')).not.toHaveClass('text-late-red');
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
		expect(screen.getByText('M110 · next 001-281')).toBeInTheDocument();
		settings.state = serverState({ next_tag_number: 1283 });
		flushSync();
		expect(screen.getByText('M110 · next 001-283')).toBeInTheDocument();
		device.paired = null;
		flushSync();
		expect(screen.getByText('Set up printer')).toBeInTheDocument();
	});
});
