// PROTOTYPE (issue #167), throwaway. Dev-only floating bar.
import { useTheme } from "next-themes";
import { type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
	KNOBS,
	type Knob,
	setProto,
	useProto,
	VARIANTS,
} from "./prototype-state";

export function PrototypeSwitcher(): ReactNode {
	const proto = useProto();
	const { resolvedTheme, setTheme } = useTheme();
	const bar = useRef<HTMLDivElement>(null);
	const current = proto.variant;
	useEffect(() => {
		if (!current) return;
		const step = (by: number) => {
			const i = VARIANTS.findIndex((v) => v.key === current.key);
			setProto(
				"variant",
				VARIANTS[(i + by + VARIANTS.length) % VARIANTS.length].key,
			);
		};
		const onKey = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement;
			if (
				target.closest?.(
					"input,textarea,[contenteditable],[role=tablist],[aria-roledescription=carousel]",
				)
			)
				return;
			if (event.key === "ArrowLeft") step(-1);
			if (event.key === "ArrowRight") step(1);
		};
		// Keep an open dialog open while the bar is used.
		const el = bar.current;
		const hold = (event: Event) => {
			event.stopPropagation();
			event.preventDefault();
		};
		window.addEventListener("keydown", onKey);
		el?.addEventListener("pointerdown", hold);
		el?.addEventListener("mousedown", hold);
		return () => {
			window.removeEventListener("keydown", onKey);
			el?.removeEventListener("pointerdown", hold);
			el?.removeEventListener("mousedown", hold);
		};
	}, [current]);
	if (!current) return null;
	const i = VARIANTS.findIndex((v) => v.key === current.key);
	const go = (by: number) =>
		setProto(
			"variant",
			VARIANTS[(i + by + VARIANTS.length) % VARIANTS.length].key,
		);
	return createPortal(
		<div
			ref={bar}
			data-proto-bar=""
			className="pointer-events-auto fixed bottom-20 left-1/2 z-[100] flex w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-2xl bg-black px-3 py-2 text-xs text-white shadow-2xl ring-2 ring-yellow-300 sm:bottom-4"
		>
			<button
				type="button"
				aria-label="Previous style"
				className="px-2 py-1 text-lg"
				onClick={() => go(-1)}
			>
				←
			</button>
			<strong className="min-w-40 text-center text-sm">
				{current.key} ({current.name})
			</strong>
			<button
				type="button"
				aria-label="Next style"
				className="px-2 py-1 text-lg"
				onClick={() => go(1)}
			>
				→
			</button>
			{(Object.keys(KNOBS) as Knob[]).map((knob) => (
				<label key={knob} className="flex items-center gap-1">
					{knob}
					<button
						type="button"
						className="rounded bg-white/20 px-2 py-1"
						onClick={() => {
							const keys = Object.keys(KNOBS[knob]);
							setProto(
								knob,
								keys[(keys.indexOf(proto[knob]) + 1) % keys.length],
							);
						}}
					>
						{(KNOBS[knob] as Record<string, string>)[proto[knob]]}
					</button>
				</label>
			))}
			<button
				type="button"
				className="rounded bg-white/20 px-2 py-1"
				onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
			>
				{resolvedTheme === "dark" ? "Dark" : "Light"}
			</button>
		</div>,
		document.body,
	);
}
