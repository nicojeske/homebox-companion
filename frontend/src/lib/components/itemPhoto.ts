/**
 * The real-photo rule (DESIGN.md, Components > Item photos): what a photo slot shows.
 * Rendering lives in ItemPhoto.svelte.
 */

/** Square photo sizes in px: a Room card's strip, a drawer entry's crop, and the photo beside a full card's name. */
export const PHOTO_SIZE = { strip: 32, entry: 42, card: 96 } as const;
export type PhotoSize = keyof typeof PHOTO_SIZE;

export type PhotoTile = { kind: 'photo'; src: string } | { kind: 'stand-in' };

/**
 * A real photo when there is a usable source, else the stand-in tile. A photo that failed to load
 * (`failed`) falls back to the stand-in too, so a slot is never an empty or broken image.
 */
export function photoTile(
	src: string | null | undefined,
	{ failed = false }: { failed?: boolean } = {}
): PhotoTile {
	if (failed || !src?.trim()) return { kind: 'stand-in' };
	return { kind: 'photo', src };
}
