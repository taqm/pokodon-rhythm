/** ハンマーで叩いたピアノ線の振動。硬い弦では高い倍音ほど整数倍より少し高くなる */
export function strikePiano(
	data: Float32Array,
	rate: number,
	freq: number,
): void {
	// 減衰する正弦波を漸化式で足す。発音のたびに全サンプルの sin を求めずに済む
	const add = (f: number, level: number, decay: number) => {
		if (f >= rate / 2) return;
		const angle = (2 * Math.PI * f) / rate;
		const r = Math.exp(-decay / rate);
		const a = 2 * r * Math.cos(angle);
		const b = r * r;
		let prev = 0;
		let value = level * Math.sin(angle);
		for (let i = 0; i < data.length; i++) {
			data[i] = (data[i] ?? 0) + value;
			const next = a * value - b * prev;
			prev = value;
			value = next;
		}
	};
	const loss = 1.5 + freq / 540;
	for (let h = 1; h <= 12; h++) {
		const f = freq * h * Math.sqrt(1 + 0.00032 * (h * h - 1));
		const level = Math.sin((h * Math.PI) / 8) / h ** 1.65;
		add(f, level, loss + 0.23 * h * h);
	}
	// 同じ鍵で鳴るもう 1 本の弦をわずかにずらして、余韻にうなりを出す
	add(freq * 1.0013, 0.25, loss);
	add(freq * 1.998, 0.1, loss + 1);
}
