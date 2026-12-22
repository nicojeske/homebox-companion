import { render, screen, waitFor } from '@testing-library/svelte';
import { createRawSnippet, tick } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ wide: false }));
vi.mock('$lib/stores/device.svelte', () => ({
	device: {
		get isWide() {
			return mocks.wide;
		},
	},
}));

import Sheet from './Sheet.svelte';

const children = createRawSnippet(() => ({ render: () => '<input aria-label="Field" />' }));
const mount = (props: Record<string, unknown> = {}) =>
	render(Sheet, { open: true, title: 'Pick', children, ...props });
const body = () => screen.getByRole('textbox').parentElement!;

/** A visual viewport whose height the test sets, as an on-screen keyboard does. */
function stubViewport() {
	const vv = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
	vi.stubGlobal('visualViewport', vv);
	vi.stubGlobal('innerHeight', 844);
	return vv;
}

describe('Sheet', () => {
	afterEach(() => {
		mocks.wide = false;
		vi.unstubAllGlobals();
	});

	it('focuses its first field and sizes to its content by default', async () => {
		mount();

		await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox')));
		expect(body().className).toContain('max-h-[80vh]');
	});

	it('can take the focus itself, leaving the fields alone', async () => {
		mount({ focusSheet: true });

		await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('dialog')));
	});

	it('can keep a fixed height on the phone, not on the desk', () => {
		const phone = mount({ fixedHeight: true });
		expect(body().className.split(' ')).toContain('h-[80vh]');
		phone.unmount();

		mocks.wide = true;
		mount({ fixedHeight: true });
		expect(body().className.split(' ')).not.toContain('h-[80vh]');
	});

	it('keeps a fixed-height sheet above the on-screen keyboard', async () => {
		const vv = stubViewport();
		mount({ fixedHeight: true });
		const overlay = screen.getByRole('dialog').parentElement!;

		vv.height = 500;
		vv.offsetTop = 44;
		vv.dispatchEvent(new Event('resize'));
		await tick();
		expect(overlay.style.top).toBe('44px');
		expect(overlay.style.bottom).toBe('300px');

		vv.height = 844;
		vv.offsetTop = 0;
		vv.dispatchEvent(new Event('resize'));
		await tick();
		expect(overlay.style.bottom).toBe('0px');
	});
});
