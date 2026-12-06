// Fixed representative data: no exercise names, records, or permissions come from the app.
export const muscles = [
	"Chest",
	"Quadriceps",
	"Back",
	"Shoulders",
	"Hamstrings",
	"Glutes",
	"Core",
	"Triceps",
	"Biceps",
	"Calves",
];
export const equipment = [
	"Barbell",
	"Dumbbell",
	"Cable",
	"Machine",
	"Bodyweight",
	"Landmine",
];
export const categories = ["Strength", "Stretching", "Cardio"];
export const levels = ["Beginner", "Intermediate", "Expert"];
export const gyms = {
	"Home gym": ["Dumbbell", "Bodyweight"],
	"Northside Barbell (Default)": [
		"Barbell",
		"Dumbbell",
		"Cable",
		"Machine",
		"Bodyweight",
		"Landmine",
	],
};

const benchHistory = [
	["2026-02-17", 184, false, "155 lb × 6 reps"],
	["2026-02-23", 198, false, "165 lb × 6 reps"],
	["2026-03-05", 193, false, "165 lb × 5 reps"],
	["2026-03-12", null, false, "No completed weighted set"],
	["2026-03-23", 205, false, "175 lb × 5 reps"],
	["2026-03-27", 221.7, true, "190 lb × 5 reps"],
	["2026-04-08", 212.5, false, "187.5 lb × 4 reps"],
];
const catalog = [
	[
		"Barbell bench press",
		"Barbell",
		"Chest",
		"Intermediate",
		"press",
		["Triceps", "Shoulders"],
		[
			"Lie back with your feet flat and grip the bar just outside shoulder width.",
			"Lower the bar toward the middle of your chest under control.",
			"Press the bar back up until your arms are straight.",
		],
		benchHistory,
		"Push",
		"Compound",
	],
	[
		"Barbell back squat",
		"Barbell",
		"Quadriceps",
		"Intermediate",
		"squat",
		["Glutes"],
		[
			"Set the bar across your upper back and stand with feet about shoulder-width apart.",
			"Bend your knees and hips to lower, then stand back up.",
		],
		[["2026-04-06", 245, true, "210 lb × 5 reps"]],
		"Push",
		"Compound",
	],
	[
		"Incline dumbbell press",
		"Dumbbell",
		"Chest",
		"Intermediate",
		"press",
		["Shoulders", "Triceps"],
		[
			"Start with dumbbells at chest height on an incline bench.",
			"Press up and lower slowly.",
		],
		[],
		"Push",
		"Compound",
	],
	[
		"Lat pulldown",
		"Cable",
		"Back",
		"Beginner",
		"pull",
		["Biceps"],
		[
			"Hold the bar slightly wider than shoulder width.",
			"Pull the bar toward your upper chest and return under control.",
		],
		[],
		"Pull",
		"Compound",
	],
	[
		"Push-up",
		"Bodyweight",
		"Chest",
		"Beginner",
		"floor",
		["Triceps", "Core"],
		[
			"Start in a high plank with your hands under your shoulders.",
			"Lower your chest and push the floor away.",
		],
		[
			["2026-03-23", null, false, "12 reps"],
			["2026-04-08", null, false, "15 reps"],
		],
		"Push",
		"Compound",
	],
	[
		"Romanian deadlift",
		"Barbell",
		"Hamstrings",
		"Intermediate",
		"hinge",
		["Glutes", "Back"],
		[
			"Stand with the bar close to your thighs.",
			"Hinge at the hips with a slight bend in your knees, then stand tall.",
		],
		[],
		"Pull",
		"Compound",
	],
	[
		"Dumbbell lateral raise",
		"Dumbbell",
		"Shoulders",
		"Beginner",
		"raise",
		[],
		[
			"Raise the dumbbells out to the sides with soft elbows.",
			"Lower the dumbbells under control.",
		],
		[],
		"Push",
		"Isolation",
	],
	[
		"Seated cable row",
		"Cable",
		"Back",
		"Beginner",
		"pull",
		["Biceps"],
		[
			"Sit tall and draw the handle toward your ribs.",
			"Let your arms extend without rounding your upper back.",
		],
		[],
		"Pull",
		"Compound",
	],
	[
		"Leg press",
		"Machine",
		"Quadriceps",
		"Beginner",
		"press",
		["Glutes"],
		[
			"Place your feet on the platform.",
			"Lower the platform under control and press it away.",
		],
		[],
		"Push",
		"Compound",
	],
	[
		"Plank",
		"Bodyweight",
		"Core",
		"Beginner",
		"floor",
		[],
		[
			"Rest on your forearms and toes.",
			"Hold a straight line from head to heels.",
		],
		[],
		"Static",
		"Compound",
	],
	[
		"Pike push-up",
		"Bodyweight",
		"Shoulders",
		"Expert",
		"floor",
		["Triceps"],
		[
			"Start with your hips high and your hands on the floor.",
			"Bend your elbows, then press back up.",
		],
		[],
		"Push",
		"Compound",
	],
	[
		"Walking lunge",
		"Bodyweight",
		"Glutes",
		"Beginner",
		"squat",
		["Quadriceps"],
		[
			"Step forward and bend both knees.",
			"Push through the front foot and step into the next lunge.",
		],
		[],
		"Push",
		"Compound",
	],
	[
		"Standing hamstring stretch",
		"Bodyweight",
		"Hamstrings",
		"Beginner",
		"hinge",
		[],
		["Set one heel in front of you and hinge at the hips."],
		[],
		"Static",
		"",
		"Stretching",
	],
	[
		"Jumping jack",
		"Bodyweight",
		"Calves",
		"Beginner",
		"raise",
		["Shoulders"],
		[
			"Jump your feet apart as your arms rise, then return to the starting position.",
		],
		[],
		"",
		"",
		"Cardio",
	],
	[
		"Half-kneeling landmine press",
		"Landmine",
		"Shoulders",
		"Intermediate",
		"",
		["Core", "Triceps"],
		[
			"Kneel on one knee and hold the end of the bar near your shoulder.",
			"Press the bar up and forward, then lower it under control.",
		],
		[],
		"Push",
		"Compound",
		"Strength",
		true,
	],
];

export function freshCatalog() {
	return catalog.map(
		(
			[
				name,
				gear,
				muscle,
				level,
				art,
				secondary,
				steps,
				history,
				force,
				mechanic,
				category = "Strength",
				custom = false,
			],
			i,
		) => ({
			id: `sample-${i + 1}`,
			name,
			gear,
			primary: [muscle],
			level,
			art,
			secondary: [...secondary],
			steps: [...steps],
			history,
			force,
			mechanic,
			category,
			custom,
		}),
	);
}

// Original decorative silhouettes, used in place of actual library photos.
const drawings = {
	press: [
		"M20 45h51m-45 0-5 11m43-11 5 11m2-13 11 7 2 8h8 M34 40h29l11 4m-28-3 8-16 7 1 M38 23h39m-35-7v14m31-14v14",
		29,
		39,
	],
	squat: [
		"M20 57h57m-33-34 10 18 17 2-12 14H48m6-16-16 8 5 8h9m-4-26 16-8 M23 24h56m-49-6v12m42-12v12",
		47,
		15,
	],
	pull: [
		"M25 54h51m-46 1V12h39v9m-12 0h25m-15 9 11-9m-11 9-4 16 13 1 6 8h9m-34-7h14m-14 0v7m6-23-5-7",
		61,
		28,
	],
	floor: [
		"M10 56h78m-64-5 17-13 24-6m-5 3 10 7-4 13h12m-13-23 8 1m-52 20h8",
		76,
		26,
	],
	hinge: [
		"M23 56h62m-39-1 2-19 20-14m-20 14 14 7-2 12h11m-3-33 1 20m-14 1h30m-26-5v10m22-10v10",
		73,
		18,
	],
	raise: [
		"M25 57h48m-25-1 5-17 5 17h9m-14-18V22m0 4-19 8m19-8 20 4m-43 1 7 6m33-9 6 5",
		53,
		14,
	],
};

export function illustration(art, pose = 0) {
	const d = drawings[art];
	if (!d) return null;
	const [path, cx, cy] = d;
	return `<svg viewBox="0 0 100 66" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g${pose ? ' transform="translate(100 0) scale(-1 1)"' : ""}><path d="${path}"/><circle cx="${cx}" cy="${cy}" r="4"/></g></svg>`;
}
