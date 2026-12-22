import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BottomBar from './BottomBar.svelte';

const children = createRawSnippet(() => ({ render: () => '<button>Save</button>' }));
const published = () => document.documentElement.style.getPropertyValue('--bottom-bar-height');

let height = 0;
let resized: Array<() => void> = [];

/** The bar grew or shrank: what the browser's ResizeObserver reports. */
function resizeTo(next: number): void {
	height = next;
	resized.forEach((notify) => notify());
}

beforeEach(() => {
	height = 104;
	resized = [];
	vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height);
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(private notify: () => void) {}
			observe() {
				resized.push(this.notify);
			}
			disconnect() {
				resized = resized.filter((n) => n !== this.notify);
			}
		}
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('BottomBar', () => {
	it('publishes its real height while it is on screen', () => {
		const { unmount } = render(BottomBar, { children });
		expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
		expect(published()).toBe('104px');

		resizeTo(148);
		expect(published()).toBe('148px');

		unmount();
		expect(published()).toBe('');
	});

	it('keeps the height of the bar that took over when the one before it goes', () => {
		const first = render(BottomBar, { children });
		height = 130;
		const second = render(BottomBar, { children });

		first.unmount();
		expect(published()).toBe('130px');

		second.unmount();
		expect(published()).toBe('');
	});
});
