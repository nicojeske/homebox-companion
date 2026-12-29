import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScanTask } from '$lib/scan/router.svelte';

const mocks = vi.hoisted(() => ({
	tasks: [] as unknown[],
	unregister: vi.fn(),
	get: vi.fn(),
	holdersOf: vi.fn(),
	toast: vi.fn(),
	openCamera: vi.fn(),
	touch: true,
	create: vi.fn(),
	loadTree: vi.fn(),
	overview: vi.fn(),
}));

// The real router, so registering a task inside the sheet's effect is exercised for real
// (the router's task list is reactive: a loop here would throw effect_update_depth_exceeded).
vi.mock('$lib/scan/scanRouter.svelte', async () => {
	const { ScanRouter } = await import('$lib/scan/router.svelte');
	const router = new ScanRouter({
		resolve: async (raw) => ({ kind: 'unknown', raw }),
		lookup: async () => ({ kind: 'none' }) as never,
		open: async () => {},
		feedback: () => {},
		toast: () => {},
	});
	return {
		scanRouter: {
			registerTask: (task: unknown) => {
				mocks.tasks.push(task);
				const off = router.registerTask(task as never);
				return () => {
					mocks.unregister();
					off();
				};
			},
		},
	};
});
vi.mock('$lib/api/entities', () => ({
	entities: { get: mocks.get, holdersOf: mocks.holdersOf },
}));
vi.mock('$lib/scan/camera/cameraScan.svelte', () => ({ cameraScan: { open: mocks.openCamera } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: mocks.toast }));
vi.mock('$lib/services/locationNavigator.svelte', () => ({
	locationNavigator: { loadTree: mocks.loadTree },
}));
vi.mock('$lib/api/locations', () => ({
	locations: { create: mocks.create, overview: mocks.overview },
}));
vi.mock('$lib/stores/device.svelte', () => ({
	device: {
		get isTouch() {
			return mocks.touch;
		},
		get isMouse() {
			return !mocks.touch;
		},
		isWide: false,
	},
}));

import { loadPickedPlaces, recordPickedPlace } from '$lib/locations/pickedPlaces';
import { loadRecentPlaces } from '$lib/locations/recentPlaces';
import { locationStore } from '$lib/stores/locations.svelte';
import LocationPickerSheet from './LocationPickerSheet.svelte';

const onpick = vi.fn();

function node(id: string, name: string, children: unknown[] = []) {
	return { id, name, description: '', itemCount: 0, children };
}

function mount(props: Record<string, unknown> = {}) {
	return render(LocationPickerSheet, {
		open: true,
		itemName: 'Drill',
		currentId: 'w',
		onpick,
		...props,
	});
}

const lastTask = () => mocks.tasks.at(-1) as ScanTask;

describe('LocationPickerSheet', () => {
	beforeEach(() => {
		localStorage.clear();
		mocks.tasks.length = 0;
		mocks.touch = true;
		mocks.unregister.mockReset();
		mocks.get.mockReset();
		mocks.holdersOf.mockReset();
		mocks.toast.mockReset();
		mocks.openCamera.mockReset();
		mocks.create.mockReset();
		mocks.overview.mockReset().mockResolvedValue({ locations: [] });
		mocks.loadTree.mockReset().mockResolvedValue(undefined);
		onpick.mockReset().mockResolvedValue(true);
		locationStore.setFlatList([
			node('g', 'Garage', [node('w', 'Workbench'), node('s', 'Shelf')]),
			node('c', 'Cellar'),
		] as never);
	});

	it('lists the tree, marks where the item is, and picks a row', async () => {
		mount();

		expect(screen.getByRole('button', { name: /Workbench/ }).hasAttribute('disabled')).toBe(true);
		await fireEvent.click(screen.getByRole('button', { name: 'Shelf' }));

		expect(onpick).toHaveBeenCalledWith('s');
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	});

	it('narrows the list as you type, showing the path', async () => {
		mount();
		expect(mocks.tasks.length).toBe(1); // registered once, not re-registered in a loop

		await fireEvent.input(screen.getByLabelText('Move to'), { target: { value: 'shel' } });

		expect(screen.queryByRole('button', { name: /Cellar/ })).toBeNull();
		expect(screen.getByRole('button', { name: /Shelf/ }).textContent).toContain('Garage');
	});

	it('stays open when the move failed', async () => {
		onpick.mockResolvedValue(false);
		mount();

		await fireEvent.click(screen.getByRole('button', { name: 'Cellar' }));

		expect(screen.getByRole('dialog')).toBeTruthy();
	});

	it('holds the scans as a Moving task for location codes while open, and lets go on close', async () => {
		mount();

		const task = lastTask();
		expect(task.label).toBe('Moving');
		expect(task.handles).toEqual(['location', 'entity', 'asset']);
		expect(screen.getByText('Or scan a location tag.')).toBeTruthy();

		expect(await task.onCode({ kind: 'location', locationId: 'c' }, 'x')).toBe(true);
		expect(onpick).toHaveBeenCalledWith('c');
		await waitFor(() => expect(mocks.unregister).toHaveBeenCalled());
	});

	it('a scanned label naming an item is turned down (the warning with Open), not a move', async () => {
		mount();
		mocks.get.mockResolvedValue({ id: 'i', name: 'Saw', isLocation: false });

		const outcome = await lastTask().onCode({ kind: 'entity', entityId: 'i', raw: 'x' }, 'x');

		expect(outcome).toEqual({ notForTask: 'Saw is an item, not a location' });
		expect(onpick).not.toHaveBeenCalled();
	});

	it("a location's own asset ID tag moves the item there", async () => {
		mount();
		mocks.holdersOf.mockResolvedValue({
			assetId: '000-003',
			holders: [{ id: 'c', name: 'Cellar', isLocation: true }],
		});

		expect(await lastTask().onCode({ kind: 'asset', assetId: '000-003' }, '000-003')).toBe(true);
		expect(onpick).toHaveBeenCalledWith('c');
	});

	it('scanning the location the item is in does nothing but say so', async () => {
		mount();

		expect(await lastTask().onCode({ kind: 'location', locationId: 'w' }, 'x')).toBe(false);
		expect(onpick).not.toHaveBeenCalled();
	});

	it('lets a lent or gone item be moved to where it is (that ends the loan or brings it back)', async () => {
		mount({ herePickable: true });

		await fireEvent.click(screen.getByRole('button', { name: /Workbench/ }));
		expect(onpick).toHaveBeenCalledWith('w');
		expect(await lastTask().onCode({ kind: 'location', locationId: 'w' }, 'x')).toBe(true);
	});

	it('on touch, its camera button opens the camera with the Moving task holding the scans', async () => {
		mount();

		await fireEvent.click(screen.getByRole('button', { name: 'Scan a location tag' }));

		expect(mocks.openCamera).toHaveBeenCalledOnce();
		expect(lastTask().label).toBe('Moving');
	});

	it('takes no scans and shows no scan hint when closed or on a mouse device', () => {
		mount({ open: false });
		expect(mocks.tasks).toHaveLength(0);

		mocks.touch = false;
		mount();
		expect(mocks.tasks).toHaveLength(0);
		expect(screen.queryByText('Or scan a location tag.')).toBeNull();
		expect(screen.queryByRole('button', { name: 'Scan a location tag' })).toBeNull();
	});

	describe('+ New location', () => {
		const type = (value: string) =>
			fireEvent.input(screen.getByLabelText('Move to'), { target: { value } });

		it('is offered as the last row once something is typed, not before', async () => {
			mount();
			expect(screen.queryByRole('button', { name: /New location/ })).toBeNull();

			await type('Shoe rack');

			expect(screen.getByRole('button', { name: 'New location "Shoe rack"' })).toBeTruthy();
		});

		it('creates it at the top level with no place selected, reloads the tree, and picks it', async () => {
			mocks.create.mockResolvedValue({ id: 'n', name: 'Shoe rack' });
			mount({ currentId: null });
			await type('Shoe rack');
			await fireEvent.click(screen.getByRole('button', { name: 'New location "Shoe rack"' }));

			expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Shoe rack');
			expect(screen.getByRole('button', { name: /Inside/ }).textContent).toContain('Top level');
			await fireEvent.click(screen.getByRole('button', { name: 'Create' }));

			await waitFor(() => expect(onpick).toHaveBeenCalledWith('n'));
			expect(mocks.create).toHaveBeenCalledWith({ name: 'Shoe rack', parent_id: null });
			expect(mocks.loadTree.mock.invocationCallOrder[0]).toBeLessThan(
				onpick.mock.invocationCallOrder[0]
			);
		});

		it('lets you choose Inside and rename before creating', async () => {
			mocks.create.mockResolvedValue({ id: 'n', name: 'Rack' });
			mount();
			await type('Shoe rack');
			await fireEvent.click(screen.getByRole('button', { name: 'New location "Shoe rack"' }));
			await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Rack' } });
			await fireEvent.click(screen.getByRole('button', { name: /Inside/ }));
			await fireEvent.click(await screen.findByRole('button', { name: 'Cellar' }));
			expect(screen.getByRole('button', { name: /Inside/ }).textContent).toContain('Cellar');
			await fireEvent.click(screen.getByRole('button', { name: 'Create' }));

			await waitFor(() => expect(onpick).toHaveBeenCalledWith('n'));
			expect(mocks.create).toHaveBeenCalledWith({ name: 'Rack', parent_id: 'c' });
		});

		it("keeps the excluded subtree out of the form's Inside picker too", async () => {
			mount({ excludeId: 'g', currentId: null });
			await type('Shoe rack');
			await fireEvent.click(screen.getByRole('button', { name: 'New location "Shoe rack"' }));
			await fireEvent.click(screen.getByRole('button', { name: /Inside/ }));
			await screen.findByRole('button', { name: 'Cellar' });
			expect(screen.queryByRole('button', { name: 'Garage' })).toBeNull();
			expect(screen.queryByRole('button', { name: 'Workbench' })).toBeNull();
		});

		it('is not offered when creating is turned off (Search filter)', async () => {
			mount({ allowCreate: false });
			await type('Shoe rack');
			expect(screen.queryByRole('button', { name: /New location/ })).toBeNull();
		});

		it('stays in the form and picks nothing when creating fails', async () => {
			mocks.create.mockRejectedValue(new Error('no'));
			mount();
			await type('Shoe rack');
			await fireEvent.click(screen.getByRole('button', { name: 'New location "Shoe rack"' }));
			await fireEvent.click(screen.getByRole('button', { name: 'Create' }));

			await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
			expect(onpick).not.toHaveBeenCalled();
			expect(screen.getByLabelText('Name')).toBeTruthy();
		});
	});

	it('offers Top level when asked, and leaves out the excluded subtree', async () => {
		const ontoplevel = vi.fn().mockResolvedValue(true);
		mount({ ontoplevel, excludeId: 'g', currentId: null });

		expect(screen.queryByRole('button', { name: 'Garage' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Shelf' })).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Top level' }));

		expect(ontoplevel).toHaveBeenCalledOnce();
		expect(onpick).not.toHaveBeenCalled();
	});

	describe('Recent', () => {
		const recent = () => screen.queryByRole('list', { name: 'Recent' });
		const recentNames = () =>
			[...recent()!.querySelectorAll('button')].map((b) =>
				b.textContent!.replace(/\s+/g, ' ').trim()
			);

		it('is not shown before anything was picked', () => {
			mount();
			expect(recent()).toBeNull();
		});

		it('lists what was picked in any picker, newest first, with the path, until you type', async () => {
			mount({ currentId: null });
			await fireEvent.click(screen.getByRole('button', { name: 'Shelf' }));
			await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
			mount({ currentId: null });
			await fireEvent.click(screen.getAllByRole('button', { name: 'Cellar' }).at(-1)!);
			await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

			mount({ currentId: null, title: 'Location' });
			expect(recentNames()).toEqual(['Cellar', 'Shelf Garage']);

			await fireEvent.input(screen.getByLabelText('Move to'), { target: { value: 'c' } });
			expect(recent()).toBeNull();
		});

		it('picks from the group like from the list', async () => {
			recordPickedPlace('s');
			mount();

			await fireEvent.click(recent()!.querySelector('button')!);

			expect(onpick).toHaveBeenCalledWith('s');
		});

		it('records a scanned place too, and nothing when the pick failed', async () => {
			onpick.mockResolvedValueOnce(false);
			mount({ currentId: null });
			await fireEvent.click(screen.getByRole('button', { name: 'Shelf' }));
			expect(loadPickedPlaces()).toEqual([]);

			await lastTask().onCode({ kind: 'location', locationId: 'c' }, 'x');

			expect(loadPickedPlaces()).toEqual(['c']);
			expect(loadRecentPlaces()).toEqual([]);
		});

		it("leaves out the item's own place unless it can be picked", () => {
			for (const id of ['w', 'c']) recordPickedPlace(id);
			const { unmount } = mount({ currentId: 'c' });
			expect(recentNames()).toHaveLength(1);
			expect(recentNames()[0]).not.toContain('Cellar');
			unmount();

			mount({ currentId: 'c', herePickable: true });
			expect(recentNames()[0]).toBe('Cellar here');
		});

		it('leaves out places this picker excludes and places that no longer exist', () => {
			for (const id of ['deleted', 'w', 'c']) recordPickedPlace(id);
			mount({ excludeId: 'g', currentId: null });

			expect(recentNames()).toEqual(['Cellar']);
		});
	});

	describe('focus on opening', () => {
		it('on touch goes to the sheet, not the search field', async () => {
			mount();

			await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('dialog')));
		});

		it('on a mouse device goes to the search field', async () => {
			mocks.touch = false;
			mount();

			await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Move to')));
		});
	});

	describe('without catch-alls', () => {
		// Garage is flagged: it and everything in it (Workbench, Shelf) are out; Cellar stays.
		beforeEach(() => {
			const at = (id: string, ...path: string[]) => ({
				id,
				catchAll: id === 'g',
				path: path.map((p) => ({ id: p, name: p })),
			});
			mocks.overview.mockResolvedValue({
				locations: [at('g', 'g'), at('w', 'g', 'w'), at('s', 'g', 's'), at('c', 'c')],
			});
		});

		it('leaves out the flagged locations and what is inside them', async () => {
			mount({ excludeCatchAll: true, currentId: null });
			await screen.findByRole('button', { name: 'Cellar' });
			expect(screen.queryByRole('button', { name: 'Garage' })).toBeNull();
			expect(screen.queryByRole('button', { name: 'Shelf' })).toBeNull();
		});

		it('turns down a scanned code of one of them, with the reason', async () => {
			mount({ excludeCatchAll: true, currentId: null });
			await screen.findByRole('button', { name: 'Cellar' });
			mocks.overview.mockClear();
			expect(await lastTask().onCode({ kind: 'location', locationId: 's' }, 'x')).toBe(false);
			expect(onpick).not.toHaveBeenCalled();
			expect(mocks.toast).toHaveBeenCalledWith(expect.stringMatching(/catch-all/), 'warning');
			expect(await lastTask().onCode({ kind: 'location', locationId: 'c' }, 'x')).toBe(true);
		});
	});

	it('a new location goes inside the selected one unless chosen otherwise (A23)', async () => {
		mocks.create.mockResolvedValue({ id: 'n' });
		mount({ herePickable: true });
		await fireEvent.input(screen.getByLabelText('Move to'), { target: { value: 'Box' } });
		await fireEvent.click(screen.getByRole('button', { name: 'New location "Box"' }));

		expect(screen.getByRole('button', { name: 'Inside: Garage › Workbench' })).toBeTruthy();
		await fireEvent.click(screen.getByRole('button', { name: 'Create' }));
		await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ name: 'Box', parent_id: 'w' }));
	});

	it('never defaults Inside to a place the picker leaves out', async () => {
		mount({ excludeId: 'g' });
		await fireEvent.input(screen.getByLabelText('Move to'), { target: { value: 'Box' } });
		await fireEvent.click(screen.getByRole('button', { name: 'New location "Box"' }));

		expect(screen.getByRole('button', { name: 'Inside: Top level' })).toBeTruthy();
	});
});
