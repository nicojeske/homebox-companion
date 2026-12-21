import { render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	device: { kind: 'mouse' as 'mouse' | 'touch', isMouse: true, isTouch: false, isWide: false },
	recent: vi.fn(),
	draftSummary: vi.fn(),
}));

vi.mock('$lib/stores/device.svelte', () => ({ device: mocks.device }));
vi.mock('$lib/api/search', () => ({ search: { query: mocks.recent } }));
vi.mock('$lib/api/items', () => ({ items: { getThumbnail: vi.fn() } }));
vi.mock('$lib/services/quickAddDraftStore', () => ({
	idbDraftStore: { summary: mocks.draftSummary },
}));
vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/utils/routeGuard')>()),
	routeGuards: { home: () => true },
}));

import Home from './+page.svelte';

function setDevice(kind: 'mouse' | 'touch') {
	mocks.device.kind = kind;
	mocks.device.isTouch = kind === 'touch';
	mocks.device.isMouse = kind === 'mouse';
}

describe('Home shortcut row', () => {
	beforeEach(() => {
		mocks.draftSummary.mockReset().mockResolvedValue(null);
		mocks.recent.mockReset().mockResolvedValue({
			hits: [],
			total: 0,
			offset: 0,
			limit: 8,
			status: { building: false, refreshing: false, indexed: 0, total: 0, updated_at: null },
			did_you_mean: null,
		});
	});

	it('is hidden on a mouse device', async () => {
		setDevice('mouse');
		render(Home);
		await waitFor(() => expect(screen.getByText('Nothing added yet.')).toBeInTheDocument());
		expect(screen.queryByText('Shortcuts')).not.toBeInTheDocument();
		expect(screen.queryByText('Move things')).not.toBeInTheDocument();
		expect(screen.queryByText('Scan a shelf')).not.toBeInTheDocument();
	});

	it('shows Move things and Scan a shelf on a touch device', async () => {
		setDevice('touch');
		render(Home);
		await waitFor(() => expect(screen.getByText('Nothing added yet.')).toBeInTheDocument());
		expect(screen.getByText('Shortcuts')).toBeInTheDocument();
		expect(screen.getByText('Move things')).toBeInTheDocument();
		expect(screen.getByText('Scan a shelf')).toBeInTheDocument();
	});
});

describe('Home Resume draft card', () => {
	beforeEach(() => {
		setDevice('mouse');
		mocks.draftSummary.mockReset().mockResolvedValue(null);
		mocks.recent.mockReset().mockResolvedValue({
			hits: [],
			total: 0,
			offset: 0,
			limit: 8,
			status: { building: false, refreshing: false, indexed: 0, total: 0, updated_at: null },
			did_you_mean: null,
		});
	});

	it('shows the draft under Needs attention, linking to /add', async () => {
		mocks.draftSummary.mockResolvedValue({
			name: 'Kabel',
			photo: null,
			updatedAt: Date.now() - 5 * 60_000,
		});
		render(Home);
		const card = await screen.findByRole('link', { name: /Resume draft/ });
		expect(card).toHaveAttribute('href', expect.stringMatching(/\/add$/));
		expect(card).toHaveTextContent('Kabel');
		expect(card).toHaveTextContent('5 minutes ago');
		expect(screen.getByText('Needs attention')).toBeInTheDocument();
	});

	it('says Unnamed item for a draft without a name', async () => {
		mocks.draftSummary.mockResolvedValue({ name: '', photo: null, updatedAt: Date.now() });
		render(Home);
		expect(await screen.findByText('Unnamed item')).toBeInTheDocument();
	});

	it('is hidden when no draft exists', async () => {
		render(Home);
		await waitFor(() => expect(screen.getByText('Nothing added yet.')).toBeInTheDocument());
		expect(screen.queryByText('Resume draft')).not.toBeInTheDocument();
		expect(screen.queryByText('Needs attention')).not.toBeInTheDocument();
	});
});
