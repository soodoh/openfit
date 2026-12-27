/** The controls inside `root` that Tab stops at, in document order. */
export function tabbable(root: HTMLElement): HTMLElement[] {
	return Array.from(root.querySelectorAll<HTMLElement>("*")).filter(
		(element) =>
			element.tabIndex >= 0 &&
			!element.matches(":disabled") &&
			element.checkVisibility({ visibilityProperty: true }),
	);
}
