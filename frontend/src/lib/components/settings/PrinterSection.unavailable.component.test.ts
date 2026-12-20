import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { printerStateFixture } from './printerSectionFixture';

// A browser with neither Web Serial nor Web Bluetooth (Firefox, Safari).
vi.mock('$lib/printer/transport', () => ({ printerTransport: () => null }));
vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: {
		get: vi.fn().mockResolvedValue(printerStateFixture),
		setNextTagNumber: vi.fn(),
		reserve: vi.fn(),
	},
}));

import PrinterSection from './PrinterSection.svelte';

describe('Settings → Printer in a browser that cannot print', () => {
	it('says printing needs Chrome and offers no printer actions', () => {
		render(PrinterSection);

		expect(screen.getByText(/Printing needs Chrome/)).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Set up' })).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Test print' })).not.toBeInTheDocument();
	});
});
