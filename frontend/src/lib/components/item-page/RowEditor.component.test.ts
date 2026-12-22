import { render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({ isMouse: false }));
vi.mock('$lib/stores/device.svelte', () => ({ device }));

import RowEditor from './RowEditor.svelte';

const row = { key: 'name', label: 'Name', kind: 'text' as const, value: 'Drill', filled: true };

describe('RowEditor keyboard hint', () => {
	it.each([
		[false, 0],
		[true, 1],
	])('mouse %s shows the hint %i times', (isMouse, count) => {
		device.isMouse = isMouse;
		render(RowEditor, { row, onsave: vi.fn(), oncancel: vi.fn() });
		expect(screen.queryAllByText('Enter saves · Esc cancels')).toHaveLength(count);
		expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
	});
});
