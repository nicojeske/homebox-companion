# Homebox Companion

A companion app that keeps a household's Homebox inventory current: adding things, recording what happens to them, and finding them again.

## Language

### Identifying things

**Asset tag**:
A label stuck on one specific item or location (Data Matrix, QR, or a printed asset ID) that identifies exactly that thing in Homebox.
_Avoid_: Barcode, QR code (as a generic name), label (a **label** is the roll media the printer prints on: one label of the roll carries one asset tag)

**Product barcode**:
A manufacturer's code (EAN/UPC/GTIN) printed on packaging that identifies a product type, shared by every unit of that product.
_Avoid_: Barcode (unqualified), asset ID

**Asset ID**:
The number Homebox stores on an item or location: either the number of the **Asset tag** stuck on it, or an **Automatic asset ID**.
_Avoid_: Asset tag (for the number itself)

**Tag number**:
An **Asset ID** in the range printed on **Asset tags**, 000-001 to 998-999; every number the companion prints is one, and an item holding one is **Tagged**.
_Avoid_: Label number, sticker number

**Automatic asset ID**:
An **Asset ID** that Homebox handed out on its own, always above every number printed on an **Asset tag**, so an item holding one is not **Tagged**.
_Avoid_: Auto number, system ID

**Spare asset tag**:
An **Asset tag** printed ahead whose **Asset ID** is not yet on any item or location, so scanning it offers to start a new item with it or put it on an existing one.
_Avoid_: Unused tag, free tag, blank tag, unassigned label

**Next tag number**:
The **Asset ID** the companion gives the next **Asset tag** it prints; every printed tag takes it and moves it on, so no two printed tags share a number.
_Avoid_: Counter, sequence, next free ID

**Tagged**:
Said of an item that has an **Asset tag** physically stuck on it, with its **Asset ID** set to that tag's number, by scanning the tag or by printing it for the item.
_Avoid_: Labelled, has an asset ID

**BLE scanner**:
A dedicated handheld Bluetooth scanner paired with the app, which reads codes and sends them as text.
_Avoid_: Scanner (unqualified), barcode gun

**Camera scan**:
Reading a code with the phone's own camera inside the app.
_Avoid_: QR scan, handy scan

### Grouping things

**Tag**:
A Homebox category name put on items to group them across locations (Electronics, Camping), unrelated to the **Asset tag** stuck on an item.
_Avoid_: Label, category, Homebox tag

**Tag picker**:
The one control for choosing an item's **Tags**: type to find an existing **Tag**, create a new one (with a warning when it nearly matches one), or pick a recent or most used one.
_Avoid_: Tag selector, label picker

**Room**:
A top-level location, the first level of the location tree, whatever it really is (a kitchen, the attic, the car). Everything else sits inside a room.
_Avoid_: Area, zone, top location

**Top level**:
The place a **Room** has: inside nothing. Choosing it in a location picker's Inside puts a location at the first level of the tree.
_Avoid_: Root, no parent

**Location page**:
One location's own page: its path, counts, sub-locations as tiles and the items directly in it (or, with **Include sub-locations**, everything inside), reached from Locations, a location scan, Search or an item's path.
_Avoid_: Place page, location detail

**Include sub-locations**:
The switch on a **Location page** that lists the items of every place inside it too, each cell naming its sub-location; remembered on the device. **Show gone** is its sibling and is not remembered.
_Avoid_: Recursive, deep view

**Show gone**:
The state of a **Location page** that also lists its **Gone** items, faded; off whenever a location page opens.
_Avoid_: Include archived, show deleted

**Recent places**:
The last locations opened on this device (at most six), shown on Home so a place is one tap away.
_Avoid_: History, favourites

**Picked places**:
The places last picked in any location picker on this device (at most six), listed first in the picker under "Recent". Not **Recent places**: opening a location page does not pick it.
_Avoid_: Recent places, recent locations

### Keeping the inventory current

**Upkeep**:
Everything done to keep the inventory true after things are first catalogued: adding single new things, recording changes, finding things, and fixing data quality.
_Avoid_: Maintenance (Homebox uses that for item service records)

**Onboarding**:
Cataloguing many existing things at once for the first time, typically a whole shelf, box or room from photos.
_Avoid_: Initial import, bulk scan

**Scan a shelf**:
The **Onboarding** flow, touch devices only: **Location** (where the shelf is), **Capture** (photograph it as **tiles**), **Review** (a **card** per thing found), then **Submit all**. It lives at `/shelf/*` and keeps one session per device until it is finished or discarded.
_Avoid_: Scan flow, batch scan, import

**Tile**:
One photo box on **Capture**: one thing (the default, up to five photos of it) or several things (one photo the AI reads for each thing in it). Find items reads each tile into **cards**.
_Avoid_: Photo, shot, capture item

**Card**:
One thing found on **Review**: a **Quick-add**-shaped form (name, fields, **Tags**, **Tag number**, **Product barcode**) plus its photos. Submit all creates one item per card.
_Avoid_: Row, result, draft item

**Marked tile / marked card**:
The tile (on **Capture**) or card (on **Review**) the next scanned code goes to, drawn with a brass mark; **Print n** and scans move it on (on Review a scanned tag leaves it on that card for the barcode, and the next tag moves it on). Any card can be marked, tagged or not; a scanned tag never replaces a card's own.
_Avoid_: Selected, active

**Left out**:
Cards set aside on **Review** (removed, an existing item has it, or the same thing as another card). They are never created, and **Put back** returns them.
_Avoid_: Deleted, skipped, discarded

**Print n**:
The **Review** action that prints one tag for every card still without a **Tag number** and puts each number on its card; nothing is written to Homebox before **Submit all**.
_Avoid_: Bulk print, print all

**Submit all**:
The one action that creates the items for every card on **Review** (and applies the **Update this item** answers of **Left out** cards), four at a time, with Retry for the ones that failed.
_Avoid_: Save all, confirm all, import

**Quick-add**:
Adding one single new thing on one screen, started from a scan, a photo or a typed name.
_Avoid_: Single add, fast capture

**Draft**:
The one **Quick-add** form kept on this device (fields, photos, lookup result) until it is saved or discarded; it survives a reload and never expires.
_Avoid_: Unsaved item, session, autosave

**Big photo**:
On the phone's **Quick-add** form (Add item and the shelf **card**), the photo shown whole at full width: the viewed photo, which is the primary one until another thumbnail is tapped. Tapping a thumbnail only shows it big; the big photo carries Make primary (when it isn't primary), **Crop & rotate** and Remove. Once the AI has read the photos it shrinks into its thumbnail so the filled fields are in view; tapping a thumbnail makes it big again, until new photos are read. With no photos, the Camera and Gallery tiles stand in its place.
_Avoid_: Preview, hero photo, main photo (the primary photo is the one Homebox shows first)

**Crop & rotate**:
Editing one photo: a free crop (one drag across the whole photo draws it), quarter turns and a fine straighten, saved as an edited copy. On the **Quick-add** form (and a shelf **card**) the copy takes the photo's place, keeping its position and primary. In the item page's photo viewer it works on any uploaded photo: the copy is uploaded, made primary when the original was, then the original is deleted. On a several-things shelf card's shelf photo the crop is remembered: it reopens where it was, and **Use whole photo** puts the shelf photo back. It opens by itself on every photo taken with a Camera button, where Use photo adds the photo, cropped or as it is, and Discard drops it; never on photos from the gallery, a drop or a paste.
_Avoid_: Edit photo, Crop (alone)

**Gone**:
Said of an item that has left the household for good (sold, given away, thrown away or lost), kept in the inventory as a record of what it was and where it went.
_Avoid_: Disposed, archived, deleted, retired

**Lent out**:
Said of an item that is temporarily with a **Borrower** and still belongs in its usual location.
_Avoid_: Checked out, borrowed (for your own things)

**Borrower**:
The person an item is **Lent out** to.
_Avoid_: Lendee, holder

**Returned**:
Said of a **Lent out** item once it is back from its **Borrower**, which ends the loan.
_Avoid_: Checked in, given back

**Not gone after all**:
Bringing a **Gone** item back into the household, as if it had never left (it was found, or marked **Gone** by mistake).
_Avoid_: Restore, unarchive, undo gone

**Item state**:
Whether an item is at home, **Lent out** or **Gone**, with the details that go with it (the **Borrower** and dates, or why and when it went).
_Avoid_: Status (unqualified), archived flag

**Item state service**:
The one place that changes an **Item state** (Lend, **Returned**, **Gone**, **Not gone after all**, Move), and adds or removes one **Tag** (**Bulk actions**' Add tag and Remove tag), and adds to the quantity (**One more of these**), the same way for the item page, the chat assistant, the **Move task** and **Bulk actions**. Each change is undoable right after; a batch Undo and the **Move task** (for the current visit's changes) force it (they do not check that the item is unchanged since); the **Move task** asks before undoing an earlier visit's change to an item that changed since.
_Avoid_: Archive logic, state machine

**Move task**:
Scanning items one after another (or picking them by name) so each goes to the same **Destination**, without leaving the screen.
_Avoid_: Relocate, move mode

**Destination**:
Where a **Move task** or a **Bulk action** sends items: a location, lent to a **Borrower**, or **Gone** for a given reason. For a **Move task** it can also be inside an item (a toolbox), except the item itself, one inside it or a **Gone** one. A **Move task**'s ends with Done; left any other way, only a location is kept, for an hour from when it was set, and coming back within it asks Keep or Clear. A detour to an item, location, product barcode or tag page does not leave the visit. Done first shows what the visit did (its finish screen), where **Next box** starts a new one. A collection switch or a logout forgets the Destination, the visit and the log.
_Avoid_: Target, bin

**Bulk action**:
One action applied at once to several items the user has selected in a list.
_Avoid_: Batch edit, mass update

### Data quality

**Data-quality problem**:
A flaw in the inventory that makes something hard to find or trust: an item with no photo, not **Tagged**, or sitting in a **Catch-all location**; a **Likely duplicate**; two items sharing one **Asset ID**; a vague name; or a messy tag or location.
_Avoid_: Issue, warning, error

**Catch-all location**:
A location the user has marked as a temporary dumping ground (an inbox, "unsorted", "garage misc"), so anything in it still needs a real home.
_Avoid_: Inbox (unqualified), default location

**Likely duplicate**:
Two or more items that look like the same physical thing (same **Product barcode**, very similar name, or same serial number) until the user confirms or rejects it.
_Avoid_: Duplicate (unqualified), match

**Update this item**:
The user's answer, on a **Likely duplicate** found for a **Draft**, that the existing item is the thing being added: the **Draft**'s photos, **Asset tag** and location go onto that item instead of a new one being made, filling only what is empty there.
_Avoid_: This is it, Merge, link, duplicate resolved

**One more of these**:
The user's answer, on a **Likely duplicate** with the same **Product barcode** as the **Draft**, that they own one more of that item: its quantity goes up by 1 and no new item is made. Its location and state stay, and it is not offered for a **Gone** item.
_Avoid_: Add quantity, restock, increment

**Hint**:
A **Data-quality problem** of one item read right after it was saved in **Quick-add** (no photo, not **Tagged**, vague name), shown as a chip on the confirmation and never blocking the save.
_Avoid_: Warning, suggestion

**Unused tag**:
A **Tag** that no item carries any more.
_Avoid_: Empty tag, orphan tag

**Dismissal**:
The user's decision that one **Data-quality problem** on one item, pair, tag or location is fine as it is and should not be flagged again.
_Avoid_: Ignore, snooze, mute

**Needs a look**:
The block at the top of the item page that lists the item's open **Data-quality problems** with a fix beside each (and Leave it, a **Dismissal**).
_Avoid_: Warnings, issues panel

**One at a time**:
Cleanup's mode that goes through the open problems of chosen kinds one after the other, each fixed or left, with Back and Skip.
_Avoid_: Wizard, queue mode

**Compare**:
The side-by-side view of a **Likely duplicate** group's items (photos and every field), where the user takes values for the one to keep. **Keep** writes the chosen values and attachments onto it, moves what is inside the others, then deletes them.
_Avoid_: Merge items, dedupe

**Merge** (Tags, locations):
Folding several **Tags** or locations into one survivor: everything on or in the others moves to it, then the others are deleted. No Undo; Retry failed picks up what did not go through.
_Avoid_: Combine, join

**Room walk**:
Going through one **Room** with a phone, scanning things there to fix the **Data-quality problems** that are fixed at the item: no photo, not **Tagged**, sitting in a **Catch-all location**.
_Avoid_: Room mode, tour, sweep

**Photo fix**:
Taking or using a photo of an existing item so the AI proposes a better name and fields for it, each accepted one at a time.
_Avoid_: Enrichment, AI fix, auto-fill

**Suggest from photos**:
The item page's link (formerly Fill empty fields from photos): the AI reads the item's existing photos and offers values for its empty fields (and **Tags**) as dashed pills, plus, as a **Photo fix**, a replacement for **Name**, **Manufacturer**, **Model** and **Description** when it differs from the current value (ignoring case and spaces), shown struck-through with **Use**. Never writes; each Use saves one field.
_Avoid_: Auto-fill, AI fill, enrichment
