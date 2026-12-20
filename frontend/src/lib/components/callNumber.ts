/**
 * Call numbers (asset tags) as typed on a card. Homebox auto-assigns 999- numbers; DESIGN.md sets
 * those at weight 400 in Pencil so hand-given numbers stand out.
 */
export function isAutoCallNumber(callNumber: string): boolean {
	return callNumber.startsWith('999-');
}
