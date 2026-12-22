import { render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	device: { kind: 'mouse' as 'mouse' | 'touch', isMouse: true, isTouch: false, isWide: false },
	recent: vi.fn(),
	draftSummary: vi.fn(),
	cleanupOverview: vi.fn(),
}));

vi.mock('$lib/stores/device.svelte', () => ({ device: mocks.device }));
vi.mock('$lib/api/search', () => ({ search: { query: mocks.recent } }));
vi.mock('$lib/api/cleanup', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/cleanup')>()),
	cleanup: { overview: mocks.cleanupOverview },
}));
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

const openOverview = (total: number) => ({
	counts: total ? { not_tagged: total - 2, no_photo: 2, vague_name: 0 } : {},
	total,
	rooms: total
		? {
				not_tagged: [{ id: 'k', name: 'Kitchen', count: total - 2 }],
				no_photo: [{ id: 'g', name: 'Garage', count: 2 }],
			}
		: {},
	dismissed: 0,
	building: false,
});

function setDevice(kind: 'mouse' | 'touch') {
	mocks.device.kind = kind;
	mocks.device.isTouch = kind === 'touch';
	mocks.device.isMouse = kind === 'mouse';
}

describe('Home shortcut row', () => {
	beforeEach(() => {
		mocks.cleanupOverview.mockReset().mockResolvedValue(openOverview(0));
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

describe('Home Cleanup card', () => {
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
		mocks.cleanupOverview.mockReset().mockResolvedValue(openOverview(12));
	});

	it('shows the total and the biggest kinds, and opens Cleanup', async () => {
		setDevice('mouse');
		render(Home);
		const open = await screen.findByRole('link', { name: /12\s*things to look at/ });
		expect(open).toHaveAttribute('href', '/cleanup');
		expect(screen.getByText('Not tagged 10 · No photo 2')).toBeInTheDocument();
		expect(screen.queryByRole('link', { name: /^Walk / })).not.toBeInTheDocument();
	});

	it('shows a Walk chip for the Room with the most walk problems on touch', async () => {
		setDevice('touch');
		render(Home);
		const walk = await screen.findByRole('link', { name: 'Walk Kitchen' });
		expect(walk).toHaveAttribute('href', '/cleanup/walk/k');
	});

	it('has no card when nothing is open', async () => {
		setDevice('mouse');
		mocks.cleanupOverview.mockResolvedValue(openOverview(0));
		render(Home);
		await waitFor(() => expect(screen.getByText('Nothing added yet.')).toBeInTheDocument());
		expect(screen.queryByText(/to look at/)).not.toBeInTheDocument();
	});
});

describe('Home section order', () => {
	const emptySearch = {
		hits: [],
		total: 0,
		offset: 0,
		limit: 8,
		status: { building: false, refreshing: false, indexed: 0, total: 0, updated_at: null },
		did_you_mean: null,
	};

	beforeEach(() => {
		mocks.cleanupOverview.mockReset().mockResolvedValue(openOverview(0));
		mocks.draftSummary.mockReset().mockResolvedValue({
			name: 'Kabel',
			photo: null,
			updatedAt: Date.now(),
		});
		mocks.recent.mockReset().mockResolvedValue(emptySearch);
	});

	/** Whether `a` comes before `b` in the document (and so in the tab order). */
	const before = (a: Element, b: Element) =>
		(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

	it('on the phone puts Recently added right after Search, ahead of Needs attention and Shortcuts', async () => {
		setDevice('touch');
		mocks.device.isWide = false;
		render(Home);
		await screen.findByRole('link', { name: /Resume draft/ });
		const search = screen.getByLabelText('Search the catalogue');
		const recent = screen.getByText('Recently added');
		const attention = screen.getByText('Needs attention');
		const shortcuts = screen.getByText('Shortcuts');
		expect(before(search, recent)).toBe(true);
		expect(before(recent, attention)).toBe(true);
		expect(before(attention, shortcuts)).toBe(true);
	});

	it('from 1024px keeps Search, Needs attention and Shortcuts on the left and Recently added on the right', async () => {
		setDevice('touch');
		mocks.device.isWide = true;
		const { container } = render(Home);
		await screen.findByRole('link', { name: /Resume draft/ });
		const [left, right] = Array.from(container.querySelectorAll(':scope > div > div'));
		expect(left).toBeDefined();
		expect(right).toBeDefined();
		expect(left.contains(screen.getByLabelText('Search the catalogue'))).toBe(true);
		expect(left.contains(screen.getByText('Needs attention'))).toBe(true);
		expect(left.contains(screen.getByText('Shortcuts'))).toBe(true);
		expect(right.contains(screen.getByText('Recently added'))).toBe(true);
		expect(right.contains(screen.getByText('Needs attention'))).toBe(false);
		mocks.device.isWide = false;
	});
});
