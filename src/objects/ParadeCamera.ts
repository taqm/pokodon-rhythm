import * as THREE from "three";
import { H, W } from "../palette";
import { BEATS_PER_BAR } from "../rhythm";
import { FORMATION } from "./Musician";

type Endpoints = readonly [number, number];

interface Cut {
	bars: number;
	yaw: Endpoints;
	pitch: Endpoints;
	distance: Endpoints;
	featured?: readonly number[];
	backdrop?: number;
	lead?: Endpoints;
	height?: number;
	zoom?: number;
}

// 方位角は道の横が 0 度、正面が 90 度。小節ごとの引きと寄りの反復を避けるため、並走は長めに映す
const cuts: readonly Cut[] = [
	{ bars: 2, yaw: [58, 49], pitch: [22, 23], distance: [1180, 1130] },
	{
		bars: 2,
		yaw: [22, 28],
		pitch: [20, 17],
		distance: [645, 630],
		featured: [14, 10, 0],
		backdrop: 1300,
		lead: [5, 15],
	},
	{
		bars: 1,
		yaw: [86, 95],
		pitch: [17, 14],
		distance: [484, 446],
		featured: [0, 1, 2],
	},
	{
		bars: 1,
		yaw: [59, 68],
		pitch: [12, 10],
		distance: [481, 467],
		featured: [2],
		height: 59,
		zoom: 1.45,
	},
	{
		bars: 2,
		yaw: [155, 148],
		pitch: [17, 20],
		distance: [644, 670],
		featured: [5, 9, 13],
		backdrop: 1300,
		lead: [0, 14],
	},
	// 隊列を見渡す少し高いカットは 16 小節に 1 回
	{ bars: 1, yaw: [100, 90], pitch: [32, 28], distance: [1090, 1080] },
	{
		bars: 1,
		yaw: [111, 102],
		pitch: [15, 13],
		distance: [595, 570],
		featured: [3, 4, 5],
	},
	{
		bars: 1,
		yaw: [105, 93],
		pitch: [11, 12],
		distance: [474, 489],
		featured: [1],
		height: 59,
		zoom: 1.45,
	},
	{
		bars: 1,
		yaw: [94, 86],
		pitch: [12, 15],
		distance: [460, 492],
		featured: [3, 4, 5],
	},
	{ bars: 2, yaw: [132, 121], pitch: [24, 21], distance: [1180, 1200] },
	{
		bars: 2,
		yaw: [36, 46],
		pitch: [16, 13],
		distance: [550, 510],
		featured: [10, 0, 2],
		backdrop: 1100,
	},
];
const cycleBars = cuts.reduce((sum, cut) => sum + cut.bars, 0);

export class ParadeCamera extends THREE.PerspectiveCamera {
	yaw = 0;
	pitch = 0;
	private readonly target = new THREE.Vector3();
	featured?: readonly number[];
	readonly fog = new THREE.Fog(0xe0f9ff, 1420, 2550);

	constructor() {
		// 道の手前から撮るときに沿道の風船が奏者を隠さないようにする
		super(THREE.MathUtils.radToDeg(2 * Math.atan(H / 1600)), W / H, 350, 3600);
	}

	track(beats: number) {
		let bar = (Math.max(0, beats) / BEATS_PER_BAR) % cycleBars;
		for (const cut of cuts) {
			if (bar < cut.bars) {
				this.trackCut(cut, bar / cut.bars);
				return;
			}
			bar -= cut.bars;
		}
	}

	private trackCut(cut: Cut, t: number) {
		const interpolate = ([a, b]: readonly [number, number]) =>
			THREE.MathUtils.lerp(a, b, t);
		this.yaw = THREE.MathUtils.degToRad(interpolate(cut.yaw));
		this.pitch = THREE.MathUtils.degToRad(interpolate(cut.pitch));
		const radius = interpolate(cut.distance);
		this.featured = cut.featured;
		const zoom = cut.zoom ?? 1;
		if (this.zoom !== zoom) {
			this.zoom = zoom;
			this.updateProjectionMatrix();
		}

		if (cut.featured) {
			const center =
				FORMATION[cut.featured[Math.floor(cut.featured.length / 2)] ?? -1];
			if (!center) throw new Error("カメラの注目位置に奏者がいません");
			this.target.copy(center);
			if (cut.lead) this.target.x += interpolate(cut.lead);
			this.target.y = cut.height ?? 76;
			this.fog.near = radius + 46;
			this.fog.far = radius + (cut.backdrop ?? 490);
		} else {
			this.target.set(0, 54, 0);
			this.fog.near = 1420;
			this.fog.far = 2550;
		}
		this.position
			.setFromSphericalCoords(radius, Math.PI / 2 - this.pitch, this.yaw)
			.add(this.target);
		this.lookAt(this.target);
		this.updateMatrixWorld();
	}
}
