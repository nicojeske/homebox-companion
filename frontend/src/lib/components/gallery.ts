/**
 * Photo gallery logic (the item page's photo strip and its viewer): the order photos show in, and
 * which photo the viewer shows after a step.
 */

/**
 * The photos in strip order: the primary photo first, then the rest in upload order (the order
 * Homebox returns them in).
 */
export function stripOrder<T extends { primary: boolean }>(photos: readonly T[]): T[] {
	return [...photos.filter((p) => p.primary), ...photos.filter((p) => !p.primary)];
}

/**
 * The photo `delta` steps from `current` in `ids`, wrapping at either end. When `current` is no
 * longer there (deleted), the first photo; `null` when there are no photos.
 */
export function stepPhoto(ids: readonly string[], current: string, delta: number): string | null {
	if (ids.length === 0) return null;
	const i = ids.indexOf(current);
	if (i === -1) return ids[0];
	return ids[(((i + delta) % ids.length) + ids.length) % ids.length];
}
