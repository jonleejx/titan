// A model with one bone is drawn at the square of its m_flModelScale (titantf/titan#6858).
//
// The TF2 client scales such a model twice: its bone (C_BaseAnimating::ApplyBoneMatrixTransform) and the same bone once
// more while it is drawn (C_BaseAnimating::InternalDrawModel, "if we don't have a bone hierarchy"). At 1.4 it is 1.96
// times its size, at 0.3 it is 0.09 times. A model with two or more bones, and one compiled as a static prop, is right.
// The place of the bone itself is scaled once, so that a bone that is not at the origin needs OneBone_Shift.
#if defined _titan_onebone_included
 #endinput
#endif
#define _titan_onebone_included

/** The m_flModelScale at which a model of one bone is drawn `size` times its own size. */
stock float OneBone_Scale(float size)
{
	return size > 0.0 ? SquareRoot(size) : size;
}

/** How far such a model has to move, along an axis of its own, when its bone is at `bone` on it. */
stock float OneBone_Shift(float size, float bone)
{
	return bone * (size - OneBone_Scale(size));
}
