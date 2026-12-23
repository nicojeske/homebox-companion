import { fireEvent, render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { showToast, uiStore } from '$lib/stores/ui.svelte';
import { undoAction } from '$lib/services/undoableToast';
import Toast from './Toast.svelte';

afterEach(() => uiStore.clearAllToasts());

describe('Toast', () => {
	it('never breaks a tag number across lines', () => {
		render(Toast);
		showToast('Printing 001-281 and 001-282 failed', 'error');
		flushSync();

		expect(screen.getByText('001-281')).toHaveClass('whitespace-nowrap');
		expect(screen.getByText('001-282')).toHaveClass('whitespace-nowrap');
	});

	it('shows one plain toast at a time', () => {
		render(Toast);
		showToast('one');
		showToast('two');
		flushSync();

		expect(screen.getAllByRole('alert')).toHaveLength(1);
		expect(screen.getByRole('alert')).toHaveTextContent('two');
	});

	it('shows a plain toast beside a running Undo toast, whose Undo still works', async () => {
		const run = vi.fn();
		render(Toast);
		showToast('Tile removed', 'success', 10_000, { action: undoAction(run) });
		showToast('Saved');
		flushSync();

		expect(screen.getAllByRole('alert')).toHaveLength(2);
		await fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
		expect(run).toHaveBeenCalledOnce();
	});
});
