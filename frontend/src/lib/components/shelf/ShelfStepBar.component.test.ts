import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import ShelfStepBar from './ShelfStepBar.svelte';

describe('ShelfStepBar', () => {
	it('shows the three steps and marks the current one', () => {
		render(ShelfStepBar, { step: 'capture' });
		expect(screen.getByText('1 · Location')).toBeTruthy();
		expect(screen.getByText('2 · Capture')).toBeTruthy();
		expect(screen.getByText('3 · Review')).toBeTruthy();
		expect(screen.getByText('2 · Capture').closest('li')?.getAttribute('aria-current')).toBe(
			'step'
		);
		expect(screen.getByRole('list').getAttribute('aria-label')).toBe('Step 2 of 3');
	});
});
