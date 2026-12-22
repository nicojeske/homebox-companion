/** The element a property is about: of two that overlap in a page change, the later one. */
const publishers = new Map<string, HTMLElement>();

/**
 * Keep a measure of an element (px) in a custom property on the root element, for what has to
 * stay clear of it (`app.css`). `moves`: it changes with the scrolling and the page around it too.
 * Returns the function that ends it.
 */
function publish(
	el: HTMLElement,
	property: `--${string}`,
	measure: () => number,
	moves = false
): () => void {
	const root = document.documentElement.style;
	const update = () => {
		if (publishers.get(property) === el) root.setProperty(property, `${measure()}px`);
	};
	publishers.set(property, el);
	update();
	const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
	observer?.observe(el, { box: 'border-box' });
	if (moves) {
		observer?.observe(document.body);
		window.addEventListener('scroll', update, { passive: true, capture: true });
		window.addEventListener('resize', update);
	}
	return () => {
		observer?.disconnect();
		window.removeEventListener('scroll', update, { capture: true });
		window.removeEventListener('resize', update);
		if (publishers.get(property) !== el) return;
		publishers.delete(property);
		root.removeProperty(property);
	};
}

/** The element's real height. */
export function publishHeight(el: HTMLElement, property: `--${string}`): () => void {
	return publish(el, property, () => el.offsetHeight);
}

/** The strip at the foot of the window where toasts show: an element above it is not in their way. */
const TOAST_ROOM = 160;

/**
 * How far above the window's foot a toast has to start to be clear of an element that is stuck
 * there only while the page scrolls: 0 while the element is above the toasts' strip.
 */
export function publishClearance(el: HTMLElement, property: `--${string}`): () => void {
	return publish(
		el,
		property,
		() => {
			const { top, bottom } = el.getBoundingClientRect();
			return bottom < innerHeight - TOAST_ROOM ? 0 : Math.max(0, Math.round(innerHeight - top));
		},
		true
	);
}
