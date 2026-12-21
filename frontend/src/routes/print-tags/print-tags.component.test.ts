import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { printerStateFixture } from '$lib/components/settings/printerSectionFixture';

const mocks = vi.hoisted(() => ({ get: vi.fn(), reserve: vi.fn() }));

vi.mock('$lib/services/tokenRefresh', () => ({ getInitPromise: () => Promise.resolve() }));
vi.mock('$lib/utils/routeGuard', () => ({ applyRouteGuard: () => true }));
// A browser that reaches the printer over (fake) Web Serial; jsdom cannot draw the font.
vi.mock('$lib/printer/transport', async () => {
	const { fakePrinterTransport } = await import('$lib/printer/fakeLink');
	const transport = fakePrinterTransport({ battery: 80 });
	return { printerTransport: () => transport };
});
vi.mock('$lib/printer/tagRow', async () => {
	const { Bitmap } = await import('$lib/printer/bitmap');
	return { renderTagRow: async () => new Bitmap(384, 75) };
});
vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: { get: mocks.get, setNextTagNumber: vi.fn(), reserve: mocks.reserve },
}));

import PrintTags from './+page.svelte';
import { DEFAULT_ROWS, printTags } from '$lib/workflows/printTags.svelte';

beforeEach(() => {
	printTags.setRowCount(DEFAULT_ROWS);
	mocks.get.mockReset().mockResolvedValue(printerStateFixture);
	mocks.reserve.mockReset().mockImplementation(async (count: number) => ({
		numbers: Array.from({ length: count }, (_, i) => 1281 + i),
		state: { ...printerStateFixture, next_tag_number: 1281 + count, reserve_from: 1281 + count },
	}));
});

/** The typed range after "Prints" (its numbers sit in no-wrap spans). */
const range = (text: string) =>
	screen.getByText(
		(_, el) => el?.classList.contains('text-call-number') === true && el.textContent === text
	);

describe('Print spare tags', () => {
	it('shows the range for the row count and prints the batch row by row', async () => {
		render(PrintTags);
		await waitFor(() => expect(range('001-281 to 001-300')).toBeInTheDocument());

		await fireEvent.click(screen.getByRole('button', { name: 'One row fewer' }));
		await fireEvent.click(screen.getByRole('button', { name: 'One row fewer' }));
		expect(range('001-281 to 001-296')).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Print 8 rows' }));

		const rows = await screen.findByRole('list', { name: 'Rows' });
		await waitFor(() => expect(within(rows).getAllByText('Printed')).toHaveLength(8), {
			timeout: 3000,
		});
		expect(mocks.reserve).toHaveBeenCalledWith(16);
		expect(screen.getByText('8 of 8')).toBeInTheDocument();
		expect(await screen.findByRole('button', { name: 'Reprint last' })).toBeInTheDocument();
	});

	it('disables printing with the Settings hint until the Next tag number is set', async () => {
		mocks.get.mockResolvedValue({ ...printerStateFixture, next_tag_number: null, is_set: false });
		render(PrintTags);

		await waitFor(() =>
			expect(screen.getByText('Set the Next tag number in Settings → Printer')).toBeInTheDocument()
		);
		expect(screen.getByRole('button', { name: /Print 10 rows/ })).toBeDisabled();
	});

	it.each([
		['no tag numbers are left', 999_000, 'No tag numbers are left before 999-000.'],
		['the batch does not fit', 998_990, 'Only 10 tag numbers are left before 999-000.'],
	])('shows no range line when %s', async (_, from, reason) => {
		mocks.get.mockResolvedValue({
			...printerStateFixture,
			next_tag_number: from,
			reserve_from: from,
			running_low: true,
		});
		render(PrintTags);

		await waitFor(() => expect(screen.getByText(reason)).toBeInTheDocument());
		expect(screen.queryByText(/No range yet/)).not.toBeInTheDocument();
		expect(screen.queryByText(/^Prints/)).not.toBeInTheDocument();
	});
});
