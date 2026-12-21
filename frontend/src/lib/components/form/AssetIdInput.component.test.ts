import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	checkAssetId: vi.fn(),
	moveTag: vi.fn(),
	goto: vi.fn(),
	showToast: vi.fn(),
}));
vi.mock('$lib/api/items', () => ({ items: { checkAssetId: mocks.checkAssetId } }));
vi.mock('$lib/services/moveTag', () => ({ moveTag: mocks.moveTag }));
vi.mock('$app/navigation', () => ({ goto: mocks.goto }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.showToast }));
vi.mock('$lib/scan/scanRouter.svelte', () => ({
	scanRouter: { registerTask: () => () => {} },
}));
vi.mock('$lib/scan/camera/cameraScan.svelte', () => ({ cameraScan: { open: vi.fn() } }));
vi.mock('$lib/workflows/browse.svelte', () => ({ browseWorkflow: { showLocation: vi.fn() } }));

import AssetIdInput from './AssetIdInput.svelte';

const held = (isLocation: boolean) => ({
	ok: false,
	code: 'held',
	message: 'held',
	holder: { id: 'h1', name: 'Garage', isLocation },
});

beforeEach(() => {
	Object.values(mocks).forEach((m) => m.mockReset());
	mocks.moveTag.mockResolvedValue(undefined);
});

describe('AssetIdInput, a number somebody holds', () => {
	it('is blocked, names the holder and offers Open that item and Move tag here', async () => {
		mocks.checkAssetId.mockResolvedValue(held(false));
		render(AssetIdInput, { value: '001-044', onChange: vi.fn(), excludeItemId: 'item-1' });
		expect(await screen.findByText('Garage')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Open that item' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Move tag here' })).toBeInTheDocument();
	});

	it('Open that item goes to the item', async () => {
		mocks.checkAssetId.mockResolvedValue(held(false));
		render(AssetIdInput, { value: '001-044', onChange: vi.fn() });
		await fireEvent.click(await screen.findByRole('button', { name: 'Open that item' }));
		expect(mocks.goto).toHaveBeenCalledWith('/items/h1');
	});

	it('Move tag here moves it onto the edited item (a location holder too) and asks again', async () => {
		mocks.checkAssetId.mockResolvedValueOnce(held(true)).mockResolvedValue({ ok: true });
		render(AssetIdInput, { value: '001-044', onChange: vi.fn(), excludeItemId: 'item-1' });
		expect(await screen.findByRole('button', { name: 'Open that location' })).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Move tag here' }));
		await waitFor(() =>
			expect(mocks.moveTag).toHaveBeenCalledWith('001-044', 'item-1', expect.any(Function))
		);
		await waitFor(() => expect(screen.queryByRole('button', { name: 'Move tag here' })).toBeNull());
	});

	it('without an item (not created yet) it only frees the number', async () => {
		mocks.checkAssetId.mockResolvedValue(held(false));
		render(AssetIdInput, { value: '001-044', onChange: vi.fn() });
		await fireEvent.click(await screen.findByRole('button', { name: 'Move tag here' }));
		await waitFor(() =>
			expect(mocks.moveTag).toHaveBeenCalledWith('001-044', undefined, expect.any(Function))
		);
	});

	it('says so when the move fails', async () => {
		mocks.checkAssetId.mockResolvedValue(held(false));
		mocks.moveTag.mockRejectedValue(new Error('Nobody holds 001-044 any more'));
		render(AssetIdInput, { value: '001-044', onChange: vi.fn(), excludeItemId: 'item-1' });
		await fireEvent.click(await screen.findByRole('button', { name: 'Move tag here' }));
		await waitFor(() =>
			expect(mocks.showToast).toHaveBeenCalledWith(
				'Could not move the tag: Nobody holds 001-044 any more',
				'error'
			)
		);
	});
});
