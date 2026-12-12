import { expect, test } from "bun:test";
import { strikePiano } from "./piano";

test("ピアノの低音と高音で指定した音程が響き、鍵を押したままでも減衰する", () => {
	for (const rate of [44100, 48000]) {
		for (const freq of [130.81, 440, 1318.51]) {
			const data = new Float32Array(rate);
			strikePiano(data, rate, freq);
			// 倍音も鳴るので、波の山の数ではなく指定した周波数の強さを調べる
			const amplitude = (f: number, start: number) => {
				let sin = 0;
				let cos = 0;
				for (let i = start; i < start + rate / 5; i++) {
					const angle = (2 * Math.PI * i * f) / rate;
					const sample = data[i] ?? 0;
					sin += sample * Math.sin(angle);
					cos += sample * Math.cos(angle);
				}
				return Math.hypot(sin, cos);
			};
			const attack = amplitude(freq, 0);
			expect(attack).toBeGreaterThan(4 * amplitude(freq * 2 ** (1 / 12), 0));
			expect(amplitude(freq, rate * 0.8)).toBeLessThan(attack / 3);
		}
	}
});
