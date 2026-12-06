const variants = {
	A: [
		"Signal",
		"See the shape first: volume columns, shared-scale muscle bars, and a dated line through comparable sessions.",
	],
	B: [
		"Ledger",
		"Read exact numbers first: aligned rows, with the latest week and the personal best labeled in words.",
	],
	C: [
		"Dots",
		"Compare positions without fills or connecting lines: one mark per week, muscle group, or measured session.",
	],
};
const manyWeeks = [8200, 10500, 9300, 0, 11200, 15800, 13600, 7400];
const manyWeekCounts = [
	[2, 14],
	[2, 16],
	[2, 14],
	[0, 0],
	[2, 14],
	[3, 14],
	[2, 8],
	[1, 4],
];
const emptyCounts = manyWeeks.map(() => [0, 0]);
const manyMuscles = [
	["Chest", 18, 45],
	["Upper back", 14, 35],
	["Quadriceps", 7, 18],
	["Biceps", 1, 2],
];
const manyHistory = [
	["2026-02-17", 184],
	["2026-02-23", 198],
	["2026-03-05", 193],
	["2026-03-12", null],
	["2026-03-23", 205],
	["2026-03-27", 221.7, true],
	["2026-04-08", 212.5],
];
const oneHistory = [["2026-04-08", 184, true]];
const samples = {
	many: {
		weeks: manyWeeks,
		counts: manyWeekCounts,
		muscles: manyMuscles,
		history: manyHistory,
		maxWeight: 190,
		total30d: 48000,
	},
	one: {
		weeks: [0, 0, 0, 0, 0, 0, 0, 1850],
		counts: [...emptyCounts.slice(0, -1), [1, 3]],
		muscles: [["Chest", 3, 100]],
		history: oneHistory,
		maxWeight: 160,
		total30d: 1850,
	},
	none: { weeks: [], muscles: [], history: [], total30d: 0 },
	unweighted: {
		weeks: Array(8).fill(0),
		muscles: [
			["Chest", 6, 60],
			["Triceps", 4, 40],
		],
		history: [
			["2026-03-23", null],
			["2026-04-08", null],
		],
		total30d: 0,
	},
	outlier: {
		weeks: [850, 12500, 14000, 0, 21000, 18500, 1200000, 10000],
		counts: manyWeekCounts,
		muscles: manyMuscles,
		history: Array.from({ length: 18 }, (_, i) => [
			new Date(Date.UTC(2026, 1, 6 + i * 3)).toISOString().slice(0, 10),
			i === 14 ? 231.5 : 193 + i + (i % 3) * 4,
			i === 14,
		]),
		maxWeight: 200,
		total30d: 1249500,
	},
};
const date = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
	timeZone: "UTC",
});
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const fmt = (value) => number.format(value);
const compact = (value) =>
	value >= 1e6
		? `${fmt(value / 1e6)}M`
		: value >= 1e3
			? `${fmt(value / 1e3)}k`
			: fmt(value);
const weekDate = (i) => date.format(Date.UTC(2026, 1, 16 + i * 7));
const day = (value) => date.format(new Date(value));
const root = document.documentElement;
const sampleControl = document.querySelector("#sample");
const themeControl = document.querySelector("#theme");
const media = matchMedia("(prefers-color-scheme: dark)");
const specimens = document.querySelector("#specimens");
const url = new URL(location.href);
let variant = Object.hasOwn(variants, url.searchParams.get("variant"))
	? url.searchParams.get("variant")
	: "A";
sampleControl.value = Object.hasOwn(samples, url.searchParams.get("sample"))
	? url.searchParams.get("sample")
	: "many";
themeControl.value = ["light", "dark", "system"].includes(
	url.searchParams.get("theme"),
)
	? url.searchParams.get("theme")
	: "system";

const empty = (headline, hint) =>
	`<p class="empty"><b>${headline}</b>${hint}</p>`;
const metric = (label, value) =>
	`<p class="metric"><span class="caption">${label}</span><strong>${value}</strong></p>`;
const card = (title, hint, contents) =>
	`<section class="card"><header class="card-head"><h3>${title}</h3><p class="caption">${hint}</p></header>${contents}</section>`;
const table = (label, headings, rows, collapsible = false) => {
	const markup = `<table aria-label="${label}"><thead><tr>${headings.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.map(([name, ...cells]) => `<tr><th scope="row">${name}</th>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
	return collapsible
		? `<details class="details"><summary>${label}</summary>${markup}</details>`
		: markup;
};
const plot = (kind) =>
	`<svg class="plot" data-kind="${kind}" aria-hidden="true"></svg>`;
const trophy = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8m-4 0v-4m-5-14h10v7a5 5 0 0 1-10 0V3Zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4"/></svg>`;

function weekly({ weeks, counts, total30d }) {
	const heading = "Weekly volume";
	const hint = "Weight × reps · lb · last 8 weeks";
	if (!weeks.length)
		return card(
			heading,
			hint,
			empty(
				"No workouts yet",
				"Finish a workout with weighted sets to see weekly volume here.",
			),
		);
	if (!weeks.some(Boolean))
		return card(
			heading,
			hint,
			empty(
				"No weighted volume in this period",
				"Completed workouts can include sets without weight.",
			),
		);
	const end = weeks.length - 1;
	const data = table(
		"Weekly values",
		["Week of", "Volume (lb)", "Sessions", "Sets"],
		weeks.map((value, i) => [
			`${weekDate(i)}${i === end ? " · This week" : ""}`,
			fmt(value),
			...counts[i],
		]),
		variant !== "B",
	);
	const readout = `<div class="readout caption"><span>This week <b class="num">${fmt(weeks[end])} lb</b> · ${counts[end][0]} ${counts[end][0] === 1 ? "session" : "sessions"}</span><span>Peak week <b class="num">${fmt(Math.max(...weeks))} lb</b></span></div>`;
	return card(
		heading,
		hint,
		`${metric("30-day volume", `${fmt(total30d)} lb`)}${variant === "B" ? "" : plot("weeks") + readout}${data}`,
	);
}

function muscles({ muscles }) {
	const heading = "Muscle group balance";
	const hint = "Completed sets by primary muscle group · last 30 days";
	const scale =
		'<p class="scale caption" aria-hidden="true"><span>0%</span><span>100%</span></p>';
	if (!muscles.length)
		return card(
			heading,
			hint,
			empty(
				"No completed sets in this period",
				"Log sets in a workout to see their distribution.",
			),
		);
	const data =
		variant === "B"
			? table(
					"Muscle group values",
					["Group", "Sets", "Share"],
					muscles.map(([name, sets, pct]) => [name, sets, `${pct}%`]),
				)
			: `<ul class="rows">${muscles.map(([name, sets, pct]) => `<li><div class="row-label"><b>${name}</b><span class="num">${sets} ${sets === 1 ? "set" : "sets"} · ${pct}%</span></div>${variant === "A" ? `<div class="track" aria-hidden="true"><span style="width:${pct}%"></span></div>` : `<div class="range" aria-hidden="true"><span style="left:${pct}%"></span></div>`}</li>`).join("")}</ul>`;
	return card(heading, hint, data + (variant === "B" ? "" : scale));
}

function progression({ history }) {
	const heading = "Est. 1RM progression";
	const hint = "Bench press · estimated one-rep max · lb";
	if (!history.length)
		return card(
			heading,
			hint,
			empty(
				"No workout history yet",
				"Finish a workout with this exercise to start tracking progression.",
			),
		);
	const measured = history.filter(([, value]) => value !== null);
	if (!measured.length)
		return card(
			heading,
			hint,
			empty(
				"No weighted estimates yet",
				"Your sessions are still in exercise history.",
			),
		);
	const [latestDate, latestValue] = measured.at(-1);
	const best = measured.find(([, , pr]) => pr);
	const only = measured.length === 1;
	const rows = history
		.toReversed()
		.map(([when, value, pr]) => [
			`${day(when)}${pr ? " · PR" : ""}`,
			value === null ? "No estimate" : fmt(value),
		]);
	const data = table(
		"Session estimates",
		["Session date", "Est. 1RM (lb)"],
		rows,
		variant !== "B",
	);
	const readout = `<div class="readout caption">${only ? "<span>One estimate. Log another to see a trend.</span>" : ""}${best ? `<span><span class="pr-key" aria-hidden="true"></span> Est. 1RM PR <b class="num">${fmt(best[1])} lb</b> · ${day(best[0])}</span>` : ""}</div>`;
	return card(
		heading,
		hint,
		`${metric(`Latest estimate · ${day(latestDate)}`, `${fmt(latestValue)} lb`)}${!only && variant !== "B" ? plot("history") : ""}${readout}${data}`,
	);
}

function records({ history, maxWeight }) {
	const heading = "Personal records";
	const hint = "All-time best lifts across completed workouts";
	const record = history.find(([, , pr]) => pr);
	if (!record)
		return card(
			heading,
			hint,
			empty(
				"No personal records yet",
				"Log weighted sets to start tracking personal records.",
			),
		);
	return card(
		heading,
		hint,
		`<div class="pr-row"><div><span class="tag pr">${trophy} PR</span><h3>Bench press</h3><p class="caption">${day(record[0])}</p></div><div class="num"><b>${fmt(maxWeight)} lb</b><p class="caption">Est. 1RM ${fmt(record[1])} lb</p></div></div>`,
	);
}

function niceStep(max) {
	const estimate = max / 3;
	const scale = 10 ** Math.floor(Math.log10(estimate));
	return ([1, 2, 2.5, 5, 10].find((n) => n * scale >= estimate) ?? 10) * scale;
}
const svgLine = (klass, x1, y1, x2, y2) =>
	`<line class="${klass}" x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}"/>`;
const svgLabel = (x, y, label, anchor = "middle", klass = "") =>
	`<text class="${klass}" x="${x}" y="${y}" text-anchor="${anchor}">${label}</text>`;

function weeksPlot(width, { weeks }) {
	const height = 146,
		top = 12,
		base = 120,
		left = 40,
		right = width - 5;
	const step = niceStep(Math.max(...weeks));
	const max = Math.ceil(Math.max(...weeks) / step) * step;
	const y = (value) => base - (value / max) * (base - top);
	const slot = (right - left) / weeks.length;
	const barWidth = Math.min(26, slot - 7);
	const x = (i) => left + slot * (i + 0.5);
	const ticks = Array.from(
		{ length: Math.round(max / step) },
		(_, i) => (i + 1) * step,
	);
	const grid = ticks
		.map(
			(tick) =>
				`${svgLine("guide", left, y(tick), right, y(tick))}${svgLabel(left - 6, y(tick) + 4, compact(tick), "end")}`,
		)
		.join("");
	const end = weeks.length - 1;
	const axis = `${svgLine("guide", left, base, right, base)}${svgLabel(left - 6, base + 4, "0", "end")}`;
	const marks = weeks
		.map((value, i) => {
			const current = i === end;
			if (!value) return svgLine("zero", x(i) - 3, base, x(i) + 3, base);
			if (variant === "C")
				return `<circle class="${current ? "current" : "dot"}" cx="${x(i)}" cy="${y(value)}" r="4"/>`;
			const h = base - y(value);
			return `<rect class="${current && h >= 4 ? "current" : "bar"}" x="${x(i) - barWidth / 2}" y="${y(value)}" width="${barWidth}" height="${h}" rx="${Math.min(2, h / 2)}"/>`;
		})
		.join("");
	const labelIndices = width >= 340 ? [0, 2, 4, end] : [0, 3, end];
	const labels = labelIndices
		.map((i) =>
			svgLabel(
				i === end ? right : i === 0 ? left : x(i),
				141,
				weekDate(i),
				i === end ? "end" : i === 0 ? "start" : "middle",
				i === end ? "highlight-label" : "",
			),
		)
		.join("");
	return { height, contents: grid + axis + marks + labels };
}

function historyPlot(width, { history }) {
	const height = 156,
		top = 12,
		base = 129,
		left = 40,
		right = width - 10;
	const measured = history.filter(([, value]) => value !== null);
	const values = measured.map(([, value]) => value);
	const low = Math.min(...values),
		high = Math.max(...values);
	const step = Math.max(5, niceStep(high - low || 10));
	const lo = Math.max(0, Math.floor((low - step * 0.2) / step) * step);
	const hi = Math.ceil((high + step * 0.2) / step) * step;
	const start = Date.parse(history[0][0]),
		end = Date.parse(history.at(-1)[0]);
	const x = (when) =>
		start === end
			? (left + right) / 2
			: left +
				6 +
				((Date.parse(when) - start) / (end - start)) * (right - left - 12);
	const y = (value) => base - ((value - lo) / (hi - lo)) * (base - top);
	let grid = "";
	for (let tick = lo; tick <= hi; tick += step) {
		grid += svgLine(
			tick === lo ? "axis" : "guide",
			left,
			y(tick),
			right,
			y(tick),
		);
		grid += svgLabel(left - 6, y(tick) + 4, fmt(tick), "end");
	}
	const labels =
		start === end
			? svgLabel((left + right) / 2, 151, day(history[0][0]))
			: svgLabel(left, 151, day(history[0][0]), "start") +
				svgLabel(right, 151, day(history.at(-1)[0]), "end");
	let prior;
	const segments =
		variant === "A"
			? history
					.map(([when, value]) => {
						const segment =
							prior && value !== null
								? svgLine("line", ...prior, x(when), y(value))
								: "";
						prior = value === null ? undefined : [x(when), y(value)];
						return segment;
					})
					.join("")
			: "";
	const marks = measured
		.filter(([, , pr]) => !pr)
		.map(
			([when, value]) =>
				`<circle class="dot" cx="${x(when)}" cy="${y(value)}" r="3"/>`,
		)
		.join("");
	const pr = measured
		.filter(([, , record]) => record)
		.map(([when, value]) => {
			const cx = x(when),
				cy = y(value);
			return `<circle class="pr-underlay" cx="${cx}" cy="${cy}" r="8"/><path class="pr-mark" d="M${cx} ${cy - 6}l6 6-6 6-6-6z"/>`;
		})
		.join("");
	return { height, contents: grid + labels + segments + marks + pr };
}

const observer = new ResizeObserver((entries) => {
	for (const { target, contentRect } of entries) {
		const svg = target.querySelector(".plot");
		const width = Math.floor(contentRect.width);
		if (!svg || width < 100 || svg.dataset.width === String(width)) continue;
		const draw = svg.dataset.kind === "weeks" ? weeksPlot : historyPlot;
		const { height, contents } = draw(width, samples[sampleControl.value]);
		svg.dataset.width = width;
		svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
		svg.innerHTML = contents;
	}
});

function render() {
	const sample = samples[sampleControl.value];
	observer.disconnect();
	const [name, note] = variants[variant];
	document.querySelector("#variant").textContent = `${variant} · ${name}`;
	const subtitle = `<div class="specimen-head"><h2>${name}</h2><p>${note}</p></div>`;
	const analytics = !sample.weeks.length
		? card(
				"Progress &amp; analytics",
				"Dashboard",
				empty(
					"No progress data yet",
					"Complete a workout to see weekly volume, muscle group balance, and personal records.",
				),
			)
		: weekly(sample) + muscles(sample) + records(sample);
	specimens.innerHTML = `${subtitle}<div class="cards">${analytics}${progression(sample)}</div>`;
	for (const svg of specimens.querySelectorAll(".plot"))
		observer.observe(svg.closest(".card"));
	for (const [key, value] of Object.entries({
		variant,
		theme: themeControl.value,
		sample: sampleControl.value,
	}))
		url.searchParams.set(key, value);
	window.history.replaceState(null, "", url);
}

const pairs = [
	["Chart title, values", "--foreground", "--card", 4.5],
	["Supporting text", "--muted-foreground", "--card", 4.5],
	["Date / axis text", "--chart-label", "--card", 4.5],
	["Empty/record well title", "--foreground", "--muted", 4.5],
	["Empty/record well copy", "--muted-foreground", "--muted", 4.5],
	["Normal marks / current outline", "--chart-mark", "--card", 3],
	["Muscle mark on track", "--chart-mark", "--chart-track", 3],
	["Progression baseline against plot", "--chart-axis", "--card", 3],
	["Zero dash / mark on plot guide", "--chart-mark", "--chart-guide", 3],
	["PR diamond against knockout", "--chart-pr", "--card", 3],
	["PR badge text/icon", "--progress-fg", "--progress-bg", 4.5],
	["Data disclosure text", "--primary", "--card", 4.5],
	["Keyboard focus on card", "--primary", "--card", 3],
	["Keyboard focus on canvas", "--primary", "--background", 3],
	["Guide on plot (decorative)", "--chart-guide", "--card", 0],
	["Track on card (decorative)", "--chart-track", "--card", 0],
];
const luminance = (hex) =>
	hex
		.match(/[\da-f]{2}/gi)
		.map((n) => parseInt(n, 16) / 255)
		.map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
		.reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
function audit() {
	// Sample the actual CSS custom properties for each theme, then restore the selected theme before painting.
	const ratios = [false, true].map((dark) => {
		root.classList.toggle("is-dark", dark);
		const style = getComputedStyle(root);
		return pairs.map(([, a, b]) => {
			const [high, low] = [a, b]
				.map((key) => luminance(style.getPropertyValue(key).trim()))
				.sort((x, y) => y - x);
			return (high + 0.05) / (low + 0.05);
		});
	});
	document.querySelector("#audit").innerHTML =
		`<p class="hint">Opaque colors on the actual specimen surfaces. Text ≥ 4.5:1; essential graphics ≥ 3:1. Faint guides and muscle tracks are decorative: numeric labels and mark positions stand on their own.</p>${table(
			"Chart contrast by theme",
			["Pair", "Light", "Dark"],
			pairs.map(([label, , , threshold], i) => [
				label,
				...ratios.map(
					(byTheme) =>
						`${byTheme[i].toFixed(2)}${threshold && byTheme[i] < threshold ? " (fail)" : ""}`,
				),
			]),
		)}`;
}
function theme() {
	root.dataset.theme = themeControl.value;
	root.classList.toggle(
		"is-dark",
		themeControl.value === "dark" ||
			(themeControl.value === "system" && media.matches),
	);
}
function cycle(delta) {
	const order = Object.keys(variants);
	variant =
		order[(order.indexOf(variant) + delta + order.length) % order.length];
	render();
}

audit();
theme();
render();
media.addEventListener("change", theme);
sampleControl.addEventListener("change", render);
themeControl.addEventListener("change", () => {
	theme();
	render();
});
document.querySelector("#previous").addEventListener("click", () => cycle(-1));
document.querySelector("#next").addEventListener("click", () => cycle(1));
document.addEventListener("keydown", (event) => {
	if (
		event.altKey ||
		event.ctrlKey ||
		event.metaKey ||
		event.shiftKey ||
		event.target.closest("input, textarea, select, [contenteditable]")
	)
		return;
	if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
		event.preventDefault();
		cycle(event.key === "ArrowLeft" ? -1 : 1);
	}
});
