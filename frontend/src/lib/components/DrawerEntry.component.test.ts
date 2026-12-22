import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DrawerEntry from './DrawerEntry.svelte';

describe('DrawerEntry quantity', () => {
	it('keeps the pill on one line, outside the clamped name that could cut it off', () => {
		render(DrawerEntry, { name: 'Pens', quantity: 6 });
		expect(screen.getByText('6 pcs')).toHaveClass('whitespace-nowrap');
		expect(screen.getByText('6 pcs').closest('.line-clamp-2')).toBeNull();
	});
});

describe('DrawerEntry selection check', () => {
	it('round check (phone): the row is a toggle button that reports ticked or not', async () => {
		const onclick = vi.fn();
		render(DrawerEntry, {
			name: 'Drill',
			onclick,
			check: { kind: 'round', ticked: true, ontoggle: () => {} },
		});
		const row = screen.getByRole('button', { name: /Drill/ });
		expect(row).toHaveAttribute('aria-pressed', 'true');
		expect(row.closest('li')?.querySelector('[data-check="round"]')).not.toBeNull();
		await fireEvent.click(row);
		expect(onclick).toHaveBeenCalledOnce();
	});

	it('a ticked row wears the brass wash', () => {
		render(DrawerEntry, {
			name: 'Drill',
			onclick: () => {},
			check: { kind: 'round', ticked: true, ontoggle: () => {} },
		});
		expect(screen.getByRole('button', { name: /Drill/ })).toHaveClass('bg-brass-wash');
	});

	it('box check (desk): a checkbox beside the row; clicking it toggles and does not click the row', async () => {
		const onclick = vi.fn();
		const ontoggle = vi.fn();
		render(DrawerEntry, {
			name: 'Drill',
			onclick,
			check: { kind: 'box', ticked: false, ontoggle },
		});
		const box = screen.getByRole('checkbox', { name: 'Select Drill' });
		expect(box).not.toBeChecked();
		await fireEvent.click(box);
		expect(ontoggle).toHaveBeenCalledWith(false);
		expect(onclick).not.toHaveBeenCalled();
	});

	it('shift-click on the checkbox says so, for the range', async () => {
		const ontoggle = vi.fn();
		render(DrawerEntry, {
			name: 'Drill',
			onclick: () => {},
			check: { kind: 'box', ticked: false, ontoggle },
		});
		await fireEvent.click(screen.getByRole('checkbox'), { shiftKey: true });
		expect(ontoggle).toHaveBeenCalledWith(true);
	});

	it('clicking the row itself still opens it', async () => {
		const onclick = vi.fn();
		render(DrawerEntry, {
			name: 'Drill',
			onclick,
			check: { kind: 'box', ticked: true, ontoggle: () => {} },
		});
		await fireEvent.click(screen.getByRole('button', { name: /Drill/ }));
		expect(onclick).toHaveBeenCalledOnce();
		expect(screen.getByRole('checkbox')).toBeChecked();
	});

	it('without a check nothing changes', () => {
		render(DrawerEntry, { name: 'Drill', onclick: () => {} });
		expect(screen.queryByRole('checkbox')).toBeNull();
		expect(screen.getByRole('button', { name: /Drill/ })).not.toHaveAttribute('aria-pressed');
	});
});

describe('DrawerEntry long-press', () => {
	afterEach(() => vi.useRealTimers());

	it('a long press reports once and the click that ends it does not open or toggle the row', async () => {
		vi.useFakeTimers();
		const onclick = vi.fn();
		const onlongpress = vi.fn();
		render(DrawerEntry, { name: 'Drill', onclick, onlongpress });
		const row = screen.getByRole('button', { name: /Drill/ });
		await fireEvent.mouseDown(row);
		vi.advanceTimersByTime(600);
		await fireEvent.mouseUp(row);
		await fireEvent.click(row);
		expect(onlongpress).toHaveBeenCalledOnce();
		expect(onclick).not.toHaveBeenCalled();
		// The next, ordinary click works again.
		await fireEvent.click(row);
		expect(onclick).toHaveBeenCalledOnce();
	});

	it('a short press is only a click', async () => {
		vi.useFakeTimers();
		const onclick = vi.fn();
		const onlongpress = vi.fn();
		render(DrawerEntry, { name: 'Drill', onclick, onlongpress });
		const row = screen.getByRole('button', { name: /Drill/ });
		await fireEvent.mouseDown(row);
		vi.advanceTimersByTime(100);
		await fireEvent.mouseUp(row);
		await fireEvent.click(row);
		expect(onlongpress).not.toHaveBeenCalled();
		expect(onclick).toHaveBeenCalledOnce();
	});
});
