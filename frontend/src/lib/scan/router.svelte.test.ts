import { describe, expect, it, vi } from 'vitest';
import { parseScannedCode, type ScannedCode } from '$lib/utils/scanCode';
import type { EntityHolder } from '$lib/api/entities';
import { cameraResult } from './camera/cameraResult.svelte';
import { ScanRouter, type ScanRouterDeps, type ScanTask, type ToastAction } from './router.svelte';
import type { ScanDecision, ScanLookup } from './rule';

const drill: EntityHolder = {
	id: 'item-drill',
	name: 'Cordless Drill',
	isLocation: false,
	archived: false,
	assetId: '001-281',
	thumbnailId: null,
	path: [],
};

/** Each asset ID `00N-NNN` is held by one item `item-NNNNNN`; everything else finds nothing. */
async function fakeLookup(code: ScannedCode, raw: string): Promise<ScanLookup> {
	if (code.kind === 'asset') {
		return {
			kind: 'asset',
			raw,
			assetId: code.assetId,
			holders: [{ ...drill, id: `item-${code.assetId}`, assetId: code.assetId }],
			nextTag: null,
		};
	}
	return { kind: 'unknown', raw };
}

function makeRouter(overrides: Partial<ScanRouterDeps> = {}) {
	const opened: ScanDecision[] = [];
	const toasts: Array<[string, string]> = [];
	const actions: ToastAction[] = [];
	const groups: Array<string | undefined> = [];
	const feedback: boolean[] = [];
	const deps: ScanRouterDeps = {
		resolve: async (raw) => parseScannedCode(raw),
		lookup: fakeLookup,
		open: async (decision) => {
			opened.push(decision);
		},
		feedback: (ok) => feedback.push(ok),
		toast: (message, type, action, group) => {
			toasts.push([message, type]);
			groups.push(group);
			if (action) actions.push(action);
		},
		...overrides,
	};
	return { router: new ScanRouter(deps), opened, toasts, actions, groups, feedback };
}

/** A task taking asset IDs and location codes, like the move task. */
function movingTask(onCode: ScanTask['onCode'], extra: Partial<ScanTask> = {}): ScanTask {
	return { label: 'Moving', handles: ['asset', 'location'], onCode, ...extra };
}

describe('ScanRouter outside a task', () => {
	it('applies the scan rule to a code and confirms success', async () => {
		const { router, opened, feedback, toasts } = makeRouter();

		await router.submit('a1281');

		expect(opened).toEqual([{ open: 'item', itemId: 'item-001-281' }]);
		expect(feedback).toEqual([true]);
		expect(toasts).toEqual([]);
	});

	it('opens Search with the raw text and signals failure for unknown text', async () => {
		const { router, opened, feedback } = makeRouter();

		await router.submit('hello shelf');

		expect(opened).toEqual([{ open: 'search', query: 'hello shelf' }]);
		expect(feedback).toEqual([false]);
	});

	it('shows the warning toast before opening Search for an unknown UUID', async () => {
		const uuid = '0b9f5c1e-1234-4000-8000-00000000abcd';
		const order: string[] = [];
		const { router } = makeRouter({
			lookup: async (code, raw) => ({ kind: 'entity', raw, entityId: uuid, entity: null }),
			toast: (message, type) => order.push(`toast ${type}: ${message}`),
			open: async (decision) => {
				order.push(`open ${decision.open}`);
			},
		});

		await router.submit(`https://hb/item/${uuid}`);

		expect(order).toEqual([`toast warning: No item or location has the ID ${uuid}`, 'open search']);
	});

	it('in a burst of five, only the last navigates and each earlier one says a later scan wins', async () => {
		const { router, opened, toasts, feedback } = makeRouter();

		const scans = ['a1001', 'a1002', 'a1003', 'a1004', 'a1005'].map((raw) => router.submit(raw));
		await Promise.all(scans);

		expect(opened).toEqual([{ open: 'item', itemId: 'item-001-005' }]);
		expect(toasts).toEqual([
			['001-001 · a later scan wins', 'info'],
			['001-002 · a later scan wins', 'info'],
			['001-003 · a later scan wins', 'info'],
			['001-004 · a later scan wins', 'info'],
		]);
		expect(feedback).toEqual([true]);
	});

	it('a code arriving while the previous one is being looked up wins over it', async () => {
		let releaseFirst = () => {};
		const firstHeld = new Promise<void>((release) => (releaseFirst = release));
		const { router, opened, toasts } = makeRouter({
			lookup: async (code, raw) => {
				if (raw === 'a1001') await firstHeld;
				return fakeLookup(code, raw);
			},
		});

		const first = router.submit('a1001');
		await Promise.resolve(); // let the first code reach its lookup
		const second = router.submit('hello');
		releaseFirst();
		await Promise.all([first, second]);

		expect(toasts).toEqual([['001-001 · a later scan wins', 'info']]);
		expect(opened).toEqual([{ open: 'search', query: 'hello' }]);
	});

	it('a code arriving just after the previous lookup finished, within the settle window, wins over it', async () => {
		const { router, opened, toasts, feedback } = makeRouter({ settleMs: 200 });

		const first = router.submit('a1001');
		// The lookup is instant here, as against a local Homebox: the next code comes after it.
		await new Promise((r) => setTimeout(r, 40));
		expect(opened).toEqual([]);
		const second = router.submit('a1002');
		await Promise.all([first, second]);

		expect(toasts).toEqual([['001-001 · a later scan wins', 'info']]);
		expect(opened).toEqual([{ open: 'item', itemId: 'item-001-002' }]);
		expect(feedback).toEqual([true]);
	});

	it('five scans 40 ms apart: four say a later scan wins and only the last opens', async () => {
		const { router, opened, toasts, groups } = makeRouter({ settleMs: 200 });

		const scans: Promise<void>[] = [];
		for (const raw of ['a1001', 'a1002', 'a1003', 'a1004', 'a1005']) {
			scans.push(router.submit(raw));
			await new Promise((r) => setTimeout(r, 40));
		}
		await Promise.all(scans);

		expect(opened).toEqual([{ open: 'item', itemId: 'item-001-005' }]);
		// One toast group, so the toast stack shows all four.
		expect(new Set(groups).size).toBe(1);
		expect(groups[0]).toBeTruthy();
		expect(toasts.map(([message]) => message)).toEqual([
			'001-001 · a later scan wins',
			'001-002 · a later scan wins',
			'001-003 · a later scan wins',
			'001-004 · a later scan wins',
		]);
	});

	it('the settle window ends as soon as a later code arrives', async () => {
		const { router, toasts } = makeRouter({ settleMs: 300 });

		const first = router.submit('a1001');
		await new Promise((r) => setTimeout(r, 20));
		const second = router.submit('a1002');
		await new Promise((r) => setTimeout(r, 20));

		expect(toasts).toEqual([['001-001 · a later scan wins', 'info']]);
		await Promise.all([first, second]);
	});

	it('handles spaced scans one after the other, each navigating', async () => {
		const { router, opened } = makeRouter();

		await router.submit('a1001');
		await router.submit('a1002');

		expect(opened).toEqual([
			{ open: 'item', itemId: 'item-001-001' },
			{ open: 'item', itemId: 'item-001-002' },
		]);
	});

	it('turns a failed lookup into an error toast and a failure, then carries on', async () => {
		const { router, opened, toasts, feedback } = makeRouter({
			lookup: async (code, raw) => {
				if (raw === 'a1001') throw new Error('Homebox is down');
				return fakeLookup(code, raw);
			},
		});

		await router.submit('a1001');
		await router.submit('a1002');

		expect(toasts).toEqual([['Scan error: Homebox is down', 'error']]);
		expect(feedback).toEqual([false, true]);
		expect(opened).toEqual([{ open: 'item', itemId: 'item-001-002' }]);
	});

	it('is busy while a code is handled', async () => {
		const { router } = makeRouter();

		const done = router.submit('a1001');
		expect(router.busy).toBe(true);
		await done;
		expect(router.busy).toBe(false);
	});
});

describe('ScanRouter with a task registered', () => {
	it('gives every handled code to the task, in order, and never applies the rule', async () => {
		const { router, opened, toasts } = makeRouter();
		const received: Array<[ScannedCode, string]> = [];
		router.registerTask(movingTask((code, raw) => void received.push([code, raw])));

		const raws = ['a1001', 'a1002', 'a1003', 'a1004', 'a1005'];
		await Promise.all(raws.map((raw) => router.submit(raw)));

		expect(received.map(([, raw]) => raw)).toEqual(raws);
		expect(received[0][0]).toEqual({ kind: 'asset', assetId: '001-001' });
		expect(opened).toEqual([]);
		expect(toasts).toEqual([]);
	});

	it('handles five fast scans all in order, each awaited before the next', async () => {
		const { router } = makeRouter();
		const log: string[] = [];
		router.registerTask(
			movingTask(async (_code, raw) => {
				log.push(`start ${raw}`);
				await new Promise((r) => setTimeout(r, 1));
				log.push(`end ${raw}`);
			})
		);

		const raws = ['a1001', 'a1002', 'a1003', 'a1004', 'a1005'];
		await Promise.all(raws.map((raw) => router.submit(raw)));

		expect(log).toEqual(raws.flatMap((raw) => [`start ${raw}`, `end ${raw}`]));
	});

	it('confirms a handled code, and signals failure when the task says it was a no-op', async () => {
		const { router, feedback } = makeRouter();
		router.registerTask(movingTask((_code, raw) => raw !== 'a1002'));

		await router.submit('a1001');
		await router.submit('a1002');
		await router.submit('a1003');

		expect(feedback).toEqual([true, false, true]);
	});

	it('warns about a code the task does not handle, keeps the task and signals failure', async () => {
		const { router, toasts, feedback, opened } = makeRouter();
		const onCode = vi.fn();
		router.registerTask(movingTask(onCode));

		await router.submit('4006381333931');

		expect(onCode).not.toHaveBeenCalled();
		expect(toasts).toEqual([
			["That's a product barcode (4006381333931): not used while moving", 'warning'],
		]);
		expect(feedback).toEqual([false]);
		expect(opened).toEqual([]);
		expect(router.activeTask?.label).toBe('Moving');
	});

	it("a handled code the task turns down gets the warning with Open, in the task's words", async () => {
		const { router, toasts, actions, feedback, opened } = makeRouter();
		router.registerTask(
			movingTask(() => ({ notForTask: 'Saw is an item: not used while moving' }))
		);

		await router.submit('a1281');

		expect(toasts).toEqual([['Saw is an item: not used while moving', 'warning']]);
		expect(feedback).toEqual([false]);
		await actions[0].run();
		expect(opened).toEqual([{ open: 'item', itemId: 'item-001-281' }]);
	});

	it('says that a decision came from Open on the warning, past the task (#213 G5)', async () => {
		const open = vi.fn(async () => {});
		const { router, actions } = makeRouter({ open });
		router.registerTask(movingTask(vi.fn()));
		await router.submit('hello shelf');
		await actions[0].run();
		expect(open).toHaveBeenCalledWith({ open: 'search', query: 'hello shelf' }, true);
	});

	it('a turned-down code without words gets the usual warning', async () => {
		const { router, toasts } = makeRouter();
		router.registerTask(movingTask(() => ({ notForTask: null })));

		await router.submit('a1281');

		expect(toasts).toEqual([["That's an asset tag (001-281): not used while moving", 'warning']]);
	});

	it("the warning's Open applies the rule to that code, past the task", async () => {
		const { router, actions, opened } = makeRouter();
		const onCode = vi.fn();
		router.registerTask(movingTask(onCode));

		await router.submit('hello shelf');
		expect(actions.map((a) => a.label)).toEqual(['Open']);
		await actions[0].run();

		expect(opened).toEqual([{ open: 'search', query: 'hello shelf' }]);
		expect(onCode).not.toHaveBeenCalled();
	});

	it('Open waits its turn behind codes already queued for the task', async () => {
		const order: string[] = [];
		const { router, actions } = makeRouter({
			open: async (decision) => void order.push(`open ${decision.open}`),
		});
		router.registerTask(movingTask((_code, raw) => void order.push(`task ${raw}`)));

		await router.submit('hello');
		const queued = router.submit('a1001');
		const opening = actions[0].run();
		await Promise.all([queued, opening]);

		expect(order).toEqual(['task a1001', 'open search']);
	});

	it('applies the rule again once the task unregisters', async () => {
		const { router, opened } = makeRouter();
		const onCode = vi.fn();
		const unregister = router.registerTask(movingTask(onCode));

		await router.submit('a1001');
		unregister();
		await router.submit('a1002');

		expect(onCode).toHaveBeenCalledTimes(1);
		expect(opened).toEqual([{ open: 'item', itemId: 'item-001-002' }]);
	});

	it('gives the code to the last registered task only', async () => {
		const { router } = makeRouter();
		const outer = vi.fn();
		const inner = vi.fn();
		router.registerTask({ label: 'Adding', handles: ['asset'], onCode: outer });
		const unregisterInner = router.registerTask({
			label: 'Adding',
			handles: ['asset'],
			onCode: inner,
		});

		await router.submit('a1001');
		unregisterInner();
		await router.submit('a1002');

		expect(inner.mock.calls.map(([, raw]) => raw)).toEqual(['a1001']);
		expect(outer.mock.calls.map(([, raw]) => raw)).toEqual(['a1002']);
	});

	it('turns a task that throws into an error toast and carries on', async () => {
		const { router, toasts, feedback } = makeRouter();
		const received: string[] = [];
		router.registerTask(
			movingTask((_code, raw) => {
				if (raw === 'a1001') throw new Error('boom');
				received.push(raw);
			})
		);

		await Promise.all([router.submit('a1001'), router.submit('a1002')]);

		expect(toasts).toEqual([['Scan error: boom', 'error']]);
		expect(feedback).toEqual([false, true]);
		expect(received).toEqual(['a1002']);
	});

	it('names the task holding the scans, the last registered one, and none once all left', () => {
		const { router } = makeRouter();
		expect(router.activeTask).toBeUndefined();

		const done = vi.fn();
		const leaveMoving = router.registerTask(movingTask(vi.fn(), { done }));
		const leaveAdding = router.registerTask({
			label: 'Adding',
			handles: ['asset'],
			onCode: vi.fn(),
		});
		expect(router.activeTask?.label).toBe('Adding');

		leaveAdding();
		expect(router.activeTask?.label).toBe('Moving');
		expect(router.activeTask?.done).toBe(done);

		leaveMoving();
		expect(router.activeTask).toBeUndefined();
	});

	it('unregistering twice leaves the other tasks alone', () => {
		const { router } = makeRouter();
		router.registerTask(movingTask(vi.fn()));
		const leave = router.registerTask({ label: 'Adding', handles: ['asset'], onCode: vi.fn() });

		leave();
		leave();

		expect(router.activeTask?.label).toBe('Moving');
	});

	it('the same task registered twice: each unregister removes only its own registration', () => {
		const { router } = makeRouter();
		const field = { label: 'Adding', handles: ['asset'] as const, onCode: vi.fn() };
		const leaveFirst = router.registerTask(field);
		router.registerTask(movingTask(vi.fn()));
		const leaveAgain = router.registerTask(field);

		leaveFirst();
		expect(router.activeTask).toBe(field);
		leaveAgain();
		expect(router.activeTask?.label).toBe('Moving');
	});
});

describe('ScanRouter with the camera showing results', () => {
	/** A task behind the camera's card; `texts` is every text the card had, in order. */
	function withCard(onCode: ScanTask['onCode'], extra: Partial<ScanTask> = {}) {
		cameraResult.close();
		cameraResult.open();
		const texts: string[] = [];
		const note = () => {
			const text = cameraResult.current?.text;
			if (text && text !== texts.at(-1)) texts.push(text);
		};
		const made = makeRouter({
			card: cameraResult,
			feedback: note,
		});
		made.router.registerTask(
			movingTask(async (code, raw) => {
				note();
				return onCode(code, raw);
			}, extra)
		);
		return { ...made, texts };
	}

	it('a task that says nothing: the code and what it was used for', async () => {
		const { router, texts } = withCard(() => true);
		await router.submit('a1281');
		expect(texts).toEqual([
			'Looking up 001-281…',
			"That's an asset tag (001-281): used while moving",
		]);
		expect(cameraResult.current?.tone).toBe('ok');
	});

	it('a task that says nothing and does not use it', async () => {
		const { router } = withCard(() => false);
		await router.submit('a1281');
		expect(cameraResult.current).toMatchObject({
			tone: 'fail',
			text: "That's an asset tag (001-281): not used while moving",
		});
	});

	it("the task's own words stay", async () => {
		const { router, texts } = withCard(() => {
			cameraResult.show({ tone: 'ok', text: 'Tag 001-281 set' });
		});
		await router.submit('a1281');
		expect(texts).toEqual(['Looking up 001-281…', 'Tag 001-281 set']);
	});

	it('a code that is not for the task: the warning and its Open on the card, no toast', async () => {
		const { router, toasts, opened } = withCard(() => true);
		await router.submit('hello shelf');
		expect(cameraResult.current).toMatchObject({
			tone: 'fail',
			text: '"hello shelf" is not a code this app knows: not used while moving',
			action: { label: 'Open' },
		});
		expect(toasts).toEqual([]);
		await cameraResult.current?.action?.run();
		expect(opened).toEqual([{ open: 'search', query: 'hello shelf' }]);
	});

	it('a task that throws says so on the card', async () => {
		const { router, toasts } = withCard(() => {
			throw new Error('Homebox is away');
		});
		await router.submit('a1281');
		expect(cameraResult.current).toMatchObject({
			tone: 'fail',
			text: 'Scan error: Homebox is away',
		});
		expect(toasts).toEqual([]);
	});
});

describe('a task that signals later', () => {
	it('gets no signal from the router, which goes on with the next code', async () => {
		const { router, feedback } = makeRouter();
		const seen: string[] = [];
		router.registerTask(
			movingTask((code) => {
				seen.push(code.kind);
				return 'deferred';
			})
		);

		await router.submit('a1281');
		await router.submit('a1282');

		expect(seen).toEqual(['asset', 'asset']);
		expect(feedback).toEqual([]);
	});
});

describe('a task that takes codes while an earlier one is open', () => {
	it('gets the next code at once', async () => {
		const { router } = makeRouter();
		const got: string[] = [];
		router.registerTask(
			movingTask(
				(_code, raw) => {
					got.push(raw);
					return new Promise<never>(() => {});
				},
				{ overlaps: true }
			)
		);
		await router.submit('a1001');
		await router.submit('a1002');
		expect(got).toEqual(['a1001', 'a1002']);
	});
});
