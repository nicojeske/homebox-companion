import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { printerStateFixture } from './printerSectionFixture';

const mocks = vi.hoisted(() => {
	// This browser printed 001-281 and 001-282 last.
	localStorage.setItem('hbc-last-print', JSON.stringify([[1281, 1282]]));
	return { reserve: vi.fn(), links: [] as { jobs: unknown[] }[] };
});

vi.mock('$lib/printer/transport', async () => {
	const { fakePrinterTransport } = await import('$lib/printer/fakeLink');
	const transport = fakePrinterTransport({ battery: 80 });
	mocks.links = transport.links;
	return { printerTransport: () => transport };
});
vi.mock('$lib/printer/tagRow', async () => {
	const { Bitmap } = await import('$lib/printer/bitmap');
	const row = async () => new Bitmap(384, 75);
	return { renderTagRow: row, renderTestRow: row, renderRulerRow: row };
});
vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: {
		get: vi.fn().mockResolvedValue(printerStateFixture),
		setNextTagNumber: vi.fn(),
		reserve: mocks.reserve,
	},
}));

import { uiStore } from '$lib/stores/ui.svelte';
import PrinterSection from './PrinterSection.svelte';

describe('Settings → Printer, Reprint last', () => {
	it('reprints the last print without reserving numbers', async () => {
		render(PrinterSection);

		await fireEvent.click(screen.getByRole('button', { name: 'Reprint last' }));

		await waitFor(() =>
			expect(uiStore.toasts.at(-1)?.message).toBe('Reprinted 001-281 and 001-282')
		);
		expect(mocks.links[0].jobs).toHaveLength(1);
		expect(mocks.reserve).not.toHaveBeenCalled();
	});
});
