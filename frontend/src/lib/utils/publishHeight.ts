/** The element whose height a property holds: of two that overlap in a page change, the later one. */
const publishers = new Map<string, HTMLElement>();

/**
 * Keep an element's real height in a custom property on the root element, for what has to stay
 * clear of it (`app.css`). Returns the function that ends it.
 */
export function publishHeight(el: HTMLElement, property: `--${string}`): () => void {
	const root = document.documentElement.style;
	const publish = () => {
		if (publishers.get(property) === el) root.setProperty(property, `${el.offsetHeight}px`);
	};
	publishers.set(property, el);
	publish();
	const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
	observer?.observe(el, { box: 'border-box' });
	return () => {
		observer?.disconnect();
		if (publishers.get(property) !== el) return;
		publishers.delete(property);
		root.removeProperty(property);
	};
}
