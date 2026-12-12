/** 片足の周期は 2 拍。接地中は道と同じ速さで足を引き、次の拍に向かって蹴り出す。 */
export const STRIDE = 0.56;

export function stepAt(beats: number, side: 0 | 1) {
	const phase = (((beats + side) % 2) + 2) % 2;
	const swing = Math.max(0, phase - 1);
	const lift = Math.sin(swing * Math.PI);
	const forward = phase < 1 ? 0.5 - phase : -0.5 * Math.cos(swing * Math.PI);
	return { forward: STRIDE * forward, lift };
}

/** 曲の時計が切り替わっても、そこまでに歩いた距離を引き継ぐ。 */
export class MarchDistance {
	private distance = 0;
	private previousBeat = 0;
	private clock: object | null = null;

	advance(beats: number, stride: number, clock: object, loopBeats?: number) {
		let delta = clock === this.clock ? beats - this.previousBeat : 0;
		// レコードの端をまたぐときは、正転・逆転ともに短い側の移動量を使う
		if (loopBeats) delta -= Math.round(delta / loopBeats) * loopBeats;
		this.distance += delta * stride;
		this.clock = clock;
		this.previousBeat = beats;
		return this.distance;
	}
}
