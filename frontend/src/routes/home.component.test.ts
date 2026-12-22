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

	it('shows the draft, linking to /add', async () => {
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
		expect(screen.queryByText('Needs attention')).not.toBeInTheDocument();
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

	const texts = () =>
		['Search the catalogue', 'Resume draft', 'Shortcuts', 'Recently added', 'Needs attention'].map(
			(t) =>
				t === 'Search the catalogue'
					? screen.getByLabelText(t)
					: t === 'Resume draft'
						? screen.getByRole('link', { name: /Resume draft/ })
						: screen.getByText(t)
		);

	const expectInOrder = (elements: Element[]) =>
		elements.slice(1).forEach((el, i) => expect(before(elements[i], el)).toBe(true));

	it('on the phone goes Search, Resume, Shortcuts, Recently added, Needs attention', async () => {
		setDevice('touch');
		mocks.device.isWide = false;
		mocks.cleanupOverview.mockResolvedValue(openOverview(12));
		render(Home);
		await screen.findByRole('link', { name: /Resume draft/ });
		await screen.findByText('Needs attention');
		expectInOrder(texts());
	});

	it('on the phone has no Needs attention for a draft alone', async () => {
		setDevice('touch');
		mocks.device.isWide = false;
		render(Home);
		await screen.findByRole('link', { name: /Resume draft/ });
		expect(screen.queryByText('Needs attention')).not.toBeInTheDocument();
	});

	it('from 1024px keeps Needs attention, Resume and Shortcuts left of Recently added', async () => {
		setDevice('touch');
		mocks.device.isWide = true;
		render(Home);
		await screen.findByRole('link', { name: /Resume draft/ });
		const [search, resume, shortcuts, recent, attention] = texts();
		// Tab order: down the left column, then the right one.
		expectInOrder([search, attention, resume, shortcuts, recent]);
		// The block (a direct child of the page grid) holding an element.
		const block = (el: Element) => el.closest('.lg\\:grid > div')!;
		expect(block(recent)).toHaveClass('lg:col-start-2', 'lg:row-start-1', 'lg:row-span-6');
		for (const el of [search, attention, resume, shortcuts])
			expect(block(el)).toHaveClass('lg:col-start-1');
		mocks.device.isWide = false;
	});
});
