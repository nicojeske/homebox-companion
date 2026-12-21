import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/search/searchState.svelte', () => ({
	searchState: {
		settled: true,
		places: [
			{
				id: 'shelf-b',
				name: 'Shelf B',
				path: [
					{ id: 'garage', name: 'Garage' },
					{ id: 'shelf-b', name: 'Shelf B' },
				],
				itemCount: 12,
			},
		],
	},
}));

import Places from './Places.svelte';

describe('Places', () => {
	it('a row opens the location page', () => {
		render(Places);
		const row = screen.getByRole('link', { name: /Shelf B/ });
		expect(row).toHaveAttribute('href', '/locations/shelf-b');
		expect(row).toHaveTextContent('Garage');
		expect(row).toHaveTextContent('12 items');
	});
});
