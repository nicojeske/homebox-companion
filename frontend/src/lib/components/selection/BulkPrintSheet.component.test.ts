import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ after: [] as Array<() => void> }));
vi.mock('$app/navigation', () => ({ afterNavigate: (fn: () => void) => nav.after.push(fn) }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));

import { BulkPrintTagsService } from '$lib/workflows/bulkPrintTags.svelte';
import type { TagPair } from '$lib/workflows/tagPrint.svelte';
import BulkPrintSheet from './BulkPrintSheet.svelte';

function service(reason: string | null = null) {
	let next = 1281;
	let last: TagPair[] | null = null;
	return new BulkPrintTagsService({
		tagPrint: {
			print: async (pairs, o) => {
				const known = [...(await pairs)];
				last = known;
				known.forEach((_, row) => o?.onRowPrinted?.(row));
				return { pairs: known, printerName: 'P' };
			},
			rememberLastPrint: (p) => (last = [...p]),
			get lastPrint() {
				return last;
			},
		},
		settings: {
			reserve: async (n) => Array.from({ length: n }, () => next++),
			printDisabledReason: reason,
			loaded: true,
			loadFailed: false,
			load: async () => {},
		},
		writeAssetId: async () => {},
		afterWrites: () => {},
	});
}

const items = [1, 2, 3].map((n) => ({
	id: `i${n}`,
	name: `Item ${n}`,
	photoId: null,
	assetId: null,
}));

describe('BulkPrintSheet', () => {
	it('shows the Sticking list with the spare until Done', async () => {
		const s = service();
		render(BulkPrintSheet, { service: s });
		await s.start(items);

		expect(await screen.findByText('Sticking list')).toBeTruthy();
		for (const text of ['Item 1', '001-281', 'Item 3', '001-283', 'spare', '001-284']) {
			expect(screen.getByText(text)).toBeTruthy();
		}
		await fireEvent.click(screen.getByRole('button', { name: 'Done' }));
		expect(s.open).toBe(false);
	});

	it('closes the Sticking list when the app navigates elsewhere', async () => {
		const s = service();
		render(BulkPrintSheet, { service: s });
		await s.start(items);
		expect(await screen.findByText('Sticking list')).toBeTruthy();
		nav.after.forEach((fn) => fn());
		expect(s.open).toBe(false);
	});

	it('links to Settings → Printer when the Next tag number is not set', async () => {
		const s = service('Set the Next tag number in Settings → Printer');
		render(BulkPrintSheet, { service: s });
		await s.start(items);

		expect(await screen.findByText('Set the Next tag number in Settings → Printer')).toBeTruthy();
		expect(
			screen.getByRole('link', { name: 'Open Settings → Printer' }).getAttribute('href')
		).toContain('#settings-printer');
	});
});
