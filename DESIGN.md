---
name: Homebox Companion
description: A card catalogue in a night drawer. Every thing in the household is an index card with a typed catalogue number.
colors:
  oak: "#15120e"
  oak-raised: "#1f1a14"
  card-stock: "#2b261e"
  card-edge: "#3d3529"
  ruled-line: "#37322a"
  ink: "#f2ead9"
  ink-faded: "#c8bca4"
  ink-pencil: "#978c77"
  red-rule: "#c0503f"
  brass: "#d9b46c"
  brass-deep: "#9c7c3f"
  due-blue: "#8fb8e8"
  late-red: "#ff6b57"
  withdrawn-grey: "#a8a090"
  ok-green: "#78d49e"
typography:
  count:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "46px"
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: "-0.03em"
    fontFeature: "\"tnum\""
  headline:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "23px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.01em"
  card-name:
    fontFamily: "Courier Prime, ui-monospace, monospace"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.15
  typed-entry:
    fontFamily: "Courier Prime, ui-monospace, monospace"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.25
  call-number:
    fontFamily: "Courier Prime, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 700
    lineHeight: 1.25
  call-number-lg:
    fontFamily: "Courier Prime, ui-monospace, monospace"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1.25
  stamp:
    fontFamily: "Courier Prime, ui-monospace, monospace"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.04em"
  guide-word:
    fontFamily: "Courier Prime, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.3
  body:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "\"tnum\""
  section-tab:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 800
    lineHeight: 1.2
  label:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.3
  caption:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.25
rounded:
  tag: "3px"
  card: "4px"
  control: "6px"
  section-tab: "7px 7px 0 0"
  divider-tab: "6px 6px 0 0"
  round: "50%"
spacing:
  hairline: "2px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  gutter: "14px"
  lg: "16px"
  section: "24px"
  isolate: "48px"
components:
  button-primary:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.oak}"
    rounded: "{rounded.control}"
    padding: "0 22px"
    height: "52px"
  button-primary-sm:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.oak}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "36px"
  button-line:
    textColor: "{colors.brass}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "38px"
  button-text:
    textColor: "{colors.brass}"
    height: "40px"
  button-danger:
    textColor: "{colors.late-red}"
    height: "44px"
  chip:
    backgroundColor: "{colors.oak-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  search-field:
    backgroundColor: "{colors.oak-raised}"
    textColor: "{colors.ink-faded}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "50px"
  index-card:
    backgroundColor: "{colors.card-stock}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "10px 14px 14px"
  index-card-full:
    backgroundColor: "{colors.card-stock}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "12px 16px 30px"
  section-tab:
    backgroundColor: "{colors.card-edge}"
    textColor: "{colors.ink}"
    typography: "{typography.section-tab}"
    rounded: "{rounded.section-tab}"
    padding: "6px 12px 0"
    height: "30px"
  shortcut-divider:
    backgroundColor: "{colors.card-stock}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "10px 12px"
    height: "64px"
  drawer:
    backgroundColor: "{colors.card-stock}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "2px 12px"
  slip:
    backgroundColor: "{colors.oak-raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "14px"
  note:
    backgroundColor: "{colors.card-stock}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "14px"
  taskbar:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.oak}"
    padding: "8px 16px"
  destination-divider:
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "14px 16px"
  tab-bar:
    backgroundColor: "{colors.oak-raised}"
    textColor: "{colors.ink-pencil}"
    typography: "{typography.caption}"
    padding: "6px 4px 10px"
  tab-bar-active:
    textColor: "{colors.brass}"
  scan-disc:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.oak}"
    rounded: "{rounded.round}"
    size: "62px"
---

# Design System: Homebox Companion

## Overview

**Creative North Star: "The Night Card Catalogue"**

The app is a library card catalogue kept in a dark oak cabinet and read by lamplight. Every item is an index card. Its asset tag is the call number, typed in the top corner. Its name and field values are typed onto the card, and a thin red rule sits under the head line. Places are tab dividers, lists are drawers of entries with guide words, and status is a rubber stamp. Everything around the cards (headers, paths, counts, labels, buttons) is set in a plain grotesque, so you can always tell your records from the app.

The ground is warm oak-black, not neutral grey or blue. Surfaces are flat colour with no gradients, glows or textures. The only depth is a soft drop under a lifted card and under the scan disc. The layout is phone-first and roomy, with large touch targets (44px minimum, 52px for primary buttons). No text is smaller than 12px, because the app gets read in basements and cupboards.

Colour is scarce, and every colour means something. Brass is the one action and task colour, and the only warm accent. Blue, red, green and grey are status colours, each with exactly one job. The system rejects the generic dark-indigo dashboard: no neon, no glow, no gradient, no grid of KPI tiles, and nothing that looks like a terminal.

**Key Characteristics:**
- Warm oak-black ground with flat dark card stock (no gradients, no texture).
- Typed records in Courier Prime; app chrome in Libre Franklin.
- Brass is the only action colour; each status colour has one meaning.
- Section headers are filled divider tabs, flush left, on a full-width ledge.
- Loan and withdrawn status is a rotated rubber stamp, always with words.
- Scans are confirmed physically: a card pulls up out of the drawer, or files behind a divider.

**Scope.** The phone layout was checked at 390px wide and the desk layout at 1440px, both in the dark theme and in the light **Day reading room** theme (see Day theme under Colors, and Desk layout under Layout). Both were decided in [What do the desktop layout and a light theme look like in the night-drawer look?](https://github.com/nicojeske/homebox-companion/issues/25); the reference build is `/prototype-desk` on branch `prototype/desk-light` (variant A, theme `day`). Selection chrome for bulk actions (phone and desk) is described under Components, from [Write the Move task & bulk actions spec](https://github.com/nicojeske/homebox-companion/issues/33) and the desk variant C bar on `prototype/desk-light`, but not prototyped. How real item photos sit on a card and in a drawer is set under Components (Item photos).

## Colors

A warm, near-monochrome cabinet of oak and card stock, written in cream ink. It has one metal accent (brass) and four status inks.

### Primary
- **Lamp Brass** (#d9b46c): the one action and task-mode colour. It is used for primary buttons (oak text on brass), the scan disc, the active bottom tab, the notification dot, outline and text buttons, focus outlines and the scanner finder corners. During a task it also colours the 3px inset frame around the screen, the taskbar and the destination divider. Anything brass can be tapped or shows you are inside a task.
- **Deep Brass** (#9c7c3f): a darker brass, set aside for pressed or quieter brass surfaces. The reference build does not use it on screen yet.

### Secondary (status inks)
- **Library-Slip Blue** (#8fb8e8): lent or due, and nothing else. It colours the due-date stamp and the border of a lent slip. It is deliberately cool so it never reads as brass.
- **Late Red** (#ff6b57): overdue, failure and delete. It colours the overdue stamp and mini stamp, overdue counts, the overdue slip border, the failed-scan frame flash and hint, the message when any action fails (a scan, a save, a request to Homebox or the AI), and the Delete item action.
- **Scan Green** (#78d49e): success, as a fill only (never text). It colours the success frame flash and the finder corners once a code is read, and fills the mark of any finished action, such as a completed analysis, the success check and a done status dot.
- **Withdrawn Grey** (#a8a090): withdrawn (sold, given away, thrown out). It colours the WITHDRAWN stamp, the strike-through on a withdrawn card's name and the Move task's divider while the Destination is Gone.

### Tertiary
- **Card Red Rule** (#c0503f): the decorative rule under an index card's head line, and nothing else. It is not a status colour and never carries meaning. At about 3.2:1 on card stock it is also too dark for text.

### Neutral
- **Oak** (#15120e): the screen ground, the text colour on brass and on the cream toast, and the fill of the rod notch.
- **Raised Oak** (#1f1a14): the bottom tab bar, search field, chips, slips and tag pills. It sits one step above the ground but still belongs to the drawer, not to a card.
- **Card Stock** (#2b261e): every index card, drawer list, shortcut divider and filed card.
- **Card Edge** (#3d3529): 1px card borders, the header and tab-bar hairlines, and the fill of section divider tabs and their 3px ledge.
- **Ruled Line** (#37322a): 1px lines between entries in a drawer and between field lines on a card.
- **Ink** (#f2ead9): primary text, typed names and call numbers.
- **Faded Ink** (#c8bca4): secondary text, such as sub-lines, paths, field labels and the breakdown under a count.
- **Pencil** (#978c77): tertiary text at 12px or larger, such as guide words, hints, card kind, auto-assigned call numbers and inactive tab labels. Also used for dashed outlines.

### Named Rules
**The One Brass Rule.** Brass means "act here" or "you are in a task". No other colour styles a button or a tappable call to action, and brass never marks status. No other warm accent sits near brass.

**The One Job Rule.** Each status ink has exactly one meaning: blue is lent or due, red is overdue, failure or delete, green is success (a fill, never text), and grey is withdrawn. Never use a status ink for decoration, emphasis or a different state.

**The Words Carry It Rule.** Status is always written, never shown by colour alone. The stamp says DUE 1 DEC 2026 or OVERDUE · 19 DAYS, and the slip says it in a sentence. Colour backs up the words.

### Day theme: "Day reading room"
The same cabinet by daylight: a blond-oak ground, cream card stock and typewriter-black ink. Every role above keeps its job and only its value changes. The theme follows the device's light or dark setting by default, and Settings offers System / Dark / Light, remembered per device.

| Role | Night (dark) | Day |
|---|---|---|
| Ground (Oak) | #15120e | #e8dcc4 |
| Raised | #1f1a14 | #f2e9d8 |
| Card Stock | #2b261e | #fbf6ea |
| Section tab and ledge | #3d3529 | #d6c6a3 |
| Card Edge (1px borders) | #3d3529 | #d2c3a3 |
| Ruled Line | #37322a | #e6dccb |
| Ink | #f2ead9 | #1d1913 |
| Faded Ink | #c8bca4 | #4d4334 |
| Pencil | #978c77 | #665a46 |
| Brass fill (buttons, disc, taskbar, task frame) | #d9b46c | #c99d48 |
| Brass as text or outline | #d9b46c | #6f4e0e |
| Text on brass | #15120e | #1d1913 |
| Brass wash (destination divider, selected row) | 16% brass in card stock | 22% brass in card stock |
| Library-Slip Blue | #8fb8e8 | #22599c |
| Late Red | #ff6b57 | #a82a17 |
| Withdrawn Grey | #a8a090 | #5f594d |
| Scan Green | #78d49e | #187040 |
| Card Red Rule | #c0503f | #c0503f |

- **Two brasses.** By day a single brass cannot be both a fill and readable text, so it splits into a fill (oak-black text on it, 7:1) and a deep brass for text, outlines and focus rings (at least 4.9:1). Both are still the one action colour.
- **Contrast.** Every ink passes 4.5:1 on ground, raised and stock. Scan Green and the Red Rule are not text colours.
- **Shadows** turn warm and light: card lift `0 1px 0 rgba(70,50,20,.10), 0 6px 14px rgba(70,50,20,.14)`, pop `0 10px 24px rgba(50,35,10,.25)`.
- **Photo stand-ins** flip to pale tiles with a dark glyph. Toasts and count badges stay inverted (ink fill, ground text).
- **The camera view stays dark** in both themes: it shows a picture, not a surface.

## Typography

**Record Font:** Courier Prime (with ui-monospace, monospace)
**Interface Font:** Libre Franklin (with system-ui, sans-serif)

**Character:** A typewriter face for what is typed onto a card, and a sturdy American grotesque for the cabinet around it. The split carries meaning rather than decoration: it shows at a glance which text is your data and which is the app.

Both families must be self-hosted in production, with the font files bundled into the app. The prototype loads them from Google Fonts only for convenience.

### Hierarchy
- **Count** (Libre Franklin 800, 46px, line-height 0.95, -0.03em, tabular figures): the big number on an attention card, with a smaller 20px "of 3" beside it in Faded Ink. It turns Late Red when the count is overdue.
- **Headline** (Libre Franklin 800, 23px, line-height 1.1): the screen title in the header.
- **Card Name** (Courier Prime 700, 22px, line-height 1.15; 18px on the pulled card): an item's name on its full card.
- **Typed Entry** (Courier Prime 700, 15px, line-height 1.25): item names in drawer lists and field values on a card. The destination path in a move task uses it at 22px.
- **Call Number** (Courier Prime 700, 13px; 17px in a card's head line): the asset tag, for example 001-044. Auto-assigned 999- numbers are set at weight 400 in Pencil.
- **Stamp** (Courier Prime 700, 15px, uppercase, 0.04em): rubber-stamp status. The mini stamp on a card's head line is 12px.
- **Guide Word** (Courier Prime 400, 12px, Pencil): the first and last entry of a drawer, shown at the right end of a section ledge. The "next 001-312" note on the Print divider uses the same face at 12.5px.
- **Body** (Libre Franklin 400, 15px, line-height 1.45, tabular figures): running text, plus sentences on slips (at 16px) and notes.
- **Section Tab** (Libre Franklin 800, 14px): section divider tabs. Card titles use it at weight 700. Button labels use the same face (16px on primary buttons).
- **Label** (Libre Franklin 400, 13px, Faded Ink): field labels, sub-lines under entries and breadcrumb paths (13.5px).
- **Caption** (Libre Franklin 600, 12px): bottom tab labels, divider tab labels, card kind, hints and badges.

### Named Rules
**The Typed Record Rule.** Anything typed onto the card is Courier Prime: call numbers and asset tags, item names, field values, guide words and stamps. Everything the app itself says is Libre Franklin: titles, paths, counts, labels, buttons and hints. Never set a path, count or label in Courier Prime.

**The 12px Floor Rule.** No text anywhere is smaller than 12px, including badges, tab labels, stamps and guide words.

## Layout

A single-column phone layout, checked at 390px wide. Each screen has a fixed header (16px padding, with a Card Edge hairline below), one scrolling main column with a 14px gutter, and a fixed bottom tab bar of five equal columns. The centre slot of the tab bar holds the 62px brass scan disc, raised 30px above the bar.

Section divider tabs set the vertical rhythm: 24px above each tab and 8px between its ledge and the content. Gaps between blocks are small and consistent: 8px between shortcut dividers and between chips, 10px between paired attention cards, and 12px between an entry's photo and its text. On Home, the attention cards sit two across and the shortcut dividers sit in one row of three. On the phone Home goes Search, the Resume cards (shelf scan and draft, when there is something to resume), Shortcuts, Recently added, Needs attention, Recent places. Destructive actions sit alone at the bottom of a page, 48px below the last block and behind a hairline.

A task mode changes the frame, not the layout. The whole screen gets a 3px brass inset frame, and a brass taskbar under the header says what scans do now and offers Done.

### Desk layout: "Cabinet panes"
On a mouse device with a wide window, the night drawer widens into fixed panes rather than changing its parts. Each pane scrolls on its own.

- **Sidebar** (252px, Raised): a brand line, the full-width brass **Add item**, Home, then the Do / Check / Find / Ask groups, each headed by a small filled divider tab (24px, 12px Caption 800) on a 3px ledge. Entries are 40px rows with a 18px icon, label and right-aligned count. Lent out also shows "1 late" in Late Red, and Print tags shows the number the next print takes, typed ("none left" with a warning mark once 999-000 is reached). The active entry gets the brass wash, with no side bar. At the foot sit a printer status line (a green dot, "M110 · next 001-312", the number typed; "Set up printer" until this browser has one; the needs-a-look treatment, never Late Red, while the Next tag number is unset, running low or used up, then reading "M110 · none left") and Settings.
- **Top bar** across the content: the Headline title and a search field (44px tall, up to 560px wide) with the "/" key hint.
- **Home:** two columns. Left: Needs attention (the two attention cards), Resume draft, Shortcuts (one row of three dividers), Recent places. Right: Recently added as a drawer with guide words.
- **List and detail** (Search, Lent out, Gone): a list pane (380–460px) with filter chips over a drawer list, where the open entry gets the brass wash. The detail pane holds the item's full index card (up to 620px wide), its action chips, slip and Needs a look, with a × to close and a link to the item page.
- **Item page:** two columns. Left (380–520px): the full card, action chips, slip, Needs a look. Right: Details as a two-column ruled form on card stock (a 120px label column, typed values, 46px lines). Name and Notes span both columns, and so does a field's AI suggestion line, so its value has room beside the AI chip, use and ×. A click turns a line into an input with Save and Cancel. Empty fields are dashed "+ Field" buttons. Below come Tag and tags (Reprint), Photos with a drop, paste or choose zone, and Delete item isolated at the foot.
- **Cleanup:** three panes. Kinds (240px, in two drawers, Walk a room and At the desk, with counts or a check) | the kind's list (340–400px, grouped by room with Select all and 1 by 1) | the fix (compare: two cards side by side, each with Keep this one).

Gutters are 24–28px at the pane edges. Section tabs, cards, drawers and every component keep their phone sizes, so nothing is scaled up. Scanning, the move task and onboarding follow the device kind, not the width.

## Elevation & Depth

Flat stock with one soft lift. Surfaces are flat colour with 1px Card Edge borders, and depth comes from tone: oak, then raised oak, then card stock. Index cards that stand as objects (attention cards, the full item card and the pulled card) carry one soft drop shadow that lifts them off the drawer floor. Drawer lists, dividers, slips and notes have no shadow. In a move task, filed cards overlap by 2px with a 1px oak line on top, like cards pressed together in a drawer.

### Shadow Vocabulary
- **Card lift** (`box-shadow: 0 6px 14px rgba(0, 0, 0, 0.4)`): index cards that stand as objects.
- **Disc lift** (`box-shadow: 0 0 0 5px #1f1a14, 0 8px 16px rgba(0, 0, 0, 0.55)`): the scan disc. The ring in the tab bar's colour makes the disc read as set into the bar.
- **Toast lift** (`box-shadow: 0 10px 24px rgba(0, 0, 0, 0.55)`): the cream toast above the bottom bar or tab bar.
- **Task frame** (`box-shadow: inset 0 0 0 3px #d9b46c`): the screen frame while a task mode runs.

### Named Rules
**The Flat Stock Rule.** Card stock is a flat colour. Nothing gets a gradient, texture, glow, bevel or highlight lip.

## Shapes

The shapes come from paper and wood. Cards have small, tight corners (4px) and controls slightly softer ones (6px). Tags, photo tiles and tag pills use 3px. Tabs have rounded tops and square bottoms (7px for section tabs, 6px for divider tabs) and sit on the thing they label.

A full index card has a rod notch: an 18 by 9px half-round cut into the bottom edge at the centre, filled with oak and outlined in Card Edge. Only full cards have it, meaning the item card and the pulled card. Circles are kept for the scan disc and the notification and connection dots.

A dashed 1 to 1.5px Pencil outline means "not filled in yet" or "worth a look". It is used on the add-photo tiles (Camera, Gallery, Add a photo), the add-field buttons, the camera row, the AI fill chip and the needs-a-look note.

## Components

### Buttons
Brass and blunt.
- **Shape:** gently squared corners (6px).
- **Primary:** brass fill, oak text, Libre Franklin 800 at 16px, 52px tall with 22px side padding. The small header variant (Add) is 36px tall with 14px text.
- **Line:** 1.5px brass outline with brass text, 38px tall (34px for the small size). Used for a secondary action next to a sentence, such as Compare or Undo.
- **Text:** brass text with no outline, at least 40px tall. Used for quiet actions such as Not a duplicate, Reprint and Undo last.
- **Danger:** Late Red text with no fill, 44px tall, alone at the foot of the page.
- **Loading:** a spinner in place of the button's icon, never beside it; the button is disabled.
- **Focus:** a 2px brass outline, offset 2px, on every button and link.

### Chips
- **Style:** raised oak fill, 1px Card Edge border, 6px corners, 36px tall, Libre Franklin 700 at 14px. Used for the item page's action row (Move, Lend…, Gone…).
- **AI chip:** a dashed Pencil border and Faded Ink text at weight 500, with the lucide Images icon ("Suggest from photos"). Never a sparkles glyph, and never a scan-bracket glyph.
- **Suggestion pill:** a value the AI (or a barcode lookup) offers for a field. The source chip, the value and the brass "use" are one button, at least 44px tall, so a tap anywhere on the suggestion takes it. A long value wraps; it is never cut off. The × beside it is its own 44px square; the two never overlap.

### Index card
The core object.
- **Corner style:** 4px corners, a 1px Card Edge border, Card Stock fill and the card lift shadow.
- **Head line:** the card's title or call number, with its kind or a mini stamp on the right, above a 1.5px Card Red Rule. The rule spans only the card's content, inset by the card padding. It never runs edge to edge.
- **Attention card:** a title, then the Count, then a 13px Faded Ink breakdown. Two sit side by side on Home.
- **Full card:** the call number (17px) and kind in the head line, then the typed card name with its breadcrumb path and photo. Below are ruled field lines, then a photo strip ending in dashed add tiles (Camera and Gallery on a touch device, one Add a photo on a mouse), and the rod notch at the bottom centre. A withdrawn card strikes its name through in Withdrawn Grey.

### Field line
- One ruled line of a form or of the item page Details (Quick-add, the shelf card, Details, Tags): at least 44px, a 1px Ruled Line below. Below 1024px the 14px Faded Ink label sits on its own line above the value, both at the full width, and chips, the AI chip, suggestion lines and buttons sit left-aligned under the value. From 1024px the label takes a 120px column beside the value, aligned with the input's first line.
- A long name (a Tag, a "+ Tag" offer) is cut with an ellipsis inside its chip, never widening the line.

### Rubber stamp
- Courier Prime 700 at 15px, uppercase, with a 3px double border in the status ink, 4px corners and a -8deg rotation. It is always anchored to the bottom right of the full card (14px from the right, 30px from the bottom) and always has words: DUE 1 DEC 2026 (blue), OVERDUE · 19 DAYS (red), WITHDRAWN · SOLD (grey).
- **Mini stamp:** sits on an attention card's head line, with a 2px single border, 12px text and a 6deg rotation.

### Section divider tab
- A filled Card Edge tab (30px tall, 7px top corners, 12px side padding, Libre Franklin 800 at 14px) standing on a 3px Card Edge ledge that runs the full width. It is always flush left and stays in place, never staggered. A count can follow the label in 12px Faded Ink ("Needs a look 1"). A drawer's guide words sit at the right end of the ledge in 12px Courier Prime, in Pencil.

### Shortcut dividers
- One row of three tab dividers. Each has a card-stock body (at least 64px tall from 1024px and 44px on the phone, its labels on one line, 4px corners except the top left) and a small tab at the top left with an icon and a 12px Caption label (Move, Shelf, Print). The body names the action in Libre Franklin 700 at 14px ("Move things"). Typed detail goes underneath in 12.5px Courier Prime ("next 001-312").

### Drawer list
- A card-stock container (4px corners, 2px by 12px padding) of entries divided by 1px Ruled Lines. Each entry has, in order:
  - a 42px photo;
  - the name, typed in Courier Prime 700 at 15px, wrapping to at most two lines, with a quantity pill when there is more than one;
  - a one-line Label sub-line (the path) that truncates;
  - the call number on the right.
- On the item page, the details drawer uses the same shell for key and value rows (a 110px label column and 46px rows).
- An item with things inside lists them on its page under an "Inside" section tab with their count: photo, name and quantity pill, each row opening that item. Gone ones are left out.

### Item photos
The real-photo rule. A photo is the owner's own picture of the thing, so it is shown as taken.
- **Drawer entry:** a 42px square crop (object-cover, so the photo fills the square and the overflow is cut), 3px corners.
- **Full card:** one square photo of about 96px beside the typed name, top right of the card body. Tapping it opens the gallery. Any further photos go in the photo strip below the field lines.
- **No photo:** a stand-in tile of the same size and corners with a lucide glyph at about half its size: the section-tab fill (`bg-tab-ledge`) with a Faded Ink glyph, so it is dark in Night and pale in Day. A photo that fails to load falls back to the same tile.
- **Never tinted or filtered.** No overlay, opacity, blend mode, filter, grayscale or sepia on a real photo, in either theme. The camera view and photo editors stay dark around the photo, not on it.
- **Big photo (phone, Add item and the shelf card):** the viewed photo at full width, about 4:3, whole (object-contain) in a 1px Card Edge frame with 4px corners, the Primary badge bottom left and the round remove × top right. Under it, Line buttons Make primary (only for a photo that isn't primary), Crop & rotate and, on a remembered shelf photo crop, Use whole photo, then the strip of 80px thumbs (the viewed one with a 2px Ink border, the primary with its badge) ending in the Camera and Gallery tiles. Full width until the AI has read the photos; then it shrinks into its thumbnail (only the strip stays, a small enlarge mark on the viewed thumb), so the filled Name is in view. A tap on a thumb makes it big again with its actions, and it stays big until new photos are read. With no photos the two tiles fill the width. From 1024px the square drop zone with the primary stays, with Crop & rotate under it.
- **Review card row:** photo (56px; cropped to the thing when the AI gave a box) beside the name over the full row in up to three lines, under it a one-line sub-line, the tag number (or "no tag") and two 44px icon buttons at the bottom right: scan (ScanLine, brass; marks the card) and ×. The row itself opens the card form. The marked card has a 2px brass outline, its scan button filled brass, and "Next scan goes here" in brass below (after a scanned tag: "Barcode goes here · next tag: card n"). Left out names also wrap to two lines. Tapping the bottom bar's "n need a look" line scrolls to the next blocking tile or card and rings it in late red.
- **Card form:** a full-screen sheet over the list. Header: the card's name (or "No name yet"), Leave out (Text button) and Done (small Primary), no ×. A bar on the bottom edge (Oak Raised, Card Edge hairline above) holds Line buttons Previous and Next with "3 of 9" between them; at the ends the button is disabled.
- **Add-photo tiles:** on a touch device two dashed tiles side by side, Camera (the lucide Camera, opens the camera for one shot, then Crop & rotate on it) and Gallery (the lucide Images, picks several), each with a 12px Caption label. They sit at the end of a photo strip at the strip's size (80px on the form, 56px on the item card) or fill the width when there are no photos. On a mouse device one Add a photo tile opens the file picker.
- **Crop & rotate:** a full-screen editor that stays dark in both themes: Cancel (Text button), the title and Save (small Primary, spinning while the copy is made) along the top; the crop as a 2px brass frame, drawn by one drag across the photo while it is still the whole photo (a centred Faded Ink line under the photo says "Drag across the photo to crop" until then), moved by dragging inside it, with corner marks and side bars on 44px handles (a focused handle nudges with the arrow keys). Below, a line with the Straighten label, the angle read out in the typed face ("12.5°"), and Reset, then the Straighten slider (−45° to 45° in half degrees) between the Rotate left and Rotate right icon buttons. Esc and Back cancel. It opens by itself on a photo just taken with a Camera button, as its accept step: there the buttons read Discard and Use photo, and nothing is added before Use photo. Also opened from the big photo (and the wide primary) on the form, and from the item page's photo viewer for any photo, which shows a busy state while the copy uploads.

### Slip
- A raised oak block (1px border, 4px corners) holding a loan or disposal sentence at 16px and its undo action as a full-width primary button (Returned, Not gone after all). The border takes the status ink: blue when lent, red when overdue, and Card Edge when withdrawn.

### Needs-a-look note
- A card-stock block with a 1px dashed Pencil border and 4px corners. It holds a sentence naming the suspected problem, with the other item in bold, and a line button plus a text button.

### Bottom tabs and search
- **Tab bar:** raised oak with a Card Edge hairline on top, and five columns at least 48px tall. Each tab has a 22px lucide icon and a 12px Caption label in Pencil, and the active tab turns brass. The centre slot holds the brass scan disc (62px). Badges are a cream count with 3px corners, or a 9px brass dot. The problem badge on a location page adds a 12px warning mark before its count.
- **Bottom bar:** the main action of a task screen (Save, Find items, Submit all) on raised oak with a Card Edge hairline on top. On the phone it is fixed above the tab bar for the whole length of the page, and its foot reaches down behind the scan disc, so nothing shows between the two. The page's bottom padding follows its real height. From 1024px it is a bordered card with 4px corners, stuck to the foot of its column. A screen has at most one.
- **Toast:** a cream slip (ink fill, oak text) 12px above the bottom bar, or above the scan disc where there is no bar, never on it; over a full-screen panel, above its footer. One shows at a time and a new one takes its place; only a toast with Undo stays for its full time, with the new one below it.
- **Search field:** raised oak, a 1px Card Edge border, 6px corners and 50px tall, with a search icon, Faded Ink placeholder text and a "/" key hint.

### Move task
- **Taskbar:** a brass strip under the header, with oak text at weight 800 and an outlined Done button.
- **Pinned block:** stays under the taskbar while the log scrolls, on the screen ground: the Destination divider, the camera strip while it is open, and the card of the last thing scanned (photo, "from → to", outcome, Undo or Retry). The log below lists the rest.
- **Destination divider:** a tab (28px tall) on a body with a 2px border of the tab's colour. A location is brass with a 16% brass wash, "Scanned items go to". Lend to is Due Blue, "Scanned items are lent out"; Gone is Withdrawn Grey, "Scanned items are marked Gone"; both on card stock with oak text in the tab. The path is typed at 22px on up to two lines, and a 12px Pencil hint explains how to switch.
- **Place names:** a location is named by its own name, with its parent's added ("Basement › Shelf A") when another location has that name or both ends of a move do.
- **Filed cards:** each scanned item becomes a card-stock card filed behind the divider. It overlaps the one before by 2px and shows the photo, typed name, a sub-line ("origin → destination", "to Garage" without a known origin, "Already in Garage" when nothing was written) and a line Undo button. Tapping the photo or words opens the item. A scan being looked up is a card with a spinner, shown at once even behind a slower one; a failed one names its destination with Retry until the item has a newer card. Its item scanned again, the card flashes instead of a second one being filed. An undone card drops to 45% opacity with its name struck through.
- **Earlier log:** rows of earlier visits under "earlier", grouped by visit with its day and time ("Yesterday 18:30"). No-op and undone rows are left out; undoing one there says "Undone: Drill".
- **Add by name:** the sheet's title says where a pick goes ("Add to Workbench › Shelf A"), and a line in it says what was scanned while it is open.
- **Finish screen:** after Done, when the visit has rows or waiting items: the summary line, the moved things grouped by Destination, Not moved (with Retry), Still waiting, Undo all (asks first), and a bottom bar with Leave Move and Next box (a new visit, waiting items come along). Leaving from it asks nothing. A scan on it goes on with the visit.

### Selection
For bulk actions in item lists (drawer lists, the location page's photo grid, Cleanup's lists). A ticked entry gets the brass wash, the same as a selected row. With nothing ticked the bar's actions are dimmed (only × works), and a run that leaves nothing unresolved ends select mode.
- **Phone check:** in select mode each entry shows a round 22px check at its left edge with a 1.5px Card Edge ring. Ticked, it fills brass with an oak check mark. In the photo grid it sits in the cell's top-left corner on a 60% oak disc.
- **Phone selection bar:** while select mode is on, it takes the place of the bottom tabs. It has a brass wash fill, a 2px brass top border, at least 56px tall, and holds, in order: × (leave select mode), the count in Libre Franklin 800 at 16px ("12 selected"), then icon-over-label buttons in brass (Move, Lend, Gone, Print) and a ⋯ button that opens a sheet with the rest (Returned, Not gone after all, Add tag, Remove tag, and Delete in Late Red at the foot). **Select all** is a text button on the list's section header.
- **Desk checkbox:** a 16px checkbox column first in the list, with brass as its accent colour. The header cell holds Select all. Clicking the row itself still opens the detail pane, and shift-click on a checkbox ticks the range.
- **Desk selection bar:** shown above the list once one entry is ticked: 8 by 10px padding, a 2px brass border, 6px corners and the brass wash fill. It holds the count in bold, then small text-only Line buttons (Move, Lend, Gone, Returned, Not gone after all, Add tag, Remove tag, Print tags; no icons, so the bar fits two rows in the 435px list column), then a spacer, Delete in Late Red and a small × that clears the selection. Delete and × end the first row, ahead of the later buttons.
- **Result sheet:** a bottom sheet on the phone and a centred dialog on the desk. While it runs, a 4px brass progress bar and "18 of 40". Afterwards, typed counts (done, skipped, failed) with failed items listed by name and reason, then **Retry failed** (Line), **Undo** (Text) and **Done** (Primary).

### Camera scan
- A full-bleed camera view with the scanner status, torch and close buttons along the top. The brass finder corners (4px thick, 28px long) turn Scan Green on a read. On a read, the item's card pulls up from the bottom edge, showing its call number, typed name, photo, path and rod notch. On a failed read, a Late Red hint says what to do ("Hold steady, a hand's width away.").
- While the camera reads for a task, the card says in one line what became of the read ("Tag 000-107 set", "Looking up…" and then "Bosch drill found", or in Late Red why it was refused). A new read pulls up a new card; a later answer changes the card in place. A message on the card is not shown as a toast as well; only toasts with Undo appear, above the card.

### Motion
- **Card pull** (520ms, `cubic-bezier(0.16, 1, 0.3, 1)`): on a scan read, the card slides up from below the frame.
- **Card file** (560ms, same curve): in a move task, a newly filed card drops in from 34px above at a -2.5deg tilt and settles.
- **Frame flash** (700ms, same curve): a 10px inset frame around the whole screen fades out. It is green on success. On failure it is red and flickers twice before fading. In a move task the signal comes when the write settles, with its own buzz and tone for moved, already there (both green), returned or brought back (green) and failed (red).
- **Row flash** (1200ms, same curve): the brass wash over a filed card whose item was scanned again fades out.
- All four are turned off under `prefers-reduced-motion: reduce`. Motion is short ease-out only, with no bounce and no looping decoration.

### Icons
- lucide icons at stroke width 2 (2.5 to 2.75 for the scan disc and the Add plus). They are 22px in the tab bar and 14 to 18px inline. Scan-bracket glyphs (ScanLine and its relatives) are reserved for code scanning. AI actions get a plain, descriptive icon such as Images, never a generic sparkles glyph.

## Do's and Don'ts

### Do:
- **Do** make every item an index card: the call number in the head line, a 1.5px red rule under it (inset to the card padding), and the typed name and values below.
- **Do** keep brass for actions and task mode only: primary buttons, the scan disc, the active tab, the task frame and taskbar, the destination divider and the notification dot.
- **Do** write status as a stamp or a sentence (DUE 1 DEC 2026, OVERDUE · 19 DAYS, WITHDRAWN · SOLD), with the stamp anchored bottom right on the full card.
- **Do** set typed record content in Courier Prime and app chrome in Libre Franklin, and keep all text at 12px or larger.
- **Do** head each section with a flush-left filled divider tab on a full-width 3px ledge.
- **Do** confirm every scan physically: pull the card on a read, file it with Undo in a move task, and flash the frame green or red.
- **Do** keep touch targets at 44px or more, and primary buttons at 52px.
- **Do** self-host Courier Prime and Libre Franklin in production.

### Don't:
- **Don't** use gradients, glows, neon, textures or the generic dark-indigo dashboard look. Card stock is flat.
- **Don't** build grids of KPI tiles. Write a count on an index card under its head line, with its breakdown below.
- **Don't** use blue, red, green or grey for anything except, in order, lent, overdue/failure/delete, success (as a fill) and withdrawn.
- **Don't** add a second warm accent near brass. Lent/due is blue for that reason.
- **Don't** use the red card rule as a status colour or for text.
- **Don't** put a rod notch on anything except a full card (the item card or the pulled card).
- **Don't** set paths, counts or labels in Courier Prime, or typed record values in Libre Franklin.
- **Don't** use a sparkles glyph for AI features, or a scan-bracket glyph for anything except code scanning.
- **Don't** invent a third theme or tint the dark theme's values by hand. Night and Day share every role, and only the token values differ.
