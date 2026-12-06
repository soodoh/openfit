import { useLayoutEffect, useRef } from "react";

export function useReorderFocus(position: number) {
	const mover = useRef<{ button: HTMLButtonElement; from: number }>(null);
	useLayoutEffect(() => {
		const move = mover.current;
		if (!move || move.from === position) return;
		mover.current = null;
		const { button } = move;
		// A keyed node can be moved rather than recreated but still lose browser focus.
		if (button.isConnected && document.activeElement === document.body) {
			button.focus({ preventScroll: true });
		}
	}, [position]);
	return (button: HTMLButtonElement) => {
		button.focus({ preventScroll: true });
		mover.current = { button, from: position };
	};
}
