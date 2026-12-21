import { resolve } from '$app/paths';
import { showToast } from '$lib/stores/ui.svelte';
import { STATUS_TO_ROUTE } from '$lib/utils/routeGuard';
import type { ScanStatus } from '$lib/types';
import type { DeviceKind } from '$lib/stores/device.svelte';
import type { PartIcon } from '$lib/components/partStyles';
import {
	ArchiveX,
	MapPin,
	HandHelping,
	ListChecks,
	House,
	Layers,
	MessageSquare,
	Plus,
	Printer,
	ScanLine,
	Search,
	Settings,
	Truck,
} from 'lucide-svelte';

// Type-safe route type for dynamic paths
type AppRoute = Parameters<typeof resolve>[0];

/**
 * Get the current scan workflow href based on workflow status.
 * This must be called reactively from a component that has access to the workflow state.
 *
 * Delegates to `STATUS_TO_ROUTE` (`lib/utils/routeGuard.ts`) - the same map the route
 * guards use - so the nav tab's target and what the guards actually allow can't drift apart.
 */
export function getScanHref(workflowStatus: ScanStatus): string {
	return STATUS_TO_ROUTE[workflowStatus];
}

// ---------------------------------------------------------------------------
// Shell navigation (spec #37): one list of destinations, placed by the phone
// tab bar and More sheet (#52) and by the desktop sidebar (#53).
// ---------------------------------------------------------------------------

/** Every place the shell links to. Later specs add theirs here (see the order notes below). */
export type NavId =
	| 'add'
	| 'home'
	| 'search'
	| 'scan'
	| 'move'
	| 'scanShelf'
	| 'lent'
	| 'gone'
	| 'cleanup'
	| 'locations'
	| 'printTags'
	| 'chat'
	| 'settings';

/** What a destination opens in place instead of navigating. */
export type NavAction = 'camera';

/** Groups of the desktop sidebar, top to bottom. */
export type SidebarGroup = 'top' | 'do' | 'check' | 'find' | 'ask' | 'foot';

export interface NavDestination {
	id: NavId;
	/** Name in the More sheet, the sidebar and (by default) the header title. */
	label: string;
	/** Shorter name under a tab icon, when it differs from `label`. */
	tabLabel?: string;
	/** Header title for screens of this destination, when it differs from `label`. */
	title?: string;
	/** Link target, or one computed from the context (the onboarding step). */
	href: string | ((ctx: NavContext) => string);
	/**
	 * Opens something in place instead of following `href`: `camera` is the full-screen camera
	 * scan (`cameraScan.open()`); the shell draws a button, not a link.
	 */
	action?: NavAction;
	icon: PartIcon;
	/** Path prefixes that belong to this destination; `'/'` matches only Home itself. */
	activeRoutes: readonly string[];
	/** Only on touch devices (scanning, the move task, onboarding). */
	touchOnly?: boolean;
	/** Only where this browser can reach the printer (`NavContext.printing`). */
	needsPrinting?: boolean;
	/** Disabled in explicit demo mode, with the reasons shown. */
	demoDisabled?: { tooltip: string; message: string };
	/** Where the desktop sidebar lists it. */
	sidebarGroup: SidebarGroup;
}

/** What the shell knows when it builds the nav. */
export interface NavContext {
	/** `device.kind`. */
	deviceKind: DeviceKind;
	/** Explicit demo mode (`getIsDemoModeExplicit()`): disables Chat. */
	demo: boolean;
	/** Where Scan a shelf resumes the onboarding (`getScanHref(scanWorkflow.state.status)`). */
	scanShelfHref: string;
	/** This browser can reach the printer (`printerSettings.printingAvailable`). */
	printing: boolean;
}

/** A destination resolved for the current context. */
export interface NavEntry {
	id: NavId;
	label: string;
	tabLabel: string;
	title: string;
	href: string;
	/** When set, the entry is a button that opens this instead of a link to `href`. */
	action?: NavAction;
	icon: PartIcon;
	activeRoutes: readonly string[];
	disabled: boolean;
	disabledTooltip?: string;
	disabledMessage?: string;
	sidebarGroup: SidebarGroup;
}

/**
 * Lent out and Gone are views of Search (`/search?state=…`): `navPath` gives them their own path
 * for the active entry and the header title, so they and the Search tab never both light up.
 */
const NAV_PATH_LENT = '/search:lent';
const NAV_PATH_GONE = '/search:gone';

/** The path the shell matches nav entries and titles against: the URL's path, or a Search view's own. */
export function navPath(url: Pick<URL, 'pathname' | 'searchParams'>): string {
	if (url.pathname === '/search') {
		const state = url.searchParams.get('state');
		if (state === 'lent') return NAV_PATH_LENT;
		if (state === 'gone') return NAV_PATH_GONE;
	}
	return url.pathname;
}

export const NAV_DESTINATIONS: Readonly<Record<NavId, NavDestination>> = {
	add: {
		id: 'add',
		label: 'Add item',
		tabLabel: 'Add',
		href: '/add',
		icon: Plus,
		activeRoutes: ['/add'],
		sidebarGroup: 'top',
	},
	home: {
		id: 'home',
		label: 'Home',
		href: '/',
		icon: House,
		activeRoutes: ['/'],
		sidebarGroup: 'top',
	},
	search: {
		id: 'search',
		label: 'Search',
		href: '/search',
		icon: Search,
		activeRoutes: ['/search', '/items'],
		sidebarGroup: 'find',
	},
	scan: {
		id: 'scan',
		label: 'Scan',
		// Opens the full-screen camera in place; `/scan?code=` is only a redirect, not a page.
		href: '/scan',
		action: 'camera',
		icon: ScanLine,
		activeRoutes: [],
		touchOnly: true,
		sidebarGroup: 'do',
	},
	move: {
		id: 'move',
		label: 'Move things',
		tabLabel: 'Move',
		href: '/move',
		icon: Truck,
		activeRoutes: ['/move'],
		touchOnly: true,
		sidebarGroup: 'do',
	},
	scanShelf: {
		id: 'scanShelf',
		label: 'Scan a shelf',
		tabLabel: 'Shelf',
		href: (ctx) => ctx.scanShelfHref,
		icon: Layers,
		activeRoutes: ['/location', '/capture', '/review', '/summary', '/success'],
		touchOnly: true,
		sidebarGroup: 'do',
	},
	lent: {
		id: 'lent',
		label: 'Lent out',
		// A view of Search; the header and the active entry follow `navPath`.
		href: '/search?state=lent',
		icon: HandHelping,
		activeRoutes: [NAV_PATH_LENT],
		sidebarGroup: 'check',
	},
	gone: {
		id: 'gone',
		label: 'Gone',
		href: '/search?state=gone',
		icon: ArchiveX,
		activeRoutes: [NAV_PATH_GONE],
		sidebarGroup: 'check',
	},
	cleanup: {
		id: 'cleanup',
		label: 'Cleanup',
		href: '/cleanup',
		icon: ListChecks,
		activeRoutes: ['/cleanup'],
		sidebarGroup: 'check',
	},
	locations: {
		id: 'locations',
		label: 'Locations',
		href: '/locations',
		icon: MapPin,
		activeRoutes: ['/locations'],
		sidebarGroup: 'find',
	},
	printTags: {
		id: 'printTags',
		label: 'Print tags',
		tabLabel: 'Print',
		title: 'Print spare tags',
		href: '/print-tags',
		icon: Printer,
		activeRoutes: ['/print-tags'],
		needsPrinting: true,
		sidebarGroup: 'do',
	},
	chat: {
		id: 'chat',
		label: 'Chat',
		href: '/chat',
		icon: MessageSquare,
		activeRoutes: ['/chat'],
		demoDisabled: {
			tooltip: 'Chat is disabled in demo mode',
			message: 'Chat is disabled in demo mode. Self-host your own instance to use this feature.',
		},
		sidebarGroup: 'ask',
	},
	settings: {
		id: 'settings',
		label: 'Settings',
		href: '/settings',
		icon: Settings,
		activeRoutes: ['/settings'],
		sidebarGroup: 'foot',
	},
};

/** One column of the phone tab bar, as configured. */
export type TabSlotConfig =
	/** A plain tab: icon over label. */
	| { kind: 'tab'; id: NavId }
	/** The raised brass disc in the centre; per device kind, `null` leaves the slot empty. */
	| { kind: 'disc'; touch: NavId | null; mouse: NavId | null }
	/** Holds the column so the disc stays centred. */
	| { kind: 'empty' }
	/** Opens the More sheet. */
	| { kind: 'more' };

/**
 * The five columns of the phone tab bar, left to right (DESIGN.md, Bottom tabs).
 */
export const PHONE_TAB_SLOTS: readonly TabSlotConfig[] = [
	{ kind: 'tab', id: 'home' },
	{ kind: 'tab', id: 'search' },
	{ kind: 'disc', touch: 'scan', mouse: 'add' },
	{ kind: 'tab', id: 'cleanup' },
	{ kind: 'more' },
];

/**
 * The More sheet, top to bottom. The full order (navigation decision, #17) is:
 * Move things, Scan a shelf, Lent out, Gone, Locations, Print tags, Chat, Settings.
 * A later spec inserts its id at that position; touch-only entries drop out on mouse.
 */
export const MORE_SHEET: readonly NavId[] = [
	'move',
	'scanShelf',
	'lent',
	'gone',
	'locations',
	'printTags',
	'chat',
	'settings',
];

/** A column of the phone tab bar, resolved for the current context. */
export type TabSlot =
	| { kind: 'tab'; entry: NavEntry }
	| { kind: 'disc'; entry: NavEntry }
	| { kind: 'empty' }
	| { kind: 'more' };

/** Resolve a destination for the context; `null` when it doesn't exist on this device. */
export function resolveDestination(id: NavId, ctx: NavContext): NavEntry | null {
	const d = NAV_DESTINATIONS[id];
	if (d.touchOnly && ctx.deviceKind !== 'touch') return null;
	if (d.needsPrinting && !ctx.printing) return null;
	const disabled = ctx.demo && d.demoDisabled !== undefined;
	return {
		id: d.id,
		label: d.label,
		tabLabel: d.tabLabel ?? d.label,
		title: d.title ?? d.label,
		href: typeof d.href === 'function' ? d.href(ctx) : d.href,
		action: d.action,
		icon: d.icon,
		activeRoutes: d.activeRoutes,
		disabled,
		disabledTooltip: disabled ? d.demoDisabled?.tooltip : undefined,
		disabledMessage: disabled ? d.demoDisabled?.message : undefined,
		sidebarGroup: d.sidebarGroup,
	};
}

function resolveSlot(slot: TabSlotConfig, ctx: NavContext): TabSlot {
	if (slot.kind === 'tab') {
		const entry = resolveDestination(slot.id, ctx);
		return entry ? { kind: 'tab', entry } : { kind: 'empty' };
	}
	if (slot.kind === 'disc') {
		const id = ctx.deviceKind === 'touch' ? slot.touch : slot.mouse;
		const entry = id ? resolveDestination(id, ctx) : null;
		return entry ? { kind: 'disc', entry } : { kind: 'empty' };
	}
	return slot;
}

/** The phone shell's tab bar and More sheet for the current device, demo mode and scan state. */
export function phoneNav(ctx: NavContext): { tabs: TabSlot[]; more: NavEntry[] } {
	return {
		tabs: PHONE_TAB_SLOTS.map((slot) => resolveSlot(slot, ctx)),
		more: MORE_SHEET.map((id) => resolveDestination(id, ctx)).filter(
			(e): e is NavEntry => e !== null
		),
	};
}

/** One block of the desktop sidebar: a divider tab (`label`, none for Home and the foot) and its entries. */
export interface SidebarSection {
	group: SidebarGroup;
	label: string | null;
	entries: NavEntry[];
}

const SIDEBAR_GROUPS: readonly { group: SidebarGroup; label: string | null }[] = [
	{ group: 'top', label: null },
	{ group: 'do', label: 'Do' },
	{ group: 'check', label: 'Check' },
	{ group: 'find', label: 'Find' },
	{ group: 'ask', label: 'Ask' },
	{ group: 'foot', label: null },
];

/**
 * Order inside a sidebar group when it differs from declaration order: Scan sits last in Do,
 * as the group's button. Locations follows Search.
 */
const SIDEBAR_ORDER: readonly NavId[] = [
	'add',
	'home',
	'move',
	'scanShelf',
	'printTags',
	'scan',
	'lent',
	'gone',
	'cleanup',
	'search',
	'locations',
	'chat',
	'settings',
];

/**
 * The desktop sidebar for the current device and demo mode: destinations grouped by their
 * `sidebarGroup`, in group order. Entries missing on this device (touch-only ones on a mouse)
 * drop out, and a group left with no entries is left out entirely.
 */
export function sidebarNav(ctx: NavContext): SidebarSection[] {
	const ids = [
		...SIDEBAR_ORDER,
		...(Object.keys(NAV_DESTINATIONS) as NavId[]).filter((id) => !SIDEBAR_ORDER.includes(id)),
	];
	const entries = ids
		.map((id) => resolveDestination(id, ctx))
		.filter((e): e is NavEntry => e !== null);
	return SIDEBAR_GROUPS.map(({ group, label }) => ({
		group,
		label,
		entries: entries.filter((e) => e.sidebarGroup === group),
	})).filter((s) => s.entries.length > 0);
}

/** Whether `path` belongs to one of `routes`: `'/'` matches only itself, others by whole segments. */
export function matchesRoute(routes: readonly string[], path: string): boolean {
	return routes.some((r) =>
		r === '/' ? path === '/' : path === r || path.startsWith(r.endsWith('/') ? r : `${r}/`)
	);
}

/**
 * The tab bar column to draw as active on `path`, or `null`. A tab or the disc is active on its
 * own routes; More is active on the routes of any entry in the More sheet.
 */
export function activePhoneSlot(
	path: string,
	nav: { tabs: TabSlot[]; more: NavEntry[] }
): number | null {
	const own = nav.tabs.findIndex(
		(t) => (t.kind === 'tab' || t.kind === 'disc') && matchesRoute(t.entry.activeRoutes, path)
	);
	if (own !== -1) return own;
	const more = nav.tabs.findIndex((t) => t.kind === 'more');
	if (more !== -1 && nav.more.some((e) => matchesRoute(e.activeRoutes, path))) return more;
	return null;
}

/** Header titles for screens that aren't a destination of their own (checked first). */
const SCREEN_TITLES: readonly { routes: readonly string[]; title: string }[] = [
	{ routes: ['/items'], title: 'Item' },
];

/** Shown when no destination claims the screen. */
export const FALLBACK_TITLE = 'Homebox';

/**
 * The header title for `path`: the screen's own title, else its destination's. A page can show
 * something else (an item's name) with `setHeaderTitle` from `$lib/stores/shell.svelte`.
 */
export function headerTitle(path: string): string {
	const screen = SCREEN_TITLES.find((s) => matchesRoute(s.routes, path));
	if (screen) return screen.title;
	const dest = Object.values(NAV_DESTINATIONS).find((d) => matchesRoute(d.activeRoutes, path));
	return dest ? (dest.title ?? dest.label) : FALLBACK_TITLE;
}

/**
 * Resolve a nav item's href for use in links.
 */
export function resolveNavHref(href: string): string {
	// @ts-expect-error — SvelteKit's resolve() uses tuple spread types that can't accept a union; the AppRoute cast is semantically correct
	return resolve(href as AppRoute);
}

/**
 * Handle click on a disabled nav item - shows toast with the item's disabled message.
 */
export function handleDisabledNavClick(item: Pick<NavEntry, 'disabledMessage'>): void {
	if (item.disabledMessage) {
		showToast(item.disabledMessage, 'warning');
	}
}
