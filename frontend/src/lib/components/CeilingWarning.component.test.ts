import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/printer', () => ({ CONFIRM_REQUIRED_STATUS: 428, printer: { get: vi.fn() } }));
vi.mock('$lib/printer/transport', () => ({ printerTransport: () => ({}) }));

import { printer } from '$lib/api/printer';
import { printerSettings } from '$lib/workflows/printerSettings.svelte';
import CeilingWarning from './CeilingWarning.svelte';

const state = (ceiling_warning: boolean) =>
	({ is_set: true, next_tag_number: 5, ceiling_warning }) as never;

describe('CeilingWarning', () => {
	it('warns with a link to Settings > Printer only while the ceiling is missing', async () => {
		vi.mocked(printer.get).mockResolvedValue(state(true));
		render(CeilingWarning);

		const link = await screen.findByRole('link', { name: 'Settings → Printer' });
		expect(link.getAttribute('href')).toContain('/settings#settings-printer');

		printerSettings.state = state(false);
		await vi.waitFor(() => expect(screen.queryByRole('link')).toBeNull());
	});
});
