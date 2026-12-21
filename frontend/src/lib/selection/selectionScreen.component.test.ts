import { render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	page: { url: new URL('http://app.test/search?q=cable'), state: {} as Record<string, unknown> },
	pushState: vi.fn(),
	back: vi.fn(),
}));

vi.mock('$app/state', () => ({ page: mocks.page }));
vi.mock('$app/navigation', () => ({ pushState: mocks.pushState }));
vi.mock('$lib/stores/device.svelte', () => ({ device: { isWide: false } }));

import { Selection } from './selection.svelte';
import SelectionScreenHarness from './SelectionScreenHarness.svelte';

const row = (id: string) => ({ id });

describe('select mode on the phone', () => {
	beforeEach(() => {
		mocks.page.url = new URL('http://app.test/search?q=cable');
		mocks.page.state = {};
		mocks.pushState.mockReset();
		mocks.back.mockReset();
		history.back = mocks.back;
	});

	async function ticked() {
		const selection = new Selection<{ id: string }>();
		render(SelectionScreenHarness, { selection });
		for (const id of ['a', 'b', 'c']) selection.toggle(row(id));
		await waitFor(() => expect(mocks.pushState).toHaveBeenCalledOnce());
		return selection;
	}

	it('takes one history entry for select mode', async () => {
		await ticked();
		expect(mocks.pushState).toHaveBeenCalledWith('', { selecting: true });
	});

	it('survives a new query: the navigation drops the history state, which is not Back', async () => {
		const selection = await ticked();
		// typing "charger" replaces the URL and the page state, as goto(replaceState) does
		mocks.page.url = new URL('http://app.test/search?q=charger');
		mocks.page.state = {};
		window.dispatchEvent(new Event('hashchange'));
		selection.toggle(row('d'));
		selection.toggle(row('e'));
		expect(selection.active).toBe(true);
		expect(selection.count).toBe(5);
		await waitFor(() => expect(screen.getByText('selecting 5')).toBeInTheDocument());
	});

	it('Back leaves select mode and drops the ticks', async () => {
		const selection = await ticked();
		window.dispatchEvent(new PopStateEvent('popstate'));
		expect(selection.active).toBe(false);
		expect(selection.count).toBe(0);
		expect(mocks.back).not.toHaveBeenCalled();
	});

	it('× gives the history entry back', async () => {
		const selection = await ticked();
		selection.leave();
		await waitFor(() => expect(mocks.back).toHaveBeenCalledOnce());
	});

	it('× after a new query leaves the entry alone: going back would bring the old query', async () => {
		const selection = await ticked();
		mocks.page.url = new URL('http://app.test/search?q=charger');
		selection.leave();
		await waitFor(() => expect(screen.getByText('not selecting')).toBeInTheDocument());
		expect(mocks.back).not.toHaveBeenCalled();
	});
});
