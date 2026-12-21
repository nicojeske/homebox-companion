/** `/browse` is retired (spec #41): it lands on Search with its query and location. */
import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { browseRedirect } from '$lib/search/params';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
	const href = browseRedirect(url.searchParams);
	redirect(307, resolve('/search') + href.slice('/search'.length));
};
