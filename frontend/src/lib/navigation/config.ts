import { resolve } from '$app/paths';
import { showToast } from '$lib/stores/ui.svelte';
import { STATUS_TO_ROUTE } from '$lib/utils/routeGuard';
import type { ScanStatus } from '$lib/types';
import type { DeviceKind } from '$lib/stores/device.svelte';
import type { PartIcon } from '$lib/components/partStyles';
import { House, Layers, MessageSquare, ScanLine, Search, Settings, Truck } from 'lucide-svelte';

/**
 * Old flat nav item, still used by the wide layout's `HeaderNav` until the desktop sidebar (#53)
 * replaces it. New shell code uses `NAV_DESTINATIONS` / `phoneNav()` below.
 */
export interface NavItem {
	id: string;
	label: string;
	href: string;
	icon: 'scan' | 'settings' | 'chat' | 'move' | 'browse';
	/** Routes that should highlight this nav item as active */
	activeRoutes: string[];
	/** Whether this item is disabled */
	disabled?: boolean;
	/** Tooltip shown on hover when disabled */
	disabledTooltip?: string;
	/** Full message shown in toast when disabled item is clicked */
	disabledMessage?: string;
}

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

/**
 * Build the navigation items array.
 * @param scanHref - The current href for the scan tab (depends on workflow state)
 * @param isDemoModeExplicit - Whether demo mode is explicitly enabled (disables chat)
 * @param deviceKind - `device.kind`; Scan and Move only exist on touch devices
 */
export function getNavItems(
	scanHref: string,
	isDemoModeExplicit: boolean,
	deviceKind: DeviceKind
): NavItem[] {
	const items: NavItem[] = [
		{
			id: 'chat',
			label: 'Chat',
			href: '/chat',
			icon: 'chat',
			activeRoutes: ['/chat'],
			disabled: isDemoModeExplicit,
			disabledTooltip: 'Chat is disabled in demo mode',
			disabledMessage:
				'Chat is disabled in demo mode. Self-host your own instance to use this feature.',
		},
		{
			id: 'scan',
			label: 'Scan',
			href: scanHref,
			icon: 'scan',
			activeRoutes: ['/location', '/capture', '/review', '/summary', '/success'],
		},
		{
			id: 'browse',
			label: 'Browse',
			href: '/browse',
			icon: 'browse',
			// '/items' (the detail/edit page reached from a browse result) and '/scan'
			// (scan-to-open, reached from browse's scan button) stay under the Browse
			// tab too, so neither highlights none of the bottom-nav icons.
			activeRoutes: ['/browse', '/items', '/scan'],
		},
		{
			id: 'settings',
			label: 'Settings',
			href: '/settings',
			icon: 'settings',
			activeRoutes: ['/settings'],
		},
		{
			id: 'move',
			label: 'Move',
			href: '/relocate',
			icon: 'move',
			activeRoutes: ['/relocate'],
		},
	];
	return deviceKind === 'touch' ? items : items.filter((i) => i.id !== 'scan' && i.id !== 'move');
}

// ---------------------------------------------------------------------------
// Shell navigation (spec #37): one list of destinations, placed by the phone
// tab bar and More sheet (#52) and by the desktop sidebar (#53).
// ---------------------------------------------------------------------------

/** Every place the shell links to. Later specs add theirs here (see the order notes below). */
export type NavId = 'home' | 'search' | 'scan' | 'move' | 'scanShelf' | 'chat' | 'settings';

/** Groups of the desktop sidebar (#53), top to bottom. */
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
	icon: PartIcon;
	/** Path prefixes that belong to this destination; `'/'` matches only Home itself. */
	activeRoutes: readonly string[];
	/** Only on touch devices (scanning, the move task, onboarding). */
	touchOnly?: boolean;
	/** Disabled in explicit demo mode, with the reasons shown. */
	demoDisabled?: { tooltip: string; message: string };
	/** Where the desktop sidebar (#53) lists it. */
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
}

/** A destination resolved for the current context. */
export interface NavEntry {
	id: NavId;
	label: string;
	tabLabel: string;
	title: string;
	href: string;
	icon: PartIcon;
	activeRoutes: readonly string[];
	disabled: boolean;
	disabledTooltip?: string;
	disabledMessage?: string;
	sidebarGroup: SidebarGroup;
}

export const NAV_DESTINATIONS: Readonly<Record<NavId, NavDestination>> = {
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
		// Today's Browse until the Search spec replaces it.
		href: '/browse',
		icon: Search,
		activeRoutes: ['/browse', '/items'],
		sidebarGroup: 'find',
	},
	scan: {
		id: 'scan',
		label: 'Scan',
		href: '/scan',
		icon: ScanLine,
		activeRoutes: ['/scan'],
		touchOnly: true,
		sidebarGroup: 'do',
	},
	move: {
		id: 'move',
		label: 'Move things',
		tabLabel: 'Move',
		href: '/relocate',
		icon: Truck,
		activeRoutes: ['/relocate'],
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
 * - Quick-add sets the disc's `mouse` to its Add destination.
 * - Cleanup replaces the empty fourth column with `{ kind: 'tab', id: 'cleanup' }`.
 */
export const PHONE_TAB_SLOTS: readonly TabSlotConfig[] = [
	{ kind: 'tab', id: 'home' },
	{ kind: 'tab', id: 'search' },
	{ kind: 'disc', touch: 'scan', mouse: null },
	{ kind: 'empty' },
	{ kind: 'more' },
];

/**
 * The More sheet, top to bottom. The full order (navigation decision, #17) is:
 * Move things, Scan a shelf, Lent out, Gone, Locations, Print tags, Chat, Settings.
 * A later spec inserts its id at that position; touch-only entries drop out on mouse.
 */
export const MORE_SHEET: readonly NavId[] = ['move', 'scanShelf', 'chat', 'settings'];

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
	const disabled = ctx.demo && d.demoDisabled !== undefined;
	return {
		id: d.id,
		label: d.label,
		tabLabel: d.tabLabel ?? d.label,
		title: d.title ?? d.label,
		href: typeof d.href === 'function' ? d.href(ctx) : d.href,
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
 * Check if a nav item should be highlighted as active based on current path.
 */
export function isNavItemActive(item: NavItem, currentPath: string): boolean {
	return item.activeRoutes.some((route) => currentPath.startsWith(route));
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
export function handleDisabledNavClick(item: Pick<NavItem, 'disabledMessage'>): void {
	if (item.disabledMessage) {
		showToast(item.disabledMessage, 'warning');
	}
}
