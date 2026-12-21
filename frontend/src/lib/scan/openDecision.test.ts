import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ goto: vi.fn() }));

vi.mock('$app/navigation', () => ({ goto: mocks.goto }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$lib/services/bleScanner.svelte', () => ({ bleScanner: { onScan: vi.fn() } }));

import { openDecision } from './scanRouter.svelte';

beforeEach(() => mocks.goto.mockReset().mockResolvedValue(undefined));

describe('openDecision, the stand-ins', () => {
	it('opens Search with the Location filter for a location', async () => {
		await openDecision({ open: 'location', locationId: 'loc-1', name: 'Garage' });
		expect(mocks.goto).toHaveBeenCalledWith('/search?loc=loc-1');
	});

	it('opens Search with the raw text for an unknown code', async () => {
		await openDecision({ open: 'search', query: 'hello shelf' });
		expect(mocks.goto).toHaveBeenCalledWith('/search?q=hello+shelf');
	});
});
