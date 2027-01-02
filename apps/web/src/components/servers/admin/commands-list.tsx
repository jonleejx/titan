"use client";

import { Button } from "@hype/ui/components/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@hype/ui/components/table";
import { PencilIcon, Trash2Icon } from "lucide-react";
import { Fragment } from "react";

import { Panel } from "@/components/admin/kit/surface";
import { countLabel } from "@/lib/format";

import type { CommandItem } from "../types";
import type { CommandGroup } from "./commands-model";

/**
 * "[item/titan/tf2/mine]" goes to the next line after a "/", so a narrow
 * column does not cut it inside a word.
 */
function SlashBreaks({ text }: { text: string }) {
	return text.split("/").map((part, at) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text never move
		<Fragment key={at}>
			{at > 0 ? (
				<>
					/<wbr />
				</>
			) : null}
			{part}
		</Fragment>
	));
}

/**
 * The command list as one table with a heading row per category, so the
 * columns line up down the whole page. On a phone the alias sits under the
 * command and its column is hidden.
 */
export function CommandsList({
	groups,
	canEdit,
	onEdit,
	onDelete,
}: {
	groups: CommandGroup[];
	canEdit: boolean;
	onEdit: (command: CommandItem) => void;
	onDelete: (command: CommandItem) => void;
}) {
	return (
		<Panel flush>
			<Table aria-label="Chat commands by category" className="table-fixed">
				<colgroup>
					<col className="w-[40%] md:w-[22%]" />
					<col className="hidden md:table-column md:w-[26%]" />
					<col />
					{canEdit ? <col className="w-[4.75rem]" /> : null}
				</colgroup>
				<TableHeader>
					<TableRow className="hover:bg-transparent">
						<TableHead className="pl-4" scope="col">
							Command
						</TableHead>
						<TableHead className="hidden md:table-cell" scope="col">
							Alias
						</TableHead>
						<TableHead scope="col">Description</TableHead>
						{canEdit ? (
							<TableHead className="pr-3 text-right" scope="col">
								<span className="sr-only">Actions</span>
							</TableHead>
						) : null}
					</TableRow>
				</TableHeader>
				{groups.map((group) => (
					<TableBody key={group.category}>
						<TableRow className="hover:bg-transparent">
							{/* It spans the phone's columns; the empty cell adds the alias
							 * column. A wider span leaves a phone an unused column. */}
							<th
								className="px-4 pt-6 pb-2 text-left font-semibold text-base"
								colSpan={canEdit ? 3 : 2}
								scope="rowgroup"
							>
								{group.category}{" "}
								<span className="ml-1 font-normal text-muted-foreground text-sm tabular-nums">
									{countLabel(group.items.length, "command")}
								</span>
							</th>
							<TableCell className="hidden md:table-cell" />
						</TableRow>
						{group.items.map((command) => (
							<TableRow key={command.id}>
								<TableCell className="whitespace-normal break-words py-2.5 pl-4 align-top">
									<span className="font-semibold tabular-nums">
										<SlashBreaks text={command.command} />
									</span>
									{command.alias ? (
										<span className="block text-muted-foreground text-xs tabular-nums md:hidden">
											{command.alias}
										</span>
									) : null}
								</TableCell>
								<TableCell className="hidden whitespace-normal break-words py-2.5 align-top text-muted-foreground tabular-nums md:table-cell">
									{command.alias}
								</TableCell>
								<TableCell className="whitespace-normal break-words py-2.5 align-top">
									{command.description ? (
										<SlashBreaks text={command.description} />
									) : (
										<span className="text-muted-foreground">
											No description
										</span>
									)}
								</TableCell>
								{canEdit ? (
									<TableCell className="py-1.5 pr-3 text-right align-top">
										<Button
											aria-label={`Edit ${command.command}`}
											onClick={() => onEdit(command)}
											size="icon-sm"
											variant="ghost"
										>
											<PencilIcon />
										</Button>
										<Button
											aria-label={`Delete ${command.command}`}
											onClick={() => onDelete(command)}
											size="icon-sm"
											variant="ghost"
										>
											<Trash2Icon />
										</Button>
									</TableCell>
								) : null}
							</TableRow>
						))}
					</TableBody>
				))}
			</Table>
		</Panel>
	);
}
