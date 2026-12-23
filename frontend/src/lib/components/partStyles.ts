/**
 * Class strings shared by the night drawer parts (DESIGN.md, Components). Kept as full literals so
 * Tailwind's content scan sees every class.
 */

/** "Focus: a 2px brass outline, offset 2px, on every button and link." */
export const FOCUS_RING =
	'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink';

/**
 * Grows the hit area of a control drawn smaller than 44px (line and text buttons, chips, small
 * icon buttons) to at least 44 by 44px, centred, without changing how it looks. A control wider
 * than 44px keeps its own width. Not for an absolute or fixed element: it makes the control
 * `relative`. Controls closer together than 44px take `min-h-touch` instead, or the areas overlap.
 */
export const TOUCH_HIT_AREA =
	"relative after:absolute after:left-1/2 after:top-1/2 after:h-11 after:w-11 after:min-w-full after:-translate-x-1/2 after:-translate-y-1/2 after:content-['']";

/**
 * The dashed chip's look (DESIGN.md, AI chip; spec #40): an empty field's "+ Field", a suggested
 * "+ Tag", Suggest from photos, and the AI value pill around its own buttons. 36px drawn.
 */
export const DASHED_CHIP_LOOK =
	'inline-flex min-h-9 items-center gap-xs rounded-control border border-dashed border-ink-pencil text-label text-ink-faded';

/** A dashed chip that is itself a button: the look, a 44px hit area, focus ring, hover ink. */
export const DASHED_CHIP = `${DASHED_CHIP_LOOK} px-md font-semibold transition-colors enabled:hover:text-ink disabled:opacity-60 ${FOCUS_RING} ${TOUCH_HIT_AREA}`;

/**
 * The two buttons of a suggestion pill (`FillPill`, `ReplacePill`), side by side and both really
 * 44px, not `TOUCH_HIT_AREA`: grown areas would overlap and x would take taps meant for "use".
 * The whole suggestion is the use button; it is a `group`, so its "use" word can react.
 */
export const PILL_USE = `group flex min-h-touch min-w-0 items-center gap-xs rounded-control py-xs text-left ${FOCUS_RING}`;
export const PILL_DISMISS = `flex min-h-touch min-w-touch shrink-0 items-center justify-center self-stretch rounded-control text-ink-pencil hover:text-ink ${FOCUS_RING}`;
/** The brass "use" word inside a PILL_USE button. */
export const PILL_USE_WORD =
	'shrink-0 px-xs font-semibold text-brass-ink underline-offset-2 group-enabled:group-hover:underline group-disabled:opacity-60';

/** A lucide icon component, as the parts' `icon` props take it (`icon={Truck}`). */
export type PartIcon = typeof import('lucide-svelte').Package;

/**
 * One ruled field line (spec #183): the label sits above the value below 1024px and in a 120px
 * column from 1024px. Used by the Quick-add form and the item page Details.
 */
export const FIELD_LINE = 'grid grid-cols-1 lg:grid-cols-[120px_minmax(0,1fr)] lg:gap-x-0';
/**
 * A FIELD_LINE as a ruled row (Quick-add fields, the item page Details and Tags): at least 44px,
 * label and value top-aligned, a rule below. The caller adds its vertical padding and column span.
 */
export const FIELD_ROW = `${FIELD_LINE} min-h-touch content-start items-start border-b border-ruled-line`;
/** The label of a FIELD_LINE: tight above the value on the phone, aligned to the input from 1024px. */
export const FIELD_LABEL = 'pt-xs text-label text-ink-faded lg:pt-md';
