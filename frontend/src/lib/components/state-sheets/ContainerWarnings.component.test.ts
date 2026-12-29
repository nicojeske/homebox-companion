/** The Delete and Gone questions of an item with things inside (#213 review). */
import { render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BulkDeleteSheet from './BulkDeleteSheet.svelte';
import DeleteSheet from './DeleteSheet.svelte';
import GoneSheet from './GoneSheet.svelte';

const mocks = vi.hoisted(() => ({ contents: vi.fn() }));
vi.mock('$lib/api/items', () => ({ items: { contents: mocks.contents } }));

const inside: Record<string, string[]> = { box: ['saw', 'axe', 'case'], case: ['bit'] };
const text = () => screen.getByRole('dialog').textContent!.replace(/\s+/g, ' ');
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

beforeEach(() => {
	mocks.contents.mockReset().mockImplementation(async (id: string) => ({
		items: (inside[id] ?? []).map((child) => ({ id: child, name: child, quantity: 1 })),
		complete: true,
	}));
});

describe('Delete', () => {
	const ondelete = async () => true;

	it('says how many things are inside and that they lose their location', async () => {
		render(DeleteSheet, { open: true, itemName: 'Toolbox', itemId: 'box', ondelete });
		// Delete waits for the count: the question must be read first.
		expect(button('Delete').disabled).toBe(true);
		await waitFor(() =>
			expect(text()).toContain('3 things are inside it. They will be left without a location.')
		);
		expect(button('Delete').disabled).toBe(false);
	});

	it('says nothing for an item with nothing inside', async () => {
		render(DeleteSheet, { open: true, itemName: 'Kettle', itemId: 'kettle', ondelete });
		await waitFor(() => expect(button('Delete').disabled).toBe(false));
		expect(text()).not.toContain('inside');
	});

	it('says so when the contents could not all be checked, and still deletes', async () => {
		mocks.contents.mockResolvedValueOnce({ items: [], complete: false });
		const { unmount } = render(DeleteSheet, {
			open: true,
			itemName: 'Toolbox',
			itemId: 'box',
			ondelete,
		});
		await waitFor(() => expect(text()).toContain("Couldn't check everything that may be inside."));
		expect(button('Delete').disabled).toBe(false);
		unmount();

		mocks.contents.mockRejectedValueOnce(new Error('No connection'));
		render(DeleteSheet, { open: true, itemName: 'Toolbox', itemId: 'box', ondelete });
		await waitFor(() => expect(text()).toContain("Couldn't check everything that may be inside."));
	});

	it('counts in bulk without what is deleted along', async () => {
		render(BulkDeleteSheet, {
			open: true,
			names: ['box', 'case'],
			ids: ['box', 'case'],
			taggedCount: 0,
			onmarkgone: vi.fn(),
			ondelete: vi.fn(),
		});
		// saw, axe and bit; the case is deleted itself.
		await waitFor(() =>
			expect(text()).toContain(
				'3 things are inside these items. They will be left without a location.'
			)
		);
	});
});

describe('Gone', () => {
	it('warns that what is inside stays there and is not marked Gone', async () => {
		render(GoneSheet, { open: true, itemName: 'Case', ids: ['case'], ongone: async () => true });
		await waitFor(() =>
			expect(text()).toContain('1 thing is inside it. It stays inside and is not marked Gone.')
		);
	});
});
