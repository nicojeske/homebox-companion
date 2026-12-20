import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { printerStateFixture } from './printerSectionFixture';

const mocks = vi.hoisted(() => ({
	transport: null as import('$lib/printer/fakeLink').FakeTransport | null,
}));

// A browser without Web Serial that reaches the printer over (fake) Web Bluetooth.
vi.mock('$lib/printer/transport', async () => {
	const { fakePrinterTransport } = await import('$lib/printer/fakeLink');
	mocks.transport = Object.assign(fakePrinterTransport({ name: 'Q199E1234' }, 'Q199E1234'), {
		transport: 'web-bluetooth' as const,
		label: 'Web Bluetooth',
	});
	return { printerTransport: () => mocks.transport };
});
// Drawing the row needs FontFace, which jsdom lacks; the bytes are tested elsewhere.
vi.mock('$lib/printer/tagRow', async (original) => {
	const { Bitmap } = await import('$lib/printer/bitmap');
	return {
		...(await original<typeof import('$lib/printer/tagRow')>()),
		renderTestRow: async () => new Bitmap(384, 75),
	};
});
vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: {
		get: vi.fn().mockResolvedValue(printerStateFixture),
		setNextTagNumber: vi.fn(),
		reserve: vi.fn(),
	},
}));

import PrinterSection from './PrinterSection.svelte';

describe('Settings → Printer over Web Bluetooth', () => {
	it('names the transport before a printer is set up, without asking for system pairing', () => {
		render(PrinterSection);

		expect(screen.getByText(/over Web Bluetooth/)).toBeInTheDocument();
		expect(screen.queryByText(/system's Bluetooth settings/)).not.toBeInTheDocument();
	});

	it('runs the Test print over this transport', async () => {
		render(PrinterSection);

		await fireEvent.click(screen.getByRole('button', { name: 'Test print' }));

		await waitFor(() => expect(mocks.transport?.links[0].log).toContain('done'));
		expect(mocks.transport?.links[0].jobs).toHaveLength(1);
		expect(screen.getByText('Q199E1234')).toBeInTheDocument();
		expect(screen.getByText(/Set up in this browser over Web Bluetooth/)).toBeInTheDocument();
	});
});
