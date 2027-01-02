import { Matrix4, type Object3D, Vector3 } from "three";

/**
 * Turns a point that stands upright to the game's axes (forward, left, up) in
 * the viewer's own, as the game places an effect at a player's feet.
 */
export function turnToGameAxes<T extends Object3D>(point: T): T {
	point.quaternion.setFromRotationMatrix(
		new Matrix4().makeBasis(
			new Vector3(0, 0, 1),
			new Vector3(1, 0, 0),
			new Vector3(0, 1, 0)
		)
	);
	return point;
}
