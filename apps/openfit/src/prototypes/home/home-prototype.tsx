// Throwaway: compare three treatments of `/`, with fixture-only guest and dashboard states.
import * as Dialog from "@radix-ui/react-dialog";
import {
	ArrowDown,
	ArrowLeft,
	ArrowRight,
	BarChart3,
	CalendarDays,
	Check,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	ClipboardList,
	Dumbbell,
	House,
	Layers3,
	LockKeyhole,
	Play,
	Plus,
	SlidersHorizontal,
	TrendingUp,
	Trophy,
	X,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./home.css";

const variants = ["A", "B", "C"] as const;
const labels = {
	A: "Lift first",
	B: "Training journal",
	C: "Progress overview",
};
const views = {
	guest: "Guest",
	dashboard: "Dashboard",
	active: "Active workout",
	unscheduled: "Nothing scheduled",
	empty: "First workout",
	checking: "Checking session",
};
const themes = { system: "System", light: "Light", dark: "Dark" };
type Variant = (typeof variants)[number];
type View = keyof typeof views;
type Theme = keyof typeof themes;
const query = new URLSearchParams(location.search);
const route = location.pathname.replace(/\/$/, "") || "/";
const isDevelopment = import.meta.env.DEV;
const workoutPreview = route === "/workout";

function pick<T extends string>(
	values: readonly T[],
	value: string | null,
	fallback: T,
): T {
	return values.find((item) => item === value) ?? fallback;
}

const scheduled = [
	{
		key: "upper",
		name: "Upper Body A",
		routine: "4-Day Strength",
		exercises: 5,
		sets: 16,
	},
	{
		key: "lower",
		name: "Lower Body A",
		routine: "Strength Foundations",
		exercises: 4,
		sets: 12,
	},
];
const recent = [
	{
		name: "Lower Body B",
		date: "Sat, May 16",
		duration: "48 min",
		sets: 14,
		records: 1,
	},
	{
		name: "Upper Body B",
		date: "Thu, May 14",
		duration: "42 min",
		sets: 16,
		records: 0,
	},
	{
		name: "Lower Body A",
		date: "Tue, May 12",
		duration: "51 min",
		sets: 12,
		records: 0,
	},
];
const volume = [
	{ date: "Apr 13", amount: 1800 },
	{ date: "Apr 20", amount: 2400 },
	{ date: "Apr 27", amount: 1600 },
	{ date: "May 4", amount: 2800 },
	{ date: "May 11", amount: 3200 },
	{ date: "May 18", amount: 4400 },
];
const destinations = [
	{ href: "/", label: "Dashboard", icon: House },
	{ href: "/routines", label: "Routines", icon: Layers3 },
	{ href: "/exercises", label: "Exercises", icon: Dumbbell },
	{ href: "/logs", label: "Logs", icon: CalendarDays },
];

type Frame = {
	view: View;
	active: boolean;
	empty: boolean;
	sessionKey: string;
	sessionName: string;
	href: (path: string, overrides?: Record<string, string>) => string;
};

function Brand() {
	return (
		<span className="brand">
			<span className="brand-mark">
				<svg viewBox="0 0 48 48" aria-hidden="true" fill="currentColor">
					<path d="M13 24h22" stroke="currentColor" strokeWidth="4" />
					<rect x="8" y="14" width="10" height="20" rx="4" />
					<rect x="30" y="14" width="10" height="20" rx="4" />
				</svg>
			</span>
			OpenFit
		</span>
	);
}

function NavLinks({ frame }: { frame: Frame }) {
	return destinations.map(({ href, label, icon: Icon }) => (
		<a
			key={href}
			href={frame.href(href)}
			aria-current={href === route ? "page" : undefined}
		>
			<Icon size={19} />
			{label}
		</a>
	));
}

function Resume({ frame, solid = false }: { frame: Frame; solid?: boolean }) {
	return (
		<a
			className={`button ${solid ? "primary" : "secondary"}`}
			href={frame.href("/workout", { from: route })}
		>
			<Play size={16} />
			Resume workout
		</a>
	);
}

function Shell({
	frame,
	theme,
	setTheme,
}: {
	frame: Frame;
	theme: Theme;
	setTheme: (theme: Theme) => void;
}) {
	const signedIn = frame.view !== "guest" && frame.view !== "checking";
	return (
		<>
			<header className="shell">
				<div className="wrap shell-inner">
					<a
						className="home-link"
						href={frame.href("/")}
						aria-label={signedIn ? "OpenFit dashboard" : "OpenFit home"}
					>
						<Brand />
					</a>
					{signedIn ? (
						<>
							<nav className="desktop-nav" aria-label="Primary navigation">
								<NavLinks frame={frame} />
							</nav>
							<div className="shell-end">
								{frame.active && !workoutPreview && (
									<div className="desktop-resume">
										<Resume frame={frame} />
									</div>
								)}
								<details className="account">
									<summary className="button secondary" aria-label="Account">
										AM
										<ChevronDown size={14} />
									</summary>
									<div className="account-panel card">
										<a className="button ghost" href={frame.href("/profile")}>
											Profile
										</a>
										<label>
											Theme
											<select
												value={theme}
												onChange={(e) => setTheme(e.target.value as Theme)}
											>
												{Object.entries(themes).map(([key, label]) => (
													<option key={key} value={key}>
														{label}
													</option>
												))}
											</select>
										</label>
										<a
											className="button ghost"
											href={frame.href("/", { view: "guest" })}
										>
											Sign out
										</a>
									</div>
								</details>
							</div>
						</>
					) : (
						frame.view === "guest" && (
							<div className="guest-links">
								<a
									className="button ghost guest-library"
									href={frame.href("/exercises")}
								>
									Exercises
								</a>
								{route !== "/signin" && (
									<a
										className={`button ${route === "/" ? "secondary" : "primary"}`}
										href={frame.href("/signin")}
									>
										Sign in
									</a>
								)}
							</div>
						)
					)}
				</div>
			</header>
			{signedIn && !workoutPreview && (
				<div className="mobile-dock">
					{frame.active && (
						<div className="mobile-resume">
							<Resume frame={frame} solid />
						</div>
					)}
					<nav className="mobile-nav" aria-label="Primary navigation">
						<NavLinks frame={frame} />
					</nav>
				</div>
			)}
		</>
	);
}

const steps = [
	{
		icon: Layers3,
		title: "Plan your training",
		text: "Build reusable routines around the exercises you do.",
	},
	{
		icon: ClipboardList,
		title: "Log as you lift",
		text: "Record weights, reps, and sets as you go.",
	},
	{
		icon: TrendingUp,
		title: "See what’s changing",
		text: "Look back at sessions, weekly volume, and personal records.",
	},
];

function LoginActions({ frame }: { frame: Frame }) {
	return (
		<div className="actions guest-actions">
			<a className="button primary" href={frame.href("/signin")}>
				Sign in <ArrowRight size={17} />
			</a>
			<a className="button ghost" href={frame.href("/exercises")}>
				Browse exercises
			</a>
		</div>
	);
}

function Features({ journal = false }: { journal?: boolean }) {
	return (
		<section
			className={journal ? "feature-story" : "feature-strip"}
			aria-label="What you can do with OpenFit"
		>
			{steps.map(({ icon: Icon, title, text }, index) => (
				<article key={title}>
					<span className="tile">
						<Icon size={20} />
					</span>
					<div>
						{journal && <p className="eyebrow">Step {index + 1}</p>}
						<h2>{title}</h2>
						<p>{text}</p>
					</div>
				</article>
			))}
		</section>
	);
}

function LoggingPreview() {
	return (
		<div className="demo-stage">
			<div className="demo-sheet card">
				<div className="demo-heading">
					<span className="tile">
						<Dumbbell size={20} />
					</span>
					<div>
						<p className="eyebrow">Example workout</p>
						<h2>Upper Body A</h2>
					</div>
				</div>
				<div className="demo-well">
					<h3>Barbell bench press</h3>
					<table>
						<thead>
							<tr>
								<th>Set</th>
								<th>Weight</th>
								<th>Reps</th>
								<th>Status</th>
							</tr>
						</thead>
						<tbody>
							<tr>
								<th>1</th>
								<td>60 kg</td>
								<td>8</td>
								<td>
									<span className="badge complete">
										<Check size={12} />
										Logged
									</span>
								</td>
							</tr>
							<tr>
								<th>2</th>
								<td>60 kg</td>
								<td>8</td>
								<td>
									<span className="badge active">Next</span>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
				<span className="demo-note">
					<LockKeyhole size={15} />
					Self-hosted workout tracking
				</span>
			</div>
		</div>
	);
}

function GuestHome({ variant, frame }: { variant: Variant; frame: Frame }) {
	if (variant === "B")
		return (
			<main className="wrap guest-page journal-guest" id="main">
				<section className="journal-hero">
					<span className="badge active">Your self-hosted training log</span>
					<h1>
						Give every workout
						<br className="wide-break" /> a place to go.
					</h1>
					<p>
						Keep your routines, logged sets, and training history together in
						OpenFit.
					</p>
					<LoginActions frame={frame} />
					<a className="story-link" href="#how">
						<ArrowDown size={15} />
						How it works
					</a>
				</section>
				<div id="how">
					<Features journal />
				</div>
			</main>
		);
	if (variant === "C")
		return (
			<main className="wrap guest-page progress-guest" id="main">
				<section className="progress-hero card">
					<div>
						<p className="eyebrow">Self-hosted workout tracking</p>
						<h1>See the progress behind every rep.</h1>
						<p>
							Build a routine, log your sets, and see how your training adds up
							over time.
						</p>
						<LoginActions frame={frame} />
					</div>
					<VolumeCard example />
				</section>
				<Features />
			</main>
		);
	return (
		<main className="wrap guest-page lift-guest" id="main">
			<section className="lift-hero">
				<div>
					<span className="badge active">Self-hosted workout tracking</span>
					<h1>
						Your training.
						<br className="wide-break" /> Your terms.
					</h1>
					<p>
						Plan routines, log sets at the gym, and see your progress in one
						training log.
					</p>
					<LoginActions frame={frame} />
				</div>
				<LoggingPreview />
			</section>
			<Features />
		</main>
	);
}

function Overlay({
	title,
	description,
	trigger,
	children,
}: {
	title: string;
	description: string;
	trigger: ReactNode;
	children: ReactNode;
}) {
	return (
		<Dialog.Root>
			<Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
			<Dialog.Portal>
				<Dialog.Overlay className="scrim" />
				<Dialog.Content className="sheet">
					<div className="section-heading">
						<Dialog.Title>{title}</Dialog.Title>
						<Dialog.Close className="button ghost icon-btn" aria-label="Close">
							<X size={19} />
						</Dialog.Close>
					</div>
					<Dialog.Description>{description}</Dialog.Description>
					{children}
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

function NewWorkout({
	frame,
	outline = false,
}: {
	frame: Frame;
	outline?: boolean;
}) {
	return (
		<Overlay
			title="New workout"
			description="Start from a routine or begin with an empty workout. This is a preview; nothing is saved."
			trigger={
				<button
					type="button"
					className={`button ${outline ? "secondary" : "primary"}`}
				>
					<Plus size={17} />
					New workout
				</button>
			}
		>
			<div className="sheet-actions">
				{!frame.empty &&
					scheduled.map((workout) => (
						<a
							className="button secondary"
							key={workout.key}
							href={frame.href("/workout", {
								view: "active",
								session: workout.key,
							})}
						>
							Use {workout.name}
						</a>
					))}
				<a
					className="button primary"
					href={frame.href("/workout", {
						view: "active",
						session: "new",
						...(frame.empty ? { first: "1" } : {}),
					})}
				>
					Start empty workout <ArrowRight size={16} />
				</a>
			</div>
		</Overlay>
	);
}

function WorkoutActions({
	frame,
	featured = false,
}: {
	frame: Frame;
	featured?: boolean;
}) {
	if (frame.empty && !frame.active)
		return (
			<section
				className={`launch card ${featured ? "featured" : ""}`}
				aria-labelledby="workout-heading"
			>
				<div className="section-heading">
					<div>
						<p className="eyebrow">Start training</p>
						<h2 id="workout-heading">Log your first workout</h2>
						<p>Start empty, or create a routine to reuse next time.</p>
					</div>
				</div>
				<div className="actions">
					<NewWorkout frame={frame} />
					<a className="button ghost" href={frame.href("/routines")}>
						Browse routines <ChevronRight size={15} />
					</a>
				</div>
			</section>
		);
	const today = frame.empty || frame.view === "unscheduled" ? [] : scheduled;
	return (
		<section
			className={`launch card ${featured ? "featured" : ""}`}
			aria-labelledby="workout-heading"
		>
			<div className="section-heading launch-heading">
				<div>
					<p className="eyebrow">Monday, May 18</p>
					<h2 id="workout-heading">Today’s workouts</h2>
				</div>
				{!featured && !frame.active && <NewWorkout frame={frame} />}
			</div>
			{frame.active && (
				<div className="current-workout">
					<span className="tile progress-tile">
						<Play size={18} />
					</span>
					<div>
						<p className="eyebrow">In progress</p>
						<strong>{frame.sessionName}</strong>
					</div>
					<div className="workout-card-action">
						<Resume frame={frame} solid />
					</div>
				</div>
			)}
			{today.length === 0 && !frame.active && (
				<p className="small-note">No workouts scheduled for today.</p>
			)}
			{today.length > 0 && (
				<ul className="scheduled">
					{today.map((workout, i) => {
						const current = frame.active && frame.sessionKey === workout.key;
						return (
							<li key={workout.key}>
								<span className="tile scheduled-icon">
									<ClipboardList size={19} />
								</span>
								<div className="row-copy">
									<strong>{workout.name}</strong>
									<small>
										{workout.routine} · {workout.exercises} exercises ·{" "}
										{workout.sets} sets
									</small>
								</div>
								{current ? (
									<span className="badge progress">In progress</span>
								) : frame.active ? (
									<button type="button" className="button secondary" disabled>
										Start<span className="sr-only"> {workout.name}</span>
									</button>
								) : (
									<a
										className={`button ${featured && i === 0 ? "primary" : "secondary"}`}
										href={frame.href("/workout", {
											view: "active",
											session: workout.key,
										})}
									>
										Start<span className="sr-only"> {workout.name}</span>
										<ArrowRight size={15} />
									</a>
								)}
							</li>
						);
					})}
				</ul>
			)}
			{frame.active &&
				today.some((workout) => workout.key !== frame.sessionKey) && (
					<p className="small-note">
						Finish the active workout before starting another.
					</p>
				)}
			<div className="launch-foot actions">
				{featured && !frame.active && (
					<NewWorkout frame={frame} outline={today.length > 0} />
				)}
				<a className="button ghost" href={frame.href("/routines")}>
					Browse routines <ChevronRight size={15} />
				</a>
			</div>
		</section>
	);
}

function Recent({
	frame,
	journal = false,
}: {
	frame: Frame;
	journal?: boolean;
}) {
	return (
		<section
			className={`recent-section ${journal ? "timeline" : ""}`}
			aria-labelledby="recent-heading"
		>
			<div className="section-heading">
				<h2 id="recent-heading">Recent workouts</h2>
				{!frame.empty && (
					<a className="button ghost" href={frame.href("/logs")}>
						View logs <ChevronRight size={15} />
					</a>
				)}
			</div>
			{frame.empty ? (
				<article className="card empty-card">
					<span className="tile">
						<CalendarDays size={20} />
					</span>
					<h3>No workouts yet</h3>
					<p>Completed sessions will appear here.</p>
				</article>
			) : (
				<ol className="recent-list">
					{recent.map((workout) => (
						<li key={workout.date}>
							{journal && <time>{workout.date}</time>}
							<Overlay
								title={workout.name}
								description={`Completed ${workout.date}. Sample workout details.`}
								trigger={
									<button
										type="button"
										className="recent-row card"
										aria-label={`View ${workout.name}, ${workout.date}`}
									>
										{!journal && (
											<span className="tile">
												<Dumbbell size={19} />
											</span>
										)}
										<span className="row-copy">
											<strong>{workout.name}</strong>
											<small>
												{!journal && `${workout.date} · `}
												{workout.duration} · {workout.sets} sets
											</small>
										</span>
										{workout.records > 0 && (
											<span className="badge progress">1 PR</span>
										)}
										<ChevronRight size={17} />
									</button>
								}
							>
								<dl className="stats detail-stats">
									<div>
										<dt>Duration</dt>
										<dd>{workout.duration}</dd>
									</div>
									<div>
										<dt>Sets</dt>
										<dd>{workout.sets}</dd>
									</div>
									<div>
										<dt>Records</dt>
										<dd>{workout.records}</dd>
									</div>
								</dl>
								<a className="button secondary" href={frame.href("/logs")}>
									View logs <ArrowRight size={16} />
								</a>
							</Overlay>
						</li>
					))}
				</ol>
			)}
		</section>
	);
}

function VolumeCard({ example = false }: { example?: boolean }) {
	return (
		<article className={`card volume-card ${example ? "example" : ""}`}>
			<div className="section-heading">
				<h3>Weekly volume</h3>
				{example && <span className="badge active">Example data</span>}
			</div>
			<p className="metric">
				4,400 <span>kg</span>
			</p>
			<p className="quiet">Week of May 18</p>
			<div
				className="bars"
				role="img"
				aria-label={`Weekly volume in kg: ${volume.map((week) => `${week.date}: ${week.amount.toLocaleString("en-US")}`).join("; ")}`}
			>
				{volume.map((week, i) => (
					<div className="bar-column" key={week.date} aria-hidden="true">
						<i
							className={i === volume.length - 1 ? "last" : ""}
							style={{ height: `${(week.amount / 4400) * 100}%` }}
						/>
					</div>
				))}
			</div>
			<div className="chart-dates" aria-hidden="true">
				<span>Apr 13</span>
				<span>May 18</span>
			</div>
		</article>
	);
}

function Analytics({ frame }: { frame: Frame }) {
	return (
		<section className="analytics" aria-labelledby="analytics-heading">
			<div className="section-heading">
				<h2 id="analytics-heading">Progress &amp; analytics</h2>
			</div>
			{frame.empty ? (
				<article className="card empty-card">
					<span className="tile">
						<BarChart3 size={20} />
					</span>
					<h3>No progress data yet</h3>
					<p>
						Complete weighted workouts to see volume, muscle group balance, and
						personal records.
					</p>
				</article>
			) : (
				<div className="analytics-grid">
					<VolumeCard />
					<article className="card support-card">
						<h3>Muscle group balance</h3>
						<dl className="balance">
							<div>
								<dt>Legs</dt>
								<dd>40%</dd>
							</div>
							<div>
								<dt>Back</dt>
								<dd>35%</dd>
							</div>
							<div>
								<dt>Chest</dt>
								<dd>25%</dd>
							</div>
						</dl>
					</article>
					<article className="card support-card records-card">
						<h3>Personal records</h3>
						<Overlay
							title="Barbell deadlift"
							description="Sample exercise history handoff. Chart and detail interactions are a separate design decision."
							trigger={
								<button type="button" className="recent-row pr-row">
									<span className="tile progress-tile">
										<Trophy size={18} />
									</span>
									<span className="row-copy">
										<strong>Barbell deadlift</strong>
										<small>120 kg · May 16</small>
									</span>
									<ChevronRight size={17} />
								</button>
							}
						>
							<p>
								<strong>120 kg</strong> · Sat, May 16
							</p>
						</Overlay>
					</article>
				</div>
			)}
		</section>
	);
}

function Stats({ empty }: { empty: boolean }) {
	return (
		<dl className="stats overview-stats card" aria-label="Training summary">
			{[
				["Sessions this week", 0],
				["Total sessions", 24],
				["Day streak", 0],
				["Routines", 4],
			].map(([label, value]) => (
				<div key={label}>
					<dt>{label}</dt>
					<dd>{empty ? 0 : value}</dd>
				</div>
			))}
		</dl>
	);
}

function Dashboard({ variant, frame }: { variant: Variant; frame: Frame }) {
	const heading = (
		<div className="page-heading">
			<p className="eyebrow">Training home</p>
			<h1>Dashboard</h1>
		</div>
	);
	if (variant === "B")
		return (
			<main className="wrap dashboard journal-dashboard" id="main">
				{heading}
				<WorkoutActions frame={frame} />
				<div className="dashboard-body">
					<Recent frame={frame} journal />
					<div className="side-stack">
						<Stats empty={frame.empty} />
						<Analytics frame={frame} />
					</div>
				</div>
			</main>
		);
	if (variant === "C")
		return (
			<main className="wrap dashboard progress-dashboard" id="main">
				{heading}
				<WorkoutActions frame={frame} />
				<Stats empty={frame.empty} />
				<div className="dashboard-body">
					<Analytics frame={frame} />
					<Recent frame={frame} />
				</div>
			</main>
		);
	return (
		<main className="wrap dashboard lift-dashboard" id="main">
			{heading}
			<WorkoutActions frame={frame} featured />
			<div className="dashboard-body">
				<div className="side-stack">
					<Recent frame={frame} />
					<Stats empty={frame.empty} />
				</div>
				<Analytics frame={frame} />
			</div>
		</main>
	);
}

function Handoff({ frame }: { frame: Frame }) {
	if (route === "/signin")
		return (
			<main className="wrap handoff" id="main">
				<article className="card">
					<p className="eyebrow">Login flow handoff · /signin</p>
					<h1>Sign in to OpenFit</h1>
					<p>
						This preview stops at the Login flow. OpenFit’s configured sign-in
						choices and registration opportunities belong there, not on the
						landing page.
					</p>
					<a className="button secondary" href={frame.href("/")}>
						<ArrowLeft size={16} />
						Back to OpenFit
					</a>
				</article>
			</main>
		);
	if (workoutPreview) {
		const origin =
			destinations.find(({ href }) => href === query.get("from")) ??
			destinations[0];
		return (
			<main className="wrap handoff" id="main">
				<article className="card">
					<a
						className="button ghost"
						href={frame.href(origin.href, { view: "active" })}
					>
						<ArrowLeft size={16} />
						Back to {origin.label}
					</a>
					<p className="eyebrow">Active workout handoff · /workout</p>
					<h1>{frame.sessionName}</h1>
					<p>
						Leaving this screen keeps the sample workout running. The workout
						logging screen is a separate design decision.
					</p>
				</article>
			</main>
		);
	}
	const title =
		destinations.find(({ href }) => href === route)?.label ?? "Profile";
	return (
		<main className="wrap handoff" id="main">
			<article className="card">
				<p className="eyebrow">Page handoff · {route}</p>
				<h1>{title}</h1>
				<p>
					{route === "/exercises" && frame.view === "guest"
						? "The exercise library is available without signing in."
						: "This page is outside the home design study."}
				</p>
				<a className="button secondary" href={frame.href("/")}>
					<ArrowLeft size={16} />
					{frame.view === "guest" ? "Back to OpenFit" : "Back to Dashboard"}
				</a>
			</article>
		</main>
	);
}

function Gallery({
	variant,
	view,
	theme,
	cycle,
	setView,
	setTheme,
}: {
	variant: Variant;
	view: View;
	theme: Theme;
	cycle: (direction: number) => void;
	setView: (view: View) => void;
	setTheme: (theme: Theme) => void;
}) {
	const [expanded, setExpanded] = useState(false);
	return (
		<aside className="gallery" aria-label="Prototype controls">
			<div className="gallery-variants">
				<button
					type="button"
					className="icon-btn"
					aria-label="Previous variant"
					onClick={() => cycle(-1)}
				>
					<ChevronLeft size={18} />
				</button>
				<div aria-live="polite">
					<small>HOME DESIGN STUDY</small>
					<strong>
						{variant} · {labels[variant]}
					</strong>
				</div>
				<button
					type="button"
					className="icon-btn"
					aria-label="Next variant"
					onClick={() => cycle(1)}
				>
					<ChevronRight size={18} />
				</button>
				<button
					type="button"
					className="icon-btn gallery-toggle"
					aria-label="View and theme options"
					aria-expanded={expanded}
					aria-controls="gallery-options"
					onClick={() => setExpanded((open) => !open)}
				>
					<SlidersHorizontal size={17} />
				</button>
			</div>
			<div
				className="gallery-options"
				id="gallery-options"
				data-expanded={expanded}
			>
				<label>
					<span>View</span>
					<select
						aria-label="View"
						value={view}
						onChange={(e) => setView(e.target.value as View)}
					>
						{Object.entries(views).map(([key, name]) => (
							<option key={key} value={key}>
								{name}
							</option>
						))}
					</select>
				</label>
				<label>
					<span>Theme</span>
					<select
						aria-label="Theme"
						value={theme}
						onChange={(e) => setTheme(e.target.value as Theme)}
					>
						{Object.entries(themes).map(([key, name]) => (
							<option key={key} value={key}>
								{name}
							</option>
						))}
					</select>
				</label>
			</div>
		</aside>
	);
}

function App() {
	const [variant, setVariant] = useState(
		pick(variants, query.get("variant"), "A"),
	);
	const [view, setView] = useState(
		pick(
			Object.keys(views) as View[],
			query.get("view"),
			workoutPreview ? "active" : "guest",
		),
	);
	const [theme, setTheme] = useState(
		pick(Object.keys(themes) as Theme[], query.get("theme"), "system"),
	);
	const active = view === "active";
	const first = active && query.get("first") === "1";
	const sessionKey = query.get("session") ?? "lower";
	const href = (path: string, overrides: Record<string, string> = {}) => {
		const params = new URLSearchParams({ variant, view, theme });
		if (active) params.set("session", sessionKey);
		if (first) params.set("first", "1");
		for (const [key, value] of Object.entries(overrides))
			params.set(key, value);
		return `${path}?${params}`;
	};
	const frame: Frame = {
		view,
		active,
		empty: view === "empty" || first,
		sessionKey,
		sessionName:
			scheduled.find(({ key }) => key === sessionKey)?.name ?? "New workout",
		href,
	};

	const cycle = useCallback((direction: number) => {
		setVariant(
			(selected) =>
				variants[
					(variants.indexOf(selected) + direction + variants.length) %
						variants.length
				],
		);
		window.scrollTo(0, 0);
	}, []);

	useEffect(() => {
		document.documentElement.dataset.theme = theme;
		const url = new URL(location.href);
		url.searchParams.set("variant", variant);
		url.searchParams.set("view", view);
		url.searchParams.set("theme", theme);
		history.replaceState(null, "", url);
	}, [variant, view, theme]);

	useEffect(() => {
		if (!isDevelopment) return;
		function arrow(event: KeyboardEvent) {
			const target = event.target;
			if (
				event.altKey ||
				event.ctrlKey ||
				event.metaKey ||
				event.shiftKey ||
				document.querySelector('[role="dialog"]') ||
				(target instanceof HTMLElement &&
					(target.isContentEditable ||
						target.closest("input, textarea, select")))
			)
				return;
			if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
				event.preventDefault();
				cycle(event.key === "ArrowLeft" ? -1 : 1);
			}
		}
		window.addEventListener("keydown", arrow);
		return () => window.removeEventListener("keydown", arrow);
	}, [cycle]);

	const dock =
		!workoutPreview && view !== "guest" && view !== "checking"
			? active
				? "active"
				: "tabs"
			: "none";
	return (
		<div className="study" data-dock={dock}>
			<a className="skip button primary" href="#main">
				Skip to content
			</a>
			<Shell frame={frame} theme={theme} setTheme={setTheme} />
			{route !== "/" ? (
				<Handoff frame={frame} />
			) : view === "checking" ? (
				<main className="wrap handoff" id="main">
					<p role="status">Checking your session…</p>
				</main>
			) : view === "guest" ? (
				<GuestHome variant={variant} frame={frame} />
			) : (
				<Dashboard variant={variant} frame={frame} />
			)}
			{isDevelopment && (
				<Gallery
					variant={variant}
					view={view}
					theme={theme}
					cycle={cycle}
					setTheme={setTheme}
					setView={(next) => {
						if (
							route !== "/" ||
							((query.has("session") || query.has("first")) && next !== view)
						)
							location.assign(
								`/?${new URLSearchParams({ variant, view: next, theme })}`,
							);
						else {
							setView(next);
							window.scrollTo(0, 0);
						}
					}}
				/>
			)}
		</div>
	);
}

const root = document.getElementById("app");
if (root) createRoot(root).render(<App />);
