import { fireEvent, render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ConfirmDialog from './ConfirmDialog.svelte';
import Modal from './Modal.svelte';
import Sheet from './Sheet.svelte';

const children = createRawSnippet(() => ({ render: () => '<input aria-label="Field" />' }));

describe('a dialog over a sheet', () => {
	afterEach(() => vi.restoreAllMocks());

	/** A sheet, then the dialog: Esc from inside the sheet, where the focus still is. */
	async function escape(dialog: () => unknown) {
		const onclose = vi.fn();
		render(Sheet, { open: true, title: 'Pick', onclose, children });
		dialog();
		await fireEvent.keyDown(screen.getAllByLabelText('Field')[0], { key: 'Escape' });
		return onclose;
	}

	it('ConfirmDialog lies above it and takes Esc for itself', async () => {
		const onCancel = vi.fn();
		const props = { open: true, title: 'Discard?', message: 'Gone.', onConfirm() {}, onCancel };
		const onclose = await escape(() => render(ConfirmDialog, props));
		expect(screen.getByRole('alertdialog').parentElement).toHaveClass('z-dialog');
		expect(onCancel).toHaveBeenCalledOnce();
		expect(onclose).not.toHaveBeenCalled();
	});

	it('Modal does too', async () => {
		const closed = vi.fn();
		const onclose = await escape(() =>
			render(Modal, { open: true, title: 'Signed out', onclose: closed, children })
		);
		expect(closed).toHaveBeenCalledOnce();
		expect(onclose).not.toHaveBeenCalled();
	});

	it('a closed one leaves Esc to the sheet', async () => {
		const props = { open: false, title: 'Discard?', message: '', onConfirm() {}, onCancel() {} };
		const onclose = await escape(() => render(ConfirmDialog, props));
		expect(onclose).toHaveBeenCalledOnce();
	});
});
