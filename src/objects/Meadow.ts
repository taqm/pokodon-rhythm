import * as THREE from "three";
import { C, PAD_COLOR, PAD_ORDER } from "../palette";

const PERIOD = 640;
const FLAG_INTERVAL = PERIOD * 3;
const ROAD_WIDTH = 1120;
const clay = new THREE.MeshLambertMaterial();
const sphere = new THREE.SphereGeometry(1, 12, 8);

/** 同じ奥行きで流れる景物をまとめて描く。左右に同じ区間を置いて継ぎ目を隠す。 */
function scenery(
	build: (
		add: (
			color: number,
			x: number,
			y: number,
			z: number,
			w: number,
			h: number,
			d: number,
			tilt?: number,
		) => void,
	) => void,
) {
	const pieces: { matrix: THREE.Matrix4; color: THREE.Color }[] = [];
	const transform = new THREE.Object3D();
	build((color, x, y, z, w, h, d, tilt = 0) => {
		transform.position.set(x, y, z);
		transform.scale.set(w, h, d);
		transform.rotation.z = tilt;
		transform.updateMatrix();
		pieces.push({
			matrix: transform.matrix.clone(),
			color: new THREE.Color(color),
		});
	});
	const batch = new THREE.InstancedMesh(sphere, clay, pieces.length);
	pieces.forEach(({ matrix, color }, i) => {
		batch.setMatrixAt(i, matrix);
		batch.setColorAt(i, color);
	});
	const strip = new THREE.Group();
	// 正面のカットでは道の奥まで映るので、霧に隠れる距離まで敷く
	for (let i = -3; i <= 3; i++) {
		const copy = i === 0 ? batch : batch.clone();
		copy.position.x = i * PERIOD;
		strip.add(copy);
	}
	return strip;
}

/** 道に落ちた紙吹雪と敷石。地面と同じ平面にまとめて描き、奥の模様はミップマップで縮小する */
function paradeRoad() {
	const canvas = document.createElement("canvas");
	canvas.width = 1024;
	canvas.height = 1024;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("道の模様を描けません");
	ctx.fillStyle = "#ffda9f";
	ctx.fillRect(0, 0, 1024, 1024);
	for (let i = 0; i < 150; i++) {
		const x = 28 + ((i * 223) % 968);
		const y = 26 + ((i * 159) % 972);
		ctx.fillStyle = i % 4 === 0 ? "#f5bc7a" : "#ffedc2";
		ctx.beginPath();
		ctx.ellipse(
			x,
			y,
			8 + ((i * 17) % 18),
			4 + (i % 6),
			(i % 3) * 0.19,
			0,
			Math.PI * 2,
		);
		ctx.fill();
	}
	const confetti = ["#ff9384", "#6dd7bd", "#fffaf2", "#f9ac48"];
	for (let i = 0; i < 200; i++) {
		ctx.save();
		ctx.translate(12 + ((i * 319) % 1000), 10 + ((i * 167) % 1004));
		ctx.rotate(i * 2.4);
		ctx.fillStyle = confetti[i % 4] ?? "#fffaf2";
		ctx.fillRect(-3, -6, 6, 12);
		ctx.restore();
	}
	for (const y of [20, 1004]) {
		ctx.fillStyle = "#fff5ce";
		ctx.fillRect(0, y - 10, 1024, 20);
		for (let i = 0; i < 16; i++) {
			ctx.fillStyle = "#ffad61";
			ctx.fillRect(i * 64, y - 6, 32, 12);
		}
	}
	// 両脇の白線とリズムに沿って並ぶひし形
	for (const y of [298, 726]) {
		ctx.fillStyle = "#ffe8b8";
		ctx.fillRect(0, y - 3, 1024, 6);
		for (let i = 0; i < 8; i++) {
			ctx.save();
			ctx.translate(i * 128 + 64, y);
			ctx.rotate(Math.PI / 4);
			ctx.fillStyle = "#fff3ce";
			ctx.fillRect(-11, -11, 22, 22);
			ctx.restore();
		}
	}
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.wrapS = THREE.RepeatWrapping;
	texture.repeat.x = 6;
	const road = new THREE.Mesh(
		new THREE.PlaneGeometry(ROAD_WIDTH * 6, ROAD_WIDTH),
		new THREE.MeshBasicMaterial({ map: texture }),
	);
	road.rotation.x = -Math.PI / 2;
	return { road, texture };
}

/** 道をまたぐガーランド。中央に向かって紐をたるませる */
function bunting() {
	const vertices: number[] = [];
	const colors: number[] = [];
	const height = (z: number) => 247 + 100 * (z / (ROAD_WIDTH / 2)) ** 2;
	for (let i = 0; i < 20; i++) {
		const z = ROAD_WIDTH * (i / 20 - 0.5);
		const end = z + ROAD_WIDTH / 20;
		const color = new THREE.Color(
			PAD_COLOR[PAD_ORDER[i % PAD_ORDER.length] ?? "don"].base,
		);
		vertices.push(
			0,
			height(z),
			z,
			0,
			height(end),
			end,
			6,
			height((z + end) / 2) - 54,
			(z + end) / 2,
		);
		for (let j = 0; j < 3; j++) colors.push(color.r, color.g, color.b);
	}
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute(
		"position",
		new THREE.Float32BufferAttribute(vertices, 3),
	);
	geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
	return new THREE.Mesh(
		geometry,
		new THREE.MeshBasicMaterial({
			vertexColors: true,
			side: THREE.DoubleSide,
			transparent: true,
			depthWrite: false,
		}),
	);
}

export class Meadow extends THREE.Group {
	private readonly clouds = scenery((add) => {
		for (const [x, y] of [
			[-208, 54],
			[45, 138],
			[244, 24],
		] as const) {
			add(0xfffdfa, x, y, -1010, 58, 20, 25);
			add(0xfffdfa, x - 12, y + 13, -1010, 28, 26, 28);
			add(0xfffdfa, x + 18, y + 5, -1010, 24, 24, 25);
		}
	});
	private readonly hills = scenery((add) => {
		for (let i = 0; i < 4; i++) {
			const x = -240 + i * 160;
			add(C.hillBack, x, -26, -830, 152, i % 2 ? 116 : 92, 100);
			add(C.hillFront, x + 51, -38, -687, 135, i % 2 ? 94 : 117, 110);
		}
	});
	private readonly grove = scenery((add) => {
		for (let i = 0; i < 8; i++) {
			const x = i * 80 - 280;
			const h = 45 + ((i * 37) % 41);
			add(0xad6547, x, 18, -565, 7, 38, 7);
			const color = i % 2 ? 0x57c38c : 0x9bd664;
			add(color, x, h * 0.88, -565, 28, h * 0.57, 30);
			add(color, x - 19, h * 0.65, -566, 20, 22, 22);
			add(color, x + 18, h * 0.61, -563, 18, 19, 20);
			add(0x8fdb76, x + 28, 0, -545, 42, 26, 30);
			add(0x63c376, x - 12, 0, -512, 35, 18, 24);
			for (let j = 0; j < 3; j++) {
				const dx = x + ((i * 17 + j * 27) % 80) - 40;
				add(j === 1 ? 0xff92a0 : 0xffed9b, dx, 6 + j * 2, -493, 4, 5, 4);
			}
		}
	});
	private readonly road = scenery((add) => {
		for (let i = 0; i < 65; i++) {
			const x = ((i * 227) % PERIOD) - PERIOD / 2;
			const z = ((i * 179) % 980) - 460;
			add(
				i % 3 ? 0xffe6af : C.groundLine,
				x,
				0,
				z,
				7 + ((i * 7) % 13),
				1,
				6 + (i % 4) * 4,
			);
		}
	});
	private readonly verge = scenery((add) => {
		for (let i = 0; i < 16; i++) {
			const x = i * 40 - 300;
			add(0x9bd959, x, 0, 412, 42, 10 + ((i * 11) % 19), 56);
			add(0x69be5e, x + 13, 0, 441, 32, 23, 51);
			if (i % 2) continue;
			for (const side of [-1, 1])
				add(0x55b45d, x + side * 8, 16, 367, 6, 16, 6, -side * 0.6);
			const y = 20 + ((i * 7) % 15);
			for (let j = 0; j < 5; j++) {
				const a = (j * Math.PI * 2) / 5;
				add(
					i % 3 ? 0xfff7e6 : 0xff829c,
					x + 7 * Math.sin(a),
					y + 7 * Math.cos(a),
					382,
					5,
					6,
					5,
					-a,
				);
			}
			add(0xffb33d, x, y, 388, 5, 5, 5);
		}
	});

	private readonly path = paradeRoad();
	private readonly flags = bunting();
	private readonly audience = scenery((add) => {
		for (let i = 0; i < 8; i++) {
			const x = i * 80 - 280;
			const color = PAD_COLOR[PAD_ORDER[i % PAD_ORDER.length] ?? "don"].base;
			const z = -ROAD_WIDTH / 2 - 10;
			// 沿道で応援するウサギ
			add(color, x, 16, z, 21, 23, 18);
			for (const d of [-1, 1]) {
				add(0xfff4e3, x + 10 * d, 69, z, 6, 18, 6, -d * 0.22);
				add(0xffaabd, x + 10 * d, 70, z + 4, 3, 12, 3, -d * 0.22);
				add(0xfff4e3, x + 21 * d, 31, z, 7, 12, 7, -d * 0.67);
				add(C.text, x + 8 * d, 43, z + 17, 2.6, 4, 2.6);
				add(0xff8e92, x + 14 * d, 37, z + 14, 4, 3, 3);
			}
			add(0xfff4e3, x, 44, z, 23, 20, 18);
			add(0xb84b56, x, 38, z + 17, 3.5, 3.5, 3.5);
			if (i % 2 === 0) {
				const y = 130 + ((i * 23) % 32);
				add(0xfef2d3, x + 32, y / 2, z, 1.2, y / 2, 1.2);
				add(color, x + 32, y, z, 21, 26, 21);
				add(0xfffdee, x + 26, y + 10, z + 17, 4, 7, 3, -0.4);
			}
		}
	});
	private readonly farSide = new THREE.Group();
	private readonly strips = [
		this.clouds,
		this.hills,
		this.grove,
		this.audience,
	];

	constructor() {
		super();
		const ground = new THREE.Mesh(
			new THREE.PlaneGeometry(6800, 3600),
			new THREE.MeshLambertMaterial({ color: C.ground }),
		);
		ground.rotation.x = -Math.PI / 2;
		ground.position.y = -0.2;
		for (const strip of this.strips) {
			const facingIn = strip.clone();
			facingIn.scale.z = -1;
			this.farSide.add(facingIn);
		}
		this.add(this.farSide, this.path.road, this.audience, this.flags);
		this.add(
			ground,
			this.clouds,
			this.hills,
			this.grove,
			this.road,
			this.verge,
		);
	}

	arrange(play: boolean) {
		this.path.road.visible = this.flags.visible = play;
		this.farSide.visible = this.audience.visible = play;
		this.verge.visible = this.road.visible = !play;
		this.grove.position.z = play ? -130 : 0;
		this.hills.position.z = play ? -180 : 0;
	}

	scroll(beats: number, distance: number) {
		const offset = (speed: number) =>
			-THREE.MathUtils.euclideanModulo(distance * speed, PERIOD);
		this.clouds.position.x = offset(0.17);
		this.hills.position.x = offset(0.34);
		this.grove.position.x = offset(0.72);
		this.road.position.x = offset(1);
		this.verge.position.x = offset(1.14);
		if (this.path.road.visible) {
			// 旗は最後列の後方で現れ、霧の奥まで流れてから次の旗に替わる
			const behind = THREE.MathUtils.euclideanModulo(
				distance + 150,
				FLAG_INTERVAL,
			);
			this.flags.position.x = -235 - behind;
			this.flags.material.opacity = Math.min(1, behind / 150);
			this.path.texture.offset.x = (distance % ROAD_WIDTH) / ROAD_WIDTH;
			this.audience.position.x = offset(1);
			this.audience.position.y = 10 * Math.abs(Math.sin(Math.PI * beats));
			this.grove.position.x = offset(1);
			this.farSide.children.forEach((strip, i) => {
				const other = this.strips[i];
				if (other)
					strip.position.set(
						other.position.x,
						other.position.y,
						-other.position.z,
					);
			});
		}
	}
}
