import { useState } from "react";
import { vi } from "vitest";

let update: (inView: boolean) => void;

/** `useInView` for a list whose end starts in view. */
export function useEndOfList() {
	const [inView, setInView] = useState(true);
	update = setInView;
	return { ref: vi.fn(), inView };
}

/** Scrolls the end of the list into or out of view. */
export function setInView(inView: boolean) {
	update(inView);
}

/** Long enough for a request that nothing holds back to have been sent. */
export function settle() {
	return new Promise((resolve) => setTimeout(resolve, 100));
}
