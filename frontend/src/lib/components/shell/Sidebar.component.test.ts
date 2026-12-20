import { render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { printerStateFixture } from '$lib/components/settings/printerSectionFixture';

// A browser that reaches the printer over (fake) Web Serial.
vi.mock('$lib/printer/transport', async () => {
	const { fakePrinterTransport } = await import('$lib/printer/fakeLink');
	const transport = fakePrinterTransport();
	return { printerTransport: () => transport };
});
vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: {
		get: vi.fn().mockResolvedValue(printerStateFixture),
		setNextTagNumber: vi.fn(),
		reserve: vi.fn(),
	},
}));

import { sidebarNav } from '$lib/navigation/config';
import Sidebar from './Sidebar.svelte';

describe('Sidebar', () => {
	it('shows the next tag number, typed, on the Print tags entry', async () => {
		const sections = sidebarNav({
			deviceKind: 'mouse',
			demo: false,
			scanShelfHref: '/capture',
			printing: true,
		});
		render(Sidebar, { sections, path: '/' });

		const entry = screen.getByRole('link', { name: /Print tags/ });
		await waitFor(() => expect(within(entry).getByText('001-281')).toHaveClass('font-record'));
	});
});
