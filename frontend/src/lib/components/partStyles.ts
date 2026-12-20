/**
 * Class strings shared by the night drawer parts (DESIGN.md, Components). Kept as full literals so
 * Tailwind's content scan sees every class.
 */

/** "Focus: a 2px brass outline, offset 2px, on every button and link." */
export const FOCUS_RING =
	'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink';

/**
 * Grows the hit area of a control drawn smaller than 44px (line and text buttons, chips) to a
 * 44px-tall touch target without changing how it looks. The element needs `relative`.
 */
export const TOUCH_HIT_AREA =
	"after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-['']";

/** A lucide icon component, as the parts' `icon` props take it (`icon={Truck}`). */
export type PartIcon = typeof import('lucide-svelte').Package;
