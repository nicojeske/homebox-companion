import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { longpress } from './longpress';

describe('longpress with swallowClick', () => {
	let node: HTMLButtonElement;
	let onLongPress: Mock<() => void>;
	let onclick: Mock<() => void>;

	beforeEach(() => {
		vi.useFakeTimers();
		node = document.createElement('button');
		document.body.append(node);
		onLongPress = vi.fn<() => void>();
		onclick = vi.fn<() => void>();
		node.addEventListener('click', onclick);
		longpress(node, { onLongPress, swallowClick: true });
	});
	afterEach(() => {
		vi.useRealTimers();
		node.remove();
	});

	const hold = () => {
		node.dispatchEvent(new MouseEvent('mousedown', { clientX: 1, clientY: 1 }));
		vi.advanceTimersByTime(500);
	};
	const click = () =>
		node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

	it('eats the click that ends a long press', () => {
		hold();
		node.dispatchEvent(new MouseEvent('mouseup'));
		click();
		expect(onLongPress).toHaveBeenCalledOnce();
		expect(onclick).not.toHaveBeenCalled();
	});

	it('lets the next tap through', () => {
		hold();
		click();
		click();
		expect(onclick).toHaveBeenCalledOnce();
	});

	it('does not eat a later, real tap when no click followed the press', () => {
		hold();
		vi.advanceTimersByTime(700);
		click();
		expect(onclick).toHaveBeenCalledOnce();
	});

	it('does nothing to a plain tap', () => {
		click();
		expect(onclick).toHaveBeenCalledOnce();
		expect(onLongPress).not.toHaveBeenCalled();
	});
});
