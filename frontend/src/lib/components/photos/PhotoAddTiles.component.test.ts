import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({ isTouch: false }));
vi.mock('$lib/stores/device.svelte', () => ({ device }));

import PhotoAddTiles from './PhotoAddTiles.svelte';

const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

function inputs(container: HTMLElement): HTMLInputElement[] {
	return Array.from(container.querySelectorAll<HTMLInputElement>('input[type=file]'));
}

/** The input a button opens: the one that receives the synthetic click. */
async function openedBy(container: HTMLElement, name: string): Promise<HTMLInputElement> {
	const clicked: HTMLInputElement[] = [];
	for (const input of inputs(container)) input.click = () => void clicked.push(input);
	await fireEvent.click(screen.getByRole('button', { name }));
	expect(clicked).toHaveLength(1);
	return clicked[0];
}

beforeEach(() => {
	device.isTouch = false;
});

describe('on touch', () => {
	beforeEach(() => {
		device.isTouch = true;
	});

	it('Camera takes one shot with the rear camera', async () => {
		const { container } = render(PhotoAddTiles, { onfiles: vi.fn() });
		const input = await openedBy(container, 'Camera');
		expect(input.getAttribute('capture')).toBe('environment');
		expect(input.multiple).toBe(false);
		expect(input.accept).toBe('image/*,.heic,.heif');
	});

	it('Gallery picks several photos and does not force the camera', async () => {
		const { container } = render(PhotoAddTiles, { onfiles: vi.fn() });
		const input = await openedBy(container, 'Gallery');
		expect(input.getAttribute('capture')).toBeNull();
		expect(input.multiple).toBe(true);
		expect(input.accept).toBe('image/*,.heic,.heif');
	});

	it('hands over the files and resets the input so the same file can be picked again', async () => {
		const onfiles = vi.fn();
		const { container } = render(PhotoAddTiles, { onfiles });
		const files = [jpeg('a.jpg'), jpeg('b.jpg')];
		for (const input of inputs(container)) {
			let value = 'C:\\fakepath\\a.jpg';
			Object.defineProperty(input, 'value', { get: () => value, set: (v) => (value = v) });
			await fireEvent.change(input, { target: { files } });
			expect(input.value).toBe('');
		}
		expect(onfiles).toHaveBeenCalledTimes(2);
		expect(onfiles).toHaveBeenCalledWith(files);
	});

	it('says nothing when the picker is cancelled', async () => {
		const onfiles = vi.fn();
		const { container } = render(PhotoAddTiles, { onfiles });
		await fireEvent.change(inputs(container)[0], { target: { files: [] } });
		expect(onfiles).not.toHaveBeenCalled();
	});
});

describe('with a mouse', () => {
	it('offers one choose-files button and no camera', async () => {
		const { container } = render(PhotoAddTiles, { onfiles: vi.fn() });
		expect(screen.getAllByRole('button')).toHaveLength(1);
		expect(inputs(container)).toHaveLength(1);
		const input = await openedBy(container, 'Add a photo');
		expect(input.getAttribute('capture')).toBeNull();
		expect(input.multiple).toBe(true);
		expect(input.accept).toBe('image/*,.heic,.heif');
	});
});

it.each([true, false])('disables its buttons (touch: %s)', (touch) => {
	device.isTouch = touch;
	render(PhotoAddTiles, { onfiles: vi.fn(), disabled: true });
	for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
});
