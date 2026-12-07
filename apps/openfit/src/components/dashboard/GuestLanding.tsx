import { Link } from "@tanstack/react-router";
import {
	ArrowRight,
	Check,
	ClipboardList,
	Dumbbell,
	Layers3,
	LockKeyhole,
	TrendingUp,
} from "lucide-react";
import { type ReactNode, useId } from "react";
import { Button } from "@/components/ui/Button";

const steps = [
	{
		icon: Layers3,
		title: "Plan your training",
		text: "Build reusable routines around the exercises you do.",
	},
	{
		icon: ClipboardList,
		title: "Log as you lift",
		text: "Record weights, reps and sets as you go.",
	},
	{
		icon: TrendingUp,
		title: "See what’s changing",
		text: "Look back at sessions, weekly volume and personal records.",
	},
] as const;

const exampleSets = [
	{ set: 1, weight: "60 kg", reps: 8, logged: true },
	{ set: 2, weight: "60 kg", reps: 8, logged: false },
] as const;

/** Illustrative only: a picture of logging, not a form. */
function LoggingExample(): ReactNode {
	const titleId = useId();
	return (
		<div className="rounded-[1.5rem] border bg-accent p-3 sm:p-6 lg:p-8">
			<figure
				aria-labelledby={titleId}
				className="rounded-card border bg-card p-4 text-card-foreground"
			>
				<div className="mb-3 flex items-center gap-2">
					<span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-accent text-accent-foreground">
						<Dumbbell className="size-5" aria-hidden="true" />
					</span>
					<div className="min-w-0 flex-1">
						<p className="text-tempo-caption text-muted-foreground">
							Example workout
						</p>
						<p id={titleId} className="text-tempo-body font-bold">
							<span className="sr-only">Example workout: </span>
							Upper Body A
						</p>
					</div>
					<span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-tempo-caption text-muted-foreground">
						Sample data
					</span>
				</div>
				<div className="rounded-inset bg-muted p-2.5">
					<p className="mb-1 text-tempo-small font-bold">Barbell bench press</p>
					<table className="w-full text-left text-tempo-caption tempo-numeric">
						<thead className="text-muted-foreground">
							<tr>
								<th scope="col" className="border-b py-1.5 pe-1">
									Set
								</th>
								<th scope="col" className="border-b py-1.5 pe-1">
									Weight
								</th>
								<th scope="col" className="border-b py-1.5 pe-1">
									Reps
								</th>
								<th scope="col" className="border-b py-1.5">
									Status
								</th>
							</tr>
						</thead>
						<tbody>
							{exampleSets.map(({ set, weight, reps, logged }) => (
								<tr key={set}>
									<th
										scope="row"
										className="border-b py-1.5 pe-1 last:border-0"
									>
										{set}
									</th>
									<td className="border-b py-1.5 pe-1">{weight}</td>
									<td className="border-b py-1.5 pe-1">{reps}</td>
									<td className="border-b py-1.5">
										{logged ? (
											<span className="inline-flex items-center gap-1 rounded-full bg-completed-bg px-2 py-0.5 text-completed-fg">
												<Check className="size-3" aria-hidden="true" />
												Logged
											</span>
										) : (
											<span className="inline-flex rounded-full bg-active-bg px-2 py-0.5 text-active-fg">
												Next
											</span>
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
				<figcaption className="mt-3 flex items-center gap-1.5 text-tempo-caption text-quiet-foreground">
					<LockKeyhole className="size-4 shrink-0" aria-hidden="true" />
					Self-hosted workout tracking
				</figcaption>
			</figure>
		</div>
	);
}

/** The signed-out root: a short pitch, Sign in, public exercises and an example. */
export function GuestLanding(): ReactNode {
	return (
		<main className="mx-auto w-full max-w-(--breakpoint-xl) px-4 py-8 sm:px-6 md:py-12 lg:px-8">
			<section className="grid items-center gap-6 md:grid-cols-[1.08fr_1fr] md:gap-12">
				<div>
					<p className="inline-flex rounded-full bg-active-bg px-2.5 py-0.5 text-tempo-caption text-active-fg">
						Self-hosted workout tracking
					</p>
					<h1 className="mt-3 text-tempo-page md:text-[2.75rem] md:leading-[3.25rem]">
						Your training. <br className="hidden md:block" />
						Your terms.
					</h1>
					<p className="mt-3 max-w-prose text-tempo-body text-muted-foreground">
						Plan routines, log sets at the gym, and see your progress in one
						training log.
					</p>
					<div className="mt-5 flex flex-wrap gap-2">
						<Button asChild size="lg" className="px-4">
							<Link to="/signin">
								Sign in
								<ArrowRight aria-hidden="true" />
							</Link>
						</Button>
						<Button asChild size="lg" variant="ghost" className="px-4">
							<Link to="/exercises">Browse exercises</Link>
						</Button>
					</div>
				</div>
				<LoggingExample />
			</section>
			<section
				aria-label="What you can do with OpenFit"
				className="mt-8 grid border-t md:mt-12 md:grid-cols-3"
			>
				{steps.map(({ icon: Icon, title, text }) => (
					<article
						key={title}
						className="flex items-start gap-3 border-b py-4 last:border-b-0 md:border-b-0 md:border-s md:px-4 md:py-5 md:first:border-s-0 md:first:ps-0"
					>
						<span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-accent text-accent-foreground">
							<Icon className="size-5" aria-hidden="true" />
						</span>
						<div>
							<h2 className="text-tempo-body font-bold">{title}</h2>
							<p className="text-tempo-small text-muted-foreground">{text}</p>
						</div>
					</article>
				))}
			</section>
		</main>
	);
}

export default GuestLanding;
