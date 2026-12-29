import { CountStepper, Stepper } from "@/components/steps/stepper";
import { partSegments, type Segment } from "@/components/steps/stepper-model";

import { Count } from "./task-bar";
import type { HubContract, HubTask } from "./types";

type Counted = Pick<HubContract, "mode" | "score" | "scoreGoal" | "tasks">;

const isDone = (task: HubTask) => task.progress >= task.goal;

/** One segment for each task of a contract. */
export const taskSegments = (tasks: readonly HubTask[]): Segment[] =>
	partSegments(
		tasks.map((task) => ({
			count: { have: task.progress, need: task.goal },
			done: isDone(task),
			id: task.id,
		}))
	);

/** What a small bar counts: the score, the one task, or the tasks done. */
function progressOf({ mode, score, scoreGoal, tasks }: Counted): {
	max: number;
	value: number;
} {
	if (mode === "score") {
		return { max: scoreGoal, value: score };
	}
	const [only] = tasks;
	return tasks.length === 1 && only
		? { max: only.goal, value: only.progress }
		: { max: tasks.length, value: tasks.filter(isDone).length };
}

/** How far a running contract is, in one line: a thin bar and its count. */
export function ContractStepper({ contract }: { contract: Counted }) {
	const { max, value } = progressOf(contract);
	const several = contract.mode !== "score" && contract.tasks.length > 1;
	return (
		<div className="flex items-center gap-2">
			{several ? (
				<Stepper
					className="flex-1"
					label="Progress by task"
					segments={taskSegments(contract.tasks)}
					thin
				/>
			) : (
				<CountStepper
					className="flex-1"
					label="Progress"
					max={max}
					thin
					value={value}
				/>
			)}
			<Count max={max} unit={several ? "tasks" : undefined} value={value} />
		</div>
	);
}
