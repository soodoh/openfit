// Throwaway design study. The same tokens render the samples and feed the contrast calculator.
export const palettes = {
	violet: {
		name: "Tempo Violet",
		note: "Cool lilac layers with a violet action. Closest to the original Tempo study.",
		light: {
			background: "#F4F1FA",
			card: "#FFFFFF",
			popover: "#FFFFFF",
			muted: "#ECE7F5",
			foreground: "#251B36",
			"muted-foreground": "#544965",
			"quiet-foreground": "#675C78",
			border: "#DAD3E6",
			input: "#827593",
			ring: "#5937B4",
			primary: "#5937B4",
			"primary-hover": "#482B95",
			"primary-foreground": "#FFFFFF",
			accent: "#EBE3FF",
			"accent-foreground": "#492891",
		},
		dark: {
			background: "#191525",
			card: "#241E33",
			popover: "#302842",
			muted: "#211B2E",
			foreground: "#F6F0FF",
			"muted-foreground": "#D0C4E1",
			"quiet-foreground": "#B2A4C5",
			border: "#433954",
			input: "#8F82A6",
			ring: "#C9B4FF",
			primary: "#C9B4FF",
			"primary-hover": "#DBCCFF",
			"primary-foreground": "#291846",
			accent: "#3B2D5B",
			"accent-foreground": "#E4D8FF",
		},
	},
	teal: {
		name: "Tempo Lagoon",
		note: "Cool mineral layers with deep teal in Light and bright mint in Dark.",
		light: {
			background: "#EDF5F3",
			card: "#FFFFFF",
			popover: "#FFFFFF",
			muted: "#E3EFEC",
			foreground: "#142D29",
			"muted-foreground": "#3C5650",
			"quiet-foreground": "#506B63",
			border: "#CDDED9",
			input: "#6D827C",
			ring: "#176454",
			primary: "#176454",
			"primary-hover": "#104E42",
			"primary-foreground": "#FFFFFF",
			accent: "#D8EEE8",
			"accent-foreground": "#17574A",
		},
		dark: {
			background: "#131E1D",
			card: "#1D2B29",
			popover: "#263834",
			muted: "#192522",
			foreground: "#EDF8F4",
			"muted-foreground": "#C6DCD5",
			"quiet-foreground": "#A7C1B9",
			border: "#354B45",
			input: "#789991",
			ring: "#93E4D0",
			primary: "#93E4D0",
			"primary-hover": "#BBF3E4",
			"primary-foreground": "#14332C",
			accent: "#294A41",
			"accent-foreground": "#BDF3E4",
		},
	},
	rose: {
		name: "Tempo Clay",
		note: "Warm stone layers with a muted plum action. Softer and less obviously techy.",
		light: {
			background: "#F7F1ED",
			card: "#FFFCFA",
			popover: "#FFFFFF",
			muted: "#F1E7E2",
			foreground: "#30232A",
			"muted-foreground": "#5F4854",
			"quiet-foreground": "#705964",
			border: "#E3D2D4",
			input: "#89717D",
			ring: "#84345F",
			primary: "#84345F",
			"primary-hover": "#6B244A",
			"primary-foreground": "#FFFFFF",
			accent: "#F6E1EC",
			"accent-foreground": "#76274F",
		},
		dark: {
			background: "#20181D",
			card: "#2D2229",
			popover: "#392B34",
			muted: "#271C23",
			foreground: "#FFF2F7",
			"muted-foreground": "#E1CAD6",
			"quiet-foreground": "#C5AAB8",
			border: "#503B47",
			input: "#A38595",
			ring: "#F4B5D8",
			primary: "#F4B5D8",
			"primary-hover": "#FFD0E9",
			"primary-foreground": "#3B192F",
			accent: "#503245",
			"accent-foreground": "#FFD6EB",
		},
	},
};

const semantics = {
	light: {
		"completed-bg": "#D9F1DF",
		"completed-fg": "#166032",
		"progress-bg": "#DDEBFF",
		"progress-fg": "#164F9B",
		"warning-bg": "#FFF0CD",
		"warning-fg": "#785009",
		"destructive-bg": "#FFE4E7",
		"destructive-fg": "#9B263D",
		destructive: "#AB2944",
		"destructive-hover": "#8B1E35",
		"destructive-foreground": "#FFFFFF",
	},
	dark: {
		"completed-bg": "#223F2D",
		"completed-fg": "#A6ECB6",
		"progress-bg": "#253952",
		"progress-fg": "#B6D4FF",
		"warning-bg": "#493A22",
		"warning-fg": "#F5D391",
		"destructive-bg": "#4D2835",
		"destructive-fg": "#FFB6C4",
		destructive: "#FFB6C4",
		"destructive-hover": "#FFD1D9",
		"destructive-foreground": "#4A1727",
	},
};

export function tokensFor(palette, mode) {
	const colors = palettes[palette][mode];
	return {
		...colors,
		...semantics[mode],
		"active-bg": colors.accent,
		"active-fg": colors["accent-foreground"],
		"progress-track": colors.muted,
	};
}

export function ratio(a, b) {
	const luminance = (hex) => {
		const [r, g, b] = hex
			.slice(1)
			.match(/../g)
			.map((part) => {
				const s = parseInt(part, 16) / 255;
				return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
			});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
	return (hi + 0.05) / (lo + 0.05);
}

const surfaces = ["background", "card", "popover", "muted"];
const states = ["active", "completed", "progress", "warning", "destructive"];
const actions = [
	"primary",
	"primary-hover",
	"destructive",
	"destructive-hover",
];
export const audits = [
	{
		name: "Text on neutral layers",
		min: 4.5,
		pairs: ["foreground", "muted-foreground", "quiet-foreground"].flatMap(
			(fg) => surfaces.map((bg) => [fg, bg]),
		),
	},
	{
		name: "Action / link color as text on neutral layers",
		min: 4.5,
		pairs: ["primary", "primary-hover"].flatMap((fg) =>
			surfaces.map((bg) => [fg, bg]),
		),
	},
	{
		name: "Action labels on solid fills, including hover",
		min: 4.5,
		pairs: actions.map((bg) => [`${bg.replace("-hover", "")}-foreground`, bg]),
	},
	{
		name: "State label and icon on matching tint, or label inline on neutral layers",
		min: 4.5,
		pairs: states.flatMap((s) =>
			[`${s}-bg`, ...surfaces].map((bg) => [`${s}-fg`, bg]),
		),
	},
	{
		name: "Identifying field border against inner and outer neutral layers",
		min: 3,
		pairs: surfaces.map((bg) => ["input", bg]),
	},
	{
		name: "Solid action silhouette against neutral layers, including hover",
		min: 3,
		pairs: actions.flatMap((fg) => surfaces.map((bg) => [fg, bg])),
	},
	{
		name: "Offset focus ring against surrounding neutral layers and state tints",
		min: 3,
		pairs: [...surfaces, ...states.map((s) => `${s}-bg`)].map((bg) => [
			"ring",
			bg,
		]),
	},
	{
		name: "Progress fill against its track",
		min: 3,
		pairs: [["progress-fg", "progress-track"]],
	},
];

export function auditResults(colors) {
	return audits.map(({ name, min, pairs }) => ({
		name,
		min,
		pairs: pairs
			.map(([fg, bg]) => ({ fg, bg, ratio: ratio(colors[fg], colors[bg]) }))
			.sort((a, b) => a.ratio - b.ratio),
	}));
}
