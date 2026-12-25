// PROTOTYPE (issue #167), throwaway. Five illustration styles on the existing /exercises
// route, switchable via ?variant=, with frames / thumb / surface as secondary knobs.
import { useSyncExternalStore } from "react";
import manifest from "./manifest.json";

export const VARIANTS = [
	{ key: "A", dir: "flat", name: "Flat shapes" },
	{ key: "B", dir: "line", name: "Ink outline" },
	{ key: "C", dir: "sculpt", name: "Sculpted 3D" },
	{ key: "D", dir: "open", name: "Open-licensed control" },
	{ key: "E", dir: "photo", name: "Today's photos" },
] as const;

export const KNOBS = {
	frames: { slides: "2 slides", pair: "Side by side", ghost: "Ghosted" },
	thumb: {
		start: "Start, centre crop",
		peak: "Peak, centre crop",
		fit: "Peak, fitted",
	},
	surface: {
		well: "Current well",
		lifted: "Lifted well",
		stage: "Light stage",
	},
} as const;
export type Knob = keyof typeof KNOBS;

export const MOVES = {
	"Barbell Squat": { id: "squat", frames: 2 },
	"Dumbbell Bicep Curl": { id: "curl", frames: 2 },
	"Wide-Grip Lat Pulldown": { id: "pulldown", frames: 2 },
	Plank: { id: "plank", frames: 1 },
	"Running, Treadmill": { id: "run", frames: 1 },
	"Seated Floor Hamstring Stretch": { id: "stretch", frames: 1 },
} as const;
export type MoveName = keyof typeof MOVES;
export const MOVE_NAMES = Object.keys(MOVES) as MoveName[];
export const isMove = (name: string): name is MoveName => name in MOVES;

const EVENT = "openfit-prototype";
const subscribe = (cb: () => void) => {
	window.addEventListener(EVENT, cb);
	window.addEventListener("popstate", cb);
	return () => {
		window.removeEventListener(EVENT, cb);
		window.removeEventListener("popstate", cb);
	};
};

export function setProto(key: string, value: string) {
	const url = new URL(window.location.href);
	url.searchParams.set(key, value);
	window.history.replaceState(window.history.state, "", url);
	window.dispatchEvent(new Event(EVENT));
}

export function useProto() {
	const search = useSyncExternalStore(
		subscribe,
		() => window.location.search,
		() => "",
	);
	const params = new URLSearchParams(search);
	const variant = VARIANTS.find((v) => v.key === params.get("variant"));
	const knob = <K extends Knob>(k: K, fallback: keyof (typeof KNOBS)[K]) => {
		const value = params.get(k);
		return (
			value && value in KNOBS[k] ? value : fallback
		) as keyof (typeof KNOBS)[K];
	};
	return {
		variant: import.meta.env.DEV ? variant : undefined,
		frames: knob("frames", "slides"),
		thumb: knob("thumb", "fit"),
		surface: knob("surface", "lifted"),
	};
}
export type Proto = ReturnType<typeof useProto>;

/** Asset URL for a move's frame. */
export function frameUrl(
	dir: string,
	name: MoveName,
	frame: 1 | 2,
	fitted = false,
) {
	const { id } = MOVES[name];
	const base = `/prototype-illustrations/${dir}/${id}`;
	if (dir === "open") return `${base}-${frame}.svg`;
	if (dir === "photo") return `${base}-${frame}.jpg`;
	return `${base}-${frame}${fitted ? "-thumb" : ""}.webp`;
}

/** The well behind the art. `stage` stays light in both modes. */
export const SURFACES = {
	well: "bg-[var(--muted)]",
	lifted: "bg-[var(--proto-lifted)]",
	stage: "bg-[#ece7f5]",
} as const;

const has = (dir: string, id: string, frame: number) =>
	dir === "open" ||
	dir === "photo" ||
	manifest.includes(`${dir}-${id}-${frame}`);
/** Frames that exist for a move in this style; generation may be partial. */
export function framesOf(dir: string, name: MoveName): (1 | 2)[] {
	const { id, frames } = MOVES[name];
	return ([1, 2] as const).filter((f) => f <= frames && has(dir, id, f));
}
