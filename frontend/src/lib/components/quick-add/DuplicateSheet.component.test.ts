import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ wide: false }));
vi.mock('$lib/stores/device.svelte', () => ({
	device: {
		get isWide() {
			return mocks.wide;
		},
		isTouch: true,
		isMouse: false,
	},
}));

import type { DuplicateCandidate } from '$lib/api/items';
import DuplicateSheet from './DuplicateSheet.svelte';

function candidate(over: Partial<DuplicateCandidate> = {}): DuplicateCandidate {
	return {
		id: 'old',
		name: 'Bosch Drill',
		assetId: '000-001',
		quantity: 1,
		thumbnailId: null,
		path: [
			{ id: 'g', name: 'Garage' },
			{ id: 's', name: 'Shelf A' },
		],
		state: { status: 'home', loan: null },
		reasons: ['name'],
		...over,
	};
}

const handlers = { onanother: vi.fn(), onjustopen: vi.fn(), onclose: vi.fn() };

function mount(candidates: DuplicateCandidate[]) {
	return render(DuplicateSheet, { open: true, candidates, ...handlers });
}

beforeEach(() => {
	Object.values(handlers).forEach((h) => h.mockReset());
	mocks.wide = false;
});

describe('DuplicateSheet', () => {
	it('says "You may already have this" and shows each candidate with name, path, tag and reason', () => {
		mount([candidate()]);
		expect(screen.getByText('You may already have this')).toBeInTheDocument();
		expect(screen.getByText('Bosch Drill')).toBeInTheDocument();
		expect(screen.getByText('Garage › Shelf A')).toBeInTheDocument();
		expect(screen.getByText('000-001')).toBeInTheDocument();
		expect(screen.getByText('Similar name')).toBeInTheDocument();
	});

	it('words every reason', () => {
		mount([
			candidate({ id: 'a', reasons: ['barcode', 'serial'] }),
			candidate({ id: 'b', name: 'Other', reasons: ['serial'] }),
		]);
		expect(screen.getByText('Same barcode · Same serial · 1 pc')).toBeInTheDocument();
		expect(screen.getByText('Same serial')).toBeInTheDocument();
	});

	it('shows the grey Gone stamp and the Lent stamp', () => {
		mount([
			candidate({ id: 'a', state: { status: 'gone', loan: null } }),
			candidate({
				id: 'b',
				name: 'Ladder',
				state: {
					status: 'lent',
					loan: { overdue: false, dueToday: false } as never,
				},
			}),
		]);
		expect(screen.getByText('Gone')).toBeInTheDocument();
		expect(screen.getByText('Lent')).toBeInTheDocument();
	});

	it('shows the quantity, also a single one of a barcode match', () => {
		mount([
			candidate({ id: 'a', quantity: 3 }),
			candidate({ id: 'b', name: 'Other', reasons: ['barcode'] }),
		]);
		expect(screen.getByText('3 pcs')).toBeInTheDocument();
		expect(screen.getByText('Same barcode · 1 pc')).toBeInTheDocument();
	});

	it("Open it and It's a different item report their choice, neither filled", async () => {
		mount([candidate(), candidate({ id: 'b', name: 'Second' })]);
		const buttons = screen.getAllByRole('button', { name: 'Open it' });
		expect(buttons).toHaveLength(2);
		await fireEvent.click(buttons[1]);
		expect(handlers.onjustopen).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
		const different = screen.getByRole('button', { name: "It's a different item" });
		expect(different).not.toHaveClass('bg-brass-fill');
		expect(buttons[0]).not.toHaveClass('bg-brass-fill');
		await fireEvent.click(different);
		expect(handlers.onanother).toHaveBeenCalledTimes(1);
	});

	it('offers an Update this item slot next to Open it', () => {
		render(DuplicateSheet, {
			open: true,
			candidates: [candidate()],
			...handlers,
			action: createRawSnippet((c: () => DuplicateCandidate) => ({
				render: () => `<button>Update this item ${c().id}</button>`,
			})),
		});
		expect(screen.getByRole('button', { name: 'Update this item old' })).toBeInTheDocument();
	});

	it('is a bottom sheet on a phone and a centred dialog when wide', () => {
		const { container, unmount } = mount([candidate()]);
		expect(container.ownerDocument.querySelector('.items-end')).not.toBeNull();
		unmount();
		mocks.wide = true;
		mount([candidate()]);
		expect(document.querySelector('.items-center')).not.toBeNull();
	});

	it('renders nothing when closed', () => {
		render(DuplicateSheet, { open: false, candidates: [candidate()], ...handlers });
		expect(within(document.body).queryByText('You may already have this')).toBeNull();
	});
});
