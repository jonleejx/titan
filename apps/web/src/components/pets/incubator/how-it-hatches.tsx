// What a special egg (#5430) asks before it hatches: a time, or the tasks of
// its contract. Shown with its odds, wherever those are.
import {
	SPECIAL_EGGS,
	type SpecialEggKey,
} from "@hype/contracts/pets/special-eggs";
import { ClockIcon, ScrollTextIcon } from "lucide-react";

import { hoursWords } from "./egg-words";

export function HowItHatches({ egg }: { egg: SpecialEggKey }) {
	const rules = SPECIAL_EGGS[egg];
	if (rules.kind === "incubator") {
		return (
			<p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
				<ClockIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
				<span>
					Hatches after <strong>{hoursWords(rules.hours)}</strong> in the
					incubator, also while you are away.
				</span>
			</p>
		);
	}
	const { name, tasks } = rules.contract;
	return (
		<div className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
			<ScrollTextIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
			<div className="min-w-0 space-y-1">
				<p>
					Hatches when you finish its contract, <strong>{name}</strong>, on our
					servers. There is no time limit.
				</p>
				<ul className="list-disc pl-4 text-muted-foreground">
					{tasks.map(({ description }) => (
						<li key={description}>{description}</li>
					))}
				</ul>
			</div>
		</div>
	);
}
