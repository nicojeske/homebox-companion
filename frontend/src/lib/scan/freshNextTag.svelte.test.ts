/** The Asset tag field of Add item and of a shelf card reads the Next tag number fresh. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/printer', () => ({ CONFIRM_REQUIRED_STATUS: 428, printer: { get: vi.fn() } }));
vi.mock('$lib/api/entities', () => ({
	entities: { holdersOf: vi.fn(async () => ({ holders: [] })), get: vi.fn() },
}));

import { printer } from '$lib/api/printer';
import { printerSettings } from '$lib/workflows/printerSettings.svelte';
import { QuickAddForm } from '$lib/workflows/quickAddForm.svelte';
import { QuickAddAssetTag } from '$lib/workflows/quickAddAssetTag.svelte';
import { readNextTag } from './lookup';

const server = (next: number) =>
	({ next_tag_number: next, is_set: true, reserve_from: next }) as never;

let form: QuickAddForm;
let tag: QuickAddAssetTag;

beforeEach(async () => {
	vi.mocked(printer.get).mockResolvedValue(server(107));
	await printerSettings.load();
	form = new QuickAddForm();
	tag = new QuickAddAssetTag(form, {
		holdersOf: async () => ({ holders: [] }) as never,
		nextTag: readNextTag,
		notify: () => {},
	});
});

describe('a spare tag printed on another device', () => {
	it('is accepted without a reload', async () => {
		vi.mocked(printer.get).mockResolvedValue(server(120));

		await tag.typed('000-107');

		expect(form.field('assetTag').value).toBe('000-107');
		expect(tag.notice).toBeNull();
		expect(printerSettings.nextTag).toBe('000-120');
	});

	it('is still refused at or above the real number', async () => {
		await tag.typed('000-107');

		expect(tag.notice).toEqual({ kind: 'refused', message: 'No tag 000-107 has been printed' });
	});

	it('is not refused when the read fails', async () => {
		vi.mocked(printer.get).mockRejectedValue(new Error('offline'));

		await tag.typed('000-107');

		expect(form.field('assetTag').value).toBe('000-107');
	});
});
