import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	suggest: vi.fn(),
	remove: vi.fn(),
	loadTree: vi.fn(),
	query: vi.fn(),
}));
vi.mock('$lib/api/search', () => ({ search: { query: mocks.query } }));
vi.mock('$lib/api/borrowers', () => ({
	borrowers: { suggest: mocks.suggest, remove: mocks.remove },
}));
vi.mock('$lib/api/entities', () => ({ entities: { get: vi.fn(), holdersOf: vi.fn() } }));
vi.mock('$lib/api/locations', () => ({ locations: { create: vi.fn() } }));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: mocks.loadTree },
}));
vi.mock('$lib/stores/device.svelte', () => ({
	device: { isTouch: false, isMouse: true, isWide: false },
}));

import DestinationPickerSheet from './DestinationPickerSheet.svelte';

const onpick = vi.fn();
const onset = vi.fn();

function mount(props: Record<string, unknown> = {}) {
	return render(DestinationPickerSheet, {
		open: true,
		currentId: null,
		destination: null,
		onpick,
		onset,
		...props,
	});
}

describe('DestinationPickerSheet', () => {
	beforeEach(() => {
		mocks.suggest.mockReset().mockResolvedValue(['Jonas', 'Joanna']);
		mocks.remove.mockReset().mockResolvedValue(undefined);
		onpick.mockReset().mockResolvedValue(true);
		onset.mockReset().mockResolvedValue(true);
		mocks.query.mockReset().mockResolvedValue({ hits: [] });
	});

	it('finds items too, apart from locations, and sets one as the Destination (M14)', async () => {
		const hit = (id: string, name: string, status = 'home') => ({
			id,
			name,
			path: [{ id: 's', name: 'Shelf' }],
			thumbnailId: null,
			state: { status },
		});
		mocks.query.mockResolvedValue({
			hits: [hit('t', 'Red Toolbox'), hit('g', 'Red Lamp', 'gone')],
		});
		mount();

		await fireEvent.input(screen.getByLabelText('Location'), { target: { value: 'Red' } });
		const row = await screen.findByRole('button', { name: /Inside Red Toolbox/ });
		expect(screen.getByRole('list', { name: 'Inside an item' }).contains(row)).toBe(true);
		expect(screen.queryByRole('button', { name: /Red Lamp/ })).toBeNull();

		await fireEvent.click(row);
		await waitFor(() =>
			expect(onset).toHaveBeenCalledWith({
				kind: 'location',
				container: true,
				id: 't',
				name: 'Red Toolbox',
				path: ['Shelf'],
			})
		);
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	});

	it('has the three tabs, Location first', () => {
		mount();
		const tabs = screen.getAllByRole('tab').map((t) => t.textContent?.trim());
		expect(tabs).toEqual(['Location', 'Lend to', 'Gone']);
		expect(screen.getByRole('tab', { name: 'Location' }).getAttribute('aria-selected')).toBe(
			'true'
		);
	});

	it('Lend to: Borrower needed, past Borrowers as chips, Set sends Borrower and due date', async () => {
		mount();
		await fireEvent.click(screen.getByRole('tab', { name: 'Lend to' }));
		const set = screen.getByRole('button', { name: 'Set' }) as HTMLButtonElement;
		expect(set.disabled).toBe(true);
		expect(screen.getByText(/Lent since today/)).toBeTruthy();

		await fireEvent.click(await screen.findByText('Jonas'));
		expect((screen.getByLabelText('Lent to') as HTMLInputElement).value).toBe('Jonas');
		await fireEvent.input(screen.getByLabelText('Due back'), { target: { value: '2026-12-01' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Set' }));

		await waitFor(() =>
			expect(onset).toHaveBeenCalledWith({
				kind: 'lend',
				borrower: 'Jonas',
				dueBack: '2026-12-01',
			})
		);
	});

	it('Lend to without a due date sends none', async () => {
		mount();
		await fireEvent.click(screen.getByRole('tab', { name: 'Lend to' }));
		await fireEvent.input(screen.getByLabelText('Lent to'), { target: { value: ' Ben ' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Set' }));
		await waitFor(() => expect(onset).toHaveBeenCalledWith({ kind: 'lend', borrower: 'Ben' }));
	});

	it('Gone: four reason buttons, one tap sets the Destination', async () => {
		mount();
		await fireEvent.click(screen.getByRole('tab', { name: 'Gone' }));
		for (const reason of ['Sold', 'Given away', 'Thrown away', 'Lost']) {
			expect(screen.getByRole('button', { name: reason })).toBeTruthy();
		}
		await fireEvent.click(screen.getByRole('button', { name: 'Sold' }));
		await waitFor(() => expect(onset).toHaveBeenCalledWith({ kind: 'gone', reason: 'Sold' }));
	});

	it('opens on the tab of the current Destination', () => {
		mount({ destination: { kind: 'gone', reason: 'Lost' } });
		expect(screen.getByRole('tab', { name: 'Gone' }).getAttribute('aria-selected')).toBe('true');
	});
});
