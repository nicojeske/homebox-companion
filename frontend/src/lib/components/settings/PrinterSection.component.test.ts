import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { printerStateFixture } from './printerSectionFixture';

const mocks = vi.hoisted(() => ({ get: vi.fn(), setRoll: vi.fn() }));

// A browser that reaches the printer over (fake) Web Serial.
vi.mock('$lib/printer/transport', async () => {
	const { fakePrinterTransport } = await import('$lib/printer/fakeLink');
	const transport = fakePrinterTransport({ battery: 82 });
	return { printerTransport: () => transport };
});
vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: { get: mocks.get, setNextTagNumber: vi.fn(), setRoll: mocks.setRoll, reserve: vi.fn() },
}));

import PrinterSection from './PrinterSection.svelte';

beforeEach(() => {
	mocks.get.mockReset().mockResolvedValue(printerStateFixture);
	mocks.setRoll.mockReset();
});

describe('Settings → Printer, printer area', () => {
	it('sets the printer up, shows its name and transport, and forgets it', async () => {
		render(PrinterSection);
		expect(screen.getByText('Not set up')).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Set up' }));

		await waitFor(() => expect(screen.getByText('M110')).toBeInTheDocument());
		expect(screen.getByText(/over Web Serial/)).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Test print' })).toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Forget' }));

		await waitFor(() => expect(screen.getByText('Not set up')).toBeInTheDocument());
	});
});

describe('Settings → Printer, roll settings', () => {
	const edited = { x_offset: 40, gap: 16, row_height: 75, density: 6, speed: 1 };

	it('shows the saved values and saves an edited one', async () => {
		mocks.setRoll.mockResolvedValue({ ...printerStateFixture, roll: edited });
		render(PrinterSection);
		const offset = await screen.findByLabelText('X-offset');
		expect(offset).toHaveValue('58');
		expect(screen.getByRole('button', { name: 'Save roll settings' })).toBeDisabled();

		await fireEvent.input(offset, { target: { value: '40' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Save roll settings' }));

		await waitFor(() => expect(mocks.setRoll).toHaveBeenCalledWith(edited));
		await waitFor(() => expect(screen.getByLabelText('X-offset')).toHaveValue('40'));
	});

	it('names a value out of range and does not save it', async () => {
		render(PrinterSection);
		await fireEvent.input(await screen.findByLabelText('Density'), { target: { value: '16' } });

		expect(screen.getByText('Density: a whole number from 1 to 15')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Save roll settings' })).toBeDisabled();
		expect(mocks.setRoll).not.toHaveBeenCalled();
	});

	it('puts a field back to its default, then Reset to defaults saves all five', async () => {
		mocks.get.mockResolvedValue({ ...printerStateFixture, roll: edited });
		mocks.setRoll.mockResolvedValue(printerStateFixture);
		render(PrinterSection);
		const offset = await screen.findByLabelText('X-offset');
		expect(offset).toHaveValue('40');

		await fireEvent.click(screen.getByRole('button', { name: /Default 58.*X-offset/ }));
		expect(offset).toHaveValue('58');

		await fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));

		await waitFor(() =>
			expect(mocks.setRoll).toHaveBeenCalledWith({
				x_offset: 58,
				gap: 16,
				row_height: 75,
				density: 6,
				speed: 1,
			})
		);
	});

	it('offers Ruler print next to Test print', async () => {
		render(PrinterSection);
		expect(await screen.findByRole('button', { name: 'Ruler print' })).toBeInTheDocument();
	});
});
