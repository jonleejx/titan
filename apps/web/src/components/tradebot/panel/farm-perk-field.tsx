"use client";

import {
	BOT_FARM_PERK_NAMES,
	BOT_FARM_PERKS,
	type BotFarmPerk,
} from "@hype/contracts/bot-farm-time";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@hype/ui/components/select";

const OPTIONS = BOT_FARM_PERKS.map((value) => ({
	label: BOT_FARM_PERK_NAMES[value],
	value,
}));

/** Which perk of `!farmshop` the farm time is for. */
export function FarmPerkField({
	onChange,
	perk,
}: {
	onChange: (perk: BotFarmPerk) => void;
	perk: BotFarmPerk;
}) {
	return (
		<div className="space-y-2">
			<p className="font-medium text-sm">For which perk</p>
			<Select
				items={OPTIONS}
				onValueChange={(value) => {
					if (value !== null) {
						onChange(value as BotFarmPerk);
					}
				}}
				value={perk}
			>
				<SelectTrigger aria-label="Farm perk" className="w-full sm:max-w-md">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{OPTIONS.map((o) => (
						<SelectItem key={o.value} value={o.value}>
							{o.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<p className="text-muted-foreground text-xs">
				Farm time works on the Idle server only: type !farmshop there. It runs
				down only while you play there with the perk on.
			</p>
		</div>
	);
}
