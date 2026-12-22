import { render, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));

import Location from './location/+page.svelte';
import Capture from './capture/+page.svelte';
import Review from './review/+page.svelte';
import Summary from './summary/+page.svelte';
import Success from './success/+page.svelte';

describe('the old scan flow URLs', () => {
	it.each([
		['/location', Location],
		['/capture', Capture],
		['/review', Review],
		['/summary', Summary],
		['/success', Success],
	])('%s redirects to /shelf/location', async (_path, Page) => {
		goto.mockClear();
		render(Page);
		await waitFor(() =>
			expect(goto).toHaveBeenCalledWith('/shelf/location', { replaceState: true })
		);
	});
});
