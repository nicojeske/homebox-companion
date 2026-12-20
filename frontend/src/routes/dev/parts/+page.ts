import { dev } from '$app/environment';
import { error } from '@sveltejs/kit';

/** The shared-parts showcase exists only in `npm run dev`; built apps answer 404. */
export function load() {
	if (!dev) error(404, 'Not found');
}
