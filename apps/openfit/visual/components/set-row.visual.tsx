import { QueryClientProvider } from "@tanstack/react-query";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { WorkoutSetRow } from "@/components/workoutSet/WorkoutSetRow";
import type { ExerciseLoadType } from "@/db/schema/exercise-types";
import { ListView } from "@/lib/types";
import { REPETITION_UNIT, WEIGHT_UNIT } from "@/lib/units";
import { createWorkoutSet, createWorkoutSetGroup } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import "@/styles/globals.css";

// The seeded unit names, as a lifter's set rows show them.
const { repetitions, seconds } = REPETITION_UNIT;
const { lb, bodyWeight } = WEIGHT_UNIT;

type Variant = {
	loadType: ExerciseLoadType;
	repUnit: typeof repetitions | typeof seconds;
	weightUnit: typeof lb | typeof bodyWeight;
	/** A saved rest time and RPE, or neither. */
	restAndRpe: boolean;
};

/** Every unit pair with and without rest and RPE, spread over the load types. */
const variants: Variant[] = [
	{
		loadType: "external",
		repUnit: repetitions,
		weightUnit: lb,
		restAndRpe: true,
	},
	{
		loadType: "external",
		repUnit: seconds,
		weightUnit: bodyWeight,
		restAndRpe: false,
	},
	{
		loadType: "bodyweight",
		repUnit: repetitions,
		weightUnit: bodyWeight,
		restAndRpe: true,
	},
	{
		loadType: "bodyweight",
		repUnit: seconds,
		weightUnit: lb,
		restAndRpe: false,
	},
	{
		loadType: "bodyweight",
		repUnit: seconds,
		weightUnit: bodyWeight,
		restAndRpe: true,
	},
	{
		loadType: "assisted",
		repUnit: repetitions,
		weightUnit: lb,
		restAndRpe: false,
	},
	{ loadType: "assisted", repUnit: seconds, weightUnit: lb, restAndRpe: true },
	{
		loadType: "assisted",
		repUnit: repetitions,
		weightUnit: bodyWeight,
		restAndRpe: false,
	},
];

/** Where a set row shows outside an active workout, with the room taken beside it. */
type Place = {
	view: Exclude<ListView, typeof ListView.CurrentSession>;
	/** From each edge of the viewport to the row. */
	gutter: number;
};

const layouts: { width: number; places: Place[] }[] = [
	{
		width: 320,
		// A finished workout's dialog, the narrowest the row gets.
		places: [{ view: ListView.ViewSession, gutter: 26 }],
	},
	{
		width: 440,
		places: [{ view: ListView.EditTemplate, gutter: 18 }],
	},
	{
		width: 768,
		places: [
			// A routine day beside the day list.
			{ view: ListView.EditTemplate, gutter: 147 },
			{ view: ListView.ViewSession, gutter: 60 },
		],
	},
];

function SetRow({
	view,
	index,
	variant: { loadType, repUnit, weightUnit, restAndRpe },
}: {
	view: Place["view"];
	index: number;
	variant: Variant;
}) {
	const set = createWorkoutSet({
		id: `${view}-${index}`,
		order: index,
		reps: repUnit === seconds ? 45 : 12,
		weight: weightUnit === lb ? 62.5 : 1,
		restTime: restAndRpe ? 75 : 0,
		rpe: restAndRpe ? 8.5 : null,
		exercise: { loadType },
		repetitionUnit: { name: repUnit },
		weightUnit: { name: weightUnit },
	});
	return (
		<WorkoutSetRow
			view={view}
			set={set}
			setNum={index + 1}
			units={{ repetitionUnits: [], weightUnits: [] }}
			origin={{
				owner: { type: "session", id: "session-1" },
				setGroup: createWorkoutSetGroup(),
				groupPosition: 0,
				position: index,
			}}
			// Routine days drag by a grip with a position picker.
			placement={
				view === ListView.EditTemplate
					? {
							label: `set ${index + 1}`,
							positions: [
								{ id: "first", label: "First" },
								{ id: "second", label: "Second" },
							],
							index: 0,
							moveTo: () => {},
						}
					: undefined
			}
		/>
	);
}

// Captured in Light, the default: no theme class is set.
test.for(layouts)("set rows: $width", async ({ width, places }) => {
	// Tall enough that every row fits in the element capture.
	await page.viewport(width, 2400);
	try {
		const screen = await render(
			<QueryClientProvider client={createTestQueryClient()}>
				{/* The pointer rests over the rows, and hover would tint one of them. */}
				<main className="pointer-events-none space-y-4 bg-background py-4 text-foreground">
					{places.map(({ view, gutter }) => (
						// The border is the last pixel of the gutter on each side.
						<div key={view} style={{ paddingInline: gutter - 1 }}>
							<div className="divide-y border bg-card">
								{variants.map((variant, index) => (
									<SetRow
										// biome-ignore lint/suspicious/noArrayIndexKey: the rows never move.
										key={index}
										view={view}
										index={index}
										variant={variant}
									/>
								))}
							</div>
						</div>
					))}
				</main>
			</QueryClientProvider>,
		);
		await document.fonts.ready;

		await expect
			.element(screen.getByRole("main"))
			.toMatchScreenshot(`set-rows-${width}`);
	} finally {
		await page.viewport(1280, 800);
	}
});
