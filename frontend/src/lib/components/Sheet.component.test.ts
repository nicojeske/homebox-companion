import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { createRawSnippet, tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

	it('stays open while something is being written', async () => {
		const onclose = vi.fn();
		const { rerender } = mount({ busy: true, onclose });
		const closeAll = async () => {
			await fireEvent.keyDown(window, { key: 'Escape' });
			for (const button of screen.queryAllByRole('button', { name: 'Close' }))
				await fireEvent.click(button);
		};
		await closeAll();
		expect(onclose).not.toHaveBeenCalled();
		expect(screen.getByRole('dialog')).toBeInTheDocument();

		await rerender({ busy: false });
		await fireEvent.keyDown(window, { key: 'Escape' });
		expect(onclose).toHaveBeenCalledOnce();
	});

	describe('its height, which the toasts stay above', () => {
		const published = () => document.documentElement.style.getPropertyValue('--sheet-height');
		let height = 400;
		beforeEach(() => {
			height = 400;
			vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height);
		});
		afterEach(() => vi.restoreAllMocks());

		it('is published on the phone while it is open, the upper one of two first', () => {
			const lower = mount();
			expect(published()).toBe('400px');
			height = 250;
			const upper = mount();
			expect(published()).toBe('250px');
			height = 400;
			upper.unmount();
			expect(published()).toBe('400px');
			lower.unmount();
			expect(published()).toBe('');
		});

		it('counts the on-screen keyboard under it', async () => {
			const vv = stubViewport();
			mount({ fixedHeight: true });
			vv.height = 544;
			vv.dispatchEvent(new Event('resize'));
			await tick();
			expect(published()).toBe('700px');
		});

		it('is not published in the wide layout, where it is a centred dialog', () => {
			mocks.wide = true;
			mount();
			expect(published()).toBe('');
		});
	});
});
