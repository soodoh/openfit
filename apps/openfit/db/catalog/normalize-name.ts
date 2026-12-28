/**
 * The form in which exercise names and aliases are compared: ignoring case,
 * hyphens and spaces, so "pullup" and "pull up" are both "Pull-Up". Imports
 * nothing, so search can use the same rule.
 */
export function normalizeName(name: string): string {
	return name.toLowerCase().replace(/[\s-]+/g, "");
}
