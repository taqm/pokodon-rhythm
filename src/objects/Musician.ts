import * as THREE from "three";
import type { PadId } from "../rhythm";
import { stepAt } from "./march";

export const LINEUP = [
	{ id: "don", pad: "don" },
	{ id: "cymbals", pad: "shaka" },
	{ id: "trumpet", pad: "poko" },
	{ id: "major", pad: "don" },
	{ id: "shaka", pad: "shaka" },
	{ id: "poko", pad: "poko" },
] as const;

function part(model: THREE.Object3D, name: string) {
	const object = model.getObjectByName(name);
	if (!object) throw new Error(`楽団モデルの部品がありません（${name}）`);
	return object;
}

export const PLAY_SIZE = 34;
export const RANKS = 3;
const ROW_GAP = 138;
const COLUMN_GAP = 76;

// 進行方向は常に +X。後続は楽器を2席ずつずらし、同じ帽子が前後に続かないようにする
export const FORMATION: readonly THREE.Vector3[] = Array.from(
	{ length: RANKS * LINEUP.length },
	(_, index) => {
		const rank = Math.floor(index / LINEUP.length);
		const column = (index + 2 * rank) % LINEUP.length;
		return new THREE.Vector3(
			((RANKS - 1) / 2 - rank) * ROW_GAP,
			0,
			((LINEUP.length - 1) / 2 - column) * COLUMN_GAP,
		);
	},
);

const forwardAxis = new THREE.Vector3(0, 0, 1);
const shadowShape = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
const shade = new THREE.MeshBasicMaterial({
	color: 0x983d24,
	transparent: true,
	opacity: 0.19,
	depthWrite: false,
});

export class Musician {
	readonly view = new THREE.Group();
	private readonly shadow = new THREE.Mesh(shadowShape, shade);
	private readonly body: THREE.Object3D;
	private readonly head: THREE.Object3D;
	private readonly hat: THREE.Object3D;
	private readonly mouth: THREE.Object3D;
	private readonly limbs;
	private readonly bell?: THREE.Object3D;
	private readonly reach = new THREE.Vector3();
	readonly pad: PadId;
	private jumpAt = -Infinity;
	private droopAt = -Infinity;

	constructor(
		model: THREE.Object3D,
		private readonly role: (typeof LINEUP)[number],
	) {
		const { id, pad } = role;
		this.pad = pad;
		this.body = part(model, id).clone();
		if (id === "trumpet") this.bell = part(this.body, "trumpetBell");
		this.body.position.set(0, 0, 0);
		this.head = part(this.body, `${id}Head`);
		this.head.rotation.order = "YXZ";
		this.hat = part(this.body, `${id}Hat`);
		this.mouth = part(this.body, `${id}Mouth`);
		this.limbs = (["L", "R"] as const).map((side) => ({
			leg: part(this.body, `${id}Leg${side}`),
			boot: part(this.body, `${id}Boot${side}`),
			arm: part(this.body, `${id}Arm${side}`),
			side: side === "L" ? (0 as const) : (1 as const),
		}));
		this.shadow.position.y = 0.01;
		this.view.add(this.shadow, this.body);
	}

	sing(beats: number) {
		this.jumpAt = beats;
	}

	droop(beats: number) {
		this.droopAt = beats;
	}

	reset() {
		this.jumpAt = this.droopAt = -Infinity;
	}

	march(
		beats: number,
		fever: boolean,
		yaw: number,
		cameraYaw = 0,
		pitch = 0.24,
	) {
		const swing = Math.cos(Math.PI * beats);
		const bounce = Math.abs(Math.sin(Math.PI * beats));
		const age = beats - this.jumpAt;
		const jump = Math.max(0, 1 - (age / 0.36 - 1) ** 2);
		const droop = Math.max(0, 1 - ((beats - this.droopAt) / 0.29 - 1) ** 2);
		const up = bounce * (fever ? 0.17 : 0.077);
		this.body.position.y = up + jump * 0.64;
		this.body.rotation.y = yaw;
		this.body.scale.y = 1 - droop * 0.15;
		const turn = cameraYaw - yaw;
		if (this.bell) {
			// ラッパは顔の向きに追従し、歌う拍では口元から下ろす
			this.bell.rotation.x = 0.28 + 0.1 * swing + 0.68 * jump;
		}
		this.head.rotation.set(
			-pitch * 0.51 -
				jump * 0.19 +
				droop * 0.45 +
				0.06 * Math.cos(beats * Math.PI * 2),
			turn * (this.bell ? 0.37 : 0.49 + jump * 0.18),
			swing * (fever ? 0.21 : 0.065),
		);
		this.hat.rotation.z = Math.sin(beats * Math.PI) * 0.09;
		this.mouth.scale.y = age < 0.52 ? 1.12 : 0.53 + bounce * 0.16;
		this.shadow.scale.set(0.52 - jump * 0.13, 1, 0.39 - jump * 0.1);

		for (const { side, leg, boot, arm } of this.limbs) {
			const { forward, lift } = stepAt(beats, side);
			const kick = lift * (fever ? 0.25 : 0.18);
			// 靴底は接地中に傾けず、上げた足だけつま先を反らす
			boot.position.z = forward;
			boot.position.y = 0.19 - up + kick;
			boot.rotation.x = -lift * 0.36;
			const length = leg.position.y - boot.position.y;
			leg.rotation.x = -Math.atan2(forward, length);
			leg.scale.y = Math.hypot(forward, length) / 0.28;
			const sign = side ? 1 : -1;
			if (this.role.id === "cymbals") {
				// 拍頭で両手を合わせ、裏拍で開く
				arm.rotation.y = -sign * 0.74 * (1 - bounce);
				arm.rotation.x = -0.21 * bounce - jump * 0.36;
				continue;
			}
			if (this.bell) {
				// 両手はラッパ側のメッシュ。肩から握り位置に向けて袖を伸ばす
				this.reach
					.set(sign * 0.106, -0.168, 0.2 + 0.047 * sign)
					.applyQuaternion(this.bell.quaternion)
					.add(this.bell.position)
					.applyQuaternion(this.head.quaternion)
					.add(this.head.position)
					.sub(arm.position);
				arm.scale.z = this.reach.length() / 0.65;
				arm.quaternion.setFromUnitVectors(forwardAxis, this.reach.normalize());
				continue;
			}
			if (this.role.id === "major" && side) {
				arm.rotation.z = -0.27 + 0.44 * bounce;
				arm.rotation.x = 0.28 - 0.64 * bounce - jump * 0.26;
				continue;
			}
			const stroke = sign * swing;
			arm.rotation.z =
				sign * (fever ? 0.17 * bounce + 0.44 * jump : 0.17 * jump);
			arm.rotation.x =
				this.role.id === "shaka"
					? -0.14 + stroke * 0.51 - jump * 0.39
					: -0.08 + stroke * 0.36 - jump * 0.36;
		}
	}
}
