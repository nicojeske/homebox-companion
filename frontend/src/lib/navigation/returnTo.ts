/**
 * Return-to logic for login: an unauthenticated visit goes to `/login?returnTo=<path>`,
 * and a successful login goes back to that path (Home by default). Also where the item page
 * goes after a delete (`afterDelete`).
 *
 * Only same-origin in-app paths are accepted, so the query parameter can't be used
 * as an open redirect.
 */

const HOME = '/';
const LOGIN_PATH = '/login';
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** Return `raw` if it is a safe in-app path, otherwise Home. */
export function safeReturnTo(raw: string | null | undefined): string {
	if (!raw || !raw.startsWith('/')) return HOME;
	// "//host" and "/\host" are protocol-relative / browser-normalised off-site URLs.
	if (raw.startsWith('//') || raw.startsWith('/\\')) return HOME;
	// Control characters (incl. CR/LF) have no place in a path.
	if (CONTROL_CHARS.test(raw)) return HOME;
	try {
		if (CONTROL_CHARS.test(decodeURIComponent(raw))) return HOME;
	} catch {
		return HOME;
	}
	const pathname = raw.split(/[?#]/, 1)[0];
	if (pathname === LOGIN_PATH || pathname === `${LOGIN_PATH}/`) return HOME;
	return raw;
}

/** Query string (with leading `?`) for the login URL, or '' when the target is Home. */
export function loginQuery(target: string): string {
	const safe = safeReturnTo(target);
	return safe === HOME ? '' : `?returnTo=${encodeURIComponent(safe)}`;
}

/** Read the post-login destination from a URL search string. */
export function returnToFromSearch(search: string): string {
	return safeReturnTo(new URLSearchParams(search).get('returnTo'));
}

/**
 * Where to go after the item at `/items/<itemId>` was deleted: back to the app path the user came
 * from (`from`), or Home when there was none or it leads back to the deleted item (its own page,
 * or the asset ID / scan redirect that opened it).
 */
export function afterDelete(from: string | null, itemId: string): string {
	const target = safeReturnTo(from);
	const pathname = target.split(/[?#]/, 1)[0];
	const leadsBack =
		pathname === `/items/${itemId}` || pathname.startsWith('/tag/') || pathname === '/scan';
	return leadsBack ? HOME : target;
}
