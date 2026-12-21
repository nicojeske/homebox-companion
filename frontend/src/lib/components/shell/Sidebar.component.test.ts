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
import { printerSettings } from '$lib/workflows/printerSettings.svelte';
import Sidebar from './Sidebar.svelte';

const sections = () =>
	sidebarNav({ deviceKind: 'mouse', demo: false, scanShelfHref: '/capture', printing: true });

describe('Sidebar', () => {
	it('opens with the brass Add item link above Home', () => {
		render(Sidebar, { sections: sections(), path: '/' });

		const add = screen.getByRole('link', { name: 'Add item' });
		expect(add).toHaveAttribute('href', '/add');
		expect(add).toHaveClass('bg-brass-fill');
		const home = screen.getByRole('link', { name: 'Home' });
		expect(add.compareDocumentPosition(home) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('shows the next tag number, typed, on the Print tags entry', async () => {
		render(Sidebar, { sections: sections(), path: '/' });

		const entry = screen.getByRole('link', { name: /Print tags/ });
		await waitFor(() => expect(within(entry).getByText('001-281')).toHaveClass('font-record'));
	});

	it('shows the number the next print takes, past what Homebox already holds', async () => {
		render(Sidebar, { sections: sections(), path: '/' });
		await waitFor(() => expect(printerSettings.state).not.toBeNull());
		printerSettings.state = {
			...printerStateFixture,
			next_tag_number: 1600,
			hint: 2001,
			reserve_from: 2001,
		};

		const entry = screen.getByRole('link', { name: /Print tags/ });
		await waitFor(() => expect(within(entry).getByText('002-001')).toBeInTheDocument());
	});

	it('says none left, with a warning mark, once the next print would reach 999-000', async () => {
		render(Sidebar, { sections: sections(), path: '/' });
		await waitFor(() => expect(printerSettings.state).not.toBeNull());
		printerSettings.state = {
			...printerStateFixture,
			next_tag_number: 999_000,
			reserve_from: 999_000,
			running_low: true,
		};

		const entry = screen.getByRole('link', { name: /Print tags/ });
		await waitFor(() => expect(within(entry).getByText('none left')).toBeInTheDocument());
		expect(entry).toHaveAccessibleName(/needs a look: no tag numbers are left/i);
		expect(within(entry).queryByText('999-000')).not.toBeInTheDocument();
	});
});
