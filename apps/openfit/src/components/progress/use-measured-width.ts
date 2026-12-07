import { type RefCallback, useCallback, useState } from "react";

/**
 * Tracks an element's rendered width so a chart can draw its SVG at 1:1 scale
 * and keep its text at caption size instead of scaling it down.
 */
export function useMeasuredWidth<T extends Element>(
	fallback: number,
): [RefCallback<T>, number] {
	const [width, setWidth] = useState(fallback);
	const ref = useCallback<RefCallback<T>>((element) => {
		if (!element) {
			return;
		}
		const observer = new ResizeObserver(([entry]) => {
			const next = Math.floor(entry.contentRect.width);
			if (next > 0) {
				setWidth(next);
			}
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	return [ref, width];
}
