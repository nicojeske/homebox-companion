import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/printer', () => ({ CONFIRM_REQUIRED_STATUS: 428, printer: { get: vi.fn() } }));

vi.mock('$lib/printer/transport', () => ({ printerTransport: () => ({}) }));

import { printer } from '$lib/api/printer';
import PrinterReason from './PrinterReason.svelte';

describe('PrinterReason', () => {
	it('loads the settings on a direct open, and Retry loads them after a failure', async () => {
		vi.mocked(printer.get).mockRejectedValueOnce(new Error('Network down'));
		render(PrinterReason);

		expect(await screen.findByText(/didn't load: Network down/)).toBeTruthy();
		vi.mocked(printer.get).mockResolvedValue({ is_set: false, next_tag_number: null } as never);
		await fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

		const link = await screen.findByRole('link', {
			name: 'Set the Next tag number in Settings → Printer',
		});
		expect(link.getAttribute('href')).toContain('/settings#next-tag-number');
		expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
	});
});
