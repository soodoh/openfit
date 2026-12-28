import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { ExerciseImage } from "@/components/exercises/ExerciseImage";
import { ExerciseRow } from "@/components/exercises/ExerciseRow";
import { createExerciseSummary } from "@/test/fixtures";
import "@/styles/globals.css";

// No illustration ships for a test exercise, so an inline drawing stands in
vi.mock("@/db/catalog/image-url", () => ({
	CATALOG_IMAGE_URL_PREFIX: "data:image/svg+xml,",
}));

/** Transparent and flat, in the illustrations' colours. */
const illustration = (viewBox: string) =>
	`data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">
			<rect x="20" y="14" width="104" height="8" rx="4" fill="#64748b"/>
			<circle cx="72" cy="40" r="13" fill="#b4aec8"/>
			<path d="M50 24 60 58h24l10-34h-9l-8 24H67l-8-24z" fill="#9c95b4"/>
			<rect x="60" y="56" width="24" height="36" rx="8" fill="#7c5ce6"/>
			<path d="M62 90h9l-4 44h-9zm11 0h9l4 44h-9z" fill="#b9a5f5"/>
		</svg>`,
	)}`;

const rows = [
	createExerciseSummary({
		id: "illustrated",
		name: "Pull-Up",
		catalogKey: "pull-up",
		imageUrl: illustration("0 0 144 144"),
	}),
	createExerciseSummary({
		id: "missing",
		name: "Dip",
		catalogKey: "dip",
	}),
];

/** A library row of each, and the two at the size of the details' gallery. */
function Specimen() {
	return (
		<main className="w-md space-y-4 bg-background p-4 text-foreground">
			<ul className="divide-y rounded-card border bg-card">
				{rows.map((exercise) => (
					<ExerciseRow
						key={exercise.id}
						exercise={exercise}
						summary="Back · Bodyweight · Beginner"
						showHistory={false}
						onOpen={() => {}}
					/>
				))}
			</ul>
			{[illustration("-56 0 256 144"), null].map((src) => (
				<div key={src} className="aspect-video overflow-hidden rounded-inset">
					<ExerciseImage
						src={src}
						builtIn
						alt=""
						layout="fullWidth"
						aspectRatio={16 / 9}
						fallback={null}
					/>
				</div>
			))}
		</main>
	);
}

test.each(["light", "dark"] as const)(
	"a catalog illustration and the placeholder in %s",
	async (mode) => {
		const root = document.documentElement;
		const originalClass = root.className;
		root.classList.remove("light", "dark");
		root.classList.add(mode);
		try {
			const screen = await render(<Specimen />);
			await document.fonts.ready;
			const main = screen.getByRole("main");
			// Lazy images, so wait for them to be drawn
			await expect
				.poll(() =>
					Array.from(
						main.element().querySelectorAll("img"),
						(image) => image.complete && image.naturalWidth > 0,
					),
				)
				.toEqual([true, true]);
			await expect.element(main).toMatchScreenshot(`exercise-image-${mode}`);
		} finally {
			root.className = originalClass;
		}
	},
);
