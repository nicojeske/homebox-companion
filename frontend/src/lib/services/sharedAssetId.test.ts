import { describe, expect, it, vi } from 'vitest';
import { SharedAssetIdFixer, type SharedAssetIdDeps } from './sharedAssetId';

function setup() {
	const toasts: { message: string; run: () => Promise<unknown> }[] = [];
	const deps: SharedAssetIdDeps = {
		fix: vi.fn(async (assetId: string) => ({
			assetId,
			cleared: [
				{ id: 'b', name: 'Saw', isLocation: false, assetId: 44 },
				{ id: 'cellar', name: 'Cellar', isLocation: true, assetId: 44 },
			],
		})),
		restore: vi.fn(async () => ({})),
		refreshItems: vi.fn(),
		refreshLocations: vi.fn(async () => undefined),
		undoToast: (message, undo) => void toasts.push({ message, run: undo.run }),
	};
	return { fixer: new SharedAssetIdFixer(deps), deps, toasts };
}

describe('SharedAssetIdFixer', () => {
	it('keeps the number on the carrier, refreshes items and locations, and toasts with an Undo', async () => {
		const { fixer, deps, toasts } = setup();

		await fixer.fix('000-044', { id: 'a', name: 'Drill' });

		expect(deps.fix).toHaveBeenCalledWith('000-044', 'a');
		expect(deps.refreshItems).toHaveBeenCalled();
		expect(deps.refreshLocations).toHaveBeenCalled();
		expect(toasts[0].message).toBe('000-044 stays on Drill');
	});

	it('Undo puts every cleared number back', async () => {
		const { fixer, deps, toasts } = setup();
		await fixer.fix('000-044', null);

		expect(toasts[0].message).toBe('000-044 cleared from every holder');
		await toasts[0].run();

		expect(deps.restore).toHaveBeenCalledWith([
			{ id: 'b', assetId: 44 },
			{ id: 'cellar', assetId: 44 },
		]);
		expect(deps.refreshItems).toHaveBeenCalledTimes(2);
	});
});
