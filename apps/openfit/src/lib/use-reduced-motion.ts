import { useMediaQuery } from "@/lib/use-media-query";

/** Inline transitions (such as dnd-kit's) bypass the global reduced-motion CSS. */
export function useReducedMotion(): boolean {
	return useMediaQuery("(prefers-reduced-motion: reduce)");
}
