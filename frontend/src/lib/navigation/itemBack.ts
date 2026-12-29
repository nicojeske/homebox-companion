/**
 * The item page's back link: where it says it goes, from the app path the user opened the item
 * from. A named origin is stepped back to in history, so its query and scroll return; anything
 * else (opened directly, another item, a redirect) links to Search. The Move task and the shelf
 * scan's steps are origins too (#213 G5), and the product barcode page both is one and uses this
 * for its own back link.
 */

export interface ItemBack {
	label: string;
	href: string;
	/** The previous history entry is the target: go back to it instead of following `href`. */
	back: boolean;
}

/** The location whose page `from` is; null for any other path. */
export function originLocationId(from: string | null): string | null {
	return from?.match(/^\/locations\/([^/?#]+)/)?.[1] ?? null;
}

function originName(pathname: string, locationName: string | undefined): string | null {
	if (pathname === '/add') return 'Add item';
	if (pathname === '/') return 'Home';
	if (originLocationId(pathname)) return locationName ?? 'location';
	if (pathname === '/cleanup' || pathname.startsWith('/cleanup/')) return 'Cleanup';
	if (pathname === '/shelf/location') return 'Location';
	if (pathname === '/shelf/capture') return 'Capture';
	if (pathname === '/shelf/review') return 'Review';
	if (pathname === '/shelf/done') return 'Done';
	if (pathname === '/move') return 'Move things';
	if (/^\/barcode\/[^/]+$/.test(pathname)) return 'product barcode';
	if (pathname === '/search') return 'Search';
	return null;
}

export function itemBackLink(
	from: string | null,
	{ searchHref, locationName }: { searchHref: string; locationName?: string }
): ItemBack {
	const name = from ? originName(from.split(/[?#]/, 1)[0], locationName) : null;
	return from && name
		? { label: `Back to ${name}`, href: from, back: true }
		: { label: 'Back to Search', href: searchHref, back: false };
}
