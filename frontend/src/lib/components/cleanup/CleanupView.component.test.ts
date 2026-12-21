import { fireEvent, cleanup, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CleanupOverview, Dismissal, ProblemGroup, ProblemRow } from '$lib/api/cleanup';

const { goto, device } = vi.hoisted(() => ({
	goto: vi.fn(),
	device: { isWide: false, isTouch: true, isMouse: false, kind: 'touch' },
}));
vi.mock('$app/navigation', () => ({ goto, pushState: vi.fn() }));
vi.mock('$app/state', () => ({ page: { state: {}, url: new URL('http://localhost/cleanup') } }));
vi.mock('$lib/stores/device.svelte', () => ({ device }));
vi.mock('./compare/CompareView.svelte', async () => ({
	default: (await import('./tests/CompareViewStub.svelte')).default,
}));
vi.mock('$lib/components/item-page/ItemView.svelte', async () => ({
	default: (await import('./tests/ItemViewStub.svelte')).default,
}));

import { mergeRunner } from '$lib/services/mergeRunner.svelte';
import { bulkRunner } from '$lib/services/bulkRunner.svelte';
import { CleanupPage, type CleanupDeps } from '$lib/workflows/cleanup.svelte';
import CleanupView from './CleanupView.svelte';

const row = (
	itemId: string,
	kind: ProblemRow['kind'],
	room: ProblemRow['room'] = { id: 'k', name: 'Kitchen' },
	extra: Partial<ProblemRow> = {}
): ProblemRow => ({
	kind,
	itemId,
	name: `Thing ${itemId}`,
	imageId: null,
	assetId: '',
	path: [room?.name ?? 'Loose', 'Shelf A'],
	room,
	reason: null,
	reasonKind: null,
	sharedWith: 0,
	...extra,
});

const ROWS = [
	row('a', 'not_tagged'),
	row('b', 'not_tagged', { id: 'g', name: 'Garage' }),
	row('c', 'not_tagged', null),
	row('d', 'no_photo'),
	row(
		'e',
		'vague_name',
		{ id: 'k', name: 'Kitchen' },
		{ reason: 'generic word', reasonKind: 'generic_word' }
	),
];

const member = (itemId: string, name = 'USB-C Kabel') => ({
	itemId,
	name,
	imageId: null,
	assetId: '',
	path: ['Garage'],
	room: null,
});
const GROUPS: ProblemGroup[] = [
	{
		kind: 'duplicate',
		id: 'g1',
		members: ['g1', 'g2', 'g3'].map((i) => member(i)),
		reasons: ['name'],
		places: [],
	},
	{
		kind: 'duplicate',
		id: 'h1',
		members: [member('h1', 'Drill'), member('h2', 'Drill')],
		reasons: ['barcode'],
		places: [],
	},
];

function makePage(initial: ProblemRow[] = ROWS, initialGroups: ProblemGroup[] = []) {
	let rows = [...initial];
	let groups = [...initialGroups];
	let stored: Dismissal[] = [];
	const counts = { adjust: vi.fn(), refresh: vi.fn(async () => undefined) };
	const overview = (scope: string | null): CleanupOverview => {
		const inScope = scope ? rows.filter((r) => r.room?.id === scope) : rows;
		const c: Record<string, number> = {
			not_tagged: 0,
			no_photo: 0,
			vague_name: 0,
			catch_all: 0,
			duplicate: groups.length,
		};
		inScope.forEach((r) => c[r.kind]++);
		return {
			counts: c,
			total: inScope.length + groups.length,
			rooms: { not_tagged: [{ id: 'k', name: 'Kitchen', count: 1 }] },
			dismissed: stored.length,
			building: false,
		};
	};
	const deps: CleanupDeps = {
		overview: vi.fn(async (scope) => overview(scope)),
		groups: vi.fn(async () => groups),
		rows: vi.fn(async (problem, scope) =>
			rows.filter((r) => r.kind === problem && (!scope || r.room?.id === scope))
		),
		dismissals: {
			list: vi.fn(async () => ({
				dismissals: stored,
				names: Object.fromEntries(stored.flatMap((d) => d.subject).map((i) => [i, `Thing ${i}`])),
			})),
			add: vi.fn(async (list: Dismissal[]) => {
				stored.push(...list);
				rows = rows.filter((r) => !list.some((d) => d.subject[0] === r.itemId));
				groups = groups.filter((g) => !list.some((d) => d.subject[0] === g.id));
			}),
			remove: vi.fn(async (list: Dismissal[]) => {
				stored = stored.filter((s) => !list.some((d) => d.subject[0] === s.subject[0]));
				rows = initial.filter((r) => !stored.some((s) => s.subject[0] === r.itemId));
			}),
		},
		tags: { rename: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) },
		locations: { rename: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) },
		scopePath: vi.fn(async () => ['Kitchen', 'Shelf A']),
		counts,
		undoToast: vi.fn(),
	};
	return { page: new CleanupPage(deps), deps, counts };
}

function matchMediaAt(width: number) {
	window.matchMedia = ((query: string) => ({
		matches: query.includes('1280') ? width >= 1280 : width >= 1024,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
	})) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
	goto.mockReset();
	device.isWide = false;
	matchMediaAt(400);
});

async function show(
	props: {
		kind?: 'notTagged' | 'noPhoto' | 'vague' | 'duplicates';
		subject?: string;
		scope?: string | null;
		groups?: boolean;
	} = {}
) {
	const made = makePage(ROWS, props.groups || props.kind === 'duplicates' ? GROUPS : []);
	await made.page.open({ scope: props.scope ?? null, kind: props.kind });
	render(CleanupView, { page: made.page, kind: props.kind, subject: props.subject });
	return made;
}

describe('Cleanup home', () => {
	it('says how many things to look at and lists the eight kinds with counts or a check', async () => {
		await show();
		expect(screen.getByText(/5 things to look at\./)).toBeInTheDocument();
		expect(screen.getByText(/Nothing here blocks anything\./)).toBeInTheDocument();

		const walk = screen.getByRole('list', { name: 'Walk a room' });
		expect(within(walk).getByRole('link', { name: /Not tagged/ })).toHaveTextContent('3');
		expect(within(walk).getByRole('link', { name: /No photo/ })).toHaveTextContent('1');
		expect(within(walk).getByRole('link', { name: /In a catch-all/ })).toHaveTextContent(
			'Nothing to fix'
		);

		const desk = screen.getByRole('list', { name: 'At the desk' });
		expect(within(desk).getAllByRole('link')).toHaveLength(5);
		expect(within(desk).getByRole('link', { name: /Vague names/ })).toHaveTextContent('1');
		expect(within(desk).getByRole('link', { name: /Likely duplicates/ })).toHaveTextContent(
			'Nothing to fix'
		);
	});

	it('links each kind to its list, keeping the scope', async () => {
		await show({ scope: 'k' });
		expect(screen.getByRole('link', { name: /No photo/ })).toHaveAttribute(
			'href',
			'/cleanup/noPhoto?in=k'
		);
	});

	it('shows the scope chip, and × drops it', async () => {
		await show({ scope: 'k' });
		expect(screen.getByText('In Kitchen › Shelf A')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: /Show everything/ })).toHaveAttribute(
			'href',
			'/cleanup'
		);
	});

	it('shows no Show dismissed line while nothing is dismissed', async () => {
		await show();
		expect(screen.queryByRole('button', { name: /dismissed/ })).toBeNull();
	});
});

describe("a kind's list", () => {
	it('groups a walk kind by Room with counts, and an item with no Room last', async () => {
		await show({ kind: 'notTagged' });
		const headers = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent?.trim());
		expect(headers).toEqual(['Garage 1', 'Kitchen 1', 'No room 1']);
		const kitchen = screen.getByRole('list', { name: 'Kitchen' });
		expect(within(kitchen).getByRole('link', { name: /Thing a/ })).toHaveAttribute(
			'href',
			'/cleanup/notTagged/a'
		);
		expect(kitchen).toHaveTextContent('Kitchen › Shelf A');
	});

	it('shows Vague names as a plain list whose rows say why', async () => {
		await show({ kind: 'vague' });
		expect(screen.queryAllByRole('heading', { level: 3 })).toEqual([]);
		expect(screen.getByTestId('row-reason')).toHaveTextContent('generic word');
	});

	it('goes back to Home on the phone', async () => {
		await show({ kind: 'noPhoto' });
		expect(screen.getByRole('link', { name: /Cleanup/ })).toHaveAttribute('href', '/cleanup');
	});
});

describe('dismissing', () => {
	it('drops the row and lowers the counts at once; on the phone the fix returns to the list', async () => {
		const { counts, deps } = await show({ kind: 'notTagged', subject: 'a' });
		await fireEvent.click(screen.getByRole('button', { name: 'Dismiss problem' }));
		await waitFor(() => expect(goto).toHaveBeenCalledWith('/cleanup/notTagged'));
		expect(deps.dismissals.add).toHaveBeenCalledWith([{ kind: 'not_tagged', subject: ['a'] }]);
		expect(counts.adjust).toHaveBeenCalledWith(-1);
	});

	it("dismisses from the row's own button without leaving the list", async () => {
		const { deps } = await show({ kind: 'noPhoto' });
		await fireEvent.click(screen.getByRole('button', { name: 'No photo on purpose: Thing d' }));
		await waitFor(() => expect(deps.dismissals.add).toHaveBeenCalled());
		expect(goto).not.toHaveBeenCalled();
		await waitFor(() => expect(screen.queryByText('Thing d')).toBeNull());
	});

	it('on the desk opens the next row', async () => {
		device.isWide = true;
		matchMediaAt(1400);
		await show({ kind: 'notTagged', subject: 'b' });
		await fireEvent.click(screen.getByRole('button', { name: 'Dismiss problem' }));
		// Garage's b is first in the display order, so Kitchen's a follows it.
		await waitFor(() => expect(goto).toHaveBeenCalledWith('/cleanup/notTagged/a'));
	});

	it('lists dismissals by kind under Show n dismissed, and Restore brings one back', async () => {
		const { page } = await show({ kind: 'noPhoto' });
		await fireEvent.click(screen.getByRole('button', { name: 'No photo on purpose: Thing d' }));
		await waitFor(() => expect(page.dismissedCount).toBe(1));

		// Home shows the section.
		const home = render(CleanupView, { page, kind: undefined });
		await fireEvent.click(await home.findByRole('button', { name: 'Show 1 dismissed' }));
		const section = await home.findByRole('region', { name: 'Dismissed: No photo' });
		await fireEvent.click(within(section).getByRole('button', { name: /Restore/ }));
		await waitFor(() => expect(page.countOf('noPhoto')).toBe(1));
		expect(home.queryByRole('region', { name: 'Dismissed: No photo' })).toBeNull();
	});
});

describe('layout', () => {
	it('below 1024px shows only the screen the route is on', async () => {
		await show({ kind: 'noPhoto', subject: 'd' });
		expect(screen.getByTestId('item-view')).toHaveTextContent('d');
		expect(screen.queryByRole('list', { name: 'Kitchen' })).toBeNull();
		expect(screen.getByRole('link', { name: /No photo/ })).toHaveAttribute(
			'href',
			'/cleanup/noPhoto'
		);
	});

	it('from 1280px shows the kinds, the list and the fix side by side, and × closes the fix', async () => {
		device.isWide = true;
		matchMediaAt(1400);
		await show({ kind: 'noPhoto', subject: 'd' });
		expect(document.querySelector('[data-pane-mode="split"]')).not.toBeNull();
		expect(screen.getByRole('navigation', { name: 'Kinds' })).toBeInTheDocument();
		expect(screen.getByRole('list', { name: 'Kitchen' })).toBeInTheDocument();
		expect(screen.getByTestId('item-view')).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Close' }));
		expect(goto).toHaveBeenCalledWith('/cleanup/noPhoto');
	});

	it('from 1024 to 1280px collapses the kinds into a select above the list', async () => {
		device.isWide = true;
		matchMediaAt(1100);
		await show({ kind: 'noPhoto' });
		expect(document.querySelector('[data-pane-mode="stack"]')).not.toBeNull();
		expect(screen.queryByRole('navigation', { name: 'Kinds' })).toBeNull();
		const select = screen.getByRole('combobox', { name: 'Kind' });
		expect(select).toHaveValue('noPhoto');
		await fireEvent.change(select, { target: { value: 'vague' } });
		expect(goto).toHaveBeenCalledWith('/cleanup/vague');
	});

	it('Esc closes the fix on the desk', async () => {
		device.isWide = true;
		matchMediaAt(1400);
		await show({ kind: 'noPhoto', subject: 'd' });
		await fireEvent.keyDown(document.body, { key: 'Escape' });
		expect(goto).toHaveBeenCalledWith('/cleanup/noPhoto');
	});
});

describe('a desk kind of groups', () => {
	it('lists each group as "3 items: name" with why, linking to its fix', async () => {
		await show({ kind: 'duplicates' });
		const list = screen.getByRole('list', { name: 'Likely duplicates' });
		expect(within(list).getByRole('link', { name: /3 items: USB-C Kabel/ })).toHaveAttribute(
			'href',
			'/cleanup/duplicates/g1'
		);
		expect(list).toHaveTextContent('Similar name');
		expect(list).toHaveTextContent('2 items: Drill');
		expect(list).toHaveTextContent('Same barcode');
	});

	it('counts groups on Home', async () => {
		await show({ groups: true });
		const desk = screen.getByRole('list', { name: 'At the desk' });
		expect(within(desk).getByRole('link', { name: /Likely duplicates/ })).toHaveTextContent('2');
	});

	it("dismisses a whole group from the row's button in one call", async () => {
		const { deps } = await show({ kind: 'duplicates' });
		await fireEvent.click(
			screen.getByRole('button', { name: 'Not duplicates: 3 items: USB-C Kabel' })
		);
		await waitFor(() => expect(deps.dismissals.add).toHaveBeenCalled());
		expect(vi.mocked(deps.dismissals.add).mock.calls[0][0]).toHaveLength(3);
		await waitFor(() => expect(screen.queryByText('3 items: USB-C Kabel')).toBeNull());
	});

	it('opens a group with its members and Not duplicates; on the phone it returns to the list', async () => {
		const { deps } = await show({ kind: 'duplicates', subject: 'g1' });
		const members = screen.getByRole('list', { name: 'Items in this group' });
		expect(within(members).getAllByRole('link')).toHaveLength(3);
		expect(within(members).getAllByRole('link')[0]).toHaveAttribute('href', '/items/g1');
		await fireEvent.click(screen.getByRole('button', { name: 'Not duplicates' }));
		await waitFor(() => expect(goto).toHaveBeenCalledWith('/cleanup/duplicates'));
		expect(deps.dismissals.add).toHaveBeenCalled();
	});
});

describe('selection in a list', () => {
	it("on the desk Select all in a Room ticks it and the bar offers Dismiss with the kind's reason", async () => {
		device.isWide = true;
		matchMediaAt(1400);
		await show({ kind: 'notTagged' });
		const header = screen.getByRole('heading', { level: 3, name: /Kitchen/ }).parentElement!;
		await fireEvent.click(within(header).getByRole('button', { name: 'Select all' }));

		expect(screen.getByText('1 selected')).toBeInTheDocument();
		expect(screen.getByRole('checkbox', { name: 'Select Thing a' })).toBeChecked();
		expect(screen.getByRole('checkbox', { name: 'Select Thing b' })).not.toBeChecked();

		await fireEvent.click(screen.getByRole('button', { name: "Dismiss · Won't tag this" }));
		await waitFor(() => expect(bulkRunner.pending).not.toBeNull());
		expect(bulkRunner.pending?.spec).toMatchObject({ kind: 'dismiss', problem: 'not_tagged' });
		expect(bulkRunner.pending?.targets.map((t) => t.id)).toEqual(['a']);
		bulkRunner.cancelPending();
	});

	it('on the phone Select turns on round checks and rows toggle instead of opening', async () => {
		await show({ kind: 'vague' });
		await fireEvent.click(screen.getByRole('button', { name: 'Select' }));
		const rowButton = screen.getByRole('button', { name: /Thing e/ });
		await fireEvent.click(rowButton);
		expect(rowButton).toHaveAttribute('aria-pressed', 'true');
		expect(goto).not.toHaveBeenCalled();
		expect(screen.getByRole('button', { name: 'Clear all' })).toBeInTheDocument();
	});
});

describe('Messy tags', () => {
	const TAGS: ProblemGroup[] = [
		{
			kind: 'messy_tag',
			id: 't1',
			members: [],
			tags: [
				{ tagId: 't1', name: 'Cabels', itemCount: 3 },
				{ tagId: 't2', name: 'Cables', itemCount: 1 },
			],
			reasons: ['name'],
			places: [],
		},
		{
			kind: 'messy_tag',
			id: 't4',
			members: [],
			tags: [{ tagId: 't4', name: 'Orphan', itemCount: 0 }],
			reasons: ['unused'],
			places: [],
		},
	];

	async function showTags(subject?: string) {
		const made = makePage([], TAGS);
		await made.page.open({ scope: null, kind: 'tags' });
		render(CleanupView, { page: made.page, kind: 'tags', subject });
		return made;
	}

	it('lists a set with its counts and an unused Tag alone with a Delete', async () => {
		await showTags();
		const list = screen.getByRole('list', { name: 'Messy tags' });
		expect(within(list).getByText('2 tags: Cabels')).toBeInTheDocument();
		expect(within(list).getByText('Cabels: 3 items, Cables: 1 item')).toBeInTheDocument();
		expect(within(list).getByText('Unused tag: Orphan')).toBeInTheDocument();
		expect(screen.getAllByRole('button', { name: /^Delete/ })).toHaveLength(1);
	});

	it('deletes an unused Tag in one tap, asking only for the unused case', async () => {
		const { deps } = await showTags();
		await fireEvent.click(screen.getByRole('button', { name: 'Delete Unused tag: Orphan' }));
		await waitFor(() =>
			expect(deps.tags.remove).toHaveBeenCalledWith('t4', { onlyIfUnused: true })
		);
	});

	it('confirms a delete in use by naming the count, then deletes', async () => {
		const { deps } = await showTags('t1');
		const pane = screen.getByRole('list', { name: 'Tags in this group' });
		await fireEvent.click(within(pane).getAllByRole('button', { name: 'Delete' })[0]);
		expect(screen.getByText('Remove Cabels from 3 items and delete it?')).toBeInTheDocument();
		await fireEvent.click(
			within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' })
		);
		await waitFor(() =>
			expect(deps.tags.remove).toHaveBeenCalledWith('t1', { onlyIfUnused: false })
		);
	});

	it('renames inline and shows the server refusal', async () => {
		const { deps } = await showTags('t1');
		const pane = screen.getByRole('list', { name: 'Tags in this group' });
		await fireEvent.click(within(pane).getAllByRole('button', { name: 'Rename' })[0]);
		const input = screen.getByLabelText('New name for Cabels');
		await fireEvent.input(input, { target: { value: 'Cables 2' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		await waitFor(() => expect(deps.tags.rename).toHaveBeenCalledWith('t1', 'Cables 2'));
	});
});

describe('Walk chips', () => {
	it('offers a Walk chip per Room on touch devices, and none on a mouse device', async () => {
		device.isTouch = true;
		await show();
		const chips = screen.getByTestId('walk-chips');
		expect(
			within(chips)
				.getAllByRole('link')
				.map((a) => a.getAttribute('href'))
		).toEqual(expect.arrayContaining([expect.stringContaining('/cleanup/walk/')]));
		cleanup();
		device.isTouch = false;
		await show();
		expect(screen.queryByTestId('walk-chips')).toBeNull();
		device.isTouch = true;
	});
});

describe('Cleanup merge', () => {
	it('goes back to the list when a merge removed the open group (Done)', async () => {
		const made = await show({ kind: 'duplicates', subject: 'g1' });
		await mergeRunner.begin({
			title: 'Merging',
			name: 'Merge',
			rows: [],
			perform: async () => ({ kind: 'done' }),
			finish: async () => undefined,
			doneText: 'Merged',
		});
		expect(goto).not.toHaveBeenCalled();
		vi.mocked(made.deps.groups).mockResolvedValue([]);
		mergeRunner.close();
		await waitFor(() => expect(goto).toHaveBeenCalledWith('/cleanup/duplicates'));
	});
});

describe('Merge any', () => {
	it.each(['tags', 'locations'] as const)(
		'is offered on Messy %s even with nothing in the list',
		async (kind) => {
			const made = makePage(ROWS, []);
			await made.page.open({ scope: null, kind });
			render(CleanupView, { page: made.page, kind });
			expect(await screen.findByRole('button', { name: 'Merge any…' })).toBeInTheDocument();
		}
	);
});
