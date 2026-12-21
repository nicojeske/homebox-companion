import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ returned: vi.fn(), notGone: vi.fn() }));
vi.mock('$lib/workflows/item-detail.svelte', () => ({
	itemDetailWorkflow: { stateChanging: false, returned: mocks.returned, notGone: mocks.notGone },
}));

import ItemStatusCard from './ItemStatusCard.svelte';
import { localDate } from '$lib/utils/itemState';

const YEAR = localDate().slice(0, 4);
const loan = (over: Record<string, unknown> = {}) => ({
	status: 'lent' as const,
	loan: {
		lentTo: 'Jonas',
		lentSince: `${YEAR}-11-12`,
		dueBack: `${YEAR}-12-01`,
		overdue: false,
		dueToday: false,
		daysOverdue: 0,
		...over,
	},
});

describe('ItemStatusCard', () => {
	beforeEach(() => {
		mocks.returned.mockReset().mockResolvedValue(true);
		mocks.notGone.mockReset().mockResolvedValue(true);
	});

	it('says who has it since when and when it is due back, with a big Returned', async () => {
		const { container } = render(ItemStatusCard, { state: loan() });

		expect(container.textContent?.replaceAll('\u00a0', ' ')).toContain(
			'With Jonas since 12 Nov · due back 1 Dec'
		);
		expect(container.textContent).not.toContain('overdue');
		await fireEvent.click(screen.getByRole('button', { name: 'Returned' }));
		expect(mocks.returned).toHaveBeenCalledOnce();
	});

	it('adds the days overdue in red, on a red slip', () => {
		const { container } = render(ItemStatusCard, {
			state: loan({ overdue: true, daysOverdue: 18 }),
		});

		const late = screen.getByText('· 18 days overdue');
		expect(late.className).toContain('text-late-red');
		expect(container.querySelector('.border-late-red')).not.toBeNull();
	});

	it('shows nothing at home', () => {
		const { container } = render(ItemStatusCard, { state: { status: 'home', loan: null } });
		expect(container.textContent?.trim()).toBe('');
	});

	it('says how it went, on a grey slip, with a big Not gone after all', async () => {
		const { container } = render(ItemStatusCard, {
			state: {
				status: 'gone',
				loan: null,
				gone: { reason: 'Given away', date: '2026-12-19', buyer: null, price: null },
			},
		});

		expect(container.textContent?.replaceAll('\u00a0', ' ')).toContain('Given away, 19 Dec 2026');
		expect(container.querySelector('.border-card-edge')).not.toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Not gone after all' }));
		expect(mocks.notGone).toHaveBeenCalledOnce();
	});

	it('reads reason not recorded for an item archived in Homebox', () => {
		const { container } = render(ItemStatusCard, {
			state: { status: 'gone', loan: null, gone: { reason: null, date: null } },
		});

		expect(container.textContent).toContain('Gone · reason not recorded');
	});
});
