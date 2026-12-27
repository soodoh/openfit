import { focusManager } from "@tanstack/react-query";

/**
 * Has React Query refetch as it does when the window regains focus. Call
 * `focusManager.setFocused(undefined)` after the test.
 */
export function regainWindowFocus(): void {
	focusManager.setFocused(false);
	focusManager.setFocused(true);
}
