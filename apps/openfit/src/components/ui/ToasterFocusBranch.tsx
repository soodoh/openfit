import { useFocusScopeBranch } from "@radix-ui/react-focus-scope";
import { type RefObject, useEffect, useSyncExternalStore } from "react";

let toasterRegion: HTMLElement | null = null;
const listeners = new Set<() => void>();
/** The surfaces of the mounted dialogs, outermost first. */
const surfaces: HTMLElement[] = [];

export function setToasterRegion(node: HTMLElement | null): void {
	toasterRegion = node;
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function tabbable(root: HTMLElement): HTMLElement[] {
	return Array.from(root.querySelectorAll<HTMLElement>("*")).filter(
		(element) =>
			element.tabIndex >= 0 &&
			!element.matches(":disabled") &&
			element.checkVisibility({ visibilityProperty: true }),
	);
}

function focus(element: HTMLElement) {
	element.focus({ preventScroll: true });
}

/**
 * Lets an open modal dialog share its focus trap with the notices, which are outside it.
 * Render it inside the dialog's content.
 */
export function ToasterFocusBranch({
	surface,
}: {
	surface: RefObject<HTMLElement | null>;
}): null {
	const toaster = useSyncExternalStore(
		subscribe,
		() => toasterRegion,
		() => null,
	);
	useFocusScopeBranch(toaster);

	useEffect(() => {
		const dialog = surface.current;
		if (!dialog || !toaster) return;
		surfaces.push(dialog);
		// A closing dialog stays mounted while it fades out.
		const isTop = () =>
			surfaces.findLast((node) => node.dataset.state !== "closed") === dialog;
		let lastInDialog: HTMLElement | null = null;
		let inToaster = false;

		const track = (target: EventTarget | null) => {
			if (!(target instanceof HTMLElement)) return;
			inToaster = toaster.contains(target);
			if (dialog.contains(target)) lastInDialog = target;
		};
		const handleFocusIn = (event: FocusEvent) => track(event.target);

		// Tab runs from the dialog's controls on to the notices' and back round.
		const handleKeyDown = (event: KeyboardEvent) => {
			// Option stays in: Safari tabs to buttons with Option+Tab.
			if (event.key !== "Tab" || event.ctrlKey || event.metaKey) return;
			if (!isTop()) return;
			const notices = tabbable(toaster);
			if (notices.length === 0) return;
			const controls = tabbable(dialog);
			const active = document.activeElement as HTMLElement;
			const step = event.shiftKey ? -1 : 1;
			const index = notices.indexOf(active);
			let next: HTMLElement | undefined;
			if (index >= 0) {
				next = notices[index + step] ?? controls.at(event.shiftKey ? -1 : 0);
			} else if (active === controls.at(event.shiftKey ? 0 : -1)) {
				next = notices.at(event.shiftKey ? -1 : 0);
			}
			if (!next) return;
			event.preventDefault();
			event.stopPropagation();
			focus(next);
		};

		// A notice that goes away must not take the focus with it.
		const observer = new MutationObserver(() => {
			if (!inToaster || document.activeElement !== document.body) return;
			if (!isTop()) return;
			inToaster = false;
			if (lastInDialog?.isConnected) focus(lastInDialog);
			if (document.activeElement === document.body) focus(dialog);
		});

		track(document.activeElement);
		document.addEventListener("focusin", handleFocusIn);
		document.addEventListener("keydown", handleKeyDown, true);
		observer.observe(toaster, { childList: true, subtree: true });
		return () => {
			surfaces.splice(surfaces.indexOf(dialog), 1);
			document.removeEventListener("focusin", handleFocusIn);
			document.removeEventListener("keydown", handleKeyDown, true);
			observer.disconnect();
		};
	}, [surface, toaster]);

	return null;
}
