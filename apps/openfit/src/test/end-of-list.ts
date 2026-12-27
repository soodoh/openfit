import { useState } from "react";
import { vi } from "vitest";

let update: (inView: boolean) => void;

function useListEnd(startsInView: boolean) {
	const [inView, setInView] = useState(startsInView);
	update = setInView;
	return { ref: vi.fn(), inView };
}

/** `useInView` for a list whose end starts in view. */
export function useEndOfList() {
	return useListEnd(true);
}

/** `useInView` for a list whose end has not been scrolled to yet. */
export function useUnreachedEndOfList() {
	return useListEnd(false);
}

/** Scrolls the end of the list into or out of view. */
export function setInView(inView: boolean) {
	update(inView);
}

/** Long enough for a request that nothing holds back to have been sent. */
export function settle() {
	return new Promise((resolve) => setTimeout(resolve, 100));
}
