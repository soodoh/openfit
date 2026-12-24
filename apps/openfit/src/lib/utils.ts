import type { CxOptions } from "class-variance-authority";
import { cx } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
export function cn(...inputs: CxOptions): string {
	return twMerge(cx(inputs));
}

/** `items` in the order of `ids`, with any that `ids` doesn't name last. */
export function inOrderOf<Item extends { id: string }>(
	items: Item[],
	ids: string[],
): Item[] {
	const position = (item: Item) => {
		const index = ids.indexOf(item.id);
		return index < 0 ? ids.length : index;
	};
	return [...items].sort((a, b) => position(a) - position(b));
}

export default cn;
