// Throwaway study: three signatures over the same sample workout, weekly summary,
// and nav chrome. Switch via ?variant=field|grid|tempo. No real app mutations.
import {
	Activity,
	ArrowDownRight,
	ArrowRight,
	ArrowUpRight,
	CalendarDays,
	Check,
	ChevronLeft,
	ChevronRight,
	Clock3,
	Dumbbell,
	LayoutDashboard,
	Moon,
	Sun,
	Undo2,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./visual-direction.css";

const directions = [
	{ key: "field", title: "Field Notes", note: "A training journal" },
	{ key: "grid", title: "Power Grid", note: "A training instrument" },
	{ key: "tempo", title: "Tempo", note: "A training companion" },
] as const;

const days = [
	["Mon", true],
	["Tue", false],
	["Wed", true],
	["Thu", true],
	["Fri", false],
	["Sat", true],
	["Sun", false],
] as const;

const headings = ["Weight", "Reps"];

type Draft = { weight: string; reps: string };
type Workout = {
	draft: Draft;
	logged: Draft | null;
	update: (key: keyof Draft, value: string) => void;
	toggle: (event: FormEvent) => void;
};

function Days() {
	return (
		<ol className="days" aria-label="Training days this week">
			{days.map(([day, trained]) => (
				<li key={day} data-trained={trained}>
					<span className="day-mark" aria-hidden="true">
						{trained ? <Check size={13} strokeWidth={2.7} /> : "—"}
					</span>
					<span className="sr-only">
						{trained ? "Trained on " : "Rest on "}
					</span>
					{day}
				</li>
			))}
		</ol>
	);
}

function Stats() {
	return (
		<dl className="stats">
			<div>
				<dt>Volume</dt>
				<dd>
					9,420 <small>kg</small>
				</dd>
			</div>
			<div>
				<dt>Total reps</dt>
				<dd>186</dd>
			</div>
		</dl>
	);
}

function Chrome({ workout }: { workout: boolean }) {
	return (
		<header className="chrome">
			<div className="chrome-inner">
				<a className="wordmark" href="#overview">
					<span className="mark">
						<Activity size={20} aria-hidden="true" />
					</span>
					OpenFit
				</a>
				<nav aria-label="Sample navigation">
					<a href="#overview" aria-current={!workout ? "location" : undefined}>
						<LayoutDashboard size={17} aria-hidden="true" />{" "}
						<span>Overview</span>
					</a>
					<a href="#workout" aria-current={workout ? "location" : undefined}>
						<Dumbbell size={18} aria-hidden="true" /> <span>Workout</span>
					</a>
				</nav>
				<span className="sample-label">
					<span /> Sample data
				</span>
			</div>
		</header>
	);
}

function WorkoutClock() {
	return (
		<span className="clock">
			<Clock3 size={15} aria-hidden="true" /> 24:18
		</span>
	);
}

function History({ logged }: { logged: Draft | null }) {
	return (
		<table className="history">
			<caption className="sr-only">Logged bench press sets</caption>
			<thead>
				<tr>
					<th scope="col">Set</th>
					{headings.map((label) => (
						<th key={label} scope="col">
							{label}
						</th>
					))}
					<th scope="col">
						<span className="sr-only">Status</span>
					</th>
				</tr>
			</thead>
			<tbody>
				{[
					{ set: 1, weight: "60", reps: "8" },
					{ set: 2, weight: "60", reps: "8" },
					...(logged ? [{ set: 3, ...logged }] : []),
				].map(({ set, weight, reps }) => (
					<tr key={set}>
						<th scope="row">{set}</th>
						<td>
							{weight} <small>kg</small>
						</td>
						<td>{reps}</td>
						<td>
							<span className="logged-mark">
								<Check size={13} aria-hidden="true" />
								<span className="sr-only">Logged</span>
							</span>
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

function SetForm({ workout }: { workout: Workout }) {
	return (
		<form className="set-form" onSubmit={workout.toggle}>
			{workout.logged ? (
				<p className="set-caption" role="status">
					<Check size={16} aria-hidden="true" /> All 3 sets logged
				</p>
			) : (
				<>
					<p className="set-caption">Set 3 of 3</p>
					<div className="fields">
						<label>
							<span>Weight · kg</span>
							<input
								type="number"
								inputMode="decimal"
								min="0"
								step="any"
								value={workout.draft.weight}
								required
								onChange={(event) =>
									workout.update("weight", event.target.value)
								}
							/>
						</label>
						<label>
							<span>Reps</span>
							<input
								type="number"
								inputMode="numeric"
								min="1"
								step="1"
								value={workout.draft.reps}
								required
								onChange={(event) => workout.update("reps", event.target.value)}
							/>
						</label>
					</div>
				</>
			)}
			<button className="primary" type="submit">
				{workout.logged ? (
					<Undo2 size={18} aria-hidden="true" />
				) : (
					<Check size={20} aria-hidden="true" />
				)}
				{workout.logged ? "Undo last set" : "Log set"}
			</button>
		</form>
	);
}

function FieldNotes({ workout }: { workout: Workout }) {
	return (
		<div className="board">
			<section className="overview" id="overview" aria-labelledby="field-title">
				<div className="folio-line">
					<p className="eyebrow">The training journal</p>
					<span>16–22 NOV</span>
				</div>
				<h1 id="field-title">
					Training, <em>noted.</em>
				</h1>
				<p className="intro">A week of work, one set at a time.</p>
				<div className="field-summary">
					<div className="summary-title">
						<CalendarDays size={18} aria-hidden="true" />
						<h2>This week</h2>
					</div>
					<p className="weekly-number">
						<strong>4</strong> workouts
					</p>
					<Days />
					<Stats />
				</div>
				<a className="overview-action" href="#workout">
					Back to Upper Body <ArrowDownRight size={17} aria-hidden="true" />
				</a>
			</section>
			<section className="workout" id="workout" aria-labelledby="field-workout">
				<div className="workout-top">
					<p className="eyebrow">In the gym</p>
					<WorkoutClock />
				</div>
				<h2 id="field-workout">Upper Body</h2>
				<div className="exercise-heading">
					<span>01</span>
					<div>
						<h3>Bench press</h3>
						<p>Barbell · Chest</p>
					</div>
				</div>
				<History logged={workout.logged} />
				<SetForm workout={workout} />
			</section>
		</div>
	);
}

function PowerGrid({ workout }: { workout: Workout }) {
	return (
		<div className="board">
			<section className="overview" id="overview" aria-labelledby="grid-title">
				<div className="grid-billboard">
					<div className="grid-texture" aria-hidden="true" />
					<p className="eyebrow">Training overview / 16–22 NOV</p>
					<h1 id="grid-title">
						Work report<span>.</span>
					</h1>
					<a className="overview-action" href="#workout">
						Resume Upper Body <ArrowUpRight size={17} aria-hidden="true" />
					</a>
				</div>
				<div className="grid-summary">
					<div className="grid-metrics">
						<div>
							<h2>This week</h2>
							<p className="weekly-number">
								<strong>04</strong> workouts
							</p>
						</div>
						<Stats />
					</div>
					<Days />
				</div>
			</section>
			<section className="workout" id="workout" aria-labelledby="grid-workout">
				<div className="workout-top">
					<p className="eyebrow">
						<span className="signal-dot" /> Session active
					</p>
					<WorkoutClock />
				</div>
				<div className="grid-exercise">
					<h2 id="grid-workout">Upper Body</h2>
					<div className="exercise-heading">
						<span>01 /</span>
						<div>
							<h3>Bench press</h3>
							<p>Barbell · Chest</p>
						</div>
					</div>
				</div>
				<SetForm workout={workout} />
				<History logged={workout.logged} />
			</section>
		</div>
	);
}

function Tempo({ workout }: { workout: Workout }) {
	return (
		<div className="board">
			<section className="overview" id="overview" aria-labelledby="tempo-title">
				<p className="eyebrow">16–22 Nov · Your training</p>
				<h1 id="tempo-title">Find your rhythm.</h1>
				<p className="intro">Here’s how your week is shaping up.</p>
				<div className="tempo-summary">
					<div className="tempo-week">
						<div className="ring" aria-hidden="true">
							<Dumbbell size={30} />
						</div>
						<div>
							<h2>This week</h2>
							<p className="weekly-number">
								<strong>4</strong> workouts
							</p>
						</div>
					</div>
					<Days />
					<Stats />
				</div>
				<a className="overview-action" href="#workout">
					<span className="signal-dot" /> Upper Body in progress{" "}
					<ArrowRight size={17} aria-hidden="true" />
				</a>
			</section>
			<section className="workout" id="workout" aria-labelledby="tempo-workout">
				<div className="workout-top">
					<p className="eyebrow">
						<span className="signal-dot" /> Active workout
					</p>
					<WorkoutClock />
				</div>
				<h2 id="tempo-workout">Upper Body</h2>
				<div className="tempo-exercise">
					<div className="exercise-heading">
						<span>
							<Dumbbell size={22} aria-hidden="true" />
						</span>
						<div>
							<h3>Bench press</h3>
							<p>Barbell · Chest</p>
						</div>
					</div>
					<div
						className="set-progress"
						role="img"
						aria-label={`${workout.logged ? 3 : 2} of 3 sets logged`}
					>
						<span />
						<span />
						<span data-filled={Boolean(workout.logged)} />
					</div>
					<History logged={workout.logged} />
					<SetForm workout={workout} />
				</div>
			</section>
		</div>
	);
}

function Switcher({
	index,
	dark,
	step,
	theme,
}: {
	index: number;
	dark: boolean;
	step: (delta: number) => void;
	theme: (dark: boolean) => void;
}) {
	return (
		<aside className="switcher" aria-label="Prototype controls">
			<button
				type="button"
				onClick={() => step(-1)}
				aria-label="Previous direction"
			>
				<ChevronLeft size={20} aria-hidden="true" />
			</button>
			<div className="direction" aria-live="polite">
				<span>Study {index + 1} / 3</span>
				<strong>{directions[index].title}</strong>
			</div>
			<button type="button" onClick={() => step(1)} aria-label="Next direction">
				<ChevronRight size={20} aria-hidden="true" />
			</button>
			<fieldset className="theme-choices">
				<legend className="sr-only">Color mode</legend>
				<button
					type="button"
					onClick={() => theme(false)}
					aria-pressed={!dark}
					aria-label="Light"
					title="Light"
				>
					<Sun size={19} aria-hidden="true" />
				</button>
				<button
					type="button"
					onClick={() => theme(true)}
					aria-pressed={dark}
					aria-label="Dark"
					title="Dark"
				>
					<Moon size={18} aria-hidden="true" />
				</button>
			</fieldset>
		</aside>
	);
}

function changeParam(name: string, value: string) {
	const next = new URL(window.location.href);
	next.searchParams.set(name, value);
	window.history.replaceState(null, "", next);
	return next;
}

function nextVariant(index: number, delta: number) {
	return directions[(index + delta + directions.length) % directions.length]
		.key;
}

function VisualDirectionPrototype() {
	const [url, setUrl] = useState(() => new URL(window.location.href));
	const index = Math.max(
		0,
		directions.findIndex(({ key }) => key === url.searchParams.get("variant")),
	);
	const dark = url.searchParams.get("mode") === "dark";
	const direction = directions[index];
	const [draft, setDraft] = useState({ weight: "62.5", reps: "6" });
	const [logged, setLogged] = useState<Draft | null>(null);
	const workout: Workout = {
		draft,
		logged,
		update: (key, value) =>
			setDraft((current) => ({ ...current, [key]: value })),
		toggle: (event) => {
			event.preventDefault();
			setLogged((current) => (current ? null : draft));
		},
	};

	useEffect(() => {
		function onLocationChange() {
			setUrl(new URL(window.location.href));
		}
		function onArrow(event: KeyboardEvent) {
			if (
				!import.meta.env.DEV ||
				event.altKey ||
				event.ctrlKey ||
				event.metaKey ||
				event.shiftKey ||
				event.defaultPrevented
			)
				return;
			if (
				event.target instanceof Element &&
				event.target.closest("input, textarea, select, [contenteditable]")
			)
				return;
			if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
			event.preventDefault();
			const delta = event.key === "ArrowLeft" ? -1 : 1;
			setUrl(changeParam("variant", nextVariant(index, delta)));
		}
		window.addEventListener("keydown", onArrow);
		window.addEventListener("hashchange", onLocationChange);
		window.addEventListener("popstate", onLocationChange);
		return () => {
			window.removeEventListener("keydown", onArrow);
			window.removeEventListener("hashchange", onLocationChange);
			window.removeEventListener("popstate", onLocationChange);
		};
	}, [index]);

	return (
		<div
			className={`study theme-${direction.key} ${dark ? "is-dark" : "is-light"}`}
		>
			<Chrome workout={url.hash === "#workout"} />
			<main className="workspace">
				<div className="study-label">
					<span>OPENFIT / VISUAL STUDY</span>
					<span>{direction.note}</span>
				</div>
				{direction.key === "field" ? (
					<FieldNotes workout={workout} />
				) : direction.key === "grid" ? (
					<PowerGrid workout={workout} />
				) : (
					<Tempo workout={workout} />
				)}
			</main>
			{import.meta.env.DEV ? (
				<Switcher
					index={index}
					dark={dark}
					step={(delta) =>
						setUrl(changeParam("variant", nextVariant(index, delta)))
					}
					theme={(value) =>
						setUrl(changeParam("mode", value ? "dark" : "light"))
					}
				/>
			) : null}
		</div>
	);
}

createRoot(document.getElementById("root")!).render(
	<VisualDirectionPrototype />,
);
