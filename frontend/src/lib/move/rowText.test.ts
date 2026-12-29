import { describe, expect, it } from 'vitest';
import type { LogRow } from '$lib/workflows/moveTask.svelte';
import { rowLine } from './rowText';

const row = (fields: Partial<LogRow>): LogRow => ({
	key: 'k',
	itemId: 'i',
	name: 'Drill',
	photoId: null,
	destination: 'Shelf A',
	kind: 'location',
	origin: null,
	inside: 0,
	repeat: null,
	status: 'done',
	label: 'moved',
	highlight: false,
	reason: '',
	retired: false,
	final: false,
	undone: false,
	changedAgain: false,
	canUndo: true,
	canRetry: false,
	...fields,
});
const text = (fields: Partial<LogRow>) => {
	const { before, what, after } = rowLine(row(fields));
	return before + what + after;
};

describe('a Move row in words', () => {
	it.each<[Partial<LogRow>, string]>([
		[{ origin: 'Shed' }, 'Shed → Shelf A · moved'],
		[{}, 'to Shelf A · moved'],
		[{ kind: 'gone', destination: 'Gone', label: 'thrown away' }, 'to Gone · thrown away'],
		[{ status: 'noop', label: 'already here' }, 'Already in Shelf A'],
		[{ status: 'noop', kind: 'gone', label: 'already gone' }, 'Already gone'],
		[{ repeat: { label: 'already here', times: 1 } }, 'to Shelf A · moved · scanned twice'],
		[
			{ status: 'noop', label: 'already here', repeat: { label: 'already here', times: 2 } },
			'Already in Shelf A · scanned 3 times',
		],
		[{ status: 'failed', reason: 'No connection' }, 'to Shelf A · No connection'],
		[{ status: 'failed', retired: true }, 'to Shelf A · not moved, filed again since'],
		[{ status: 'failed', kind: null, destination: '', reason: 'No connection' }, 'No connection'],
		[{ origin: 'Shed', inside: 2 }, 'Shed → Shelf A · moved with 2 things inside'],
	])('%o reads "%s"', (fields, words) => {
		expect(text(fields)).toBe(words);
	});
});
