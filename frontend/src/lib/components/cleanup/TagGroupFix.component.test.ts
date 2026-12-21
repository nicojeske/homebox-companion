import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import type { ProblemGroup } from '$lib/api/cleanup';

vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));

import TagGroupFix from './TagGroupFix.svelte';

const tag = (tagId: string, name: string, itemCount: number) => ({ tagId, name, itemCount });
const set: ProblemGroup = {
	kind: 'messy_tag',
	id: 'a',
	members: [],
	reasons: ['name'],
	places: [],
	tags: [tag('a', 'Cabels', 2), tag('b', 'Cables', 1)],
};
const unused: ProblemGroup = {
	...set,
	id: 'u',
	reasons: ['unused'],
	tags: [tag('u', 'Orphan', 0)],
};

function open(group: ProblemGroup) {
	const onmerge = vi.fn();
	render(TagGroupFix, {
		group,
		dismissLabel: 'Leave it',
		ondismiss: vi.fn(),
		onrename: vi.fn(),
		ondelete: vi.fn(),
		onmerge,
	});
	return onmerge;
}

describe('TagGroupFix merge buttons', () => {
	it('Merge these 2 opens the merge with every Tag of the set ticked', async () => {
		const onmerge = open(set);

		await fireEvent.click(screen.getByRole('button', { name: 'Merge these 2' }));

		expect(onmerge).toHaveBeenCalledWith(['a', 'b']);
	});

	it('Merge with another tag starts from the first Tag', async () => {
		const onmerge = open(set);

		await fireEvent.click(screen.getByRole('button', { name: 'Merge with another tag…' }));

		expect(onmerge).toHaveBeenCalledWith(['a']);
	});

	it('an Unused tag has only Merge with another tag', async () => {
		const onmerge = open(unused);

		expect(screen.queryByRole('button', { name: /Merge these/ })).toBeNull();
		await fireEvent.click(screen.getByRole('button', { name: 'Merge with another tag…' }));
		expect(onmerge).toHaveBeenCalledWith(['u']);
	});
});
