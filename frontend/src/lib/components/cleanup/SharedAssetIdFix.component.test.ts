import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { ProblemGroup } from '$lib/api/cleanup';

const { fix } = vi.hoisted(() => ({ fix: vi.fn(async () => undefined) }));
vi.mock('$lib/services/sharedAssetId', () => ({ sharedAssetIdFixer: { fix } }));

import SharedAssetIdFix from './SharedAssetIdFix.svelte';

const group: ProblemGroup = {
	kind: 'shared_asset_id',
	id: '000-044',
	reasons: [],
	places: [],
	members: [
		{ itemId: 'a', name: 'Drill', imageId: null, assetId: '000-044', path: ['Garage'], room: null },
		{
			itemId: 'g',
			name: 'Old lamp',
			imageId: null,
			assetId: '000-044',
			path: ['Garage'],
			room: null,
			gone: true,
		},
		{
			itemId: 'cellar',
			name: 'Cellar',
			imageId: null,
			assetId: '000-044',
			path: [],
			room: null,
			isLocation: true,
		},
	],
};

describe('SharedAssetIdFix', () => {
	it('says how many hold the number and stamps a gone holder', () => {
		render(SharedAssetIdFix, { group });

		expect(screen.getByText(/3 things hold 000-044/)).toBeTruthy();
		expect(screen.getByText('Gone')).toBeTruthy();
		expect(screen.getAllByRole('button', { name: 'Tag is on this one' })).toHaveLength(3);
	});

	it('Tag is on this one keeps the number on that holder, On none of them on nobody', async () => {
		const onchanged = vi.fn();
		render(SharedAssetIdFix, { group, onchanged });

		await fireEvent.click(screen.getAllByRole('button', { name: 'Tag is on this one' })[0]);
		expect(fix).toHaveBeenLastCalledWith('000-044', { id: 'a', name: 'Drill' });
		expect(onchanged).toHaveBeenCalledTimes(1);

		await fireEvent.click(screen.getByRole('button', { name: 'On none of them' }));
		expect(fix).toHaveBeenLastCalledWith('000-044', null);
	});
});
