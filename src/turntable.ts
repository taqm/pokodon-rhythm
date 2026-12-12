import { Backing } from "./audio";
import { BEAT_SEC, Conductor } from "./conductor";

/** 盤の 1 回転は、入力と応答を合わせた 8 拍 */
export const TURN_SEC = BEAT_SEC * 8;
const STOP_MS = 90;
const WINDOW_MS = 360;

/** 画面上の時計回りが正。±π の境界をまたいだときも短い側の角度を取る */
export function turnSeconds(from: number, to: number): number {
	const delta = to - from;
	return (
		(Math.atan2(Math.sin(delta), Math.cos(delta)) / (2 * Math.PI)) * TURN_SEC
	);
}

export function loopPosition(seconds: number, duration: number): number {
	const position = seconds % duration;
	return position < 0 ? position + duration : position;
}

/** 座標の丸めや入力間隔のばらつきを拾わないよう、直近の回転量と時刻に直線を当てて傾きを求める */
export class RotationSpeed {
	private readonly samples: { stamp: number; distance: number }[] = [];
	private distance = 0;

	add(seconds: number, stamp: number): number {
		const last = this.samples.at(-1);
		if (last && stamp - last.stamp > STOP_MS) this.samples.length = 0;
		this.distance += seconds;
		this.samples.push({ stamp, distance: this.distance });
		while (this.samples[0] && stamp - this.samples[0].stamp > WINDOW_MS) {
			this.samples.shift();
		}

		let rate = 0;
		let n = 0;
		let time = 0;
		let distance = 0;
		let squared = 0;
		let product = 0;
		for (let i = this.samples.length - 1; i >= 0; i--) {
			const sample = this.samples[i];
			if (!sample) break;
			const t = (stamp - sample.stamp) / 1000;
			const d = this.distance - sample.distance;
			n++;
			time += t;
			distance += d;
			squared += t * t;
			product += t * d;
			// 回し始めの数ピクセルだけで再生速度を決めない
			if (t < 0.06) continue;

			const slope =
				(n * product - time * distance) / (n * squared - time * time);
			// 加減速や切り返しで直線が区間の両端を追えなくなったら、古い動きを切り捨てる
			const offset = (distance - slope * time) / n;
			const error = Math.max(
				Math.abs(offset),
				Math.abs(offset + slope * t - d),
			);
			if (t >= 0.1 && error > 0.038) {
				this.samples.splice(0, i + 1);
				break;
			}
			rate = slope;
		}
		return rate;
	}
}

export class Turntable {
	readonly conductor: Conductor;
	readonly duration: number;
	private readonly timer: number;
	private forward?: AudioBuffer;
	private reverse?: AudioBuffer;
	private position: number | null = null;
	private recordStart: number | null = null;
	private speed = new RotationSpeed();
	private muteAt = 0;
	private needle?: { source: AudioBufferSourceNode; gain: GainNode };

	constructor(id: string) {
		this.conductor = new Conductor(id, "listen");
		this.duration = this.conductor.song.steps * (BEAT_SEC / 4);
		// 選曲中に通り過ぎる曲まで合成しないよう、少し待ってから盤を作る
		this.timer = window.setTimeout(async () => {
			try {
				this.forward = await Backing.renderRecord(
					this.conductor.song,
					BEAT_SEC,
				);
			} catch (err) {
				console.warn(
					"レコードの音声を作れないため、回転中は再生位置だけを動かします",
					err,
				);
			}
		}, 150);
	}

	get time(): number {
		if (this.position !== null) return this.position;
		if (this.recordStart !== null)
			return loopPosition(
				this.conductor.ctx.currentTime - this.recordStart,
				this.duration,
			);
		return Math.max(0, this.conductor.songTime(performance.now()));
	}

	hold(stamp: number): void {
		this.position = loopPosition(this.time, this.duration);
		this.speed = new RotationSpeed();
		this.speed.add(0, stamp);
		const now = this.conductor.ctx.currentTime;
		if (this.recordStart === null) this.conductor.hold();
		else this.lift(now);
		this.recordStart = null;
	}

	turn(seconds: number, stamp: number): void {
		if (this.position === null) return;
		this.position = loopPosition(this.position + seconds, this.duration);
		const rate = this.speed.add(seconds, stamp);
		if (!this.forward || !rate || !seconds) return;

		const now = this.conductor.ctx.currentTime;
		const buffer = rate < 0 ? this.reversed(this.forward) : this.forward;
		let needle = this.needle;
		if (needle?.source.buffer !== buffer || now >= this.muteAt) {
			needle = this.drop(buffer, this.position, now);
			needle.source.playbackRate.setValueAtTime(Math.abs(rate), now);
		} else {
			needle.source.playbackRate.setTargetAtTime(Math.abs(rate), now, 0.045);
		}
		// 連続して回す間は音を切らず、指が止まったときだけ消音する
		this.muteAt = now + STOP_MS / 1000;
		const volume = needle.gain.gain;
		volume.cancelScheduledValues(now);
		volume.setTargetAtTime(1, now, 0.003);
		volume.setTargetAtTime(0, this.muteAt, 0.005);
	}

	private drop(buffer: AudioBuffer, position: number, start: number) {
		this.lift(start);
		const ctx = this.conductor.ctx;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		const gain = ctx.createGain();
		gain.gain.value = 0;
		source.connect(gain).connect(ctx.destination);
		const offset = buffer === this.reverse ? -position : position;
		source.start(start, loopPosition(offset, this.duration));
		this.needle = { source, gain };
		return this.needle;
	}

	private reversed(buffer: AudioBuffer): AudioBuffer {
		if (!this.reverse) {
			this.reverse = this.conductor.ctx.createBuffer(
				buffer.numberOfChannels,
				buffer.length,
				buffer.sampleRate,
			);
			for (let i = 0; i < buffer.numberOfChannels; i++) {
				const channel = this.reverse.getChannelData(i);
				channel.set(buffer.getChannelData(i));
				channel.reverse();
			}
		}
		return this.reverse;
	}

	private lift(time: number): void {
		if (!this.needle) return;
		const { source, gain } = this.needle;
		gain.gain.cancelScheduledValues(time);
		gain.gain.setTargetAtTime(0, time, 0.002);
		source.stop(time + 0.012);
		this.needle = undefined;
	}

	release(): void {
		if (this.position === null) return;
		if (this.forward) {
			// 余韻の途中でも、指を離したサンプルから等速で続ける
			const now = this.conductor.ctx.currentTime;
			const { gain } = this.drop(this.forward, this.position, now);
			gain.gain.setTargetAtTime(1, now, 0.002);
			this.recordStart = now - this.position;
		} else {
			this.conductor.resumeAt(this.position);
		}
		this.position = null;
	}

	play(): Conductor {
		window.clearTimeout(this.timer);
		this.conductor.play();
		if (this.position !== null || this.recordStart !== null) {
			this.lift(this.conductor.ctx.currentTime);
			this.conductor.resumeAt(this.time);
		}
		return this.conductor;
	}

	stop(): void {
		window.clearTimeout(this.timer);
		this.conductor.stop();
	}
}
