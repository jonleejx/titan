// When the player chose what is in a loadout slot. A game server that was offline
// sends its equips later: one that is older than what is in the slot now must not
// replace it or take it off (as for the preset in use, #6165).
import { LoadoutSlotModel, type mongoose } from "@hype/db";

/**
 * A choice made after `at`. The game stamps whole seconds, so a choice on the
 * website within that second is not newer than it (#1166).
 */
export const chosenAfter = (at: Date) => ({
	$gte: new Date(at.getTime() + 1000),
});

/** Whether the player put something else in this slot after `at`. */
export async function isChosenAfter(
	userId: mongoose.Types.ObjectId,
	where: { layer: number; slot: number },
	at: Date,
	session: mongoose.ClientSession
): Promise<boolean> {
	const newer = await LoadoutSlotModel.exists({
		chosenAt: chosenAfter(at),
		preset: where.layer,
		slot: where.slot,
		userId,
	}).session(session);
	return newer !== null;
}
