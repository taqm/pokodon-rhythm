import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ZOOM } from "../hidpi";
import { C, H, PAD_ORDER, W } from "../palette";
import type { PadId } from "../rhythm";
import { Meadow } from "./Meadow";
import { FORMATION, LINEUP, Musician, PLAY_SIZE, RANKS } from "./Musician";
import { MarchDistance, STRIDE } from "./march";
import { ParadeCamera } from "./ParadeCamera";

const PITCH = 0.24;
const frontRow = LINEUP.map((_, i) => i);
const sky = new THREE.Color(C.sky);
const sunset = new THREE.Color(C.skyFever);

class Parade {
	private readonly renderer = new THREE.WebGLRenderer({ antialias: true });
	private readonly background = sky.clone();
	private readonly world = new THREE.Scene();
	private readonly camera = new THREE.OrthographicCamera(
		-W / 2,
		W / 2,
		407,
		407 - H,
		1,
		4000,
	);
	private readonly meadow = new Meadow();
	private readonly travel = new MarchDistance();
	private readonly band: Musician[];
	private readonly trio = PAD_ORDER.map(() => new THREE.Vector3());
	private readonly parts: {
		source: THREE.Mesh;
		copies: THREE.InstancedMesh;
		column: number;
	}[] = [];
	private readonly transform = new THREE.Matrix4();
	private readonly tracking = new ParadeCamera();
	private playing = false;
	private stride = 0;

	constructor(model: THREE.Object3D) {
		const material = new THREE.MeshLambertMaterial({ vertexColors: true });
		model.traverse((part) => {
			if (part instanceof THREE.Mesh) part.material = material;
		});
		// 同じ楽器の奏者はポーズを共有し、パーツごとに全員分をまとめて描く
		this.band = LINEUP.map((role, column) => {
			const musician = new Musician(model, role);
			musician.view.traverse((source) => {
				if (!(source instanceof THREE.Mesh)) return;
				const copies = new THREE.InstancedMesh(
					source.geometry,
					source.material,
					RANKS,
				);
				copies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
				copies.frustumCulled = false;
				this.parts.push({ source, copies, column });
				this.world.add(copies);
			});
			return musician;
		});
		const sun = new THREE.DirectionalLight(0xfff2d7, 1.95);
		sun.position.set(-3, 6, 5);
		const rim = new THREE.DirectionalLight(0xffecd5, 1.3);
		rim.position.set(2, 4, -4);
		this.world.add(
			new THREE.HemisphereLight(0xfffaff, 0xffd1db, 2.15),
			sun,
			rim,
			this.meadow,
		);
		this.world.background = this.background;

		this.camera.position.set(0, 2000 * PITCH, 2000 * Math.sqrt(1 - PITCH ** 2));
		this.camera.lookAt(0, 0, 0);

		this.renderer.setPixelRatio(Math.min(ZOOM, 2));
		this.renderer.setSize(W, H, false);
		const canvas = this.renderer.domElement;
		canvas.id = "parade";
		canvas.setAttribute("aria-hidden", "true");
		document.getElementById("game")?.prepend(canvas);
	}

	resize(width: number, height: number) {
		const style = this.renderer.domElement.style;
		style.width = `${width}px`;
		style.height = `${height}px`;
	}

	arrange(mode: "title" | "music" | "play") {
		const play = mode === "play";
		const music = mode === "music";
		this.playing = play;
		this.meadow.arrange(play);
		this.world.fog = play
			? this.tracking.fog
			: new THREE.Fog(0xe0f9ff, 2410, 3430);
		const size = play ? PLAY_SIZE : music ? 38 : 79;
		this.stride = STRIDE * size * (play ? 1 : Math.sin(0.62));
		for (const { copies, column } of this.parts) {
			copies.visible = play || column < PAD_ORDER.length;
			copies.count = play ? RANKS : 1;
		}
		this.band.forEach((m, i) => {
			m.reset();
			m.view.scale.setScalar(size);
			if (!play && i < PAD_ORDER.length) {
				this.trio[i]?.set(
					(i - 1) * (music ? 94 : 132),
					0,
					music || i === 1 ? 110 : 40,
				);
			}
		});
	}

	sing(beats: number, pad?: PadId) {
		for (const m of this.band) if (!pad || pad === m.pad) m.sing(beats);
	}

	droop(beats: number) {
		for (const m of this.band) m.droop(beats);
	}

	frame(beats: number) {
		this.tracking.track(beats);
	}

	/** 音符と粒子は全景では先頭の1列、寄りでは注目している奏者にだけ出す */
	get leaders() {
		const indices = this.tracking.featured ?? frontRow;
		return indices.map((i) => {
			const position = FORMATION[i];
			const musician = this.band[i % LINEUP.length];
			if (!position || !musician) throw new Error("演出対象の奏者がいません");
			const point = position.clone().project(this.tracking);
			const footX = ((1 + point.x) * W) / 2;
			const footY = ((1 - point.y) * H) / 2;
			point.copy(position);
			point.y = PLAY_SIZE * 1.17;
			point.project(this.tracking);
			return {
				pad: musician.pad,
				footX,
				footY,
				x: ((1 + point.x) * W) / 2,
				y: ((1 - point.y) * H) / 2,
			};
		});
	}

	draw(
		beats: number,
		{
			clock,
			loopBeats,
			fever = false,
			warmth = 0,
		}: {
			clock: object;
			loopBeats?: number;
			fever?: boolean;
			warmth?: number;
		},
	) {
		this.background.copy(sky).lerp(sunset, warmth);
		for (const m of this.band) {
			if (this.playing)
				m.march(
					beats,
					fever,
					Math.PI / 2,
					this.tracking.yaw,
					this.tracking.pitch,
				);
			else m.march(beats, fever, 0.62);
			m.view.updateMatrixWorld();
		}
		for (const { source, copies, column } of this.parts) {
			if (!copies.visible) continue;
			for (let i = 0; i < copies.count; i++) {
				const position = this.playing
					? FORMATION[i * LINEUP.length + column]
					: this.trio[column];
				if (!position) throw new Error("奏者の位置がありません");
				this.transform.makeTranslation(position).multiply(source.matrixWorld);
				copies.setMatrixAt(i, this.transform);
			}
			copies.instanceMatrix.needsUpdate = true;
		}
		if (this.playing) this.tracking.fog.color.copy(this.background);
		const distance = this.travel.advance(beats, this.stride, clock, loopBeats);
		this.meadow.scroll(beats, distance);
		this.renderer.render(
			this.world,
			this.playing ? this.tracking : this.camera,
		);
	}
}

export let parade: Parade;

export async function loadParade() {
	const { scene } = await new GLTFLoader().loadAsync("/band.glb");
	parade = new Parade(scene);
}
