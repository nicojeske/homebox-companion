import { render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { printerStateFixture } from '$lib/components/settings/printerSectionFixture';

const mocks = vi.hoisted(() => ({
	device: { kind: 'mouse' as 'mouse' | 'touch', isMouse: true, isTouch: false, isWide: false },
	recent: vi.fn(),
}));

vi.mock('$lib/stores/device.svelte', () => ({ device: mocks.device }));
vi.mock('$lib/api/search', () => ({ search: { query: mocks.recent } }));
vi.mock('$lib/api/items', () => ({ items: { getThumbnail: vi.fn() } }));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/utils/routeGuard')>()),
	routeGuards: { home: () => true },
}));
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

import Home from './+page.svelte';
import { printerSettings } from '$lib/workflows/printerSettings.svelte';

describe('Home shortcut row where the browser can print', () => {
	beforeEach(() => {
		mocks.recent.mockReset().mockResolvedValue({
			hits: [],
			total: 0,
			offset: 0,
			limit: 8,
			status: { building: false, refreshing: false, indexed: 0, total: 0, updated_at: null },
			did_you_mean: null,
		});
	});

	it('shows on a mouse device with Print tags and the Next tag number', async () => {
		render(Home);

		await waitFor(() => expect(screen.getByText('next 001-281')).toBeInTheDocument());
		expect(screen.getByText('Shortcuts')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: /Print tags/ })).toHaveAttribute('href', '/print-tags');
		expect(screen.queryByText('Move things')).not.toBeInTheDocument();
	});

	it('shows the number the next print takes, past what Homebox already holds', async () => {
		render(Home);
		await waitFor(() => expect(printerSettings.state).not.toBeNull());
		printerSettings.state = {
			...printerStateFixture,
			next_tag_number: 1600,
			hint: 2001,
			reserve_from: 2001,
		};

		await waitFor(() => expect(screen.getByText('next 002-001')).toBeInTheDocument());
	});

	it('says none left, with a warning mark, once the next print would reach 999-000', async () => {
		render(Home);
		await waitFor(() => expect(printerSettings.state).not.toBeNull());
		printerSettings.state = {
			...printerStateFixture,
			next_tag_number: 999_000,
			reserve_from: 999_000,
			running_low: true,
		};

		await waitFor(() => expect(screen.getByText('none left')).toBeInTheDocument());
		expect(screen.getByRole('link', { name: /Print tags/ })).toHaveAccessibleName(
			/needs a look: no tag numbers are left/i
		);
	});
});
