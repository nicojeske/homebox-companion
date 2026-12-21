import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	printTag: vi.fn(),
	tagWithSpare: vi.fn(),
	checkAssetId: vi.fn(),
	openCamera: vi.fn(),
	touch: true,
	printer: {
		printingAvailable: true,
		nextTag: '001-041' as string | null,
		printDisabledReason: null as string | null,
		ensureLoaded: vi.fn(),
	},
	tasks: [] as Array<{ onCode: (code: unknown, raw: string) => unknown }>,
}));
vi.mock('$lib/workflows/item-detail.svelte', () => ({
	itemDetailWorkflow: {
		item: { id: 'i1', name: 'Drill' },
		isPrinting: false,
		printTag: mocks.printTag,
	},
}));
vi.mock('$lib/workflows/printerSettings.svelte', () => ({ printerSettings: mocks.printer }));
vi.mock('$lib/services/spareTag', () => ({ tagWithSpare: mocks.tagWithSpare }));
vi.mock('$lib/api/items', () => ({ items: { checkAssetId: mocks.checkAssetId } }));
vi.mock('$lib/scan/scanRouter.svelte', () => ({
	scanRouter: {
		registerTask: (task: (typeof mocks.tasks)[number]) => {
			mocks.tasks.push(task);
			return () => {};
		},
	},
}));
vi.mock('$lib/scan/camera/cameraScan.svelte', () => ({ cameraScan: { open: mocks.openCamera } }));
vi.mock('$lib/stores/device.svelte', () => ({
	device: {
		get isTouch() {
			return mocks.touch;
		},
	},
}));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

import NotTaggedFix from './NotTaggedFix.svelte';

beforeEach(() => {
	mocks.touch = true;
	mocks.tasks.length = 0;
	mocks.printer.printingAvailable = true;
	mocks.printer.nextTag = '001-041';
	mocks.printTag.mockReset().mockResolvedValue(true);
	mocks.tagWithSpare.mockReset().mockResolvedValue(undefined);
	mocks.checkAssetId.mockReset().mockResolvedValue({ ok: true });
	mocks.openCamera.mockReset();
});

const show = () => render(NotTaggedFix, { look: {} as never });

describe('Not tagged fix', () => {
	it('Print 001-xxx prints and tags in one tap', async () => {
		show();
		await fireEvent.click(screen.getByRole('button', { name: /Print 001-041/ }));
		expect(mocks.printTag).toHaveBeenCalledOnce();
	});

	it('hides Print where this browser cannot print', () => {
		mocks.printer.printingAvailable = false;
		show();
		expect(screen.queryByRole('button', { name: /Print/ })).toBeNull();
	});

	it('touch: Scan a spare opens the camera, and a scanned spare tags the item', async () => {
		show();
		await fireEvent.click(screen.getByRole('button', { name: 'Scan a spare' }));
		expect(mocks.openCamera).toHaveBeenCalled();
		const accepted = await mocks.tasks
			.at(-1)!
			.onCode({ kind: 'asset', assetId: '001-281' }, 'a1281');
		expect(accepted).toBe(true);
		await waitFor(() => expect(mocks.tagWithSpare).toHaveBeenCalledWith('i1', '001-281'));
	});

	it('touch: a held spare shows the in-use block and tags nothing', async () => {
		mocks.checkAssetId.mockResolvedValue({
			ok: false,
			code: 'held',
			message: 'held',
			holder: { id: 'h1', name: 'Saw', isLocation: false },
		});
		show();
		await fireEvent.click(screen.getByRole('button', { name: 'Scan a spare' }));
		await mocks.tasks.at(-1)!.onCode({ kind: 'asset', assetId: '001-281' }, 'a1281');
		expect(await screen.findByText(/Already on/)).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Open that item' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Move tag here' })).toBeTruthy();
		expect(mocks.tagWithSpare).not.toHaveBeenCalled();
	});

	it('mouse: typing a spare and Tag it tags the item', async () => {
		mocks.touch = false;
		show();
		await fireEvent.click(screen.getByRole('button', { name: 'Type a spare' }));
		await fireEvent.input(screen.getByRole('textbox'), { target: { value: '001-281' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Tag it' }));
		await waitFor(() => expect(mocks.tagWithSpare).toHaveBeenCalledWith('i1', '001-281'));
	});

	it('mouse: an automatic-zone number is refused with the reason and cannot be saved', async () => {
		mocks.touch = false;
		show();
		await fireEvent.click(screen.getByRole('button', { name: 'Type a spare' }));
		await fireEvent.input(screen.getByRole('textbox'), { target: { value: '999-100' } });
		expect(await screen.findByRole('alert')).toBeTruthy();
		const tag = screen.getByRole('button', { name: 'Tag it' }) as HTMLButtonElement;
		expect(tag.disabled).toBe(true);
		expect(mocks.tagWithSpare).not.toHaveBeenCalled();
	});
});
