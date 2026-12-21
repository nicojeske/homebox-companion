/**
 * `/browse` is retired (spec #41): it lands on Search with its query and location. A scan
 * stand-in that still sets Browse's location before navigating here (#104 moves them to Search)
 * has it carried over as Search's `loc`.
 */
import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { browseRedirect } from '$lib/search/params';
import { browseWorkflow } from '$lib/workflows/browse.svelte';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
	const href = browseRedirect(url.searchParams, browseWorkflow.locationFilter?.id ?? null);
	browseWorkflow.reset();
	redirect(307, resolve('/search') + href.slice('/search'.length));
};
