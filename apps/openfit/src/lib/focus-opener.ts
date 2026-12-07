import type { MouseEvent } from "react";

/**
 * WebKit does not focus buttons clicked with a pointer, so a dialog opened from one
 * would have nothing to return focus to. Focus the opener first, as DialogTrigger does.
 */
export function focusOpener(event: MouseEvent<HTMLElement>): void {
	event.currentTarget.focus({ preventScroll: true });
}
