/**
 * What a scanned code means to a task that takes a location (spec #40, Move): a location tag
 * names its location; an entity label (`/item/{uuid}`) is looked up and must be a location.
 * Anything else the task cannot use is a warning in the app's words.
 */

import type { EntityHolder } from '$lib/api/entities';
import type { ScannedCode } from '$lib/utils/scanCode';
import { missingEntityMessage, resolveEntityCode } from './entityCode';

export type LocationFromCode = { locationId: string } | { warning: string };

export async function locationFromCode(
	code: ScannedCode,
	get: (id: string) => Promise<EntityHolder>
): Promise<LocationFromCode> {
	if (code.kind === 'location') return { locationId: code.locationId };
	if (code.kind !== 'entity') return { warning: "That's not a location tag" };
	const found = await resolveEntityCode(code.entityId, get);
	if (found.kind === 'location') return { locationId: found.locationId };
	if (found.kind === 'item') return { warning: `${found.name} is an item, not a location` };
	return { warning: missingEntityMessage(code.entityId) };
}
