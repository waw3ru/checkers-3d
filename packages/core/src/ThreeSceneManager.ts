/**
 * ThreeSceneManager.ts
 * ---------------------------------------------------------------------------
 * Encapsulates the entire WebGL scene for the 3D checkers board. Shared by the
 * Lit web component and the Vue application so rendering is never duplicated.
 *
 * Coordinate mapping:
 *   worldX = (col - 3.5) * TILE_SIZE
 *   worldZ = (row - 3.5) * TILE_SIZE
 *   board top surface = y 0
 * Thus board row 0 / col 0 is the back-left corner from the default camera
 * position (black's side is nearest the camera at positive Z? No: row 0 is -Z,
 * row 7 is +Z; the camera sits at +Z looking toward -Z, so white's back rank
 * is nearest the camera and black advances toward the viewer).
 *
 * Interaction / raycasting:
 *   Pointer coordinates are converted to Normalized Device Coordinates (-1..1),
 *   a THREE.Raycaster is cast from the camera through that point, and the first
 *   hit is walked up its parent chain until a node with `userData.square` is
 *   found (either a tile mesh or a piece group). A small pointer drag threshold
 *   prevents OrbitControls rotations from being mistaken for square clicks.
 *
 * Animation loop:
 *   A single requestAnimationFrame loop updates OrbitControls damping, pulses
 *   legal-move indicator rings, advances queued move/capture animations via
 *   eased interpolation, smoothly orbits the camera to the active player's
 *   side of the board, and renders the frame. `animateMove()` returns a
 *   Promise that resolves once every hop, capture removal, and crown pop in
 *   the turn has finished, so UI state can be committed only after the visuals.
 *
 * Turn-based camera orientation:
 *   White's back rank is at +Z, black's at -Z. `setTurnPlayer()` animates only
 *   the azimuthal angle (preserving the user's zoom and elevation), taking the
 *   shortest angular path so the player to move always sees their pieces in
 *   front. Dragging the canvas cancels an in-progress camera turn immediately.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BOARD_SIZE, isPlayableSquare } from './CheckersEngine.js';
import type { GameState, Move, Piece, Player, Square } from './CheckersEngine.js';

export type BoardTheme = 'wood' | 'marble';
export type PiecePalette = 'obsidian-ivory' | 'obsidian-crimson';

export interface SceneHighlights {
  selected: Square | null;
  /** Legal moves originating from the selected square. */
  legalTargets: Move[];
  hovered: Square | null;
  lastMove: Move | null;
}

export interface ThreeSceneOptions {
  container: HTMLElement;
  theme?: BoardTheme;
  palette?: PiecePalette;
  /** Automatically orbit to the side of the player whose turn it is. */
  autoRotateOnTurn?: boolean;
  onSquareClick?: (square: Square) => void;
  onSquareHover?: (square: Square | null) => void;
}

interface AnimationTask {
  elapsed: number;
  duration: number;
  update: (easedT: number) => void;
  complete?: () => void;
}

interface CameraTurnAnimation {
  elapsed: number;
  duration: number;
  fromTheta: number;
  deltaTheta: number;
  radius: number;
  polar: number;
  finish: () => void;
}

const TILE_SIZE = 1;
const PIECE_BASE_Y = 0;
const TILE_HEIGHT = 0.18;
const BORDER_HEIGHT = 0.34;
const BORDER_WIDTH = 0.42;
const DRAG_THRESHOLD_PX = 6;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function squareKey(square: Square): string {
  return `${square.row},${square.col}`;
}

function worldPosition(square: Square): { x: number; z: number } {
  return {
    x: (square.col - (BOARD_SIZE - 1) / 2) * TILE_SIZE,
    z: (square.row - (BOARD_SIZE - 1) / 2) * TILE_SIZE,
  };
}

/** Small deterministic PRNG so procedural textures look identical each run. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export class ThreeSceneManager {
  private readonly container: HTMLElement;
  private readonly onSquareClick?: (square: Square) => void;
  private readonly onSquareHover?: (square: Square | null) => void;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly clock = new THREE.Clock();

  private readonly boardGroup = new THREE.Group();
  private readonly piecesGroup = new THREE.Group();
  private readonly highlightsGroup = new THREE.Group();
  private readonly tiles: THREE.Mesh[] = [];

  /** Piece groups keyed by stable piece id. */
  private readonly pieceMeshes = new Map<string, THREE.Group>();
  /** Piece id currently standing on a given square key. */
  private readonly pieceIdBySquare = new Map<string, string>();

  private readonly trackedGeometries = new Set<THREE.BufferGeometry>();
  private readonly trackedMaterials = new Set<THREE.Material>();
  private readonly trackedTextures = new Set<THREE.Texture>();
  /** Textures/materials regenerated when the theme or palette changes. */
  private themeResources: Array<THREE.Material | THREE.Texture> = [];

  private theme: BoardTheme;
  private palette: PiecePalette;
  private autoRotateOnTurn: boolean;
  private cameraTurn: CameraTurnAnimation | null = null;
  private highlights: SceneHighlights = {
    selected: null,
    legalTargets: [],
    hovered: null,
    lastMove: null,
  };
  private lastHoverKey: string | null = null;
  private animations: AnimationTask[] = [];
  private animatedRingMeshes: THREE.Mesh[] = [];
  private rafId = 0;
  private disposed = false;
  private pointerDown: { x: number; y: number } | null = null;

  private resizeObserver: ResizeObserver | null = null;
  private pieceMaterials: {
    black: THREE.MeshStandardMaterial;
    white: THREE.MeshStandardMaterial;
    accent: THREE.MeshStandardMaterial;
    crown: THREE.MeshStandardMaterial;
  } | null = null;
  private pieceGeometry: THREE.LatheGeometry | null = null;
  private accentRingGeometry: THREE.TorusGeometry | null = null;
  private crownBaseGeometry: THREE.CylinderGeometry | null = null;
  private crownRingGeometry: THREE.TorusGeometry | null = null;
  private crownSpikeGeometry: THREE.ConeGeometry | null = null;
  private ringGeometry: THREE.RingGeometry | null = null;
  private squareOverlayGeometry: THREE.PlaneGeometry | null = null;
  private highlightMaterials: {
    lastFrom: THREE.MeshBasicMaterial;
    lastTo: THREE.MeshBasicMaterial;
    hover: THREE.MeshBasicMaterial;
    select: THREE.MeshBasicMaterial;
    captureTarget: THREE.MeshBasicMaterial;
    quietTarget: THREE.MeshBasicMaterial;
    intermediate: THREE.MeshBasicMaterial;
  } | null = null;

  constructor(options: ThreeSceneOptions) {
    this.container = options.container;
    this.onSquareClick = options.onSquareClick;
    this.onSquareHover = options.onSquareHover;
    this.theme = options.theme ?? 'wood';
    this.palette = options.palette ?? 'obsidian-crimson';
    this.autoRotateOnTurn = options.autoRotateOnTurn ?? true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1118);
    // Keep fog well behind the board so the default camera never washes it out.
    this.scene.fog = new THREE.Fog(0x0d1118, 22, 40);

    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 100);

    // Start zoomed out enough to see the entire framed board with breathing
    // room. Portrait/narrow viewports need extra distance so the board's width
    // (up to 6.3 half-diagonal when rotated) still fits inside the frustum.
    const halfFovTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const requiredForHeight = 5.8 / halfFovTan;
    const requiredForWidth = 5.8 / (halfFovTan * Math.max(aspect, 0.45));
    const initialDistance = Math.min(Math.max(requiredForHeight, requiredForWidth), 24);
    const polar = THREE.MathUtils.degToRad(47);
    this.camera.position.set(
      0,
      initialDistance * Math.cos(polar),
      initialDistance * Math.sin(polar),
    );

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 26;
    this.controls.minPolarAngle = 0.25;
    this.controls.maxPolarAngle = Math.PI / 2.35;
    this.controls.target.set(0, 0, 0);
    this.controls.update();

    this.setupLighting();
    this.buildSharedGeometry();
    this.buildBoard();
    this.applyMaterials();

    this.scene.add(this.boardGroup, this.piecesGroup, this.highlightsGroup);

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this.resize);

    this.clock.start();
    this.startLoop();
  }

  // -------------------------------------------------------------------------
  // Scene construction
  // -------------------------------------------------------------------------

  private setupLighting(): void {
    const ambient = new THREE.AmbientLight(0xd7e2ff, 0.55);
    const hemisphere = new THREE.HemisphereLight(0xf3f0e6, 0x1c2430, 0.5);

    const keyLight = new THREE.DirectionalLight(0xfff3e0, 2.1);
    keyLight.position.set(5, 11, 6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    keyLight.shadow.bias = -0.0004;

    const fillLight = new THREE.DirectionalLight(0x88b5ff, 0.55);
    fillLight.position.set(-6, 6, -5);

    this.scene.add(ambient, hemisphere, keyLight, fillLight);
  }

  private trackGeometry<T extends THREE.BufferGeometry>(geometry: T): T {
    this.trackedGeometries.add(geometry);
    return geometry;
  }

  private trackMaterial<T extends THREE.Material>(material: T): T {
    this.trackedMaterials.add(material);
    return material;
  }

  private trackTexture<T extends THREE.Texture>(texture: T): T {
    this.trackedTextures.add(texture);
    return texture;
  }

  private buildSharedGeometry(): void {
    // Turned checker silhouette generated by revolving a 2D profile.
    const profile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.3, 0),
      new THREE.Vector2(0.35, 0.035),
      new THREE.Vector2(0.35, 0.095),
      new THREE.Vector2(0.31, 0.135),
      new THREE.Vector2(0.27, 0.145),
      new THREE.Vector2(0.25, 0.175),
      new THREE.Vector2(0.19, 0.195),
      new THREE.Vector2(0, 0.195),
    ];
    this.pieceGeometry = this.trackGeometry(new THREE.LatheGeometry(profile, 40));
    this.accentRingGeometry = this.trackGeometry(new THREE.TorusGeometry(0.275, 0.014, 8, 40));
    this.crownBaseGeometry = this.trackGeometry(new THREE.CylinderGeometry(0.16, 0.18, 0.035, 24));
    this.crownRingGeometry = this.trackGeometry(new THREE.TorusGeometry(0.135, 0.022, 10, 28));
    this.crownSpikeGeometry = this.trackGeometry(new THREE.ConeGeometry(0.032, 0.1, 8));
    this.ringGeometry = this.trackGeometry(new THREE.RingGeometry(0.28, 0.38, 36));
    this.squareOverlayGeometry = this.trackGeometry(new THREE.PlaneGeometry(TILE_SIZE * 0.96, TILE_SIZE * 0.96));

    const basic = (color: number, opacity: number, doubleSide = false) =>
      this.trackMaterial(
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthWrite: false,
          ...(doubleSide ? { side: THREE.DoubleSide } : {}),
        }),
      );

    this.highlightMaterials = {
      lastFrom: basic(0x6fa8ff, 0.12),
      lastTo: basic(0x6fa8ff, 0.2),
      hover: basic(0x9be7ff, 0.22, true),
      select: basic(0xffd479, 0.34, true),
      captureTarget: basic(0xff7b6b, 0.9, true),
      quietTarget: basic(0x6ef2c2, 0.9, true),
      intermediate: basic(0xffb36b, 0.55, true),
    };
  }

  private createWoodTexture(baseHex: string, grainHex: string, seed: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const random = seededRandom(seed);

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 90; i++) {
      const y = random() * 256;
      const amplitude = 1.5 + random() * 5;
      const frequency = 0.012 + random() * 0.025;
      const phase = random() * Math.PI * 2;
      ctx.beginPath();
      ctx.strokeStyle = grainHex;
      ctx.globalAlpha = 0.04 + random() * 0.12;
      ctx.lineWidth = 0.6 + random() * 2.1;
      for (let x = 0; x <= 256; x += 4) {
        const yy = y + Math.sin(x * frequency + phase) * amplitude;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return this.trackTexture(texture);
  }

  private createMarbleTexture(baseHex: string, veinHex: string, seed: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const random = seededRandom(seed);

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 26; i++) {
      let x = random() * 256;
      let y = random() * 256;
      const angle = random() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.strokeStyle = veinHex;
      ctx.globalAlpha = 0.08 + random() * 0.18;
      ctx.lineWidth = 0.5 + random() * 1.8;
      for (let step = 0; step < 12; step++) {
        x += Math.cos(angle + (random() - 0.5) * 0.9) * (12 + random() * 14);
        y += Math.sin(angle + (random() - 0.5) * 0.9) * (12 + random() * 14);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return this.trackTexture(texture);
  }

  private buildBoard(): void {
    const tileGeometry = this.trackGeometry(new THREE.BoxGeometry(TILE_SIZE, TILE_HEIGHT, TILE_SIZE));
    const baseHalf = (BOARD_SIZE * TILE_SIZE) / 2 + BORDER_WIDTH;
    const baseGeometry = this.trackGeometry(new THREE.BoxGeometry(baseHalf * 2, 0.24, baseHalf * 2));
    const longBeam = this.trackGeometry(new THREE.BoxGeometry(baseHalf * 2, BORDER_HEIGHT, BORDER_WIDTH));
    const shortBeam = this.trackGeometry(new THREE.BoxGeometry(BORDER_WIDTH, BORDER_HEIGHT, BOARD_SIZE * TILE_SIZE));

    const base = new THREE.Mesh(baseGeometry, new THREE.MeshStandardMaterial());
    base.position.y = -TILE_HEIGHT - 0.12;
    base.receiveShadow = true;
    this.boardGroup.add(base);

    // Four raised border beams framing the 8x8 play area.
    const edgeOffset = (BOARD_SIZE * TILE_SIZE) / 2 + BORDER_WIDTH / 2;
    const frameMeshes: THREE.Mesh[] = [];
    for (const sign of [-1, 1]) {
      const northSouth = new THREE.Mesh(longBeam, new THREE.MeshStandardMaterial());
      northSouth.position.set(0, (BORDER_HEIGHT - TILE_HEIGHT) / 2, sign * edgeOffset);
      northSouth.castShadow = true;
      northSouth.receiveShadow = true;
      frameMeshes.push(northSouth);

      const eastWest = new THREE.Mesh(shortBeam, new THREE.MeshStandardMaterial());
      eastWest.position.set(sign * edgeOffset, (BORDER_HEIGHT - TILE_HEIGHT) / 2, 0);
      eastWest.castShadow = true;
      eastWest.receiveShadow = true;
      frameMeshes.push(eastWest);
    }

    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        const { x, z } = worldPosition({ row, col });
        const tile = new THREE.Mesh(tileGeometry, new THREE.MeshStandardMaterial());
        tile.position.set(x, -TILE_HEIGHT / 2, z);
        tile.receiveShadow = true;
        // userData.square lets the raycaster resolve a hit straight to a board cell.
        tile.userData.square = { row, col };
        tile.userData.tile = true;
        this.tiles.push(tile);
        this.boardGroup.add(tile);
      }
    }

    this.boardGroup.add(...frameMeshes);
    this.frameMeshes = frameMeshes;
    this.baseMesh = base;
  }

  private frameMeshes: THREE.Mesh[] = [];
  private baseMesh: THREE.Mesh | null = null;

  private applyMaterials(): void {
    for (const resource of this.themeResources) {
      resource.dispose();
      this.trackedMaterials.delete(resource as THREE.Material);
      this.trackedTextures.delete(resource as THREE.Texture);
    }
    this.themeResources = [];

    const isWood = this.theme === 'wood';
    const lightTexture = isWood
      ? this.createWoodTexture('#d9b584', '#7a4c24', 101)
      : this.createMarbleTexture('#e7e4dc', '#8f929c', 202);
    const darkTexture = isWood
      ? this.createWoodTexture('#4a2d1c', '#1e1109', 303)
      : this.createMarbleTexture('#292e38', '#7b8494', 404);
    const frameTexture = isWood
      ? this.createWoodTexture('#2b190f', '#120905', 505)
      : this.createMarbleTexture('#1b1f27', '#5c6472', 606);

    const light = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: lightTexture,
        roughness: isWood ? 0.52 : 0.28,
        metalness: isWood ? 0.02 : 0.08,
      }),
    );
    const dark = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: darkTexture,
        roughness: isWood ? 0.48 : 0.24,
        metalness: isWood ? 0.03 : 0.12,
      }),
    );
    const frame = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        map: frameTexture,
        roughness: isWood ? 0.42 : 0.2,
        metalness: isWood ? 0.05 : 0.14,
      }),
    );
    const base = this.trackMaterial(
      new THREE.MeshStandardMaterial({ color: isWood ? 0x1b100a : 0x141820, roughness: 0.6 }),
    );

    for (const tile of this.tiles) {
      const { row, col } = tile.userData.square as Square;
      tile.material = isPlayableSquare(row, col) ? dark : light;
    }
    for (const mesh of this.frameMeshes) mesh.material = frame;
    if (this.baseMesh) this.baseMesh.material = base;

    const whiteColor = this.palette === 'obsidian-crimson' ? 0xf3ece0 : 0xefe9df;
    const accentColor = this.palette === 'obsidian-crimson' ? 0x9e2334 : 0x2b4c7e;

    const black = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x16181f,
        roughness: 0.36,
        metalness: 0.22,
      }),
    );
    const white = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: whiteColor,
        roughness: 0.24,
        metalness: 0.05,
      }),
    );
    const accent = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: accentColor,
        roughness: 0.32,
        metalness: 0.12,
      }),
    );
    const crown = this.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xe3b85c,
        roughness: 0.25,
        metalness: 0.78,
        emissive: 0x3c2604,
        emissiveIntensity: 0.25,
      }),
    );
    this.pieceMaterials = { black, white, accent, crown };
    this.themeResources.push(
      lightTexture,
      darkTexture,
      frameTexture,
      light,
      dark,
      frame,
      base,
      black,
      white,
      accent,
      crown,
    );

    // Re-skin existing pieces without recreating them.
    for (const group of this.pieceMeshes.values()) {
      const player = group.userData.player as 'black' | 'white';
      const body = group.getObjectByName('body') as THREE.Mesh | undefined;
      const ring = group.getObjectByName('accent') as THREE.Mesh | undefined;
      if (body) body.material = player === 'black' ? black : white;
      if (ring) ring.material = accent;
      group.traverse((object) => {
        if (object.userData.isCrown && object instanceof THREE.Mesh) object.material = crown;
      });
    }
  }

  private createPieceMesh(piece: Piece): THREE.Group {
    const materials = this.pieceMaterials!;
    const group = new THREE.Group();
    const body = new THREE.Mesh(this.pieceGeometry!, piece.player === 'black' ? materials.black : materials.white);
    body.name = 'body';
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const accent = new THREE.Mesh(this.accentRingGeometry!, materials.accent);
    accent.name = 'accent';
    accent.rotation.x = Math.PI / 2;
    accent.position.y = 0.115;
    group.add(accent);

    group.userData = {
      pieceId: piece.id,
      player: piece.player,
      pieceType: piece.type,
      square: { row: piece.row, col: piece.col },
    };
    const { x, z } = worldPosition(piece);
    group.position.set(x, PIECE_BASE_Y, z);

    if (piece.type === 'king') this.addCrown(group, 1);
    return group;
  }

  /** Kings carry a golden 3D crown (base disc, ring, and five spikes). */
  private addCrown(group: THREE.Group, initialScale: number): void {
    if (group.getObjectByName('crown')) return;
    const crownMaterial = this.pieceMaterials!.crown;
    const crown = new THREE.Group();
    crown.name = 'crown';
    crown.userData.isCrown = true;

    const base = new THREE.Mesh(this.crownBaseGeometry!, crownMaterial);
    base.position.y = 0.212;
    base.castShadow = true;
    crown.add(base);

    const ring = new THREE.Mesh(this.crownRingGeometry!, crownMaterial);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.252;
    crown.add(ring);

    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(this.crownSpikeGeometry!, crownMaterial);
      spike.position.set(Math.cos(angle) * 0.13, 0.3, Math.sin(angle) * 0.13);
      spike.castShadow = true;
      crown.add(spike);
    }

    crown.scale.setScalar(initialScale);
    crown.traverse((object) => {
      object.userData.isCrown = true;
    });
    group.add(crown);
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /** Instantly rebuild piece meshes from a game state (init, reset, undo). */
  syncBoard(state: GameState): void {
    // Reset/undo should immediately face the active side without a long swing.
    this.setTurnPlayer(state.turn, false);
    for (const group of this.pieceMeshes.values()) {
      this.piecesGroup.remove(group);
    }
    this.pieceMeshes.clear();
    this.pieceIdBySquare.clear();

    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        const piece = state.board[row][col];
        if (!piece) continue;
        const mesh = this.createPieceMesh(piece);
        this.piecesGroup.add(mesh);
        this.pieceMeshes.set(piece.id, mesh);
        this.pieceIdBySquare.set(squareKey(piece), piece.id);
      }
    }
  }

  setTheme(theme: BoardTheme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.applyMaterials();
  }

  setPalette(palette: PiecePalette): void {
    if (palette === this.palette) return;
    this.palette = palette;
    this.applyMaterials();
  }

  setHighlights(highlights: Partial<SceneHighlights>): void {
    this.highlights = { ...this.highlights, ...highlights };
    this.rebuildHighlights();
  }

  setAutoRotateOnTurn(enabled: boolean): void {
    this.autoRotateOnTurn = enabled;
    if (!enabled) this.cancelCameraTurn();
  }

  /**
   * Orbit the camera to the side of `player` so their pieces are in front.
   * Only the azimuthal angle changes: the user's zoom distance and elevation
   * are preserved. `animate = false` snaps instantly (used on init/reset/undo).
   */
  setTurnPlayer(player: Player, animate = true): Promise<void> {
    if (!this.autoRotateOnTurn && animate) return Promise.resolve();

    const targetTheta = player === 'white' ? 0 : Math.PI;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const radius = offset.length();
    if (radius < 0.001) return Promise.resolve();
    const polar = Math.acos(THREE.MathUtils.clamp(offset.y / radius, -1, 1));
    const fromTheta = Math.atan2(offset.x, offset.z);

    // Shortest angular path around the board (avoids a 350-degree swing).
    let deltaTheta = targetTheta - fromTheta;
    while (deltaTheta > Math.PI) deltaTheta -= Math.PI * 2;
    while (deltaTheta < -Math.PI) deltaTheta += Math.PI * 2;

    if (Math.abs(deltaTheta) < 0.01) {
      this.cancelCameraTurn();
      this.applyCameraAzimuth(targetTheta, radius, polar);
      this.controls.update();
      return Promise.resolve();
    }

    if (!animate) {
      this.cancelCameraTurn();
      this.applyCameraAzimuth(targetTheta, radius, polar);
      this.controls.update();
      return Promise.resolve();
    }

    this.cancelCameraTurn();
    this.controls.enableDamping = false;
    return new Promise<void>((resolve) => {
      this.cameraTurn = {
        elapsed: 0,
        duration: 0.65,
        fromTheta,
        deltaTheta,
        radius,
        polar,
        finish: () => {
          this.cameraTurn = null;
          this.controls.enableDamping = true;
          this.controls.update();
          resolve();
        },
      };
    });
  }

  private cancelCameraTurn(): void {
    const current = this.cameraTurn;
    if (!current) return;
    this.cameraTurn = null;
    this.controls.enableDamping = true;
    current.finish();
  }

  private applyCameraAzimuth(theta: number, radius: number, polar: number): void {
    const sinPolar = Math.sin(polar);
    this.camera.position.set(
      this.controls.target.x + radius * sinPolar * Math.sin(theta),
      this.controls.target.y + radius * Math.cos(polar),
      this.controls.target.z + radius * sinPolar * Math.cos(theta),
    );
    this.camera.lookAt(this.controls.target);
  }

  /** Smoothly play a complete turn (slide, one or more jumps, removals, crown). */
  async animateMove(move: Move): Promise<void> {
    const moverId = this.pieceIdBySquare.get(squareKey(move.from));
    if (!moverId) {
      throw new Error(`Scene is out of sync: no piece at ${move.from.row},${move.from.col}`);
    }
    const mover = this.pieceMeshes.get(moverId)!;
    const hopDuration = move.isCapture ? 0.34 : 0.42;

    for (let i = 0; i < move.path.length - 1; i++) {
      const from = move.path[i];
      const to = move.path[i + 1];
      const start = worldPosition(from);
      const end = worldPosition(to);
      const arcHeight = move.isCapture ? 0.72 : 0.24;

      // For a jump, the captured piece sits exactly halfway between the two
      // landing squares; animate its removal as the mover passes overhead.
      if (move.isCapture) {
        const victimSquare = {
          row: (from.row + to.row) / 2,
          col: (from.col + to.col) / 2,
        };
        const victimId = this.pieceIdBySquare.get(squareKey(victimSquare));
        if (victimId) {
          const victimMesh = this.pieceMeshes.get(victimId);
          if (victimMesh) {
            this.pieceIdBySquare.delete(squareKey(victimSquare));
            this.pieceMeshes.delete(victimId);
            this.queueCaptureRemoval(victimMesh, hopDuration * 0.55);
          }
        }
      }

      await this.queueTask(hopDuration, (t) => {
        const eased = easeInOutCubic(t);
        mover.position.x = start.x + (end.x - start.x) * eased;
        mover.position.z = start.z + (end.z - start.z) * eased;
        const arc = Math.sin(Math.PI * t);
        mover.position.y = PIECE_BASE_Y + arc * arcHeight;
        mover.scale.setScalar(1 + arc * (move.isCapture ? 0.07 : 0.03));
      });

      mover.position.set(end.x, PIECE_BASE_Y, end.z);
      mover.scale.setScalar(1);
      mover.userData.square = { row: to.row, col: to.col };
      this.pieceIdBySquare.delete(squareKey(from));
      this.pieceIdBySquare.set(squareKey(to), moverId);
    }

    if (move.promotes) {
      mover.userData.pieceType = 'king';
      await this.queueTask(0.28, (t) => {
        if (!mover.getObjectByName('crown')) this.addCrown(mover, 0.01);
        const crown = mover.getObjectByName('crown');
        if (crown) crown.scale.setScalar(Math.max(0.01, easeOutBack(t)));
      });
      const crown = mover.getObjectByName('crown');
      if (crown) crown.scale.setScalar(1);
    }

    this.setHighlights({ lastMove: move });
  }

  private queueTask(duration: number, update: (easedT: number) => void): Promise<void> {
    return new Promise<void>((resolve) => {
      this.animations.push({
        elapsed: 0,
        duration,
        update,
        complete: resolve,
      });
    });
  }

  private queueCaptureRemoval(mesh: THREE.Group, delay: number): void {
    let started = false;
    this.animations.push({
      elapsed: 0,
      duration: delay + 0.24,
      update: (t) => {
        if (t < 0.35) return;
        if (!started) {
          started = true;
          mesh.castShadow = false;
        }
        const progress = Math.min((t - 0.35) / 0.65, 1);
        mesh.scale.setScalar(Math.max(0.001, 1 - progress));
        mesh.position.y = PIECE_BASE_Y - progress * 0.28;
        mesh.rotation.y = progress * Math.PI * 0.8;
      },
      complete: () => {
        this.piecesGroup.remove(mesh);
      },
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelCameraTurn();
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.resize);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.controls.dispose();

    for (const geometry of this.trackedGeometries) geometry.dispose();
    for (const material of this.trackedMaterials) material.dispose();
    for (const texture of this.trackedTextures) texture.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // -------------------------------------------------------------------------
  // Highlights & render loop
  // -------------------------------------------------------------------------

  private rebuildHighlights(): void {
    this.highlightsGroup.clear();
    this.animatedRingMeshes = [];
    const { selected, legalTargets, hovered, lastMove } = this.highlights;
    const mats = this.highlightMaterials!;

    // Subtle tint on the origin and destination of the most recent turn.
    if (lastMove) {
      for (const [square, material] of [
        [lastMove.from, mats.lastFrom],
        [lastMove.to, mats.lastTo],
      ] as const) {
        const overlay = new THREE.Mesh(this.squareOverlayGeometry!, material);
        const { x, z } = worldPosition(square);
        overlay.rotation.x = -Math.PI / 2;
        overlay.position.set(x, 0.006, z);
        this.highlightsGroup.add(overlay);
      }
    }

    if (hovered && isPlayableSquare(hovered.row, hovered.col)) {
      const overlay = new THREE.Mesh(this.squareOverlayGeometry!, mats.hover);
      const { x, z } = worldPosition(hovered);
      overlay.rotation.x = -Math.PI / 2;
      overlay.position.set(x, 0.009, z);
      this.highlightsGroup.add(overlay);
    }

    if (selected) {
      const overlay = new THREE.Mesh(this.squareOverlayGeometry!, mats.select);
      const { x, z } = worldPosition(selected);
      overlay.rotation.x = -Math.PI / 2;
      overlay.position.set(x, 0.012, z);
      this.highlightsGroup.add(overlay);
    }

    // Glowing target rings on every legal destination square; for capture
    // chains, intermediate landing squares get a smaller pulsing dot.
    const seenTargets = new Set<string>();
    const intermediates = new Set<string>();
    for (const move of legalTargets) {
      const targetKey = squareKey(move.to);
      if (selected && !seenTargets.has(targetKey)) {
        seenTargets.add(targetKey);
        const ring = new THREE.Mesh(
          this.ringGeometry!,
          move.isCapture ? mats.captureTarget : mats.quietTarget,
        );
        const { x, z } = worldPosition(move.to);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, 0.016, z);
        ring.userData.phase = seenTargets.size * 0.6;
        this.highlightsGroup.add(ring);
        this.animatedRingMeshes.push(ring);
      }
      for (let i = 1; i < move.path.length - 1; i++) {
        intermediates.add(squareKey(move.path[i]));
      }
    }

    for (const key of intermediates) {
      if (seenTargets.has(key)) continue;
      const [row, col] = key.split(',').map(Number);
      const dot = new THREE.Mesh(this.ringGeometry!, mats.intermediate);
      const { x, z } = worldPosition({ row, col });
      dot.rotation.x = -Math.PI / 2;
      dot.scale.setScalar(0.42);
      dot.position.set(x, 0.016, z);
      this.highlightsGroup.add(dot);
    }
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);

      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;

      const remaining: AnimationTask[] = [];
      for (const task of this.animations) {
        task.elapsed += dt;
        const t = Math.min(task.elapsed / task.duration, 1);
        task.update(t);
        if (t < 1) remaining.push(task);
        else task.complete?.();
      }
      this.animations = remaining;

      if (this.cameraTurn) {
        const turn = this.cameraTurn;
        turn.elapsed += dt;
        const t = Math.min(turn.elapsed / turn.duration, 1);
        this.applyCameraAzimuth(
          turn.fromTheta + turn.deltaTheta * easeInOutCubic(t),
          turn.radius,
          turn.polar,
        );
        if (t >= 1) turn.finish();
      }

      for (const ring of this.animatedRingMeshes) {
        const scale = 1 + 0.08 * Math.sin(elapsed * 3.2 + (ring.userData.phase as number));
        ring.scale.setScalar(scale);
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  // -------------------------------------------------------------------------
  // Pointer / raycast handling
  // -------------------------------------------------------------------------

  private pickSquare(clientX: number, clientY: number): Square | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;

    // Convert screen pixels into NDC space expected by THREE.Raycaster.
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects([...this.piecesGroup.children, ...this.tiles], true);
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node) {
        if (node.userData.square) return node.userData.square as Square;
        node = node.parent;
      }
    }
    return null;
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pointerDown = { x: event.clientX, y: event.clientY };
    // Manual orbiting always takes priority over an automatic turn rotation.
    this.cancelCameraTurn();
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (!this.pointerDown) return;
    const dx = event.clientX - this.pointerDown.x;
    const dy = event.clientY - this.pointerDown.y;
    this.pointerDown = null;
    if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) return;
    const square = this.pickSquare(event.clientX, event.clientY);
    if (square) this.onSquareClick?.(square);
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const square = this.pickSquare(event.clientX, event.clientY);
    const key = square ? squareKey(square) : null;
    if (key === this.lastHoverKey) return;
    this.lastHoverKey = key;
    this.setHighlights({ hovered: square });
    this.onSquareHover?.(square);
  };

  private readonly handlePointerLeave = (): void => {
    this.pointerDown = null;
    this.lastHoverKey = null;
    this.setHighlights({ hovered: null });
    this.onSquareHover?.(null);
  };

  private readonly resize = (): void => {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };
}
