import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	checkAssetId: vi.fn(),
	moveTag: vi.fn(),
	goto: vi.fn(),
	showToast: vi.fn(),
	openCamera: vi.fn(),
	tasks: [] as Array<{
		label: string;
		handles: readonly string[];
		onCode: (code: unknown, raw: string) => unknown;
	}>,
}));
vi.mock('$lib/api/items', () => ({ items: { checkAssetId: mocks.checkAssetId } }));
vi.mock('$lib/services/moveTag', () => ({ moveTag: mocks.moveTag }));
vi.mock('$app/navigation', () => ({ goto: mocks.goto }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.showToast }));
vi.mock('$lib/scan/scanRouter.svelte', () => ({
	scanRouter: {
		registerTask: (task: (typeof mocks.tasks)[number]) => {
			mocks.tasks.push(task);
			return () => {};
		},
	},
}));
vi.mock('$lib/scan/camera/cameraScan.svelte', () => ({ cameraScan: { open: mocks.openCamera } }));
vi.mock('$lib/stores/device.svelte', () => ({ device: { isTouch: true } }));

import AssetIdInput from './AssetIdInput.svelte';

const held = (isLocation: boolean) => ({
	ok: false,
	code: 'held',
	message: 'held',
	holder: { id: 'h1', name: 'Garage', isLocation },
});

beforeEach(() => {
	for (const m of Object.values(mocks)) if (typeof m === 'function') m.mockReset();
	mocks.tasks.length = 0;
	mocks.moveTag.mockResolvedValue(undefined);
	mocks.checkAssetId.mockResolvedValue({ ok: true });
});

const lastTask = () => mocks.tasks.at(-1)!;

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

	it('Open that location goes to the location page', async () => {
		mocks.checkAssetId.mockResolvedValue(held(true));
		render(AssetIdInput, { value: '001-044', onChange: vi.fn() });
		await fireEvent.click(await screen.findByRole('button', { name: 'Open that location' }));
		expect(mocks.goto).toHaveBeenCalledWith('/locations/h1');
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

	it('tells the page the tag moved, and moved back on Undo, so the page shows what Homebox holds', async () => {
		mocks.checkAssetId.mockResolvedValueOnce(held(false)).mockResolvedValue({ ok: true });
		const onMoved = vi.fn();
		render(AssetIdInput, {
			value: '001-044',
			onChange: vi.fn(),
			excludeItemId: 'item-1',
			onMoved,
		});
		await fireEvent.click(await screen.findByRole('button', { name: 'Move tag here' }));
		await waitFor(() => expect(onMoved).toHaveBeenCalledTimes(1));
		const undone = mocks.moveTag.mock.calls[0][2] as (previous: string | null) => void;
		undone('000-011');
		expect(onMoved).toHaveBeenCalledTimes(2);
	});

	it('Undo after the edit form closed still tells the page (the field is gone)', async () => {
		mocks.checkAssetId.mockResolvedValueOnce(held(false)).mockResolvedValue({ ok: true });
		const onMoved = vi.fn();
		const onChange = vi.fn();
		// The item page passes `draft.assetId`, and `draft` is null once editing ends.
		let draft: { assetId: string | null } | null = { assetId: '001-044' };
		const { unmount } = render(AssetIdInput, {
			get value() {
				return draft!.assetId;
			},
			onChange,
			excludeItemId: 'item-1',
			onMoved,
		});
		await fireEvent.click(await screen.findByRole('button', { name: 'Move tag here' }));
		await waitFor(() => expect(onMoved).toHaveBeenCalledTimes(1));
		unmount();
		draft = null;

		const undone = mocks.moveTag.mock.calls[0][2] as (previous: string | null) => void;
		undone('000-011');

		expect(onMoved).toHaveBeenLastCalledWith('000-011');
		expect(onChange).not.toHaveBeenCalled();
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

describe('AssetIdInput for an item not created yet (Capture, Review)', () => {
	it('Move tag here writes nothing: it records the move, shown in the block', async () => {
		mocks.checkAssetId.mockResolvedValue(held(false));
		const onMoveFromChange = vi.fn();
		const { rerender } = render(AssetIdInput, {
			value: '001-044',
			onChange: vi.fn(),
			moveFrom: null,
			onMoveFromChange,
		});
		await fireEvent.click(await screen.findByRole('button', { name: 'Move tag here' }));

		expect(mocks.moveTag).not.toHaveBeenCalled();
		expect(onMoveFromChange).toHaveBeenCalledWith({ id: 'h1', name: 'Garage', isLocation: false });

		await rerender({ moveFrom: { id: 'h1', name: 'Garage', isLocation: false } });
		expect(await screen.findByText(/Will move from/)).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Move tag here' })).toBeNull();
	});

	it("Don't move forgets the recorded move", async () => {
		mocks.checkAssetId.mockResolvedValue(held(false));
		const onMoveFromChange = vi.fn();
		render(AssetIdInput, {
			value: '001-044',
			onChange: vi.fn(),
			moveFrom: { id: 'h1', name: 'Garage', isLocation: false },
			onMoveFromChange,
		});
		await fireEvent.click(await screen.findByRole('button', { name: "Don't move" }));
		expect(onMoveFromChange).toHaveBeenCalledWith(null);
	});

	it('typing another number forgets the recorded move', async () => {
		const onMoveFromChange = vi.fn();
		render(AssetIdInput, {
			value: '001-044',
			onChange: vi.fn(),
			moveFrom: { id: 'h1', name: 'Garage', isLocation: false },
			onMoveFromChange,
		});
		await fireEvent.input(screen.getByRole('textbox'), { target: { value: '001-045' } });
		expect(onMoveFromChange).toHaveBeenCalledWith(null);
	});
});

describe('AssetIdInput as a scan task', () => {
	it('takes asset IDs only: other text gets the router warning', () => {
		render(AssetIdInput, { value: null, onChange: vi.fn() });
		expect(lastTask().handles).toEqual(['asset']);
	});

	it('a scanned free number fills the field and counts as a success', async () => {
		const onChange = vi.fn();
		render(AssetIdInput, { value: null, onChange });
		const outcome = await lastTask().onCode({ kind: 'asset', assetId: '001-050' }, 'a1050');
		expect(onChange).toHaveBeenCalledWith('001-050');
		expect(outcome).not.toBe(false);
	});

	it('a scanned held number fills the field but counts as a failure (it is refused)', async () => {
		mocks.checkAssetId.mockResolvedValue(held(false));
		render(AssetIdInput, { value: null, onChange: vi.fn(), excludeItemId: 'item-1' });
		const outcome = await lastTask().onCode({ kind: 'asset', assetId: '001-044' }, 'a1044');
		expect(outcome).toBe(false);
	});

	it('the scan button opens the camera without forcing one read (continuous in a task)', async () => {
		render(AssetIdInput, { value: null, onChange: vi.fn() });
		await fireEvent.click(screen.getByRole('button', { name: 'Scan asset tag' }));
		expect(mocks.openCamera).toHaveBeenCalledWith();
	});

	it('tells the owner about an accepted scan (to save at once), not about a refused one', async () => {
		const onScanned = vi.fn();
		render(AssetIdInput, { value: null, onChange: vi.fn(), excludeItemId: 'item-1', onScanned });
		await lastTask().onCode({ kind: 'asset', assetId: '001-050' }, 'a1050');
		expect(onScanned).toHaveBeenCalledWith('001-050');
		onScanned.mockClear();
		mocks.checkAssetId.mockResolvedValue(held(false));
		await lastTask().onCode({ kind: 'asset', assetId: '001-044' }, 'a1044');
		expect(onScanned).not.toHaveBeenCalled();
	});

	it('scanOnOpen opens the camera on mount (touch)', () => {
		render(AssetIdInput, { value: null, onChange: vi.fn(), scanOnOpen: true });
		expect(mocks.openCamera).toHaveBeenCalledTimes(1);
	});
});
