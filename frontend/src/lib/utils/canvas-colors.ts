/**
 * Canvas drawing color constants synchronized with the Night theme tokens.
 *
 * Canvas 2D context doesn't support CSS classes, and the photo editors stay dark in both
 * themes (`data-theme="night"`), so these are the Night values from theme/tokens.js.
 */

/**
 * Night token values for canvas operations.
 * @see theme/tokens.js for the source of truth
 */
export const CANVAS_COLORS = {
	/** oak (Night) - editor ground behind the photo */
	background: '#15120e',

	/** brass-fill (Night) - strokes and highlights */
	primary: '#d9b46c',

	/** brass-fill with 80% opacity for overlays */
	primaryOverlay: 'rgba(217, 180, 108, 0.8)',

	/** Black overlay for dimming areas */
	dimOverlay: 'rgba(0, 0, 0, 0.6)',
} as const;

export type CanvasColorKey = keyof typeof CANVAS_COLORS;
