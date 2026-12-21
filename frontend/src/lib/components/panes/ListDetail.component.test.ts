import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { goto, device } = vi.hoisted(() => ({
	goto: vi.fn(),
	device: { isWide: true, isTouch: false, isMouse: true, kind: 'mouse' },
}));
vi.mock('$app/navigation', () => ({ goto }));
vi.mock('$lib/stores/device.svelte', () => ({ device }));

import ListDetailHarness from './ListDetailHarness.svelte';

/** jsdom has no `matchMedia`: the panes see 1024px but not 1280px, so the detail stands in for the list. */
beforeEach(() => {
	goto.mockReset();
	device.isWide = true;
	window.scrollTo = vi.fn() as typeof window.scrollTo;
});

const detail = () => screen.queryByTestId('detail');

describe('list and detail, 1024 to 1280px', () => {
	it('a row opens its detail in the list’s place; Back returns to the list', async () => {
		render(ListDetailHarness);
		await fireEvent.click(screen.getByRole('button', { name: /Saw/ }));

		expect(detail()).toHaveTextContent('Detail of saw');
		expect(screen.queryByRole('search')).toBeNull(); // hidden
		expect(screen.getByRole('link', { name: /Open item page/ })).toHaveAttribute(
			'href',
			'/items/saw'
		);

		await fireEvent.click(screen.getByRole('button', { name: 'Back to results' }));
		expect(detail()).toBeNull();
		expect(screen.getByRole('search')).toBeVisible();
	});

	it('Down opens the first result, then the next; Enter opens its item page', async () => {
		render(ListDetailHarness);
		await fireEvent.keyDown(screen.getByLabelText('Search the catalogue'), { key: 'ArrowDown' });
		expect(detail()).toHaveTextContent('Detail of drill');

		await fireEvent.keyDown(document.body, { key: 'ArrowDown' });
		expect(detail()).toHaveTextContent('Detail of saw');

		await fireEvent.keyDown(document.body, { key: 'Enter' });
		expect(goto).toHaveBeenCalledWith('/items/saw');
	});

	it('Esc closes the detail, then clears the field', async () => {
		const onclear = vi.fn();
		render(ListDetailHarness, { onclear });
		await fireEvent.keyDown(document.body, { key: 'ArrowDown' });

		await fireEvent.keyDown(document.body, { key: 'Escape' });
		expect(detail()).toBeNull();
		expect(onclear).not.toHaveBeenCalled();

		await fireEvent.keyDown(document.body, { key: 'Escape' });
		expect(onclear).toHaveBeenCalledOnce();
	});
});

describe('list and detail below 1024px', () => {
	it('is the plain list: rows link to the item page and keys do nothing', async () => {
		device.isWide = false;
		render(ListDetailHarness);
		expect(screen.getByRole('link', { name: /Saw/ })).toHaveAttribute('href', '/items/saw');

		await fireEvent.keyDown(document.body, { key: 'ArrowDown' });
		expect(detail()).toBeNull();
	});
});

describe('list and detail from 1280px, list pane that fills', () => {
	beforeEach(() => {
		Element.prototype.scrollIntoView = vi.fn();
		window.matchMedia = ((query: string) => ({
			matches: query.includes('1280'),
			addEventListener: () => {},
			removeEventListener: () => {},
		})) as unknown as typeof window.matchMedia;
	});

	it('reserves no empty detail pane until an item is open', async () => {
		render(ListDetailHarness, { listPane: 'fill' });
		expect(screen.queryByLabelText('Open item')).toBeNull();
		expect(screen.queryByText(/Click a result/)).toBeNull();

		await fireEvent.click(screen.getByRole('button', { name: /Saw/ }));
		expect(screen.getByLabelText('Open item')).toHaveTextContent('Detail of saw');

		await fireEvent.keyDown(document.body, { key: 'Escape' });
		expect(screen.queryByLabelText('Open item')).toBeNull();
	});

	it('the default list pane still reserves the detail pane with its hint (Search)', () => {
		render(ListDetailHarness);
		expect(screen.getByText(/Click a result/)).toBeInTheDocument();
	});
});
