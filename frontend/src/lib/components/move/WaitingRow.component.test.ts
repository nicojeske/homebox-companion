import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import WaitingRow from './WaitingRow.svelte';

describe('WaitingRow', () => {
	it('shows the item as waiting; ✕ takes it off the list', async () => {
		const onremove = vi.fn();
		render(WaitingRow, {
			row: { key: 'w1', itemId: 'i1', name: 'Drill', photoId: null },
			onremove,
		});
		expect(screen.getByText('Drill')).toHaveClass('line-clamp-2');
		expect(screen.getByText('waiting for a destination')).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Take Drill off the list' }));
		expect(onremove).toHaveBeenCalledOnce();
	});
});
