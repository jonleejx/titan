// titan-mvm: which look the robots' bomb gets when a wave starts, no game state. Included
// before wave.sp by titan-mvm.sp and by tests/test-titan-mvm-bomb.sp on its own.

enum BombLook
{
	BombLook_Keep = 0, // leave it as it is
	BombLook_Holiday,  // the model of the holiday
	BombLook_Own       // the map's own model again: the holiday ended while the map was running
};

/** `holiday`: one with a bomb model is on. `dressed`: this bomb wears one from an earlier wave. */
stock BombLook Wave_BombLook(bool holiday, bool dressed)
{
	if (holiday)
	{
		return BombLook_Holiday;
	}
	return dressed ? BombLook_Own : BombLook_Keep;
}
