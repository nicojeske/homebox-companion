import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { ShelfScanNotice as Notice } from '$lib/shelf/scanDispatch.svelte';
import ShelfScanNotice from './ShelfScanNotice.svelte';

const handlers = () => ({
	onopen: vi.fn(),
	onmovetag: vi.fn(),
	onmovehere: vi.fn(),
	ondismiss: vi.fn(),
});

const refused = (message: string): Notice => ({
	kind: 'refused',
	assetId: '000-110',
	message,
	targetId: 't1',
});

describe('ShelfScanNotice', () => {
	it('names the tile and can be dismissed', async () => {
		const h = handlers();
		const notice: Notice = {
			kind: 'held',
			assetId: '000-017',
			holder: { id: 'i1', name: 'Wood Screws', isLocation: false },
			targetId: 't1',
		};
		render(ShelfScanNotice, { notice, place: 'Tile 8', ...h });
		expect(screen.getByRole('alert')).toHaveTextContent('Tile 8: Already on Wood Screws');
		await fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
		expect(h.ondismiss).toHaveBeenCalled();
	});

	it('a tag not printed yet links to the printer settings', () => {
		render(ShelfScanNotice, {
			notice: refused('No tag 000-110 has been printed'),
			place: 'Tile 1',
			...handlers(),
		});
		expect(screen.getByRole('link', { name: 'Settings → Printer' })).toHaveAttribute(
			'href',
			expect.stringContaining('/settings#settings-printer')
		);
	});

	it('other refusals have no link', () => {
		render(ShelfScanNotice, {
			notice: refused('999-001 is not a tag'),
			place: null,
			...handlers(),
		});
		expect(screen.queryByRole('link')).toBeNull();
	});
});
