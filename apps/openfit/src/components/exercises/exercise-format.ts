/** Capitalize each word of a lookup name such as "lower back" or "e-z curl bar". */
export function formatDisplayName(value: string): string {
	return value
		.split(" ")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}
