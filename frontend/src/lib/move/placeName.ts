/**
 * A location as the Move task names it (#213 M9): its own name, with its parent's added when that
 * name alone doesn't say which one it is: another known location has it, or both ends of a move do.
 */

export interface Place {
	id: string;
	name: string;
	/** The names above it, top level first. */
	path: string[];
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** `known`: every location there is; `other`: the other end of the move. */
export function placeName(place: Place, known: Place[], other?: Place | null): string {
	const parent = place.path.at(-1);
	if (!parent) return place.name;
	const unclear =
		(!!other && other.id !== place.id && same(other.name, place.name)) ||
		known.some((k) => k.id !== place.id && same(k.name, place.name));
	return unclear ? `${parent} › ${place.name}` : place.name;
}
