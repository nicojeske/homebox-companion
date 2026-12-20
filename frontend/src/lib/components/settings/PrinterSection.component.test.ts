import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { printerStateFixture } from './printerSectionFixture';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));

// A browser that reaches the printer over (fake) Web Serial.
vi.mock('$lib/printer/transport', async () => {
	const { fakePrinterTransport } = await import('$lib/printer/fakeLink');
	const transport = fakePrinterTransport({ battery: 82 });
	return { printerTransport: () => transport };
});
vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: { get: mocks.get, setNextTagNumber: vi.fn(), reserve: vi.fn() },
}));

import PrinterSection from './PrinterSection.svelte';

beforeEach(() => {
	mocks.get.mockReset().mockResolvedValue(printerStateFixture);
});

describe('Settings → Printer, printer area', () => {
	it('sets the printer up, shows its name and transport, and forgets it', async () => {
		render(PrinterSection);
		expect(screen.getByText('Not set up')).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Set up' }));

		await waitFor(() => expect(screen.getByText('M110')).toBeInTheDocument());
		expect(screen.getByText(/over Web Serial/)).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Test print' })).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Forget' }));

		await waitFor(() => expect(screen.getByText('Not set up')).toBeInTheDocument());
	});
});
