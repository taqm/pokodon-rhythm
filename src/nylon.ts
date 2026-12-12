/** ナイロン弦の振動。弦を一往復するたびに高い倍音から減衰させる（Karplus–Strong 法） */
export function pluckString(
	data: Float32Array,
	rate: number,
	freq: number,
): void {
	const period = rate / freq;
	const delay = Math.floor(period);
	// 駒から弦長の約 1/5 の位置を弾く。胴の共鳴に近い倍音ほど強く響く
	for (let h = 1; h <= 16 && h * freq < rate / 2; h++) {
		const f = h * freq;
		const body =
			1 + 0.6 / (1 + ((f - 205) / 40) ** 2) + 0.4 / (1 + ((f - 410) / 70) ** 2);
		const amp = (body * Math.sin(Math.PI * 0.19 * h)) / h ** 1.35;
		for (let i = 0; i < delay; i++) {
			data[i] = (data[i] ?? 0) + amp * Math.sin((2 * Math.PI * h * i) / period);
		}
	}

	// 周期を整数に丸めると音程がずれるので、端数をオールパスフィルタで遅らせる
	const fraction = period - delay;
	const a = (1 - fraction) / (1 + fraction);
	const damping = Math.min(0.24, 0.16 * (period / 90) ** 2);
	const decay = Math.exp(-2.8 / freq);
	let prevIn = 0;
	let prevOut = 0;
	for (let i = delay; i < data.length; i++) {
		const j = i - delay;
		const center = data[j] ?? 0;
		const sides = (data[j - 1] ?? 0) + (data[j + 1] ?? 0);
		const input = center + damping * (sides - 2 * center);
		const output = prevIn + a * (input - prevOut);
		data[i] = output * decay;
		prevIn = input;
		prevOut = output;
	}
}
