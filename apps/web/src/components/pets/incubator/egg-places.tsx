"use client";

// The three places of the incubator (#5430): an incubator egg, a contract egg
// and the egg two pets of the player have. One egg fits in each.
import type { HatchPetResponse, OwnPet } from "@hype/contracts/pets/api";
import type { BredEgg } from "@hype/contracts/pets/breeding-api";
import { SHOP_EGG_IMAGE } from "@hype/contracts/pets/eggs";
import type {
	HatchContractProgress,
	StartedEgg,
} from "@hype/contracts/pets/incubator-api";
import { Button } from "@hype/ui/components/button";
import { cn } from "@hype/ui/lib/utils";
import { EggIcon, Undo2Icon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Count } from "@/components/contracts-hub/task-bar";
import { ConfirmButton } from "@/components/core/confirm-button";
import { ItemPicture } from "@/components/items/item-picture";
import { CountStepper } from "@/components/steps/stepper";
import { TimeLeft } from "@/components/supply/time-left";

import { useHatchBredEgg } from "../breeding/breeding-api";
import { useHatchStartedEgg, useTakeEggBack } from "./incubator-api";

/** One place: its egg, how far it is, and what the player can do. */
function Place({
	actions,
	children,
	image,
	name,
	ready = false,
	title,
}: {
	actions?: ReactNode;
	children: ReactNode;
	/** The picture of the egg; an empty place has none. */
	image: string | null;
	name: string;
	ready?: boolean;
	title: string;
}) {
	return (
		<section
			aria-label={title}
			className={cn(
				"flex flex-col gap-3 rounded-3xl bg-card p-4",
				ready && "ring-2 ring-success/60"
			)}
		>
			<div className="flex items-center gap-3 lg:flex-col lg:text-center">
				<span className="grid size-20 shrink-0 place-items-center rounded-2xl bg-tint p-2 lg:size-36">
					{image ? (
						<ItemPicture
							alt=""
							className="size-full object-contain"
							item={{ image, name }}
							preview={false}
							size={192}
						/>
					) : (
						<EggIcon
							aria-hidden
							className="size-10 text-muted-foreground/40 lg:size-16"
						/>
					)}
				</span>
				<div className="min-w-0 space-y-0.5">
					<h2 className="font-semibold text-muted-foreground text-xs">
						{title}
					</h2>
					<p className="break-words font-semibold text-lg leading-tight">
						{name}
					</p>
				</div>
			</div>
			<div className="flex-1 space-y-3 text-sm lg:text-center">{children}</div>
			{actions ? <div className="flex flex-col gap-2">{actions}</div> : null}
		</section>
	);
}

function Left({
	now,
	onReady,
	to,
}: {
	now: string;
	onReady: () => void;
	to: string;
}) {
	return (
		<p>
			<TimeLeft
				className="font-semibold text-base"
				onDone={onReady}
				serverNow={now}
				to={to}
			/>{" "}
			left
		</p>
	);
}

const Ready = () => (
	<p className="font-semibold text-success">Ready to hatch</p>
);

function ContractTasks({ contract }: { contract: HatchContractProgress }) {
	return (
		<div className="space-y-3 text-left">
			<p className="text-muted-foreground">
				<span className="font-semibold text-foreground">{contract.name}</span>.{" "}
				{contract.description}
			</p>
			<ul className="space-y-3">
				{contract.tasks.map(({ description, goal, progress }) => (
					<li className="space-y-1.5" key={description}>
						<div className="flex items-start justify-between gap-3">
							<span className="min-w-0">{description}</span>
							<Count max={goal} value={progress} />
						</div>
						<CountStepper max={goal} thin value={progress} />
					</li>
				))}
			</ul>
		</div>
	);
}

/** An egg the player started. */
export function StartedPlace({
	egg,
	now,
	onHatched,
	onReady,
	title,
}: {
	egg: StartedEgg;
	/** `now` of the answer the egg came with. */
	now: string;
	/** Without it the player can only take the egg back. */
	onHatched?: (answer: HatchPetResponse) => void;
	/** The time is over: ask the server. */
	onReady: () => void;
	title: string;
}) {
	const { contract, id, item, ready, readyAt } = egg;
	const hatch = useHatchStartedEgg(onHatched);
	const back = useTakeEggBack();
	return (
		<Place
			actions={
				<>
					{ready && onHatched ? (
						<Button
							busy={hatch.isPending || hatch.isSuccess}
							disabled={back.isPending}
							onClick={() => hatch.mutate({ id })}
						>
							<EggIcon />
							Hatch
						</Button>
					) : null}
					<ConfirmButton
						busy={back.isPending}
						confirmLabel="Take it back"
						description={
							contract
								? "The egg goes back to your inventory. What you did for its contract is lost."
								: "The egg goes back to your inventory. The time it was in here is lost."
						}
						destructive
						disabled={hatch.isPending || hatch.isSuccess}
						onConfirm={() => back.mutate({ id })}
						size="default"
						title="Take this egg back?"
						variant="ghost"
					>
						<Undo2Icon />
						Take back
					</ConfirmButton>
				</>
			}
			image={item.image}
			name={item.name}
			ready={ready}
			title={title}
		>
			{ready ? <Ready /> : null}
			{!ready && readyAt ? (
				<Left now={now} onReady={onReady} to={readyAt} />
			) : null}
			{contract ? <ContractTasks contract={contract} /> : null}
		</Place>
	);
}

function BredWait({
	egg,
	now,
	onReady,
	ready,
}: {
	egg: BredEgg;
	now: string;
	onReady: () => void;
	ready: boolean;
}) {
	return ready ? (
		<Ready />
	) : (
		<Left now={now} onReady={onReady} to={egg.readyAt} />
	);
}

/** The egg two pets have (#2017). Its own page has the parents. */
export function BredPlace({
	egg,
	now,
	onHatched,
	onReady,
}: {
	egg: BredEgg | null;
	now: string;
	onHatched: (pet: OwnPet) => void;
	onReady: () => void;
}) {
	const hatch = useHatchBredEgg(onHatched);
	const ready = egg !== null && Date.parse(egg.readyAt) <= Date.parse(now);
	return (
		<Place
			actions={
				<>
					{egg && ready ? (
						<Button
							busy={hatch.isPending || hatch.isSuccess}
							onClick={() => hatch.mutate({ eggId: egg.id })}
						>
							<EggIcon />
							Hatch
						</Button>
					) : null}
					<Button
						nativeButton={false}
						render={<Link href="/pets/breeding" />}
						variant={egg ? "ghost" : "secondary"}
					>
						{egg ? "See its parents" : "Breed two pets"}
					</Button>
				</>
			}
			image={egg ? SHOP_EGG_IMAGE : null}
			name={egg ? "The egg of your pets" : "Empty"}
			ready={ready}
			title="Bred egg"
		>
			{egg ? (
				<BredWait egg={egg} now={now} onReady={onReady} ready={ready} />
			) : (
				<p className="text-muted-foreground">
					A female and a male pet of yours can have an egg.
				</p>
			)}
		</Place>
	);
}

/** No egg of this kind is started. */
export function EmptyPlace({ text, title }: { text: string; title: string }) {
	return (
		<Place image={null} name="Empty" title={title}>
			<p className="text-muted-foreground">{text}</p>
		</Place>
	);
}
