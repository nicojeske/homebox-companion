import { describe, expect, it, vi } from 'vitest';
import { parseScannedCode, type ScannedCode } from '$lib/utils/scanCode';
import type { EntityHolder } from '$lib/api/entities';
import { ScanRouter, type ScanRouterDeps } from './router.svelte';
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
	const feedback: boolean[] = [];
	const deps: ScanRouterDeps = {
		resolve: async (raw) => parseScannedCode(raw),
		lookup: fakeLookup,
		open: async (decision) => {
			opened.push(decision);
		},
		feedback: (ok) => feedback.push(ok),
		toast: (message, type) => toasts.push([message, type]),
		...overrides,
	};
	return { router: new ScanRouter(deps), opened, toasts, feedback };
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
	it('gives every code to the task, in order, and never applies the rule', async () => {
		const { router, opened, toasts } = makeRouter();
		const received: Array<[ScannedCode, string]> = [];
		router.registerTask({
			label: 'Moving',
			onCode: (code, raw) => void received.push([code, raw]),
		});

		const raws = ['a1001', 'a1002', 'hello', 'a1004', 'a1005'];
		await Promise.all(raws.map((raw) => router.submit(raw)));

		expect(received.map(([, raw]) => raw)).toEqual(raws);
		expect(received[0][0]).toEqual({ kind: 'asset', assetId: '001-001' });
		expect(opened).toEqual([]);
		expect(toasts).toEqual([]);
	});

	it('waits for the task to finish one code before handing it the next', async () => {
		const { router } = makeRouter();
		const log: string[] = [];
		router.registerTask({
			label: 'Moving',
			onCode: async (_code, raw) => {
				log.push(`start ${raw}`);
				await new Promise((r) => setTimeout(r, 1));
				log.push(`end ${raw}`);
			},
		});

		await Promise.all([router.submit('a1001'), router.submit('a1002')]);

		expect(log).toEqual(['start a1001', 'end a1001', 'start a1002', 'end a1002']);
	});

	it('applies the rule again once the task unregisters', async () => {
		const { router, opened } = makeRouter();
		const onCode = vi.fn();
		const unregister = router.registerTask({ label: 'Moving', onCode });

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
		router.registerTask({ label: 'Adding', onCode: outer });
		const unregisterInner = router.registerTask({ label: 'Adding', onCode: inner });

		await router.submit('a1001');
		unregisterInner();
		await router.submit('a1002');

		expect(inner.mock.calls.map(([, raw]) => raw)).toEqual(['a1001']);
		expect(outer.mock.calls.map(([, raw]) => raw)).toEqual(['a1002']);
	});

	it('turns a task that throws into an error toast and carries on', async () => {
		const { router, toasts } = makeRouter();
		const received: string[] = [];
		router.registerTask({
			label: 'Moving',
			onCode: (_code, raw) => {
				if (raw === 'a1001') throw new Error('boom');
				received.push(raw);
			},
		});

		await Promise.all([router.submit('a1001'), router.submit('a1002')]);

		expect(toasts).toEqual([['Scan error: boom', 'error']]);
		expect(received).toEqual(['a1002']);
	});
});
