import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import WaitingRow from './WaitingRow.svelte';

describe('WaitingRow', () => {
	it('shows the item with an hourglass and no action', () => {
		render(WaitingRow, { row: { key: 'w1', itemId: 'i1', name: 'Drill', photoId: null } });
		expect(screen.getByText('Drill')).toBeInTheDocument();
		expect(screen.getByLabelText('Waiting')).toBeInTheDocument();
		expect(screen.queryByRole('button')).toBeNull();
	});
});
