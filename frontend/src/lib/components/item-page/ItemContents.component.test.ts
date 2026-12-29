import { render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ contents: vi.fn(), getThumbnail: vi.fn() }));
vi.mock('$lib/api/items', () => ({ items: mocks }));

import ItemContents from './ItemContents.svelte';

describe('ItemContents (#213 M14)', () => {
	beforeEach(() => {
		mocks.contents.mockReset();
		mocks.getThumbnail.mockReset().mockRejectedValue(new Error('none'));
	});

	it('lists what is inside with its count, each linking to its page', async () => {
		mocks.contents.mockResolvedValue({
			complete: true,
			items: [
				{ id: 'h', name: 'Hammer', quantity: 1, thumbnailId: null },
				{ id: 'b', name: 'Bits', quantity: 4, thumbnailId: 'p1' },
			],
		});
		render(ItemContents, { itemId: 'box' });

		const hammer = await screen.findByRole('link', { name: /Hammer/ });
		expect(hammer.getAttribute('href')).toBe('/items/h');
		expect(screen.getByRole('heading', { name: 'Inside 2' })).toBeTruthy();
		expect(screen.getByText('4 pcs')).toBeTruthy();
		expect(mocks.contents).toHaveBeenCalledWith('box', expect.anything());
	});

	it('shows nothing for an item with nothing inside', async () => {
		mocks.contents.mockResolvedValue({ complete: true, items: [] });
		const { container } = render(ItemContents, { itemId: 'box' });
		await vi.waitFor(() => expect(mocks.contents).toHaveBeenCalled());
		expect(container.textContent?.trim()).toBe('');
	});
});
