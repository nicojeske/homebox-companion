import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

const cleanup = vi.hoisted(() => ({ total: 0 as number | null }));
vi.mock('$lib/cleanup/counts.svelte', () => ({ cleanupCounts: cleanup }));
vi.mock('$lib/search/counts.svelte', () => ({ searchCounts: { anyOverdue: false } }));

import { phoneNav } from '$lib/navigation/config';
import TabBar from './TabBar.svelte';

const nav = phoneNav({
	deviceKind: 'touch',
	demo: false,
	scanShelfHref: '/capture',
	printing: false,
});

describe('TabBar Cleanup tab', () => {
	it('sits in the fourth slot with the count in a badge', () => {
		cleanup.total = 12;
		render(TabBar, { nav, path: '/' });
		const link = screen.getByRole('link', { name: /Cleanup/ });
		expect(link).toHaveAttribute('href', '/cleanup');
		expect(screen.getByTestId('tab-count')).toHaveTextContent('12');
	});

	it('caps the badge at 99+', () => {
		cleanup.total = 250;
		render(TabBar, { nav, path: '/' });
		expect(screen.getByTestId('tab-count')).toHaveTextContent('99+');
	});

	it('has no badge at zero', () => {
		cleanup.total = 0;
		render(TabBar, { nav, path: '/' });
		expect(screen.queryByTestId('tab-count')).toBeNull();
	});
});
