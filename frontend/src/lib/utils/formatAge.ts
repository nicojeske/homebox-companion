/** A timestamp as a relative age: "just now", "5 minutes ago", "1 hour ago", "9 days ago". */
export function formatAge(timestamp: number, now: number = Date.now()): string {
	const diffMs = now - timestamp;
	const mins = Math.floor(diffMs / 60_000);
	const hours = Math.floor(diffMs / 3_600_000);
	const days = Math.floor(diffMs / 86_400_000);

	if (mins < 1) return 'just now';
	if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
	if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
	return `${days} day${days === 1 ? '' : 's'} ago`;
}
