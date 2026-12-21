/**
 * An entity label (`/item/{uuid}`, Homebox 0.26: items and locations alike) inside a task
 * (spec #39): what it names, so a task that takes locations (or items) can use it.
 */

import { ApiError } from '$lib/api/client';
import type { EntityHolder } from '$lib/api/entities';

export type EntityCode =
	| { kind: 'location'; locationId: string; name: string }
	| { kind: 'item'; itemId: string; name: string }
	| { kind: 'missing' };

/** Look the entity up: a location, an item, or missing (404). Other failures throw. */
export async function resolveEntityCode(
	entityId: string,
	get: (id: string) => Promise<EntityHolder>
): Promise<EntityCode> {
	try {
		const entity = await get(entityId);
		return entity.isLocation
			? { kind: 'location', locationId: entity.id, name: entity.name }
			: { kind: 'item', itemId: entity.id, name: entity.name };
	} catch (err) {
		if (err instanceof ApiError && err.status === 404) return { kind: 'missing' };
		throw err;
	}
}

/** The warning for a missing entity, as the scan rule words it. */
export function missingEntityMessage(entityId: string): string {
	return `No item or location has the ID ${entityId}`;
}
