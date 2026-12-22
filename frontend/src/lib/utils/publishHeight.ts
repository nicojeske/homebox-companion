/** Per property who holds it, in the order they came: the last one counts. */
const publishers = new Map<string, { publish: () => void }[]>();

/**
 * Keep a measure of an element (px) in a custom property on the root element, for what has to
 * stay clear of it (`app.css`). Of several at once the newest counts, and the one before it again
 * when that one goes. `moves`: it changes with the scrolling and the page around it too. Returns
 * the function that ends it.
 */
function publish(
	el: HTMLElement,
	property: `--${string}`,
	measure: () => number,
	moves = false
): () => void {
	const root = document.documentElement.style;
	const holders = publishers.get(property) ?? [];
	publishers.set(property, holders);
	const holder = {
		publish: () => {
			if (holders.at(-1) === holder) root.setProperty(property, `${measure()}px`);
		},
	};
	holders.push(holder);
	holder.publish();
	const observer =
		typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(holder.publish);
	observer?.observe(el, { box: 'border-box' });
	if (moves) {
		observer?.observe(document.body);
		window.addEventListener('scroll', holder.publish, { passive: true, capture: true });
		window.addEventListener('resize', holder.publish);
	}
	return () => {
		observer?.disconnect();
		window.removeEventListener('scroll', holder.publish, { capture: true });
		window.removeEventListener('resize', holder.publish);
		holders.splice(holders.indexOf(holder), 1);
		if (holders.length > 0) holders.at(-1)?.publish();
		else root.removeProperty(property);
	};
}

/** The element's real height, plus `below`, the space under it. */
export function publishHeight(el: HTMLElement, property: `--${string}`, below = 0): () => void {
	return publish(el, property, () => el.offsetHeight + below);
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
