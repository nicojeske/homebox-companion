import { render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { printerStateFixture } from '$lib/components/settings/printerSectionFixture';

const mocks = vi.hoisted(() => ({
	device: { kind: 'mouse' as 'mouse' | 'touch', isMouse: true, isTouch: false, isWide: false },
	recent: vi.fn(),
}));

vi.mock('$lib/stores/device.svelte', () => ({ device: mocks.device }));
vi.mock('$lib/api/items', () => ({
	items: { recent: mocks.recent, getThumbnail: vi.fn() },
}));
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

describe('Home shortcut row where the browser can print', () => {
	beforeEach(() => {
		mocks.recent.mockReset().mockResolvedValue([]);
	});

	it('shows on a mouse device with Print tags and the Next tag number', async () => {
		render(Home);

		await waitFor(() => expect(screen.getByText('next 001-281')).toBeInTheDocument());
		expect(screen.getByText('Shortcuts')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: /Print tags/ })).toHaveAttribute('href', '/print-tags');
		expect(screen.queryByText('Move things')).not.toBeInTheDocument();
	});
});
