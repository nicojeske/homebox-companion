/** One piece of a sentence: plain text, or a printed tag number ("001-281"). */
export interface TextPiece {
	text: string;
	tagNumber: boolean;
}

const TAG_NUMBER = /\d{3}-\d{3}/g;

/**
 * Split a sentence into plain text and printed tag numbers, so a view can keep each number on one
 * line (a browser would otherwise break "001-281" at its hyphen). See `TagNumberText.svelte`.
 */
export function splitTagNumbers(text: string): TextPiece[] {
	const pieces: TextPiece[] = [];
	let at = 0;
	for (const match of text.matchAll(TAG_NUMBER)) {
		if (match.index > at) pieces.push({ text: text.slice(at, match.index), tagNumber: false });
		pieces.push({ text: match[0], tagNumber: true });
		at = match.index + match[0].length;
	}
	if (at < text.length) pieces.push({ text: text.slice(at), tagNumber: false });
	return pieces;
}
