import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import DestinationDivider from './DestinationDivider.svelte';

describe('DestinationDivider', () => {
	it('shows a Lend to Destination with its line instead of the switch hint', () => {
		render(DestinationDivider, {
			path: 'Lend to Jonas',
			detail: 'since today · due back 1 Dec · items keep their place',
			onclick: () => {},
		});
		expect(screen.getByText('Lend to Jonas')).toBeTruthy();
		expect(screen.getByText('since today · due back 1 Dec · items keep their place')).toBeTruthy();
		expect(screen.queryByText(/tap to switch/)).toBeNull();
	});

	it.each([
		['location', 'Scanned items go to'],
		['lend', 'Scanned items are lent out'],
		['gone', 'Scanned items are marked Gone'],
	] as const)('says what a scan does for %s', (kind, sentence) => {
		render(DestinationDivider, { path: 'Somewhere', kind, onclick: () => {} });
		expect(screen.getByText(sentence)).toBeTruthy();
	});
});
