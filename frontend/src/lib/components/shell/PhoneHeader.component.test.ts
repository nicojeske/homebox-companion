import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));

import PhoneHeader from './PhoneHeader.svelte';

describe('PhoneHeader', () => {
	it('shows a + Add link to /add next to the title', () => {
		render(PhoneHeader, { title: 'Search', path: '/search' });
		expect(screen.getByRole('heading', { name: 'Search' })).toBeInTheDocument();
		expect(screen.getByRole('link', { name: /Add/ })).toHaveAttribute('href', '/add');
	});

	it('leaves it out on the Add screen itself', () => {
		render(PhoneHeader, { title: 'Add item', path: '/add' });
		expect(screen.queryByRole('link', { name: /Add/ })).toBeNull();
	});
});
