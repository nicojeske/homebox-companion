import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ update: vi.fn(), toast: vi.fn() }));

vi.mock('$lib/api/locations', () => ({ locations: { update: mocks.update } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));

import CatchAllSwitch from './CatchAllSwitch.svelte';

const onchanged = vi.fn();

beforeEach(() => {
	mocks.update.mockReset().mockResolvedValue({});
	mocks.toast.mockReset();
	onchanged.mockReset().mockResolvedValue(undefined);
});

describe('Catch-all switch', () => {
	it('reads as a switch that says what the flag means and shows the flag', () => {
		render(CatchAllSwitch, { locationId: 'shelf', catchAll: true, onchanged });
		expect(
			screen.getByRole('switch', { name: /Things here still need a real home/ })
		).toBeChecked();
	});

	it('looks like the other switches on the page, not like a checkbox', () => {
		render(CatchAllSwitch, { locationId: 'shelf', catchAll: false, onchanged });
		const sw = screen.getByRole('switch');
		expect(sw.tagName).toBe('BUTTON');
		expect(sw).toHaveAttribute('aria-checked', 'false');
		expect(sw.querySelector('input[type="checkbox"]')).toBeNull();
	});

	it('flags the location, then lets the page reload', async () => {
		render(CatchAllSwitch, { locationId: 'shelf', catchAll: false, onchanged });
		await fireEvent.click(screen.getByRole('switch'));
		expect(mocks.update).toHaveBeenCalledWith('shelf', { catch_all: true });
		await waitFor(() => expect(onchanged).toHaveBeenCalled());
	});

	it('unflags a flagged location', async () => {
		render(CatchAllSwitch, { locationId: 'shelf', catchAll: true, onchanged });
		await fireEvent.click(screen.getByRole('switch'));
		expect(mocks.update).toHaveBeenCalledWith('shelf', { catch_all: false });
	});

	it('toasts the failure and goes back to the saved state', async () => {
		mocks.update.mockRejectedValue(new Error('boom'));
		render(CatchAllSwitch, { locationId: 'shelf', catchAll: false, onchanged });
		await fireEvent.click(screen.getByRole('switch'));
		await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.any(String), 'error'));
		expect(screen.getByRole('switch')).not.toBeChecked();
		expect(onchanged).not.toHaveBeenCalled();
	});
});
