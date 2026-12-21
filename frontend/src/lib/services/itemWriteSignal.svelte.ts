/**
 * Ticks once for every item write the screens refresh after (`refreshAfterItemWrite`), so a view
 * that holds an item, like the desk's open detail pane, can read it again. Not data: only
 * "something was written".
 */
class ItemWriteSignal {
	version = $state(0);

	bump(): void {
		this.version += 1;
	}
}

export const itemWriteSignal = new ItemWriteSignal();
