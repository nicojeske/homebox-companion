/** Per property who holds it, in the order they came: the last one counts. */
const publishers = new Map<string, { publish: () => void }[]>();

/**
 * Keep an element's real height (plus `below`, the space under it) in a custom property on the
 * root element, for what has to stay clear of it (`app.css`). Of several at once the newest
 * counts, and the one before it again when that one goes. Returns the function that ends it.
 */
export function publishHeight(el: HTMLElement, property: `--${string}`, below = 0): () => void {
	const root = document.documentElement.style;
	const holders = publishers.get(property) ?? [];
	publishers.set(property, holders);
	const holder = {
		publish: () => {
			if (holders.at(-1) === holder) root.setProperty(property, `${el.offsetHeight + below}px`);
		},
	};
	holders.push(holder);
	holder.publish();
	const observer =
		typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => holder.publish());
	observer?.observe(el, { box: 'border-box' });
	return () => {
		observer?.disconnect();
		holders.splice(holders.indexOf(holder), 1);
		if (holders.length > 0) holders.at(-1)?.publish();
		else root.removeProperty(property);
	};
}
