import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));
vi.mock('$lib/utils/routeGuard', () => ({ STATUS_TO_ROUTE: { idle: '/location' } }));

import { getNavItems } from './config';

const ids = (items: { id: string }[]) => items.map((i) => i.id);

describe('getNavItems', () => {
	it('keeps Scan and Move on a touch device', () => {
		expect(ids(getNavItems('/location', false, 'touch'))).toEqual(
			expect.arrayContaining(['scan', 'move', 'browse', 'chat', 'settings'])
		);
	});

	it('hides Scan and Move on a mouse device', () => {
		expect(ids(getNavItems('/location', false, 'mouse')).sort()).toEqual([
			'browse',
			'chat',
			'settings',
		]);
	});
});
