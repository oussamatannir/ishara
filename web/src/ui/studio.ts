/** Draws the 3D hand. One drawing engine serves every hand on the page, and each hand gets a copy of the picture. */
import {
  ACESFilmicToneMapping, Bone, Box3, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight, Group, Matrix4, Mesh,
  MeshPhysicalMaterial, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Scene, Skeleton, SkinnedMesh, SRGBColorSpace, type Texture,
  TextureLoader, TorusGeometry, Vector3, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import model from "../core/hand-model.json";
import { place, solve, type Pose, type Rest } from "../core/pose";

export interface Look {
  skin: string;
  cuff: string;
}

const vector = (v: number[]) => new Vector3().fromArray(v);

export class Studio {
  private readonly rest: Rest = new Map(model.joints.map((j) => [j.name, vector(j.at)]));
  private readonly hinges = model.hinges.map(vector);
  private readonly bones = new Map<string, Bone>();
  private readonly scene = new Scene();
  private readonly turner = new Group();
  private readonly hand = new Group();
  private readonly cuff = new Group();
  private readonly camera = new PerspectiveCamera(22, 1, 0.05, 5);
  private readonly skin = new MeshPhysicalMaterial({ roughness: 0.56, sheen: 0.35, sheenRoughness: 0.5 });
  private readonly cloth = new MeshPhysicalMaterial({ roughness: 0.9, sheen: 0.7, sheenRoughness: 0.7 });
  private readonly lining = new MeshPhysicalMaterial({ roughness: 1 });

  private constructor(private readonly gl: WebGLRenderer, file: ArrayBuffer, photo: Texture, relief: Texture) {
    photo.colorSpace = SRGBColorSpace;
    photo.anisotropy = relief.anisotropy = 4;
    Object.assign(this.skin, { map: photo, bumpMap: relief, bumpScale: 0.45 });
    this.addSkin(file);
    this.addCuff();
    this.turner.add(this.hand);
    this.scene.add(this.turner);

    gl.outputColorSpace = "srgb";
    gl.toneMapping = ACESFilmicToneMapping;
    gl.toneMappingExposure = 0.98;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = PCFShadowMap;
    this.scene.environment = new PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.34;
    const key = new DirectionalLight("#fff3e6", 2.5);
    key.position.set(-0.35, 0.5, 0.55);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 5;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.0035;
    Object.assign(key.shadow.camera, { left: -0.2, right: 0.2, top: 0.2, bottom: -0.2, near: 0.1, far: 1.6 });
    const rim = new DirectionalLight("#ffd9c4", 1.6);
    rim.position.set(0.5, 0.25, -0.5);
    this.scene.add(key, rim);
  }

  static async open(base: string): Promise<Studio> {
    const gl = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
    const get = new TextureLoader();
    const [file, photo, relief] = await Promise.all([fetch(`${base}hand/hand.bin`), get.loadAsync(`${base}hand/skin.webp`), get.loadAsync(`${base}hand/relief.webp`)]);
    if (!file.ok) throw new Error("the hand model did not load");
    return new Studio(gl, await file.arrayBuffer(), photo, relief);
  }

  solve(points: ArrayLike<number>): Pose {
    return solve(points, this.rest, this.hinges);
  }

  /** Draw the hand into `to`. `turn` is how far the person has rotated it, in radians. */
  draw(to: CanvasRenderingContext2D, pose: Pose, look: Look, mirror: boolean, turn: { x: number; y: number }): void {
    const { width, height } = to.canvas;
    if (!width || !height) return;
    const skin = new Color(look.skin);
    // The skin picture is stored at 0.6 of its brightness, so its lightest spots still fit in the file.
    this.skin.color.copy(skin).multiplyScalar(1 / 0.6);
    this.skin.sheenColor.copy(skin).lerp(new Color("#ff7a5c"), 0.5);
    this.cloth.color.set(look.cuff);
    this.cloth.sheenColor.set(look.cuff).lerp(new Color("#fff"), 0.4);
    this.lining.color.set(look.cuff).multiplyScalar(0.35);

    const joints = place(pose, this.rest);
    for (const [name, { at, turn: q }] of joints) {
      const b = this.bones.get(name);
      b?.position.copy(at);
      b?.quaternion.copy(q);
    }
    this.cuff.quaternion.copy(pose.palm);
    this.hand.scale.x = mirror ? -1 : 1;
    this.turner.rotation.set(turn.x, turn.y, 0);

    // Keep the whole hand in the picture, with a little of the sleeve.
    const box = new Box3();
    const down = vector(model.arm.at).addScaledVector(vector(model.arm.way), 0.036).applyQuaternion(pose.palm);
    for (const { at } of joints.values()) box.expandByPoint(at);
    box.expandByPoint(down);
    box.expandByScalar(0.017);
    const mid = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    if (mirror) mid.x *= -1;
    this.hand.position.set(-mid.x, -mid.y, -mid.z);
    const ratio = width / height;
    const tall = Math.max(size.y, size.x / ratio, 0.15);
    this.camera.aspect = ratio;
    this.camera.position.set(0, 0, tall / 2 / Math.tan((this.camera.fov * Math.PI) / 360) + size.z / 2);
    this.camera.updateProjectionMatrix();

    this.gl.setSize(width, height, false);
    this.gl.render(this.scene, this.camera);
    to.clearRect(0, 0, width, height);
    to.drawImage(this.gl.domElement, 0, 0);
  }

  private addSkin(file: ArrayBuffer): void {
    const { position, normal, joint, share, uv, index } = model.parts as unknown as Record<"position" | "normal" | "joint" | "share" | "uv" | "index", [number, number]>;
    const shape = new BufferGeometry();
    shape.setAttribute("position", new BufferAttribute(new Float32Array(file, ...position), 3));
    shape.setAttribute("normal", new BufferAttribute(new Int8Array(file, ...normal), 4, true));
    shape.setAttribute("skinIndex", new BufferAttribute(new Uint8Array(file, ...joint), 4));
    shape.setAttribute("skinWeight", new BufferAttribute(new Uint8Array(file, ...share), 4, true));
    shape.setAttribute("uv", new BufferAttribute(new Uint16Array(file, ...uv), 2, true));
    shape.setIndex(new BufferAttribute(new Uint16Array(file, ...index), 1));

    const bones = model.joints.map(({ name }) => {
      const bone = new Bone();
      bone.position.copy(this.rest.get(name)!);
      this.bones.set(name, bone);
      return bone;
    });
    const mesh = new SkinnedMesh(shape, this.skin);
    mesh.add(...bones);
    mesh.updateMatrixWorld(true);
    mesh.bind(new Skeleton(bones));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.hand.add(mesh);
  }

  private addCuff(): void {
    const { at, way, side, wide, thick } = model.arm;
    const radius = wide + 0.0022;
    const sleeve = new Mesh(new CylinderGeometry(radius, radius * 1.32, 0.3, 64, 1, true), this.cloth);
    const fold = new Mesh(new CylinderGeometry(radius + 0.0018, radius + 0.003, 0.02, 64, 1, true), this.cloth);
    const top = new Mesh(new TorusGeometry(radius, 0.0021, 16, 64), this.cloth);
    const bottom = new Mesh(new TorusGeometry(radius + 0.0016, 0.0018, 16, 64), this.cloth);
    const inside = new Mesh(new CircleGeometry(radius, 64), this.lining);
    sleeve.position.y = -0.1625;
    fold.position.y = -0.0205;
    top.position.y = -0.01;
    bottom.position.y = -0.03;
    inside.position.y = -0.0125;
    top.rotation.x = bottom.rotation.x = Math.PI / 2;
    inside.rotation.x = -Math.PI / 2;
    const round = new Group();
    round.add(sleeve, fold, top, bottom, inside);
    for (const m of [sleeve, fold, top, bottom]) m.castShadow = m.receiveShadow = true;
    inside.receiveShadow = true;
    // A wrist is wider than it is thick.
    round.scale.z = (thick + 0.0035) / radius;
    const [x, y] = [vector(side), vector(way).negate()];
    const leaning = new Group();
    leaning.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
    leaning.position.copy(vector(at));
    leaning.add(round);
    this.cuff.add(leaning);
    this.hand.add(this.cuff);
  }
}
