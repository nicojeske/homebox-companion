import { render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { scanFeedback } from '$lib/scan/feedback.svelte';
import FrameFlash from './FrameFlash.svelte';

const classes = () => [...screen.getByTestId('frame-flash').classList];

describe('FrameFlash', () => {
	it('shows nothing before any scan', () => {
		render(FrameFlash);
		expect(screen.queryByTestId('frame-flash')).toBeNull();
	});

	it('flashes green with a short buzz on success and red with a triple buzz on failure', () => {
		const vibrate = vi.fn();
		Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
		render(FrameFlash);

		scanFeedback.signal(true);
		flushSync();
		expect(classes()).toEqual(expect.arrayContaining(['animate-frame-flash', 'shadow-flash-ok']));
		expect(vibrate).toHaveBeenLastCalledWith(60);

		scanFeedback.signal(false);
		flushSync();
		expect(classes()).toEqual(
			expect.arrayContaining(['animate-frame-flash-fail', 'shadow-flash-fail'])
		);
		expect(vibrate).toHaveBeenLastCalledWith([60, 80, 60, 80, 60]);
	});
});
