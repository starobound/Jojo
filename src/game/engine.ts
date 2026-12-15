import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { MusicMood, SoundEngine } from './audio';
import {
  applyPoseToRigs,
  ArticulatedRig,
  buildCustomHeroRig,
  buildCustomStandRig,
  buildDestructibleMesh,
  buildEnemyRig,
  buildNpcCharacterRig,
  buildRoadRollerGroup,
  buildSwappablePropMesh,
  CelFlashMaterial,
  getPropertyHexColor,
} from './characterMesh';
import {
  applyDestructibleDamage,
  calculateHitDamage,
  computePoseEffect,
  computeStandStats,
  DestructibleState,
  flushTimeStopHits,
  FrozenDamageEntry,
  getPropertyKnockbackMultiplier,
  getStyleRank,
  queueTimeStopHit,
  swapPhysicalProperties,
} from './combatMath';
import {
  createArenaFloorTexture,
  createContactShadowTexture,
  createKatakanaSpriteTexture,
  createMicroReliefBumpTexture,
  createNeonSignTexture,
  createWorldNameplateTexture,
} from './proceduralTextures';
import { STORY_EPISODES } from './storyData';
import {
  DestructibleKind,
  DialogueLine,
  EnemyArchetype,
  EpisodeDef,
  GamePhase,
  HudSnapshot,
  PhysicalProperty,
  PlayerProfile,
  POSE_CATALOG,
  PoseId,
  WorldInteractableDef,
} from './types';

interface DestructibleEntity {
  state: DestructibleState;
  group: THREE.Group;
  position: THREE.Vector3;
  radius: number;
  debrisColor: string;
  flashTimer: number;
}

interface SwappablePropEntity {
  id: string;
  label: string;
  property: PhysicalProperty;
  group: THREE.Group;
  ringMesh: THREE.Mesh | null;
  position: THREE.Vector3;
  radius: number;
}

interface InteractableEntity {
  def: WorldInteractableDef;
  group: THREE.Group;
  beaconMesh: THREE.Object3D | null;
  ringMesh: THREE.Mesh | null;
  position: THREE.Vector3;
  property: PhysicalProperty;
  talked: boolean;
  puzzleSolved: boolean;
  waveTriggered: boolean;
}

interface EnemyEntity {
  id: string;
  archetype: EnemyArchetype;
  isBoss: boolean;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  property: PhysicalProperty;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  root: THREE.Group;
  body: THREE.Group;
  standFloat: THREE.Group | null;
  flashMaterials: CelFlashMaterial[];
  baseScale: number;
  flashTimer: number;
  stunTimer: number;
  attackCooldown: number;
  windupTimer: number;
  windupKind: 'melee' | 'charge' | 'ranged' | 'boss_slam' | 'chronos_freeze' | null;
  telegraphMesh: THREE.Mesh;
  chargeDir: THREE.Vector3;
  orbitSign: number;
  koTimer: number;
  dead: boolean;
}

interface ProjectileEntity {
  active: boolean;
  fromPlayer: boolean;
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  life: number;
  damage: number;
  radius: number;
}

interface ParticleSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Vector3;
  rotVel: THREE.Vector3;
  scale: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

interface FloatingCallout {
  sprite: THREE.Sprite;
  velY: number;
  life: number;
  maxLife: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface RoadRollerDrop {
  active: boolean;
  group: THREE.Group;
  targetPos: THREE.Vector3;
  y: number;
  vy: number;
  impacted: boolean;
  linger: number;
  damage: number;
}

type SwapCandidate =
  | { kind: 'prop'; id: string; label: string; property: PhysicalProperty; pos: THREE.Vector3; entity: SwappablePropEntity }
  | { kind: 'interactable'; id: string; label: string; property: PhysicalProperty; pos: THREE.Vector3; entity: InteractableEntity }
  | { kind: 'enemy'; id: string; label: string; property: PhysicalProperty; pos: THREE.Vector3; entity: EnemyEntity };

const ARENA_RADIUS = 32;
const PARTICLE_POOL_SIZE = 160;
const DEBRIS_POOL_SIZE = 110;
const PROJECTILE_POOL_SIZE = 60;

// Module-scope scratch math objects (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

export class StandGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private lastMood: MusicMood = 'off';
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private sound: SoundEngine;

  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private contactShadowTex: THREE.CanvasTexture;
  private fabricBumpTex: THREE.CanvasTexture;
  private metalBumpTex: THREE.CanvasTexture;
  private brickBumpTex: THREE.CanvasTexture;

  private arenaGroup = new THREE.Group();
  private customStageGroup = new THREE.Group();
  private floorMesh: THREE.Mesh | null = null;
  private floorTextures: {
    colorMap: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  } | null = null;
  private signTextures: THREE.CanvasTexture[] = [];
  private clockHandA: THREE.Object3D | null = null;
  private clockHandB: THREE.Object3D | null = null;
  private targetReticle: THREE.Mesh;

  private heroRig!: ArticulatedRig;
  private standRig!: ArticulatedRig;
  private tobyCompanion!: THREE.Group;
  private noaCompanion!: THREE.Group;
  private tobyPos = new THREE.Vector3(-2.6, 0, 14.5);
  private noaPos = new THREE.Vector3(2.6, 0, 14.5);

  private playerPos = new THREE.Vector3(0, 0, 12);
  private playerVel = new THREE.Vector3();
  private playerYaw = Math.PI;
  private playerWalkPhase = 0;
  private standFloatPhase = 0;
  private idleTime = 0;
  private standActionTimer = 0;
  private standActionType: 'idle' | 'barrage' | 'heavy' | 'pose' | 'dash' = 'idle';
  private activePoseId: PoseId = 'point_destiny';
  private poseTimer = 0;
  private poseCycleIndex = 0;
  private comboStep = 0;

  private phase: GamePhase = 'title';
  private profile: PlayerProfile;
  private currentEpisodeIdx = 0;
  private completedObjectiveIds = new Set<string>();
  private activeCombatObjectiveId: string | null = null;
  private storyPowerMul = 1.0;
  private truthScore = 0;
  private cluesFound = 0;
  private endingChoice: 'none' | 'destroyed_system' | 'preserved_paradise' = 'none';

  // Player Combat State
  private hp = 150;
  private maxHp = 150;
  private standEnergy = 100;
  private maxStandEnergy = 100;
  private stylePoints = 0;
  private combo = 0;
  private comboDecayTimer = 0;
  private maxCombo = 0;
  private score = 0;
  private clearTime = 0;
  private invulnTimer = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private cameraYaw = 0;
  private poseCameraTimer = 0;
  private rotatedLandscape = false;
  private touchOrbitActive = false;
  private customDragActive = false;
  private lastPointerY = 0;

  // Thursday 11-Minute Clock Rewind Anomaly
  private clockAnomalyTimer = 18;
  private clockAnomalyActive = false;

  // Cooldowns
  private barrageFireTimer = 0;
  private heavyCooldown = 0;
  private ultCooldown = 0;
  private poseCooldown = 0;
  private dashCooldown = 0;
  private dashTimer = 0;
  private dashDir = new THREE.Vector3(0, 0, -1);

  // Time Stop
  private timeStopRemaining = 0;
  private enemyTimeStopRemaining = 0;
  private frozenDamageBuffer = new Map<string, FrozenDamageEntry>();
  private savedSkyColor = new THREE.Color('#60a5fa');
  private savedFogColor = new THREE.Color('#bfdbfe');

  // Adventure Entities & Pools
  private destructibles: DestructibleEntity[] = [];
  private swappableProps: SwappablePropEntity[] = [];
  private interactables: InteractableEntity[] = [];
  private lieObjects: THREE.Group[] = [];
  private destroyedCount = 0;
  private totalDestructibles = 0;

  private selectedSwap: SwapCandidate | null = null;
  private lastSwapMessage: string | null = null;
  private swapMessageTimer = 0;
  private companionBanter: string | null = null;
  private banterTimer = 0;

  private enemies: EnemyEntity[] = [];
  private enemyCounter = 0;
  private projectiles: ProjectileEntity[] = [];
  private shockwaves: ShockwaveRing[] = [];
  private callouts: FloatingCallout[] = [];
  private calloutTextures: Record<string, THREE.CanvasTexture> = {};

  private particleInstanced!: THREE.InstancedMesh;
  private particlePool: ParticleSlot[] = [];
  private particleCursor = 0;

  private debrisInstanced!: THREE.InstancedMesh;
  private debrisPool: ParticleSlot[] = [];
  private debrisCursor = 0;

  private roadRoller: RoadRollerDrop;

  // Input (Keyboard + Pointer + Virtual Joystick + Smash Button)
  private keysPressed = new Set<string>();
  private virtualJoystick = { x: 0, y: 0 };
  private barrageHeld = false;
  private mouseDown = false;
  private rightMouseDown = false;
  private lastPointerX = 0;
  private pointerNdc = new THREE.Vector2(0, 0);
  private aimWorldPoint = new THREE.Vector3(0, 0, 0);
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // Callbacks
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onOutcome: (outcome: 'victory' | 'defeat', snapshot: HudSnapshot) => void;
  private onWorldDialogue?: (interactable: WorldInteractableDef, lines: DialogueLine[]) => void;

  private hudEmitTimer = 0;
  private activePoseBanner: string | null = null;
  private poseBannerTimer = 0;
  private activeCallout: string | null = null;
  private calloutBannerTimer = 0;
  private outcome: 'none' | 'victory' | 'defeat' = 'none';

  private frameId = 0;
  private disposed = false;
  private lastTimeMs = performance.now();
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialProfile: PlayerProfile,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onOutcome: (outcome: 'victory' | 'defeat', snapshot: HudSnapshot) => void,
    onWorldDialogue?: (interactable: WorldInteractableDef, lines: DialogueLine[]) => void,
  ) {
    this.container = container;
    this.profile = structuredClone(initialProfile);
    this.onHudUpdate = onHudUpdate;
    this.onOutcome = onOutcome;
    this.onWorldDialogue = onWorldDialogue;
    this.sound = new SoundEngine();

    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#60a5fa');
    this.scene.fog = new THREE.FogExp2('#bfdbfe', 0.0095);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    pmremGenerator.dispose();

    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.2, 220);
    this.setupPostProcessing(width, height);
    this.camera.position.set(0, 4.2, 20);

    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    this.contactShadowTex = createContactShadowTexture();
    this.fabricBumpTex = createMicroReliefBumpTexture('fabric', aniso);
    this.metalBumpTex = createMicroReliefBumpTexture('metal', aniso);
    this.brickBumpTex = createMicroReliefBumpTexture('brick', aniso);

    this.setupLighting();
    this.scene.add(this.arenaGroup);
    this.buildCustomTurntableStage();
    this.scene.add(this.customStageGroup);

    this.targetReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.78, 24),
      new THREE.MeshBasicMaterial({
        color: '#facc15',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    );
    this.targetReticle.rotation.x = -Math.PI / 2;
    this.targetReticle.position.y = 0.04;
    this.scene.add(this.targetReticle);

    this.initPools();
    this.initCalloutTextures();

    const rrGroup = buildRoadRollerGroup();
    rrGroup.visible = false;
    this.scene.add(rrGroup);
    this.roadRoller = {
      active: false,
      group: rrGroup,
      targetPos: new THREE.Vector3(),
      y: 25,
      vy: 0,
      impacted: false,
      linger: 0,
      damage: 0,
    };

    this.rebuildPlayerRigs();
    this.buildCompanions();
    this.loadEpisodeWorld(STORY_EPISODES[0]);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.emitHud(true);
    this.startLoop();
  }

  public setOnWorldDialogue(
    cb: (interactable: WorldInteractableDef, lines: DialogueLine[]) => void,
  ): void {
    this.onWorldDialogue = cb;
  }

  public setRotatedLandscape(rotated: boolean): void {
    if (this.rotatedLandscape === rotated) return;
    this.rotatedLandscape = rotated;
    this.handleResize();
  }

  private setupPostProcessing(width: number, height: number): void {
    if (this.isSoftwareGl) return;
    try {
      const pr = Math.min(window.devicePixelRatio, 2);
      const target = new THREE.WebGLRenderTarget(width * pr, height * pr, {
        type: THREE.HalfFloatType,
        samples: 4, // keep MSAA edges through the post chain
      });
      const composer = new EffectComposer(this.renderer, target);
      composer.setPixelRatio(pr);
      composer.setSize(width, height);
      composer.addPass(new RenderPass(this.scene, this.camera));

      const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.38, 0.65, 0.82);
      composer.addPass(bloom);

      // Color grade: soft vignette + chromatic aberration that spikes on impacts
      const grade = new ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          uAberration: { value: 0 },
          uVignette: { value: 0.42 },
          uTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform float uAberration;
          uniform float uVignette;
          uniform vec3 uTint;
          varying vec2 vUv;
          void main() {
            vec2 c = vUv - 0.5;
            float d = dot(c, c);
            vec2 off = c * uAberration * (0.4 + d * 3.0);
            float r = texture2D(tDiffuse, vUv + off).r;
            float g = texture2D(tDiffuse, vUv).g;
            float b = texture2D(tDiffuse, vUv - off).b;
            vec3 col = vec3(r, g, b) * uTint;
            col *= 1.0 - smoothstep(0.12, 0.62, d) * uVignette;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      });
      composer.addPass(grade);
      composer.addPass(new OutputPass());

      this.composer = composer;
      this.bloomPass = bloom;
      this.gradePass = grade;
    } catch {
      this.composer = null;
      this.bloomPass = null;
      this.gradePass = null;
    }
  }

  private renderFrame(): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Per-frame post FX tuning and adaptive music selection. */
  private updateAudioVisualFx(dt: number): void {
    const stopped = this.timeStopRemaining > 0;

    if (this.bloomPass && this.gradePass) {
      const targetBloom = stopped ? 0.85 : 0.38 + this.cameraTrauma * 0.5;
      this.bloomPass.strength += (targetBloom - this.bloomPass.strength) * (1 - Math.exp(-6 * dt));
      const u = this.gradePass.uniforms;
      const targetAb = 0.0012 + this.cameraTrauma * this.cameraTrauma * 0.014;
      u.uAberration.value += (targetAb - u.uAberration.value) * (1 - Math.exp(-12 * dt));
      u.uVignette.value = stopped ? 0.75 : 0.42;
      const tint = u.uTint.value as THREE.Vector3;
      const tr = stopped ? 0.82 : 1.0;
      const tb = stopped ? 1.12 : 1.0;
      tint.x += (tr - tint.x) * (1 - Math.exp(-8 * dt));
      tint.z += (tb - tint.z) * (1 - Math.exp(-8 * dt));
    }

    let mood: MusicMood = this.lastMood;
    switch (this.phase) {
      case 'title':
      case 'customizing':
        mood = 'title';
        break;
      case 'story':
        mood = 'explore';
        break;
      case 'playing': {
        const alive = this.enemies.filter((e) => !e.dead);
        mood = alive.some((e) => e.isBoss)
          ? 'finale'
          : alive.length > 0
            ? 'battle'
            : 'explore';
        break;
      }
      case 'paused':
        break; // keep current score, just muffled
      case 'gameover':
        mood = 'off';
        break;
    }
    if (mood !== this.lastMood) {
      this.lastMood = mood;
      this.sound.setMusicMood(mood);
    }
    this.sound.setMusicMuffled(stopped || this.phase === 'paused');
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight('#bae6fd', '#3b0764', 0.78);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff4d6', 1.48);
    this.keyLight.position.set(22, 34, 24);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(this.isSoftwareGl ? 1024 : 2048, this.isSoftwareGl ? 1024 : 2048);
    const d = 36;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 95;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight('#f472b6', 0.92);
    this.rimLight.position.set(-24, 16, -26);
    this.scene.add(this.rimLight);
  }

  private buildCustomTurntableStage(): void {
    this.customStageGroup.position.set(0, 0, 12);
    this.customStageGroup.visible = false;

    const studioFloor = new THREE.Mesh(
      new THREE.CircleGeometry(28, 48),
      new THREE.MeshStandardMaterial({
        color: '#1b1138',
        roughness: 0.65,
        metalness: 0.2,
      }),
    );
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.receiveShadow = true;

    const dais = new THREE.Mesh(
      new THREE.CylinderGeometry(2.15, 2.45, 0.22, 40),
      new THREE.MeshStandardMaterial({
        color: '#25174a',
        roughness: 0.35,
        metalness: 0.55,
      }),
    );
    dais.position.y = -0.11;
    dais.receiveShadow = true;

    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.2, 0.06, 12, 48),
      new THREE.MeshStandardMaterial({
        color: '#facc15',
        emissive: '#f59e0b',
        emissiveIntensity: 0.55,
        roughness: 0.2,
        metalness: 0.85,
      }),
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = 0.02;

    const auraHalo = new THREE.Mesh(
      new THREE.TorusGeometry(2.85, 0.045, 10, 48),
      new THREE.MeshBasicMaterial({
        color: '#ec4899',
        transparent: true,
        opacity: 0.72,
      }),
    );
    auraHalo.position.set(-0.25, 1.55, -2.4);

    this.customStageGroup.add(studioFloor, dais, goldRing, auraHalo);
  }

  private initPools(): void {
    const pGeo = new THREE.OctahedronGeometry(0.22, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.particleInstanced = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_POOL_SIZE);
    this.particleInstanced.frustumCulled = false;
    this.particleInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particlePool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        scale: 0,
        life: 0,
        maxLife: 1,
        color: new THREE.Color('#facc15'),
      });
      _m4.makeScale(0, 0, 0);
      this.particleInstanced.setMatrixAt(i, _m4);
      this.particleInstanced.setColorAt(i, _color.set('#facc15'));
    }
    this.scene.add(this.particleInstanced);

    const dGeo = new THREE.BoxGeometry(0.45, 0.34, 0.52);
    const dMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.55,
      metalness: 0.25,
    });
    this.debrisInstanced = new THREE.InstancedMesh(dGeo, dMat, DEBRIS_POOL_SIZE);
    this.debrisInstanced.frustumCulled = false;
    this.debrisInstanced.castShadow = !this.isSoftwareGl;
    this.debrisInstanced.receiveShadow = true;
    this.debrisInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      this.debrisPool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        scale: 0,
        life: 0,
        maxLife: 1,
        color: new THREE.Color('#cbd5e1'),
      });
      _m4.makeScale(0, 0, 0);
      this.debrisInstanced.setMatrixAt(i, _m4);
      this.debrisInstanced.setColorAt(i, _color.set('#cbd5e1'));
    }
    this.scene.add(this.debrisInstanced);

    const fistGeo = new THREE.BoxGeometry(0.42, 0.36, 0.65);
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.4,
      });
      const mesh = new THREE.Mesh(fistGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.projectiles.push({
        active: false,
        fromPlayer: true,
        mesh,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        life: 0,
        damage: 0,
        radius: 0.6,
      });
    }
  }

  private initCalloutTextures(): void {
    this.calloutTextures['ora'] = createKatakanaSpriteTexture('ORA!', '#38bdf8');
    this.calloutTextures['muda'] = createKatakanaSpriteTexture('MUDA!', '#facc15');
    this.calloutTextures['swap'] = createKatakanaSpriteTexture('SWAP!', '#22d3ee');
    this.calloutTextures['menacing'] = createKatakanaSpriteTexture('ゴゴゴゴ', '#e879f9');
    this.calloutTextures['rumble'] = createKatakanaSpriteTexture('ドドドド', '#facc15');
    this.calloutTextures['smash'] = createKatakanaSpriteTexture('SMASH!!', '#f97316');
    this.calloutTextures['timestop'] = createKatakanaSpriteTexture('TIME STOP!', '#facc15');
  }

  private buildCompanions(): void {
    this.tobyCompanion = buildNpcCharacterRig('toby', this.contactShadowTex);
    this.noaCompanion = buildNpcCharacterRig('noa', this.contactShadowTex);
    // Remove quest beacons from party companions
    const tb = this.tobyCompanion.getObjectByName('beacon');
    if (tb) tb.visible = false;
    const nb = this.noaCompanion.getObjectByName('beacon');
    if (nb) nb.visible = false;
    this.tobyCompanion.position.copy(this.tobyPos);
    this.noaCompanion.position.copy(this.noaPos);
    this.scene.add(this.tobyCompanion, this.noaCompanion);
  }

  public rebuildPlayerRigs(previewPose?: PoseId): void {
    if (this.heroRig) this.scene.remove(this.heroRig.root);
    if (this.standRig) this.scene.remove(this.standRig.root);

    this.heroRig = buildCustomHeroRig(
      this.profile.hero,
      this.contactShadowTex,
      this.fabricBumpTex,
      this.metalBumpTex,
    );
    this.standRig = buildCustomStandRig(this.profile.stand, this.metalBumpTex);

    this.scene.add(this.heroRig.root);
    this.scene.add(this.standRig.root);

    this.activePoseId = previewPose ?? this.profile.hero.favoritePose;
    if (this.phase === 'title' || this.phase === 'customizing') {
      applyPoseToRigs(this.activePoseId, this.heroRig, this.standRig, 1);
    }
    this.syncRigPositions(0);
  }

  public updateProfile(next: PlayerProfile, previewPose?: PoseId): void {
    this.profile = structuredClone(next);
    this.rebuildPlayerRigs(previewPose);
    if (this.phase === 'customizing') {
      this.renderFrame();
    }
    this.emitHud(true);
  }

  public previewPose(poseId: PoseId): void {
    this.activePoseId = poseId;
    this.poseTimer = 1.6;
    this.sound.playMenacingPose();
    this.spawnCallout('menacing', this.playerPos.x, 3.2, this.playerPos.z);
    applyPoseToRigs(poseId, this.heroRig, this.standRig, 1);
    if (this.phase === 'customizing') {
      this.renderFrame();
    }
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  public setVirtualJoystick(nx: number, ny: number): void {
    this.virtualJoystick.x = THREE.MathUtils.clamp(nx, -1, 1);
    this.virtualJoystick.y = THREE.MathUtils.clamp(ny, -1, 1);
  }

  public setBarrageHeld(held: boolean): void {
    this.barrageHeld = held;
    if (held && this.phase === 'playing') {
      this.triggerBarrageStep();
    }
  }

  private getCustomizingCameraFrame(): {
    pos: [number, number, number];
    lookAt: [number, number, number];
  } {
    if (this.camera.aspect < 1) {
      // Portrait mobile: WorkshopModal docks at bottom 47%, so lift Hero & Stand into top 53%
      return {
        pos: [-0.25, 1.85, 19.3],
        lookAt: [-0.25, -0.75, 12],
      };
    }
    if (this.camera.aspect > 1.8) {
      // Compact mobile landscape: WorkshopModal docks on right 46%, frame Hero & Stand in left half
      return {
        pos: [1.6, 2.05, 18.2],
        lookAt: [1.55, 1.15, 12],
      };
    }
    // Desktop: WorkshopModal docks on right (~430px), frame Hero & Stand cleanly left-of-center
    return {
      pos: [1.25, 2.05, 18.0],
      lookAt: [1.2, 1.15, 12],
    };
  }

  private snapCustomizingCamera(): void {
    const frame = this.getCustomizingCameraFrame();
    this.camera.position.set(frame.pos[0], frame.pos[1], frame.pos[2]);
    this.camera.rotation.set(0, 0, 0);
    this.camera.lookAt(frame.lookAt[0], frame.lookAt[1], frame.lookAt[2]);
  }

  private setWorldVisibilityForStage(customizing: boolean): void {
    this.customStageGroup.visible = customizing;
    this.arenaGroup.visible = !customizing;
    this.tobyCompanion.visible = !customizing;
    this.noaCompanion.visible = !customizing;
    this.targetReticle.visible = !customizing;
    for (const e of this.enemies) {
      e.root.visible = !customizing && !e.dead;
    }
    for (const p of this.projectiles) {
      if (customizing) p.mesh.visible = false;
    }
  }

  public setPhase(nextPhase: GamePhase): void {
    this.phase = nextPhase;
    this.customDragActive = false;
    if (nextPhase === 'customizing') {
      this.playerPos.set(0, 0, 12);
      this.playerVel.set(0, 0, 0);
      this.playerYaw = 0.15;
      this.keysPressed.clear();
      this.mouseDown = false;
      this.barrageHeld = false;
      this.virtualJoystick = { x: 0, y: 0 };
      this.setWorldVisibilityForStage(true);
      applyPoseToRigs(this.profile.hero.favoritePose, this.heroRig, this.standRig, 1);
      this.syncRigPositions(0);
      this.snapCustomizingCamera();
      this.renderFrame();
    } else if (nextPhase === 'title') {
      this.setWorldVisibilityForStage(false);
      this.playerPos.set(0, 0, 12);
      this.playerVel.set(0, 0, 0);
      this.playerYaw = 0;
      this.keysPressed.clear();
      this.mouseDown = false;
      this.barrageHeld = false;
      this.virtualJoystick = { x: 0, y: 0 };
      this.loadEpisodeWorld(STORY_EPISODES[0]);
      applyPoseToRigs(this.profile.hero.favoritePose, this.heroRig, this.standRig, 1);
      this.syncRigPositions(0);
    } else if (nextPhase === 'paused' || nextPhase === 'gameover') {
      this.setWorldVisibilityForStage(false);
      this.keysPressed.clear();
      this.mouseDown = false;
      this.barrageHeld = false;
      this.virtualJoystick = { x: 0, y: 0 };
    } else {
      this.setWorldVisibilityForStage(false);
    }
    this.emitHud(true);
  }

  public prepareEpisodeIntro(episodeIndex: number): void {
    this.currentEpisodeIdx = Math.max(0, Math.min(STORY_EPISODES.length - 1, episodeIndex));
    const ep = STORY_EPISODES[this.currentEpisodeIdx];
    this.loadEpisodeWorld(ep);
    this.clearEnemies();
    this.clearProjectiles();
    this.playerPos.set(0, 0, 12);
    this.playerYaw = Math.PI;
    this.cameraYaw = 0;
    this.tobyPos.set(-1.75, 0, 13.4);
    this.noaPos.set(1.75, 0, 13.4);
    this.phase = 'story';
    applyPoseToRigs(this.profile.hero.favoritePose, this.heroRig, this.standRig, 1);
    this.emitHud(true);
  }

  public startEpisode(
    episodeIndex: number,
    options?: {
      bonusHp?: number;
      bonusEnergy?: number;
      bonusPowerMul?: number;
    },
  ): void {
    this.currentEpisodeIdx = Math.max(0, Math.min(STORY_EPISODES.length - 1, episodeIndex));
    const ep = STORY_EPISODES[this.currentEpisodeIdx];
    this.loadEpisodeWorld(ep);

    this.maxHp = 150 + (options?.bonusHp ?? 0);
    this.hp = this.maxHp;
    this.maxStandEnergy = 100 + (options?.bonusEnergy ?? 0);
    this.standEnergy = this.maxStandEnergy;
    this.storyPowerMul = options?.bonusPowerMul ?? 1.0;

    this.stylePoints = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.score = 0;
    this.clearTime = 0;
    this.outcome = 'none';
    this.endingChoice = 'none';
    this.completedObjectiveIds.clear();
    this.activeCombatObjectiveId = null;
    this.selectedSwap = null;
    this.lastSwapMessage = null;
    this.timeStopRemaining = 0;
    this.enemyTimeStopRemaining = 0;
    this.frozenDamageBuffer.clear();
    this.heavyCooldown = 0;
    this.ultCooldown = 0;
    this.poseCooldown = 0;
    this.dashCooldown = 0;
    this.clockAnomalyTimer = 14;
    this.clockAnomalyActive = false;
    this.roadRoller.active = false;
    this.roadRoller.group.visible = false;

    this.playerPos.set(0, 0, 13);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = Math.PI;
    this.cameraYaw = 0;
    this.tobyPos.set(-1.75, 0, 14.55);
    this.noaPos.set(1.75, 0, 14.55);

    this.clearProjectiles();
    this.clearEnemies();

    this.companionBanter =
      ep.objectives[0]?.hint ?? 'Walk around town and press [E] to investigate!';
    this.banterTimer = 6.5;

    this.phase = 'playing';
    this.emitHud(true);
  }

  private loadEpisodeWorld(ep: EpisodeDef): void {
    while (this.arenaGroup.children.length > 0) {
      this.arenaGroup.remove(this.arenaGroup.children[0]);
    }
    this.destructibles = [];
    this.swappableProps = [];
    this.interactables = [];
    this.lieObjects = [];
    this.destroyedCount = 0;
    this.clockHandA = null;
    this.clockHandB = null;

    this.signTextures.forEach((t) => t.dispose());
    this.signTextures = [];

    this.savedSkyColor.set(ep.skyColor);
    this.savedFogColor.set(ep.fogColor);
    this.scene.background = this.savedSkyColor.clone();
    this.scene.fog = new THREE.FogExp2(ep.fogColor, 0.0095);

    if (this.floorTextures) {
      this.floorTextures.colorMap.dispose();
      this.floorTextures.bumpMap.dispose();
      this.floorTextures.roughnessMap.dispose();
    }
    this.floorTextures = createArenaFloorTexture(
      ep.groundColor,
      ep.accentGroundColor,
      ep.theme,
      this.renderer.capabilities.getMaxAnisotropy(),
    );

    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.floorTextures.colorMap,
      bumpMap: this.floorTextures.bumpMap,
      roughnessMap: this.floorTextures.roughnessMap,
      bumpScale: 0.08,
      roughness: 0.8,
      metalness: 0.08,
    });
    const groundGeo = new THREE.CircleGeometry(100, 48);
    this.floorMesh = new THREE.Mesh(groundGeo, groundMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.receiveShadow = true;
    this.arenaGroup.add(this.floorMesh);

    const centerRing = new THREE.Mesh(
      new THREE.RingGeometry(4.5, 5.4, 32),
      new THREE.MeshStandardMaterial({
        color: ep.accentGroundColor,
        roughness: 0.35,
        metalness: 0.65,
      }),
    );
    centerRing.rotation.x = -Math.PI / 2;
    centerRing.position.y = 0.025;
    this.arenaGroup.add(centerRing);

    this.buildTownArchitecture(ep);
    this.buildOutdoorPerimeter(ep);
    this.spawnDestructibleProps(ep);
    this.spawnSwappableProps(ep);
    this.spawnInteractables(ep);
  }

  private buildTownArchitecture(ep: EpisodeDef): void {
    // Signature Clocktower at back center (z = -28)
    const clocktower = new THREE.Group();
    clocktower.position.set(0, 0, -28);

    const stoneMat = new THREE.MeshStandardMaterial({
      color: ep.theme === 'clocktower_collapse' ? '#3f3f46' : '#e2e8f0',
      bumpMap: this.brickBumpTex,
      bumpScale: 0.05,
      roughness: 0.72,
      metalness: 0.12,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#facc15',
      bumpMap: this.metalBumpTex,
      bumpScale: 0.03,
      roughness: 0.22,
      metalness: 0.88,
      emissive: '#f59e0b',
      emissiveIntensity: 0.2,
    });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(8, 1.5, 5.5), stoneMat);
    plinth.position.y = 0.75;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.2, 14.5, 4.2), stoneMat);
    tower.position.y = 8.75;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.0, 5.8, 4), goldMat);
    spire.position.y = 18.8;
    spire.rotation.y = Math.PI / 4;

    const dial = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.22, 8, 24), goldMat);
    dial.position.set(0, 12.2, 2.2);

    const handPivotA = new THREE.Group();
    handPivotA.position.set(0, 12.2, 2.28);
    const handA = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.12), goldMat);
    handA.position.y = 0.55;
    handPivotA.add(handA);

    const handPivotB = new THREE.Group();
    handPivotB.position.set(0, 12.2, 2.32);
    const handB = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.16, 0.12), goldMat);
    handB.position.x = 0.42;
    handPivotB.add(handB);

    this.clockHandA = handPivotA;
    this.clockHandB = handPivotB;

    clocktower.add(plinth, tower, spire, dial, handPivotA, handPivotB);
    this.arenaGroup.add(clocktower);

    // Episode-specific buildings with readable neon signs!
    const buildings: Array<{
      x: number;
      z: number;
      rotY: number;
      w: number;
      h: number;
      d: number;
      wallColor: string;
      signTitle: string;
      signSub: string;
      signBg: string;
      signNeon: string;
    }> =
      ep.theme === 'coastal_motel'
        ? [
            {
              x: -16,
              z: 10,
              rotY: 0.42,
              w: 9,
              h: 5.5,
              d: 6,
              wallColor: '#334155',
              signTitle: 'STARLIGHT MOTEL',
              signSub: 'VACANCY · EST. 1956?',
              signBg: '#1e1b4b',
              signNeon: '#facc15',
            },
            {
              x: 15,
              z: -4,
              rotY: -0.45,
              w: 8.5,
              h: 5.2,
              d: 6,
              wallColor: '#7c2d12',
              signTitle: 'TRATTORIA RIMPIANTO',
              signSub: 'PASTA THAT REMEMBERS',
              signBg: '#450a0a',
              signNeon: '#fb923c',
            },
          ]
        : ep.theme === 'honest_casino'
          ? [
              {
                x: -17,
                z: 4,
                rotY: 0.38,
                w: 10,
                h: 6.4,
                d: 6.5,
                wallColor: '#312e81',
                signTitle: 'THE HONEST CASINO',
                signSub: 'CHEATING IMPOSSIBLE',
                signBg: '#090612',
                signNeon: '#ec4899',
              },
              {
                x: 17,
                z: -10,
                rotY: -0.42,
                w: 8.5,
                h: 4.8,
                d: 6,
                wallColor: '#1e293b',
                signTitle: 'MOURNING PARLOR',
                signSub: '24-HOUR SERVICE',
                signBg: '#0f172a',
                signNeon: '#38bdf8',
              },
            ]
          : ep.theme === 'town_election'
            ? [
                {
                  x: -16,
                  z: -6,
                  rotY: 0.35,
                  w: 10,
                  h: 6.8,
                  d: 6.5,
                  wallColor: '#475569',
                  signTitle: 'SHIOKAZE TOWN HALL',
                  signSub: 'MAYOR TERM #17',
                  signBg: '#1e1b4b',
                  signNeon: '#facc15',
                },
                {
                  x: 16,
                  z: 6,
                  rotY: -0.45,
                  w: 7.5,
                  h: 4.5,
                  d: 5,
                  wallColor: '#334155',
                  signTitle: 'MISSING TUESDAY',
                  signSub: 'LOST & FOUND',
                  signBg: '#0f172a',
                  signNeon: '#38bdf8',
                },
              ]
            : [
                {
                  x: -16,
                  z: -6,
                  rotY: 0.38,
                  w: 6,
                  h: 10,
                  d: 6,
                  wallColor: '#27272a',
                  signTitle: 'SAFEGUARD TOWER',
                  signSub: 'REALITY STABILIZER',
                  signBg: '#18181b',
                  signNeon: '#ef4444',
                },
                {
                  x: 16,
                  z: -6,
                  rotY: -0.38,
                  w: 6,
                  h: 10,
                  d: 6,
                  wallColor: '#27272a',
                  signTitle: 'VELVET LEDGER',
                  signSub: 'ARTHUR VALENTINE',
                  signBg: '#18181b',
                  signNeon: '#facc15',
                },
              ];

    for (const b of buildings) {
      const grp = new THREE.Group();
      grp.position.set(b.x, 0, b.z);
      grp.rotation.y = b.rotY;

      const wallMat = new THREE.MeshStandardMaterial({
        color: b.wallColor,
        bumpMap: this.brickBumpTex,
        bumpScale: 0.04,
        roughness: 0.78,
        metalness: 0.1,
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat);
      body.position.y = b.h / 2;
      body.castShadow = true;
      body.receiveShadow = true;

      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(b.w + 0.5, 0.45, b.d + 0.5),
        goldMat,
      );
      roof.position.y = b.h + 0.22;

      const signTex = createNeonSignTexture(
        b.signTitle,
        b.signSub,
        b.signBg,
        b.signNeon,
      );
      this.signTextures.push(signTex);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(b.w * 0.86, 2.2),
        new THREE.MeshBasicMaterial({ map: signTex }),
      );
      sign.position.set(0, b.h - 0.9, b.d / 2 + 0.08);

      grp.add(body, roof, sign);
      this.arenaGroup.add(grp);
    }
  }

  private buildOutdoorPerimeter(ep: EpisodeDef): void {
    const treeCount = 24;
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 2.2, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.88 });
    const crownGeo = new THREE.ConeGeometry(1.65, 5.2, 8);
    const crownColor =
      ep.theme === 'coastal_motel'
        ? '#15803d'
        : ep.theme === 'honest_casino'
          ? '#312e81'
          : ep.theme === 'town_election'
            ? '#0f766e'
            : '#7f1d1d';
    const crownMat = new THREE.MeshStandardMaterial({ color: crownColor, roughness: 0.78 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
    trunks.castShadow = !this.isSoftwareGl;
    crowns.castShadow = !this.isSoftwareGl;

    for (let i = 0; i < treeCount; i++) {
      const angle = (i / treeCount) * Math.PI * 2;
      const r = 35.5 + (i % 3) * 2.2;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const s = 0.85 + ((i * 37) % 30) / 100;

      _v1.set(x, 1.1 * s, z);
      _scale.set(s, s, s);
      _q.identity();
      _m4.compose(_v1, _q, _scale);
      trunks.setMatrixAt(i, _m4);

      _v1.set(x, 4.4 * s, z);
      _m4.compose(_v1, _q, _scale);
      crowns.setMatrixAt(i, _m4);

      _color.set(crownColor).offsetHSL(((i % 5) - 2) * 0.02, 0, ((i % 3) - 1) * 0.04);
      crowns.setColorAt(i, _color);
    }

    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    this.arenaGroup.add(trunks, crowns);
  }

  private spawnDestructibleProps(ep: EpisodeDef): void {
    const layoutByTheme: Record<EpisodeDef['theme'], DestructibleKind[]> = {
      coastal_motel: ['car', 'vending', 'cafe_table', 'lamp', 'crate', 'bench'],
      honest_casino: ['pillar', 'vending', 'obelisk', 'lamp', 'crate', 'bench'],
      town_election: ['car', 'bench', 'lamp', 'crate', 'pillar', 'vending'],
      clocktower_collapse: ['obelisk', 'pillar', 'car', 'crate', 'lamp', 'pillar'],
    };
    const kinds = layoutByTheme[ep.theme];

    const spots: Array<[number, number, number]> = [
      [-12, 16, 0.3],
      [12, 16, -0.3],
      [-21, 2, 0.8],
      [21, 2, -0.8],
      [-15, -16, 0.2],
      [15, -16, -0.2],
      [-6, -21, 0.4],
      [6, -21, -0.4],
      [-24, -10, 0.6],
      [24, -10, -0.6],
      [0, 22, 0],
      [-19, 18, 1.1],
      [19, 18, -1.1],
      [-9, 20, 0.5],
      [9, 20, -0.5],
    ];

    spots.forEach(([x, z, rot], idx) => {
      const kind = kinds[idx % kinds.length];
      this.addDestructibleAt(kind, x, z, rot, idx);
    });
    this.totalDestructibles = this.destructibles.length;
  }

  private addDestructibleAt(
    kind: DestructibleKind,
    x: number,
    z: number,
    rotY: number,
    idNum: number,
  ): void {
    const built = buildDestructibleMesh(kind);
    built.group.position.set(x, 0, z);
    built.group.rotation.y = rotY;
    this.arenaGroup.add(built.group);

    this.destructibles.push({
      state: {
        id: `prop-${idNum}-${Date.now()}`,
        kind,
        hp: built.maxHp,
        maxHp: built.maxHp,
        broken: false,
        explosive: built.explosive,
      },
      group: built.group,
      position: new THREE.Vector3(x, 0, z),
      radius: built.radius,
      debrisColor: built.debrisColor,
      flashTimer: 0,
    });
  }

  private createWorldLabelSprite(text: string, colorHex: string): THREE.Sprite {
    const tex = createWorldNameplateTexture(text, colorHex);
    this.signTextures.push(tex);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.95, 0.66, 1);
    return sprite;
  }

  private spawnSwappableProps(ep: EpisodeDef): void {
    for (const p of ep.swappableProps) {
      const group = buildSwappablePropMesh(p.kind, p.property);
      group.position.set(p.x, 0, p.z);
      const tag = this.createWorldLabelSprite(p.property.toUpperCase(), getPropertyHexColor(p.property));
      tag.position.y = 2.25;
      group.add(tag);
      this.arenaGroup.add(group);
      const ringMesh = (group.getObjectByName('propRing') as THREE.Mesh) ?? null;
      this.swappableProps.push({
        id: p.id,
        label: p.label,
        property: p.property,
        group,
        ringMesh,
        position: new THREE.Vector3(p.x, 0, p.z),
        radius: 1.0,
      });
    }
  }

  private spawnInteractables(ep: EpisodeDef): void {
    for (const inter of ep.interactables) {
      let group: THREE.Group;
      let ringMesh: THREE.Mesh | null = null;

      if (inter.appearance) {
        group = buildNpcCharacterRig(inter.appearance, this.contactShadowTex);
        // Spawn Rohan alongside Jotaro so both iconic JoJo characters appear together!
        if (inter.id === 'npc_jotaro') {
          const rohanRig = buildNpcCharacterRig('rohan', this.contactShadowTex);
          rohanRig.position.set(1.5, 0, -0.4);
          rohanRig.rotation.y = -0.3;
          const rb = rohanRig.getObjectByName('beacon');
          if (rb) rb.visible = false;
          group.add(rohanRig);
        }
      } else {
        const propKind =
          inter.id === 'puzzle_vault'
            ? 'steel_safe'
            : inter.id === 'puzzle_podium'
              ? 'steel_safe'
              : inter.kind === 'puzzle_lock'
                ? 'ice_block'
                : 'glass_urn';
        group = buildSwappablePropMesh(propKind, inter.property ?? 'normal');
        ringMesh = (group.getObjectByName('propRing') as THREE.Mesh) ?? null;
      }

      const shortName = inter.label.split('(')[0].trim().slice(0, 32).toUpperCase();
      const labelSprite = this.createWorldLabelSprite(
        inter.property ? `${shortName}` : `[E] ${shortName}`,
        inter.property ? getPropertyHexColor(inter.property) : '#facc15',
      );
      labelSprite.position.y = inter.appearance ? 3.25 : 2.35;
      group.add(labelSprite);

      group.position.set(inter.x, 0, inter.z);
      this.arenaGroup.add(group);
      const beaconMesh = group.getObjectByName('beacon') ?? null;

      this.interactables.push({
        def: inter,
        group,
        beaconMesh,
        ringMesh,
        position: new THREE.Vector3(inter.x, 0, inter.z),
        property: inter.property ?? 'normal',
        talked: false,
        puzzleSolved: false,
        waveTriggered: false,
      });
    }
  }

  private getNearestInteractable(maxDist = 5.5): InteractableEntity | null {
    let best: InteractableEntity | null = null;
    let bestD2 = maxDist * maxDist;
    for (const inter of this.interactables) {
      const dx = inter.position.x - this.playerPos.x;
      const dz = inter.position.z - this.playerPos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = inter;
      }
    }
    return best;
  }

  private getNearestSwapCandidate(maxDist = 6.0): SwapCandidate | null {
    let best: SwapCandidate | null = null;
    let bestD2 = maxDist * maxDist;

    for (const p of this.swappableProps) {
      if (this.selectedSwap?.id === p.id) continue;
      const d2 = p.position.distanceToSquared(this.playerPos);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = { kind: 'prop', id: p.id, label: p.label, property: p.property, pos: p.position, entity: p };
      }
    }

    for (const inter of this.interactables) {
      if (!inter.def.property || this.selectedSwap?.id === inter.def.id) continue;
      const d2 = inter.position.distanceToSquared(this.playerPos);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = {
          kind: 'interactable',
          id: inter.def.id,
          label: inter.def.label,
          property: inter.property,
          pos: inter.position,
          entity: inter,
        };
      }
    }

    for (const e of this.enemies) {
      if (e.dead || this.selectedSwap?.id === e.id) continue;
      const d2 = e.position.distanceToSquared(this.playerPos);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = {
          kind: 'enemy',
          id: e.id,
          label: e.isBoss ? 'Arthur Valentine' : e.archetype.replace('_', ' '),
          property: e.property,
          pos: e.position,
          entity: e,
        };
      }
    }
    return best;
  }

  public triggerInteract(): void {
    if (this.phase !== 'playing') return;
    const target = this.getNearestInteractable(5.5);
    if (!target) {
      this.setCallout('MOVE CLOSER TO AN NPC OR CLUE!');
      return;
    }

    // Check prerequisite objective
    if (
      target.def.requiresObjectiveId &&
      !this.completedObjectiveIds.has(target.def.requiresObjectiveId)
    ) {
      const ep = STORY_EPISODES[this.currentEpisodeIdx];
      const reqObj = ep.objectives.find((o) => o.id === target.def.requiresObjectiveId);
      this.companionBanter = `Noa: "Hold on—we need to finish '${reqObj?.title ?? 'the previous clue'}' first!"`;
      this.banterTimer = 4.5;
      this.setCallout('COMPLETE CURRENT OBJECTIVE FIRST!');
      this.emitHud(true);
      return;
    }

    // Check if puzzle requires a swapped PhysicalProperty first
    if (
      target.def.requiresPropertyOnTarget &&
      target.property !== target.def.requiresPropertyOnTarget &&
      !target.puzzleSolved
    ) {
      this.companionBanter = `Toby: "Use Property Exchange [X] on a nearby ${target.def.requiresPropertyOnTarget.toUpperCase()} object, then press [X] on this lock!"`;
      this.banterTimer = 5.5;
      this.setCallout(`NEED [${target.def.requiresPropertyOnTarget.toUpperCase()}] SWAP!`);
      this.sound.playLieMaterialize();
      this.emitHud(true);
      return;
    }

    if (target.def.id === 'finale_core' && this.enemies.some((e) => !e.dead)) {
      this.setCallout('DEFEAT ARTHUR VALENTINE FIRST!');
      return;
    }

    this.keysPressed.clear();
    this.mouseDown = false;
    this.barrageHeld = false;
    this.virtualJoystick = { x: 0, y: 0 };

    if (this.onWorldDialogue) {
      this.phase = 'paused';
      this.onWorldDialogue(target.def, target.def.dialogue);
    } else {
      this.resolveInteractableDialogue(target.def.id, {});
    }
  }

  public resolveInteractableDialogue(
    interactableId: string,
    effects: {
      bonusHp?: number;
      bonusEnergy?: number;
      bonusPowerMul?: number;
      truthDelta?: number;
      spawnLieObject?: boolean;
      chosenEnding?: 'destroyed_system' | 'preserved_paradise';
    },
  ): void {
    const target = this.interactables.find((i) => i.def.id === interactableId);
    if (!target) {
      this.phase = 'playing';
      this.emitHud(true);
      return;
    }

    if (!target.talked) {
      target.talked = true;
      this.cluesFound += 1;
      this.score += 350;
      this.stylePoints = Math.min(1200, this.stylePoints + 90);
    }

    if (effects.bonusHp) {
      this.hp = Math.min(this.maxHp, this.hp + effects.bonusHp);
    }
    if (effects.bonusEnergy) {
      this.standEnergy = Math.min(this.maxStandEnergy, this.standEnergy + effects.bonusEnergy);
    }
    if (effects.bonusPowerMul) {
      this.storyPowerMul *= effects.bonusPowerMul;
    }
    if (effects.truthDelta) {
      this.truthScore += effects.truthDelta;
    }
    if (effects.spawnLieObject) {
      this.spawnTobyLieProp();
    }

    if (target.def.completesObjectiveId) {
      this.completedObjectiveIds.add(target.def.completesObjectiveId);
    }

    // Finale moral decision resolution!
    if (target.def.isFinaleTrigger && effects.chosenEnding) {
      this.endingChoice = effects.chosenEnding;
      this.outcome = 'victory';
      this.phase = 'gameover';
      this.sound.playToBeContinuedRiff();
      const snap = this.buildHudSnapshot();
      this.onHudUpdate(snap);
      this.onOutcome('victory', snap);
      return;
    }

    // Trigger scripted combat wave if attached and not yet spawned
    if (target.def.triggersCombatWave && !target.waveTriggered) {
      target.waveTriggered = true;
      const ep = STORY_EPISODES[this.currentEpisodeIdx];
      const nextCombatObj = ep.objectives.find(
        (o) => !this.completedObjectiveIds.has(o.id),
      );
      this.activeCombatObjectiveId = nextCombatObj?.id ?? null;

      let idx = 0;
      for (const group of target.def.triggersCombatWave) {
        for (let k = 0; k < group.count; k++) {
          const angle = (idx / 5) * Math.PI * 2;
          const sx = THREE.MathUtils.clamp(this.playerPos.x + Math.cos(angle) * 8, -26, 26);
          const sz = THREE.MathUtils.clamp(this.playerPos.z + Math.sin(angle) * 8 - 3, -25, 25);
          this.spawnEnemy(group.archetype, sx, sz);
          idx++;
        }
      }
      this.sound.playMenacingPose();
      this.setCallout('STAND BATTLE ENGAGED!!');
    }

    this.phase = 'playing';
    this.emitHud(true);
  }

  private spawnTobyLieProp(): void {
    this.sound.playLieMaterialize();
    const mat = new THREE.MeshStandardMaterial({
      color: '#facc15',
      roughness: 0.4,
      metalness: 0.1,
      emissive: '#eab308',
      emissiveIntensity: 0.2,
    });
    const grp = new THREE.Group();
    const wedge = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.9, 3), mat);
    wedge.position.y = 0.45;
    grp.add(wedge);
    grp.position.set(this.playerPos.x + 2.4, 0, this.playerPos.z - 1.5);
    this.arenaGroup.add(grp);
    this.lieObjects.push(grp);
    this.spawnParticles(grp.position.x, 1.0, grp.position.z, 18, '#facc15');
    this.companionBanter = 'Toby: "PAPER TIGER! Look, my lie manifested right beside us!"';
    this.banterTimer = 4.5;
  }

  public triggerPropertyExchange(): void {
    if (this.phase !== 'playing') return;
    const candidate = this.getNearestSwapCandidate(6.0);
    if (!candidate) {
      this.setCallout('NO SWAPPABLE PROP OR FOE IN RANGE!');
      return;
    }

    if (!this.selectedSwap) {
      this.selectedSwap = candidate;
      this.sound.playPropertySwap(false);
      this.setCallout(`LOCKED: ${candidate.property.toUpperCase()}`);
      this.spawnParticles(candidate.pos.x, 1.3, candidate.pos.z, 12, '#38bdf8');
      this.emitHud(true);
      return;
    }

    // Perform swap between selectedSwap (A) and candidate (B)!
    const A = this.selectedSwap;
    const B = candidate;
    const result = swapPhysicalProperties(
      { label: A.label, property: A.property },
      { label: B.label, property: B.property },
    );

    this.applyPropertyToCandidate(A, result.aNew);
    this.applyPropertyToCandidate(B, result.bNew);

    this.selectedSwap = null;
    this.lastSwapMessage = result.description;
    this.swapMessageTimer = 4.5;
    this.score += 180;
    this.stylePoints = Math.min(1200, this.stylePoints + 120);
    this.standEnergy = Math.min(this.maxStandEnergy, this.standEnergy + 15);
    this.sound.playPropertySwap(true);
    this.spawnCallout('swap', B.pos.x, 2.8, B.pos.z);
    this.spawnShockwave(B.pos.x, B.pos.z, 4.2, getPropertyHexColor(result.bNew));
    this.spawnParticles(B.pos.x, 1.4, B.pos.z, 22, '#38bdf8');

    // Special Property Exchange effects on Enemies!
    for (const c of [A, B]) {
      if (c.kind === 'enemy') {
        const newP = c.kind === A.kind && c.id === A.id ? result.aNew : result.bNew;
        if (newP === 'frozen') {
          c.entity.stunTimer = Math.max(c.entity.stunTimer, 2.8);
        } else if (newP === 'blazing') {
          this.applyEnemyDamage(c.entity, 35, 0, 0, 0.4);
        } else if (newP === 'featherlight') {
          c.entity.velocity.y = 0;
          this.applyEnemyDamage(c.entity, 18, 0, -10, 0.5);
        }
      }
    }

    // Auto-trigger puzzle lock completion if solved!
    for (const inter of this.interactables) {
      if (
        inter.def.requiresPropertyOnTarget &&
        inter.property === inter.def.requiresPropertyOnTarget &&
        !inter.puzzleSolved
      ) {
        const reqMet =
          !inter.def.requiresObjectiveId ||
          this.completedObjectiveIds.has(inter.def.requiresObjectiveId);
        if (reqMet) {
          inter.puzzleSolved = true;
          this.sound.playShatter(true);
          this.setCallout('PUZZLE SOLVED BY PROPERTY EXCHANGE!');
          if (this.onWorldDialogue) {
            this.phase = 'paused';
            this.onWorldDialogue(inter.def, inter.def.dialogue);
          } else {
            this.resolveInteractableDialogue(inter.def.id, {});
          }
          return;
        }
      }
    }

    this.setCallout(`PROPERTY SWAPPED!`);
    this.emitHud(true);
  }

  private applyPropertyToCandidate(c: SwapCandidate, nextProp: PhysicalProperty): void {
    const hex = getPropertyHexColor(nextProp);
    if (c.kind === 'prop') {
      c.entity.property = nextProp;
      if (c.entity.ringMesh) {
        const mat = c.entity.ringMesh.material as THREE.MeshStandardMaterial;
        mat.color.set(hex);
        mat.emissive.set(hex);
      }
    } else if (c.kind === 'interactable') {
      c.entity.property = nextProp;
      if (c.entity.ringMesh) {
        const mat = c.entity.ringMesh.material as THREE.MeshStandardMaterial;
        mat.color.set(hex);
        mat.emissive.set(hex);
      }
    } else {
      c.entity.property = nextProp;
    }
  }

  public triggerBarrageStep(): void {
    if (this.phase !== 'playing') return;
    if (this.poseTimer > 0.25) return;

    const near = this.findNearestEnemy(this.playerPos.x, this.playerPos.z, 12);
    if (near) {
      this.playerYaw = Math.atan2(
        near.position.x - this.playerPos.x,
        near.position.z - this.playerPos.z,
      );
    }

    this.comboStep = (this.comboStep + 1) % 3;
    const isFinisher = this.comboStep === 2;
    this.standActionType = isFinisher ? 'heavy' : 'barrage';
    this.standActionTimer = isFinisher ? 0.34 : 0.22;

    const stats = computeStandStats(
      this.profile.stand.chassis,
      this.profile.stand.ultimateAbility,
    );
    this.sound.playStandCryPunch(isFinisher);

    const spread = (Math.random() - 0.5) * 0.22;
    const angle = this.playerYaw + spread;
    const vx = Math.sin(angle) * 26;
    const vz = Math.cos(angle) * 26;
    const spawnX = this.playerPos.x + Math.sin(this.playerYaw) * 1.15;
    const spawnZ = this.playerPos.z + Math.cos(this.playerYaw) * 1.15;

    const dmg = calculateHitDamage({
      basePower: stats.power * (isFinisher ? 1.15 : 0.68),
      combo: this.combo,
      styleRank: getStyleRank(this.stylePoints),
      storyPowerMul: this.storyPowerMul,
    });

    this.spawnProjectile(
      true,
      spawnX,
      1.25,
      spawnZ,
      vx,
      vz,
      dmg,
      0.55,
      this.profile.stand.auraColor,
    );

    if (isFinisher || Math.random() < 0.35) {
      this.spawnCallout(
        this.profile.stand.cry.includes('MUDA') ? 'muda' : 'ora',
        spawnX,
        2.3,
        spawnZ,
      );
    }
  }

  public triggerHeavySmash(): void {
    if (this.phase !== 'playing' || this.heavyCooldown > 0) return;
    const stats = computeStandStats(
      this.profile.stand.chassis,
      this.profile.stand.ultimateAbility,
    );
    this.heavyCooldown = 2.4 * stats.cooldownMultiplier;
    this.standActionType = 'heavy';
    this.standActionTimer = 0.45;
    this.sound.playStandCryPunch(true);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.55);
    this.hitstopTimer = 0.04;

    const fx = this.playerPos.x + Math.sin(this.playerYaw) * 2.4;
    const fz = this.playerPos.z + Math.cos(this.playerYaw) * 2.4;
    this.spawnShockwave(fx, fz, 5.6, this.profile.stand.auraColor);
    this.spawnParticles(fx, 1.0, fz, 20, this.profile.stand.auraColor);
    this.spawnCallout('smash', fx, 2.8, fz);

    const dmg = calculateHitDamage({
      basePower: stats.power,
      combo: this.combo,
      styleRank: getStyleRank(this.stylePoints),
      isHeavy: true,
      storyPowerMul: this.storyPowerMul,
    });
    this.damageArea(fx, fz, 5.6, dmg, true, 14);
  }

  public triggerPose(): void {
    if (this.phase !== 'playing' || this.poseCooldown > 0) return;
    const stats = computeStandStats(
      this.profile.stand.chassis,
      this.profile.stand.ultimateAbility,
    );
    this.poseCooldown = 4.0;
    this.poseTimer = 0.95;
    this.poseCameraTimer = 0.95;
    this.standActionType = 'pose';
    this.standActionTimer = 0.95;

    const poseEntry =
      this.poseCycleIndex === 0
        ? POSE_CATALOG.find((p) => p.id === this.profile.hero.favoritePose) ?? POSE_CATALOG[0]
        : POSE_CATALOG[this.poseCycleIndex % POSE_CATALOG.length];
    this.poseCycleIndex++;
    this.activePoseId = poseEntry.id;

    const effect = computePoseEffect(poseEntry.id, stats.power);
    this.hp = Math.min(this.maxHp, this.hp + effect.healAmount);
    this.standEnergy = Math.min(this.maxStandEnergy, this.standEnergy + effect.energyGain);
    this.stylePoints = Math.min(1200, this.stylePoints + effect.styleGain);
    this.score += 180;

    this.activePoseBanner = `${poseEntry.kanji} ${poseEntry.name.toUpperCase()}!`;
    this.poseBannerTimer = 1.45;
    this.sound.playMenacingPose();
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);

    this.spawnShockwave(
      this.playerPos.x,
      this.playerPos.z,
      effect.shockwaveRadius,
      '#e879f9',
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this.spawnParticles(
        this.playerPos.x + Math.cos(a) * 1.65,
        0.55,
        this.playerPos.z + Math.sin(a) * 1.65,
        4,
        '#e879f9',
      );
    }
    this.spawnCallout('menacing', this.playerPos.x - 2.3, 3.2, this.playerPos.z);
    this.spawnCallout('rumble', this.playerPos.x + 2.3, 3.0, this.playerPos.z);

    this.damageArea(
      this.playerPos.x,
      this.playerPos.z,
      effect.shockwaveRadius,
      effect.shockwaveDamage,
      false,
      16,
      effect.stunSeconds,
    );
    this.emitHud(true);
  }

  public triggerDash(): void {
    if (this.phase !== 'playing' || this.dashCooldown > 0) return;
    this.dashCooldown = 1.1;
    this.dashTimer = 0.22;
    this.invulnTimer = Math.max(this.invulnTimer, 0.32);
    this.sound.playDash();

    const move = this.getDesiredMoveVec();
    if (move.lengthSq() > 0.01) {
      this.dashDir.copy(move).normalize();
    } else {
      this.dashDir.set(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
    }
    this.spawnParticles(this.playerPos.x, 1.1, this.playerPos.z, 12, this.profile.stand.auraColor);
  }

  public triggerUltimate(): void {
    if (this.phase !== 'playing' || this.ultCooldown > 0) return;
    if (this.standEnergy < 45) {
      this.setCallout('NEED 45 STAND ENERGY! (POSE [R] OR SWAP [X])');
      return;
    }

    const ability = this.profile.stand.ultimateAbility;
    const stats = computeStandStats(this.profile.stand.chassis, ability);
    this.standEnergy = Math.max(0, this.standEnergy - 45);
    this.ultCooldown = 7.2 * stats.cooldownMultiplier;
    this.stylePoints = Math.min(1200, this.stylePoints + 210);

    if (ability === 'time_stop') {
      this.timeStopRemaining = 4.5;
      this.sound.playTimeStopStart();
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.65);
      this.setCallout('ZA WARUDO! TIME HAS STOPPED!');
      this.spawnCallout('timestop', this.playerPos.x, 3.6, this.playerPos.z);
      this.spawnShockwave(this.playerPos.x, this.playerPos.z, 14, '#facc15');
      this.scene.background = new THREE.Color('#090418');
      this.scene.fog = new THREE.FogExp2('#1e1b4b', 0.016);
    } else if (ability === 'road_roller') {
      this.sound.playRoadRollerDrop();
      this.setCallout('ROAD ROLLER DA!!');
      const target = this.findNearestEnemy(this.playerPos.x, this.playerPos.z, 22);
      const tx = target ? target.position.x : this.playerPos.x + Math.sin(this.playerYaw) * 6;
      const tz = target ? target.position.z : this.playerPos.z + Math.cos(this.playerYaw) * 6;
      this.roadRoller.active = true;
      this.roadRoller.impacted = false;
      this.roadRoller.targetPos.set(tx, 0, tz);
      this.roadRoller.y = 22;
      this.roadRoller.vy = -12;
      this.roadRoller.linger = 1.4;
      this.roadRoller.damage = Math.round(stats.power * 5.2 * this.storyPowerMul);
      this.roadRoller.group.position.set(tx, 22, tz);
      this.roadRoller.group.rotation.set(0.1, this.playerYaw, 0.05);
      this.roadRoller.group.visible = true;
    } else if (ability === 'meteor_barrage') {
      this.sound.playStandCryPunch(true);
      this.setCallout('CRAZY DIAMOND STAR NOVA!!');
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.6);
      const count = 18;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        this.spawnProjectile(
          true,
          this.playerPos.x + Math.cos(a) * 1.1,
          1.3,
          this.playerPos.z + Math.sin(a) * 1.1,
          Math.cos(a) * 24,
          Math.sin(a) * 24,
          Math.round(stats.power * 1.85 * this.storyPowerMul),
          0.85,
          this.profile.stand.auraColor,
        );
      }
      this.spawnParticles(this.playerPos.x, 1.4, this.playerPos.z, 26, this.profile.stand.auraColor);
    } else {
      // property_exchange ultimate: turns all nearby foes FRAGILE + slams!
      this.sound.playPropertySwap(true);
      this.setCallout('EQUIVALENT EXCHANGE OVERDRIVE!!');
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.7);
      this.spawnShockwave(this.playerPos.x, this.playerPos.z, 13, '#38bdf8');
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (e.position.distanceTo(this.playerPos) <= 13) {
          e.property = 'fragile';
        }
      }
      this.damageArea(
        this.playerPos.x,
        this.playerPos.z,
        13,
        Math.round(stats.power * 3.8 * this.storyPowerMul),
        true,
        -16,
        2.0,
      );
    }
    this.emitHud(true);
  }

  private setCallout(msg: string): void {
    this.activeCallout = msg;
    this.calloutBannerTimer = 1.45;
  }

  private findNearestEnemy(x: number, z: number, maxDist: number): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestD2 = maxDist * maxDist;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.position.x - x;
      const dz = e.position.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = e;
      }
    }
    return best;
  }

  private getDesiredMoveVec(): THREE.Vector3 {
    let ix = this.virtualJoystick.x;
    let iz = this.virtualJoystick.y;
    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) iz -= 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) iz += 1;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) ix -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) ix += 1;

    _v1.set(0, 0, 0);
    const len = Math.hypot(ix, iz);
    if (len < 0.08) return _v1;
    if (len > 1) {
      ix /= len;
      iz /= len;
    }

    const cos = Math.cos(this.cameraYaw);
    const sin = Math.sin(this.cameraYaw);
    _v1.set(ix * cos + iz * sin, 0, -ix * sin + iz * cos);
    return _v1;
  }

  private spawnEnemy(archetype: EnemyArchetype, x: number, z: number): void {
    const rig = buildEnemyRig(archetype, this.contactShadowTex);
    rig.root.position.set(x, 0, z);
    this.scene.add(rig.root);

    const isBoss = archetype === 'boss_arthur_valentine';
    const hpMap: Record<EnemyArchetype, number> = {
      regret_phantom: 78,
      casino_cheater: 70,
      funeral_doppelganger: 85,
      contract_golem: 145,
      safeguard_sentinel: 110,
      boss_arthur_valentine: 620,
    };
    const speedMap: Record<EnemyArchetype, number> = {
      regret_phantom: 4.8,
      casino_cheater: 5.2,
      funeral_doppelganger: 5.7,
      contract_golem: 3.9,
      safeguard_sentinel: 4.5,
      boss_arthur_valentine: 5.3,
    };

    const teleMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const telegraphMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.4, 24),
      teleMat,
    );
    telegraphMesh.rotation.x = -Math.PI / 2;
    telegraphMesh.position.y = 0.04;
    telegraphMesh.visible = false;
    rig.root.add(telegraphMesh);

    const maxHp = hpMap[archetype];
    this.enemies.push({
      id: `enemy-${++this.enemyCounter}`,
      archetype,
      isBoss,
      hp: maxHp,
      maxHp,
      speed: speedMap[archetype],
      radius: isBoss ? 1.15 : 0.78,
      property: isBoss ? 'ultra_heavy' : 'normal',
      position: new THREE.Vector3(x, 0, z),
      velocity: new THREE.Vector3(),
      yaw: 0,
      root: rig.root,
      body: rig.body,
      standFloat: rig.standFloat,
      flashMaterials: rig.flashMaterials,
      baseScale: rig.scale,
      flashTimer: 0,
      stunTimer: 0,
      attackCooldown: 1.0 + Math.random() * 0.9,
      windupTimer: 0,
      windupKind: null,
      telegraphMesh,
      chargeDir: new THREE.Vector3(),
      orbitSign: Math.random() < 0.5 ? -1 : 1,
      koTimer: 0,
      dead: false,
    });
  }

  private clearEnemies(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.root);
    }
    this.enemies = [];
  }

  private clearProjectiles(): void {
    for (const p of this.projectiles) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('contextmenu', this.onContextMenu);
  }

  private onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private onWindowBlur = (): void => {
    this.keysPressed.clear();
    this.mouseDown = false;
    this.barrageHeld = false;
    this.rightMouseDown = false;
    this.customDragActive = false;
    this.virtualJoystick = { x: 0, y: 0 };
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysPressed.clear();
      this.mouseDown = false;
      this.barrageHeld = false;
      this.rightMouseDown = false;
      this.customDragActive = false;
      this.virtualJoystick = { x: 0, y: 0 };
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const code = e.code;
    const wasHeld = this.keysPressed.has(code);
    this.keysPressed.add(code);

    if (this.phase !== 'playing' || wasHeld) return;

    if (code === 'KeyE') {
      this.triggerInteract();
    } else if (code === 'KeyX') {
      this.triggerPropertyExchange();
    } else if (code === 'KeyJ') {
      this.triggerBarrageStep();
    } else if (code === 'KeyK') {
      this.triggerHeavySmash();
    } else if (code === 'KeyQ') {
      this.triggerUltimate();
    } else if (code === 'KeyR') {
      this.triggerPose();
    } else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'Space') {
      e.preventDefault();
      this.triggerDash();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.updateAimFromClient(e.clientX, e.clientY);
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (this.phase === 'customizing') {
      this.customDragActive = true;
      return;
    }
    if (e.pointerType === 'touch' && this.phase === 'playing') {
      this.touchOrbitActive = true;
      return;
    }
    if (e.button === 2) {
      this.rightMouseDown = true;
      return;
    }
    if (e.button === 0 && this.phase === 'playing') {
      this.mouseDown = true;
      this.faceAimTarget();
      this.triggerBarrageStep();
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.button === 2) this.rightMouseDown = false;
    if (e.button === 0) {
      this.mouseDown = false;
      this.customDragActive = false;
    }
    if (e.pointerType === 'touch') {
      this.touchOrbitActive = false;
      this.customDragActive = false;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    const dx = this.rotatedLandscape
      ? e.clientY - this.lastPointerY
      : e.clientX - this.lastPointerX;
    if (this.customDragActive && this.phase === 'customizing') {
      this.playerYaw += dx * 0.012;
    } else if ((this.rightMouseDown || this.touchOrbitActive) && this.phase === 'playing') {
      this.cameraYaw -= dx * 0.0065;
    }
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.updateAimFromClient(e.clientX, e.clientY);
  };

  private updateAimFromClient(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    if (this.rotatedLandscape) {
      const u = (clientY - rect.top) / rect.height;
      const v = (rect.right - clientX) / rect.width;
      this.pointerNdc.x = u * 2 - 1;
      this.pointerNdc.y = -(v * 2 - 1);
    } else {
      this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    }
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    this.raycaster.ray.intersectPlane(this.groundPlane, this.aimWorldPoint);
  }

  private faceAimTarget(): void {
    const dx = this.aimWorldPoint.x - this.playerPos.x;
    const dz = this.aimWorldPoint.z - this.playerPos.z;
    if (dx * dx + dz * dz > 0.04) {
      this.playerYaw = Math.atan2(dx, dz);
    }
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTimeMs) / 1000;
      this.lastTimeMs = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.update(dt, now);
      this.renderFrame();

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(dt: number, nowMs: number): void {
    this.idleTime += dt;
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.45);
    if (this.poseBannerTimer > 0) {
      this.poseBannerTimer -= dt;
      if (this.poseBannerTimer <= 0) this.activePoseBanner = null;
    }
    if (this.calloutBannerTimer > 0) {
      this.calloutBannerTimer -= dt;
      if (this.calloutBannerTimer <= 0) this.activeCallout = null;
    }
    if (this.swapMessageTimer > 0) {
      this.swapMessageTimer -= dt;
      if (this.swapMessageTimer <= 0) this.lastSwapMessage = null;
    }
    if (this.banterTimer > 0) {
      this.banterTimer -= dt;
      if (this.banterTimer <= 0) this.companionBanter = null;
    }

    this.updateAudioVisualFx(dt);
    this.updateShockwaves(dt);
    this.updateCallouts(dt);

    // Animate clocktower hands (spin backward during Thursday 11-min anomaly!)
    if (this.clockHandA && this.clockHandB) {
      const dir = this.clockAnomalyActive ? -6.5 : 0.35;
      this.clockHandA.rotation.z += dt * dir * 0.4;
      this.clockHandB.rotation.z += dt * dir * 1.1;
    }

    // Animate quest beacons & lively anime idle bounce on NPCs
    for (let idx = 0; idx < this.interactables.length; idx++) {
      const inter = this.interactables[idx];
      if (inter.beaconMesh) {
        inter.beaconMesh.rotation.y += dt * 2.4;
        inter.beaconMesh.position.y = 2.75 + Math.sin(nowMs * 0.004) * 0.16;
        inter.beaconMesh.visible = !inter.talked;
      }
      if (inter.def.appearance) {
        const bounce = Math.sin(this.idleTime * 3.4 + idx * 1.3);
        inter.group.position.y = Math.max(0, bounce) * 0.035;
        inter.group.scale.set(1 - bounce * 0.014, 1 + bounce * 0.028, 1 - bounce * 0.014);
      }
    }

    if (this.phase === 'title') {
      this.standFloatPhase += dt * 2.6;
      this.syncRigPositions(dt);
      applyPoseToRigs(this.activePoseId, this.heroRig, this.standRig, 1 - Math.exp(-10 * dt));
      const t = nowMs * 0.00035;
      const desiredX = Math.sin(t) * 7.4 + this.pointerNdc.x * 1.1;
      const desiredZ = 18.8 + Math.cos(t) * 2.0;
      const desiredY = 3.6 + this.pointerNdc.y * 0.5;
      const k = 1 - Math.exp(-4 * dt);
      this.camera.position.lerp(_v1.set(desiredX, desiredY, desiredZ), k);
      this.camera.lookAt(0, 1.65, 11.2);
      return;
    }

    if (this.phase === 'customizing') {
      this.standFloatPhase += dt * 2.8;
      if (!this.customDragActive) {
        this.playerYaw += dt * 0.42;
      }
      this.syncRigPositions(dt);
      applyPoseToRigs(this.activePoseId, this.heroRig, this.standRig, 1 - Math.exp(-12 * dt));
      const frame = this.getCustomizingCameraFrame();
      const k = 1 - Math.exp(-14 * dt);
      this.camera.position.lerp(_v1.set(frame.pos[0], frame.pos[1], frame.pos[2]), k);
      this.camera.rotation.z = THREE.MathUtils.damp(this.camera.rotation.z, 0, 14, dt);
      this.camera.lookAt(frame.lookAt[0], frame.lookAt[1], frame.lookAt[2]);
      return;
    }

    if (this.phase === 'story') {
      this.standFloatPhase += dt * 2.4;
      this.syncRigPositions(dt);
      applyPoseToRigs(this.activePoseId, this.heroRig, this.standRig, 1 - Math.exp(-10 * dt));
      const k = 1 - Math.exp(-5 * dt);
      this.camera.position.lerp(_v1.set(5.2, 3.2, 15.2), k);
      this.camera.lookAt(0, 1.6, 4);
      return;
    }

    if (this.phase === 'paused' || this.phase === 'gameover') {
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateCamera(dt);
      return;
    }

    this.clearTime += dt;

    // Thursday 11-Minute Clock Rewind Anomaly atmospheric pulse
    this.clockAnomalyTimer -= dt;
    if (this.clockAnomalyTimer <= 0) {
      if (!this.clockAnomalyActive) {
        this.clockAnomalyActive = true;
        this.clockAnomalyTimer = 4.2;
        this.sound.playClockRewindAnomaly();
        this.companionBanter = 'Noa: "Look at the Clocktower—it just skipped backward 11 minutes!"';
        this.banterTimer = 4.2;
      } else {
        this.clockAnomalyActive = false;
        this.clockAnomalyTimer = 24;
      }
    }

    this.heavyCooldown = Math.max(0, this.heavyCooldown - dt);
    this.ultCooldown = Math.max(0, this.ultCooldown - dt);
    this.poseCooldown = Math.max(0, this.poseCooldown - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.poseTimer = Math.max(0, this.poseTimer - dt);
    this.poseCameraTimer = Math.max(0, this.poseCameraTimer - dt);
    this.standActionTimer = Math.max(0, this.standActionTimer - dt);
    if (this.standActionTimer <= 0) this.standActionType = 'idle';

    this.standEnergy = Math.min(this.maxStandEnergy, this.standEnergy + dt * 4.5);
    this.stylePoints = Math.max(0, this.stylePoints - dt * 16);
    if (this.combo > 0) {
      this.comboDecayTimer -= dt;
      if (this.comboDecayTimer <= 0) this.combo = 0;
    }

    if (this.timeStopRemaining > 0) {
      this.timeStopRemaining -= dt;
      this.sound.playTimeStopTick(nowMs);
      if (this.timeStopRemaining <= 0) {
        this.timeStopRemaining = 0;
        this.endTimeStop();
      }
    }

    if (this.enemyTimeStopRemaining > 0) {
      this.enemyTimeStopRemaining -= dt;
      if (this.enemyTimeStopRemaining <= 0) {
        this.enemyTimeStopRemaining = 0;
        this.scene.background = this.savedSkyColor.clone();
        this.scene.fog = new THREE.FogExp2(this.savedFogColor, 0.0095);
      }
    }

    const worldFrozen = this.timeStopRemaining > 0;
    const playerFrozen = this.enemyTimeStopRemaining > 0;

    if (!playerFrozen) {
      this.updatePlayerMovement(dt);
      this.updatePlayerBarrage(dt);
    }
    this.updateCompanions(dt);
    this.updateRoadRoller(dt);

    if (!worldFrozen) {
      this.updateEnemies(dt);
      this.updateParticles(dt);
      this.updateDebris(dt);
    }
    this.updateProjectiles(dt, worldFrozen);

    for (const d of this.destructibles) {
      if (d.flashTimer > 0) d.flashTimer -= dt;
    }

    this.checkEpisodeProgression();

    this.syncRigPositions(dt);
    this.updateCamera(dt);
    this.targetReticle.position.set(this.aimWorldPoint.x, 0.04, this.aimWorldPoint.z);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitHud(false);
    }
  }

  private animateCompanionLimbs(rig: THREE.Group, swing: number): void {
    const lLeg = rig.getObjectByName('leftLeg');
    const rLeg = rig.getObjectByName('rightLeg');
    const lArm = rig.getObjectByName('leftArm');
    const rArm = rig.getObjectByName('rightArm');
    if (lLeg) lLeg.rotation.x = swing;
    if (rLeg) rLeg.rotation.x = -swing;
    if (lArm) lArm.rotation.x = -swing * 0.75;
    if (rArm) rArm.rotation.x = swing * 0.75;
  }

  private updateCompanions(dt: number): void {
    const targetTobyX = this.playerPos.x - 1.65;
    const targetTobyZ = this.playerPos.z + 1.55;
    const targetNoaX = this.playerPos.x + 1.65;
    const targetNoaZ = this.playerPos.z + 1.55;

    const prevTobyX = this.tobyPos.x;
    const prevTobyZ = this.tobyPos.z;
    const k = 1 - Math.exp(-3.4 * dt);
    this.tobyPos.x = THREE.MathUtils.lerp(this.tobyPos.x, targetTobyX, k);
    this.tobyPos.z = THREE.MathUtils.lerp(this.tobyPos.z, targetTobyZ, k);
    this.noaPos.x = THREE.MathUtils.lerp(this.noaPos.x, targetNoaX, k);
    this.noaPos.z = THREE.MathUtils.lerp(this.noaPos.z, targetNoaZ, k);

    const moved = Math.hypot(this.tobyPos.x - prevTobyX, this.tobyPos.z - prevTobyZ) / Math.max(dt, 0.001);
    const isMoving = moved > 0.55;
    const hopScale = isMoving ? 0.11 : 0.032;
    const tobyPhase = this.idleTime * (isMoving ? 9.5 : 3.6);
    const noaPhase = tobyPhase + 1.4;
    const tobyBounce = Math.abs(Math.sin(tobyPhase));
    const noaBounce = Math.abs(Math.sin(noaPhase));

    this.tobyCompanion.position.set(this.tobyPos.x, tobyBounce * hopScale, this.tobyPos.z);
    this.noaCompanion.position.set(this.noaPos.x, noaBounce * hopScale, this.noaPos.z);
    this.tobyCompanion.scale.set(1 - tobyBounce * 0.02, 1 + tobyBounce * 0.04, 1 - tobyBounce * 0.02);
    this.noaCompanion.scale.set(1 - noaBounce * 0.02, 1 + noaBounce * 0.04, 1 - noaBounce * 0.02);
    this.tobyCompanion.rotation.y = this.playerYaw;
    this.noaCompanion.rotation.y = this.playerYaw;

    this.animateCompanionLimbs(this.tobyCompanion, isMoving ? Math.sin(tobyPhase) * 0.62 : 0);
    this.animateCompanionLimbs(this.noaCompanion, isMoving ? Math.sin(noaPhase) * 0.62 : 0);
  }

  private endTimeStop(): void {
    this.scene.background = this.savedSkyColor.clone();
    this.scene.fog = new THREE.FogExp2(this.savedFogColor, 0.0095);
    this.sound.playTimeStopResume();
    this.setCallout('TIME RESUMES!!');
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.75);

    const bursts = flushTimeStopHits(this.frozenDamageBuffer);
    for (const b of bursts) {
      const target = this.enemies.find((e) => e.id === b.targetId);
      if (target && !target.dead) {
        const dx = target.position.x - this.playerPos.x;
        const dz = target.position.z - this.playerPos.z;
        const d = Math.hypot(dx, dz) || 1;
        this.applyEnemyDamage(target, b.burstBonus, (dx / d) * 18, (dz / d) * 18, 0.6);
        this.spawnParticles(target.position.x, 1.5, target.position.z, 18, '#facc15');
      }
    }
  }

  private updatePlayerMovement(dt: number): void {
    const stats = computeStandStats(
      this.profile.stand.chassis,
      this.profile.stand.ultimateAbility,
    );

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.playerVel.copy(this.dashDir).multiplyScalar(22 * stats.speed);
    } else {
      const desired = this.getDesiredMoveVec();
      const targetSpeed = 9.6 * stats.speed;
      const accel = 1 - Math.exp(-14 * dt);
      this.playerVel.x = THREE.MathUtils.lerp(
        this.playerVel.x,
        desired.x * targetSpeed,
        accel,
      );
      this.playerVel.z = THREE.MathUtils.lerp(
        this.playerVel.z,
        desired.z * targetSpeed,
        accel,
      );

      if (
        desired.lengthSq() > 0.01 &&
        !this.mouseDown &&
        !this.keysPressed.has('KeyJ') &&
        !this.barrageHeld
      ) {
        const targetYaw = Math.atan2(desired.x, desired.z);
        const diff = Math.atan2(
          Math.sin(targetYaw - this.playerYaw),
          Math.cos(targetYaw - this.playerYaw),
        );
        this.playerYaw += diff * (1 - Math.exp(-12 * dt));
      }
    }

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;

    for (const d of this.destructibles) {
      if (d.state.broken) continue;
      const dx = this.playerPos.x - d.position.x;
      const dz = this.playerPos.z - d.position.z;
      const minD = d.radius + 0.55;
      const distSq = dx * dx + dz * dz;
      if (distSq < minD * minD && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const push = minD - dist;
        this.playerPos.x += (dx / dist) * push;
        this.playerPos.z += (dz / dist) * push;
      }
    }

    const r = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (r > ARENA_RADIUS) {
      this.playerPos.x = (this.playerPos.x / r) * ARENA_RADIUS;
      this.playerPos.z = (this.playerPos.z / r) * ARENA_RADIUS;
    }

    const speedHoriz = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.playerWalkPhase += speedHoriz * dt * 1.65;
    this.standFloatPhase += dt * 3.1;
  }

  private updatePlayerBarrage(dt: number): void {
    this.barrageFireTimer = Math.max(0, this.barrageFireTimer - dt);
    const firing = this.mouseDown || this.keysPressed.has('KeyJ') || this.barrageHeld;
    if (!firing || this.poseTimer > 0.3) return;

    if (this.mouseDown) {
      this.faceAimTarget();
    } else {
      const near = this.findNearestEnemy(this.playerPos.x, this.playerPos.z, 12);
      if (near) {
        this.playerYaw = Math.atan2(
          near.position.x - this.playerPos.x,
          near.position.z - this.playerPos.z,
        );
      }
    }

    this.standActionType = 'barrage';
    this.standActionTimer = 0.22;

    if (this.barrageFireTimer <= 0) {
      const stats = computeStandStats(
        this.profile.stand.chassis,
        this.profile.stand.ultimateAbility,
      );
      this.barrageFireTimer = 0.105 / stats.speed;
      this.sound.playStandCryPunch(false);

      const spread = (Math.random() - 0.5) * 0.28;
      const angle = this.playerYaw + spread;
      const vx = Math.sin(angle) * 26;
      const vz = Math.cos(angle) * 26;
      const spawnX = this.playerPos.x + Math.sin(this.playerYaw) * 1.1 + (Math.random() - 0.5) * 0.7;
      const spawnZ = this.playerPos.z + Math.cos(this.playerYaw) * 1.1 + (Math.random() - 0.5) * 0.7;

      const dmg = calculateHitDamage({
        basePower: stats.power * 0.62,
        combo: this.combo,
        styleRank: getStyleRank(this.stylePoints),
        storyPowerMul: this.storyPowerMul,
      });

      this.spawnProjectile(
        true,
        spawnX,
        1.15 + Math.random() * 0.5,
        spawnZ,
        vx,
        vz,
        dmg,
        0.55,
        this.profile.stand.auraColor,
      );

      if (Math.random() < 0.24) {
        this.spawnCallout(
          this.profile.stand.cry.includes('MUDA') ? 'muda' : 'ora',
          spawnX,
          2.3,
          spawnZ,
        );
      }
    }
  }

  private updateRoadRoller(dt: number): void {
    const rr = this.roadRoller;
    if (!rr.active) return;
    if (!rr.impacted) {
      rr.vy -= 48 * dt;
      rr.y += rr.vy * dt;
      rr.group.position.y = Math.max(0, rr.y);
      if (rr.y <= 0) {
        rr.y = 0;
        rr.impacted = true;
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.95);
        this.hitstopTimer = 0.06;
        this.sound.playShatter(true);
        this.spawnShockwave(rr.targetPos.x, rr.targetPos.z, 9.5, '#facc15');
        this.spawnParticles(rr.targetPos.x, 1.4, rr.targetPos.z, 34, '#facc15');
        this.spawnCallout('smash', rr.targetPos.x, 4.5, rr.targetPos.z);
        this.damageArea(rr.targetPos.x, rr.targetPos.z, 8.8, rr.damage, true, 22, 1.4);
      }
    } else {
      rr.linger -= dt;
      if (rr.linger <= 0) {
        rr.active = false;
        rr.group.visible = false;
      }
    }
  }

  private damageArea(
    cx: number,
    cz: number,
    radius: number,
    damage: number,
    isHeavy: boolean,
    knockbackSpeed: number,
    stunSec = 0.25,
  ): void {
    const r2 = radius * radius;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.position.x - cx;
      const dz = e.position.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 <= r2) {
        const d = Math.sqrt(d2) || 1;
        const propKb = getPropertyKnockbackMultiplier(e.property);
        this.applyEnemyDamage(
          e,
          damage,
          (dx / d) * knockbackSpeed * propKb,
          (dz / d) * knockbackSpeed * propKb,
          stunSec,
        );
        if (isHeavy) {
          this.spawnParticles(e.position.x, 1.2, e.position.z, 8, this.profile.stand.auraColor);
        }
      }
    }

    for (const prop of this.destructibles) {
      if (prop.state.broken) continue;
      const dx = prop.position.x - cx;
      const dz = prop.position.z - cz;
      if (dx * dx + dz * dz <= (radius + prop.radius) * (radius + prop.radius)) {
        this.hitDestructible(prop, damage);
      }
    }
  }

  private applyEnemyDamage(
    enemy: EnemyEntity,
    rawDamage: number,
    kx: number,
    kz: number,
    stunSec: number,
  ): void {
    if (enemy.dead) return;

    const damage = calculateHitDamage({
      basePower: rawDamage,
      combo: 0,
      styleRank: 'D',
      targetProperty: enemy.property,
    });

    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboDecayTimer = 3.2;
    this.stylePoints = Math.min(1200, this.stylePoints + 18);
    this.score += damage * 2;
    this.standEnergy = Math.min(this.maxStandEnergy, this.standEnergy + 3.5);

    if (this.timeStopRemaining > 0) {
      queueTimeStopHit(this.frozenDamageBuffer, enemy.id, damage);
      this.flashEnemy(enemy);
      return;
    }

    enemy.hp -= damage;
    enemy.stunTimer = Math.max(enemy.stunTimer, stunSec);
    enemy.velocity.x += kx;
    enemy.velocity.z += kz;
    this.flashEnemy(enemy);

    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.dead = true;
      enemy.koTimer = 0.45;
      enemy.telegraphMesh.visible = false;
      this.score += enemy.isBoss ? 2500 : 320;
      this.stylePoints = Math.min(1200, this.stylePoints + (enemy.isBoss ? 300 : 75));
      this.hitstopTimer = Math.max(this.hitstopTimer, enemy.isBoss ? 0.08 : 0.035);
      this.cameraTrauma = Math.min(1, this.cameraTrauma + (enemy.isBoss ? 0.85 : 0.3));
      this.sound.playShatter(enemy.isBoss);
      this.spawnParticles(enemy.position.x, 1.4, enemy.position.z, 22, '#facc15');
    }
  }

  private flashEnemy(enemy: EnemyEntity): void {
    enemy.flashTimer = 0.08;
    for (const m of enemy.flashMaterials) {
      if ('emissiveIntensity' in m) {
        m.emissiveIntensity = 1.6;
      }
    }
  }

  private hitDestructible(prop: DestructibleEntity, damage: number): void {
    const res = applyDestructibleDamage(prop.state, damage);
    if (res.scoreGain === 0 && !res.brokenNow) return;

    this.score += res.scoreGain;
    this.stylePoints = Math.min(1200, this.stylePoints + res.styleGain);
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboDecayTimer = 3.2;

    if (!res.brokenNow) {
      prop.flashTimer = 0.08;
      prop.group.rotation.z = (Math.random() - 0.5) * 0.14;
      this.spawnParticles(prop.position.x, 1.0, prop.position.z, 4, prop.debrisColor);
      return;
    }

    this.destroyedCount += 1;
    prop.group.visible = false;
    this.sound.playShatter(res.debrisCount >= 8);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);

    this.spawnDebrisBurst(
      prop.position.x,
      1.1,
      prop.position.z,
      res.debrisCount,
      prop.debrisColor,
    );
    this.spawnParticles(prop.position.x, 1.2, prop.position.z, 14, prop.debrisColor);

    if (res.explosionRadius > 0) {
      this.spawnShockwave(prop.position.x, prop.position.z, res.explosionRadius, '#f97316');
      this.spawnCallout('smash', prop.position.x, 2.4, prop.position.z);
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dx = e.position.x - prop.position.x;
        const dz = e.position.z - prop.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 <= res.explosionRadius * res.explosionRadius) {
          const d = Math.sqrt(d2) || 1;
          this.applyEnemyDamage(e, res.explosionDamage, (dx / d) * 14, (dz / d) * 14, 0.5);
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    let activeWindups = 0;
    for (const e of this.enemies) {
      if (!e.dead && e.windupTimer > 0) activeWindups++;
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      if (e.flashTimer > 0) {
        e.flashTimer -= dt;
        if (e.flashTimer <= 0) {
          for (const m of e.flashMaterials) {
            if ('emissiveIntensity' in m) {
              m.emissiveIntensity = 0.25;
            }
          }
        }
      }

      if (e.dead) {
        e.koTimer -= dt;
        e.root.rotation.x += dt * 4.5;
        e.root.position.y = Math.max(0, Math.sin(e.koTimer * 6) * 0.8);
        e.body.scale.multiplyScalar(0.95);
        if (e.koTimer <= 0) {
          this.scene.remove(e.root);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      const enemyBounce = Math.abs(Math.sin(this.clearTime * 7.2 + i * 1.1));
      e.body.position.y = enemyBounce * 0.085;
      e.body.scale.set(
        e.baseScale * (1 - enemyBounce * 0.025),
        e.baseScale * (1 + enemyBounce * 0.055),
        e.baseScale * (1 - enemyBounce * 0.025),
      );

      if (e.standFloat) {
        e.standFloat.position.y = 1.85 + Math.sin(this.clearTime * 3.5 + i) * 0.22;
      }

      e.velocity.multiplyScalar(Math.exp(-8 * dt));
      e.position.x += e.velocity.x * dt;
      e.position.z += e.velocity.z * dt;

      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        e.windupTimer = 0;
        e.windupKind = null;
        e.telegraphMesh.visible = false;
        this.clampEnemyToArena(e);
        continue;
      }

      const dx = this.playerPos.x - e.position.x;
      const dz = this.playerPos.z - e.position.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const nx = dx / dist;
      const nz = dz / dist;

      if (e.windupTimer > 0) {
        e.windupTimer -= dt;
        e.telegraphMesh.visible = true;
        e.telegraphMesh.scale.setScalar(1 + Math.sin(this.clearTime * 22) * 0.16);

        if (e.windupTimer <= 0) {
          e.telegraphMesh.visible = false;
          this.executeEnemyAttack(e, nx, nz, dist);
        }
        this.clampEnemyToArena(e);
        continue;
      }

      e.attackCooldown = Math.max(0, e.attackCooldown - dt);
      e.yaw = Math.atan2(nx, nz);

      const moveSpeed = e.property === 'ultra_heavy' && !e.isBoss ? e.speed * 0.5 : e.speed;

      if (e.isBoss) {
        if (dist > 4.2) {
          e.position.x += nx * moveSpeed * dt;
          e.position.z += nz * moveSpeed * dt;
        }
        if (e.attackCooldown <= 0) {
          const roll = Math.random();
          if (roll < 0.28) {
            e.windupKind = 'chronos_freeze';
            e.windupTimer = 0.7;
            e.attackCooldown = 4.5;
          } else if (dist < 5.5 || roll < 0.6) {
            e.windupKind = 'boss_slam';
            e.windupTimer = 0.55;
            e.attackCooldown = 2.1;
          } else {
            e.windupKind = 'ranged';
            e.windupTimer = 0.45;
            e.attackCooldown = 1.9;
          }
        }
      } else if (e.archetype === 'casino_cheater') {
        if (dist > 11) {
          e.position.x += nx * moveSpeed * dt;
          e.position.z += nz * moveSpeed * dt;
        } else if (dist < 6.5) {
          e.position.x -= nx * moveSpeed * 0.8 * dt;
          e.position.z -= nz * moveSpeed * 0.8 * dt;
        }
        if (e.attackCooldown <= 0 && activeWindups < 3 && dist < 17) {
          e.windupKind = 'ranged';
          e.windupTimer = 0.48;
          e.attackCooldown = 2.2;
          activeWindups++;
        }
      } else if (e.archetype === 'contract_golem') {
        if (dist > 8.5) {
          e.position.x += nx * moveSpeed * dt;
          e.position.z += nz * moveSpeed * dt;
        } else if (e.attackCooldown <= 0 && activeWindups < 3) {
          e.windupKind = 'charge';
          e.windupTimer = 0.6;
          e.chargeDir.set(nx, 0, nz);
          e.attackCooldown = 2.9;
          activeWindups++;
        }
      } else {
        if (dist > 2.0) {
          e.position.x += nx * moveSpeed * dt;
          e.position.z += nz * moveSpeed * dt;
        } else if (e.attackCooldown <= 0 && activeWindups < 3) {
          e.windupKind = 'melee';
          e.windupTimer = 0.4;
          e.attackCooldown = 1.65;
          activeWindups++;
        }
      }

      this.clampEnemyToArena(e);
    }
  }

  private executeEnemyAttack(
    e: EnemyEntity,
    nx: number,
    nz: number,
    dist: number,
  ): void {
    const kind = e.windupKind;
    e.windupKind = null;

    if (kind === 'melee') {
      if (dist < 2.8) this.hurtPlayer(12);
    } else if (kind === 'charge') {
      e.velocity.copy(e.chargeDir).multiplyScalar(20);
      this.spawnParticles(e.position.x, 0.8, e.position.z, 8, '#ef4444');
      if (dist < 4.4) this.hurtPlayer(16);
    } else if (kind === 'ranged') {
      const count = e.isBoss ? 3 : 1;
      for (let k = 0; k < count; k++) {
        const spread = (k - (count - 1) / 2) * 0.25;
        const baseA = Math.atan2(nx, nz) + spread;
        this.spawnProjectile(
          false,
          e.position.x + Math.sin(baseA) * 0.9,
          1.2,
          e.position.z + Math.cos(baseA) * 0.9,
          Math.sin(baseA) * 14,
          Math.cos(baseA) * 14,
          e.isBoss ? 14 : 10,
          0.55,
          '#ef4444',
        );
      }
    } else if (kind === 'boss_slam') {
      this.spawnShockwave(e.position.x, e.position.z, 6.2, '#f43f5e');
      this.sound.playStandCryPunch(true);
      if (dist < 6.2) this.hurtPlayer(18);
    } else if (kind === 'chronos_freeze') {
      this.enemyTimeStopRemaining = 1.25;
      this.sound.playClockRewindAnomaly();
      this.setCallout('VELVET LEDGER: SAFEGUARD LOCK!');
      this.scene.background = new THREE.Color('#2d0909');
      this.scene.fog = new THREE.FogExp2('#450a0a', 0.018);
      if (dist < 6.0) this.hurtPlayer(14);
    }
  }

  private hurtPlayer(amount: number): void {
    if (this.invulnTimer > 0 || this.phase !== 'playing') return;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = 0.55;
    this.combo = 0;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.5);
    this.sound.playHurt();

    if (this.hp <= 0) {
      this.outcome = 'defeat';
      this.phase = 'gameover';
      const snap = this.buildHudSnapshot();
      this.onHudUpdate(snap);
      this.onOutcome('defeat', snap);
    }
  }

  private clampEnemyToArena(e: EnemyEntity): void {
    const r = Math.hypot(e.position.x, e.position.z);
    if (r > ARENA_RADIUS - 1) {
      e.position.x = (e.position.x / r) * (ARENA_RADIUS - 1);
      e.position.z = (e.position.z / r) * (ARENA_RADIUS - 1);
    }
    e.root.position.copy(e.position);
    e.root.rotation.y = e.yaw;
  }

  private checkEpisodeProgression(): void {
    if (!this.activeCombatObjectiveId) return;
    if (this.enemies.length > 0) return;

    // Scripted battle wave cleared!
    this.completedObjectiveIds.add(this.activeCombatObjectiveId);
    this.activeCombatObjectiveId = null;
    this.sound.playToBeContinuedRiff();

    const ep = STORY_EPISODES[this.currentEpisodeIdx];
    const allDone = ep.objectives.every((o) => this.completedObjectiveIds.has(o.id));
    if (allDone && this.outcome === 'none' && this.currentEpisodeIdx < STORY_EPISODES.length - 1) {
      this.outcome = 'victory';
      this.phase = 'gameover';
      const snap = this.buildHudSnapshot();
      this.onHudUpdate(snap);
      this.onOutcome('victory', snap);
    } else {
      this.setCallout('WAVE CLEARED! APPROACH THE SAFEGUARD CORE!');
      this.emitHud(true);
    }
  }

  private spawnProjectile(
    fromPlayer: boolean,
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    damage: number,
    life: number,
    colorHex: string,
  ): void {
    const slot = this.projectiles.find((p) => !p.active);
    if (!slot) return;
    slot.active = true;
    slot.fromPlayer = fromPlayer;
    slot.position.set(x, y, z);
    slot.velocity.set(vx, 0, vz);
    slot.damage = damage;
    slot.life = life;
    slot.radius = fromPlayer ? 0.85 : 0.6;
    slot.mesh.position.copy(slot.position);
    slot.mesh.rotation.y = Math.atan2(vx, vz);
    slot.mesh.scale.setScalar(fromPlayer ? 1.0 : 0.72);
    const mat = slot.mesh.material as THREE.MeshStandardMaterial;
    mat.color.set(colorHex);
    mat.emissive.set(colorHex);
    slot.mesh.visible = true;
  }

  private updateProjectiles(dt: number, worldFrozen: boolean): void {
    for (const p of this.projectiles) {
      if (!p.active) continue;
      if (!p.fromPlayer && worldFrozen) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      p.position.x += p.velocity.x * dt;
      p.position.z += p.velocity.z * dt;
      p.mesh.position.copy(p.position);

      if (p.fromPlayer) {
        let hit = false;
        for (const e of this.enemies) {
          if (e.dead) continue;
          const dx = e.position.x - p.position.x;
          const dz = e.position.z - p.position.z;
          const r = e.radius + p.radius;
          if (dx * dx + dz * dz <= r * r) {
            const spd = Math.hypot(p.velocity.x, p.velocity.z) || 1;
            const kb = 4.5 * getPropertyKnockbackMultiplier(e.property);
            this.applyEnemyDamage(
              e,
              p.damage,
              (p.velocity.x / spd) * kb,
              (p.velocity.z / spd) * kb,
              0.12,
            );
            this.spawnParticles(p.position.x, p.position.y, p.position.z, 5, this.profile.stand.auraColor);
            hit = true;
            break;
          }
        }
        if (!hit) {
          for (const prop of this.destructibles) {
            if (prop.state.broken) continue;
            const dx = prop.position.x - p.position.x;
            const dz = prop.position.z - p.position.z;
            const r = prop.radius + p.radius * 0.7;
            if (dx * dx + dz * dz <= r * r) {
              this.hitDestructible(prop, p.damage);
              hit = true;
              break;
            }
          }
        }
        if (hit) {
          p.active = false;
          p.mesh.visible = false;
        }
      } else {
        const dx = this.playerPos.x - p.position.x;
        const dz = this.playerPos.z - p.position.z;
        const r = 0.65 + p.radius;
        if (dx * dx + dz * dz <= r * r) {
          this.hurtPlayer(p.damage);
          p.active = false;
          p.mesh.visible = false;
        }
      }
    }
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: string,
  ): void {
    for (let i = 0; i < count; i++) {
      const slot = this.particlePool[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      slot.active = true;
      slot.pos.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const sp = 3 + Math.random() * 9;
      slot.vel.set(Math.cos(a) * sp, 2 + Math.random() * 6, Math.sin(a) * sp);
      slot.rot.set(Math.random() * 3, Math.random() * 3, 0);
      slot.rotVel.set(4, 5, 3);
      slot.scale = 0.65 + Math.random() * 0.9;
      slot.maxLife = 0.35 + Math.random() * 0.35;
      slot.life = slot.maxLife;
      slot.color.set(colorHex);
    }
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const slot = this.particlePool[i];
      if (!slot.active) continue;
      dirty = true;
      slot.life -= dt;
      if (slot.life <= 0) {
        slot.active = false;
        _m4.makeScale(0, 0, 0);
        this.particleInstanced.setMatrixAt(i, _m4);
        continue;
      }
      slot.vel.y -= 14 * dt;
      slot.pos.addScaledVector(slot.vel, dt);
      slot.rot.x += slot.rotVel.x * dt;
      slot.rot.y += slot.rotVel.y * dt;
      const t = slot.life / slot.maxLife;
      _euler.set(slot.rot.x, slot.rot.y, slot.rot.z);
      _q.setFromEuler(_euler);
      _scale.setScalar(slot.scale * t);
      _m4.compose(slot.pos, _q, _scale);
      this.particleInstanced.setMatrixAt(i, _m4);
      this.particleInstanced.setColorAt(i, slot.color);
    }
    if (dirty) {
      this.particleInstanced.instanceMatrix.needsUpdate = true;
      if (this.particleInstanced.instanceColor) {
        this.particleInstanced.instanceColor.needsUpdate = true;
      }
    }
  }

  private spawnDebrisBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: string,
  ): void {
    for (let i = 0; i < count; i++) {
      const slot = this.debrisPool[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % DEBRIS_POOL_SIZE;
      slot.active = true;
      slot.pos.set(x + (Math.random() - 0.5) * 1.2, y, z + (Math.random() - 0.5) * 1.2);
      const a = Math.random() * Math.PI * 2;
      const sp = 4 + Math.random() * 10;
      slot.vel.set(Math.cos(a) * sp, 5 + Math.random() * 9, Math.sin(a) * sp);
      slot.rot.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      slot.rotVel.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
      slot.scale = 0.7 + Math.random() * 1.1;
      slot.maxLife = 2.6;
      slot.life = slot.maxLife;
      slot.color.set(colorHex);
    }
  }

  private updateDebris(dt: number): void {
    let dirty = false;
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      const slot = this.debrisPool[i];
      if (!slot.active) continue;
      dirty = true;
      slot.life -= dt;
      if (slot.life <= 0) {
        slot.active = false;
        _m4.makeScale(0, 0, 0);
        this.debrisInstanced.setMatrixAt(i, _m4);
        continue;
      }
      slot.vel.y -= 24 * dt;
      slot.pos.addScaledVector(slot.vel, dt);
      if (slot.pos.y < 0.2) {
        slot.pos.y = 0.2;
        slot.vel.y *= -0.42;
        slot.vel.x *= 0.72;
        slot.vel.z *= 0.72;
      }
      slot.rot.x += slot.rotVel.x * dt;
      slot.rot.y += slot.rotVel.y * dt;
      slot.rot.z += slot.rotVel.z * dt;
      const shrink = Math.min(1, slot.life * 1.5);
      _euler.set(slot.rot.x, slot.rot.y, slot.rot.z);
      _q.setFromEuler(_euler);
      _scale.setScalar(slot.scale * shrink);
      _m4.compose(slot.pos, _q, _scale);
      this.debrisInstanced.setMatrixAt(i, _m4);
      this.debrisInstanced.setColorAt(i, slot.color);
    }
    if (dirty) {
      this.debrisInstanced.instanceMatrix.needsUpdate = true;
      if (this.debrisInstanced.instanceColor) {
        this.debrisInstanced.instanceColor.needsUpdate = true;
      }
    }
  }

  private spawnShockwave(x: number, z: number, maxScale: number, colorHex: string): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.0, 28),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.06, z);
    this.scene.add(mesh);
    this.shockwaves.push({
      mesh,
      life: 0.36,
      maxLife: 0.36,
      maxScale,
    });
  }

  private updateShockwaves(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - s.life / s.maxLife;
      s.mesh.scale.setScalar(THREE.MathUtils.lerp(0.5, s.maxScale, p));
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.9;
    }
  }

  private spawnCallout(
    key: keyof StandGameEngine['calloutTextures'],
    x: number,
    y: number,
    z: number,
  ): void {
    const tex = this.calloutTextures[key];
    if (!tex) return;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(2.3, 1.15, 1);
    this.scene.add(sprite);
    this.callouts.push({
      sprite,
      velY: 1.6,
      life: 0.72,
      maxLife: 0.72,
    });
  }

  private updateCallouts(dt: number): void {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.scene.remove(c.sprite);
        (c.sprite.material as THREE.Material).dispose();
        this.callouts.splice(i, 1);
        continue;
      }
      c.sprite.position.y += c.velY * dt;
      (c.sprite.material as THREE.SpriteMaterial).opacity = c.life / c.maxLife;
    }
  }

  private syncRigPositions(dt: number): void {
    this.heroRig.root.position.copy(this.playerPos);
    this.heroRig.root.rotation.y = this.playerYaw;

    const isAttacking =
      this.standActionType === 'barrage' || this.standActionType === 'heavy';
    const isCustomOrTitle = this.phase === 'customizing' || this.phase === 'title';
    const surge = isAttacking ? 1.55 : isCustomOrTitle ? -0.62 : -0.88;
    const sideOffset = isAttacking ? 0.0 : isCustomOrTitle ? -1.05 : 0.96;

    const sx =
      this.playerPos.x +
      Math.sin(this.playerYaw) * surge +
      Math.cos(this.playerYaw) * sideOffset;
    const sz =
      this.playerPos.z +
      Math.cos(this.playerYaw) * surge -
      Math.sin(this.playerYaw) * sideOffset;
    const sy =
      0.26 +
      Math.sin(this.standFloatPhase) * 0.16 +
      Math.sin(this.standFloatPhase * 2) * 0.03;

    if (dt === 0) {
      this.standRig.root.position.set(sx, sy, sz);
    } else {
      const k = 1 - Math.exp(-15 * dt);
      this.standRig.root.position.lerp(_v2.set(sx, sy, sz), k);
    }
    this.standRig.root.rotation.y = this.playerYaw;

    // Bouncy anime breathing & squash-stretch on both Hero & Stand
    const safeDt = Math.max(dt, 0.0001);
    const breath = Math.sin(this.idleTime * 3.6);
    const standBreath = Math.sin(this.standFloatPhase * 1.4);

    if (isCustomOrTitle || this.phase === 'story') {
      this.heroRig.hips.position.y = 0.94 + Math.max(0, breath) * 0.032;
      this.heroRig.hips.scale.set(
        1 - breath * 0.014,
        1 + breath * 0.028,
        1 - breath * 0.014,
      );
      this.heroRig.leftLeg.rotation.set(0.06, 0, -0.05);
      this.heroRig.rightLeg.rotation.set(-0.08, 0, 0.05);
      this.heroRig.leftShin.rotation.set(0.1, 0, 0);
      this.heroRig.rightShin.rotation.set(0.14, 0, 0);

      this.standRig.hips.position.y = 1.24 + standBreath * 0.04;
      this.standRig.hips.scale.set(
        1 - standBreath * 0.016,
        1 + standBreath * 0.032,
        1 - standBreath * 0.016,
      );
      this.standRig.leftLeg.rotation.set(0.16, 0, -0.08);
      this.standRig.rightLeg.rotation.set(-0.14, 0, 0.08);
      this.standRig.leftShin.rotation.set(0.28, 0, 0);
      this.standRig.rightShin.rotation.set(0.36, 0, 0);
      return;
    }

    if (this.phase === 'playing') {
      if (this.poseTimer > 0) {
        this.heroRig.hips.position.y = THREE.MathUtils.damp(
          this.heroRig.hips.position.y,
          0.95 + Math.abs(breath) * 0.04,
          16,
          safeDt,
        );
        this.heroRig.hips.scale.set(
          1 - breath * 0.02,
          1 + breath * 0.04,
          1 - breath * 0.02,
        );
        this.heroRig.leftShin.rotation.x = THREE.MathUtils.damp(
          this.heroRig.leftShin.rotation.x,
          0.22,
          14,
          safeDt,
        );
        this.heroRig.rightShin.rotation.x = THREE.MathUtils.damp(
          this.heroRig.rightShin.rotation.x,
          0.28,
          14,
          safeDt,
        );
        applyPoseToRigs(
          this.activePoseId,
          this.heroRig,
          this.standRig,
          1 - Math.exp(-18 * safeDt),
        );
      } else {
        const speed = Math.hypot(this.playerVel.x, this.playerVel.z);
        const speedNorm = THREE.MathUtils.clamp(speed / 8.5, 0, 1);
        const stride = Math.sin(this.playerWalkPhase);
        const bounce = Math.abs(stride);
        const squash = Math.cos(this.playerWalkPhase * 2) * 0.055 * speedNorm;
        const idleBob = (1 - speedNorm) * Math.max(0, breath) * 0.028;

        const targetHipY = 0.94 + bounce * 0.135 * speedNorm - 0.035 * speedNorm + idleBob;
        this.heroRig.hips.position.y = THREE.MathUtils.damp(
          this.heroRig.hips.position.y,
          targetHipY,
          18,
          safeDt,
        );
        this.heroRig.hips.rotation.y = THREE.MathUtils.damp(
          this.heroRig.hips.rotation.y,
          stride * 0.12 * speedNorm,
          16,
          safeDt,
        );
        this.heroRig.hips.scale.set(
          1 - squash * 0.5 - (1 - speedNorm) * breath * 0.012,
          1 + squash + (1 - speedNorm) * breath * 0.024,
          1 - squash * 0.5 - (1 - speedNorm) * breath * 0.012,
        );

        const targetLLegX = stride * 0.78 * speedNorm + (1 - speedNorm) * 0.04;
        const targetRLegX = -stride * 0.78 * speedNorm - (1 - speedNorm) * 0.04;
        const targetLShinX =
          Math.max(0.06, -stride * 0.95 + 0.35) * speedNorm + (1 - speedNorm) * 0.08;
        const targetRShinX =
          Math.max(0.06, stride * 0.95 + 0.35) * speedNorm + (1 - speedNorm) * 0.08;

        this.heroRig.leftLeg.rotation.x = THREE.MathUtils.damp(
          this.heroRig.leftLeg.rotation.x,
          targetLLegX,
          18,
          safeDt,
        );
        this.heroRig.rightLeg.rotation.x = THREE.MathUtils.damp(
          this.heroRig.rightLeg.rotation.x,
          targetRLegX,
          18,
          safeDt,
        );
        this.heroRig.leftShin.rotation.x = THREE.MathUtils.damp(
          this.heroRig.leftShin.rotation.x,
          targetLShinX,
          18,
          safeDt,
        );
        this.heroRig.rightShin.rotation.x = THREE.MathUtils.damp(
          this.heroRig.rightShin.rotation.x,
          targetRShinX,
          18,
          safeDt,
        );

        this.heroRig.torso.rotation.x = THREE.MathUtils.damp(
          this.heroRig.torso.rotation.x,
          0.16 * speedNorm + (1 - speedNorm) * breath * 0.03,
          14,
          safeDt,
        );
        this.heroRig.torso.rotation.y = THREE.MathUtils.damp(
          this.heroRig.torso.rotation.y,
          -stride * 0.16 * speedNorm,
          14,
          safeDt,
        );
        this.heroRig.torso.rotation.z = THREE.MathUtils.damp(
          this.heroRig.torso.rotation.z,
          0,
          14,
          safeDt,
        );
        this.heroRig.head.rotation.set(
          THREE.MathUtils.damp(this.heroRig.head.rotation.x, -0.06 * speedNorm, 14, safeDt),
          THREE.MathUtils.damp(this.heroRig.head.rotation.y, 0, 14, safeDt),
          THREE.MathUtils.damp(this.heroRig.head.rotation.z, 0, 14, safeDt),
        );

        this.standRig.hips.position.y = 1.24 + standBreath * 0.045;
        this.standRig.hips.scale.set(
          1 - standBreath * 0.016,
          1 + standBreath * 0.032,
          1 - standBreath * 0.016,
        );
        this.standRig.leftLeg.rotation.x = 0.18 + standBreath * 0.08;
        this.standRig.rightLeg.rotation.x = -0.14 - standBreath * 0.08;
        this.standRig.leftShin.rotation.x = 0.34;
        this.standRig.rightShin.rotation.x = 0.42;

        if (this.standActionType === 'barrage') {
          const punchOsc = Math.sin(this.clearTime * 48);
          this.standRig.torso.rotation.set(0.18, punchOsc * 0.25, 0);
          this.standRig.leftArm.rotation.set(-1.55 + punchOsc * 0.55, 0.15, -0.1);
          this.standRig.rightArm.rotation.set(-1.55 - punchOsc * 0.55, -0.15, 0.1);
          this.standRig.leftForearm.rotation.set(-0.9 + punchOsc * 0.5, 0, 0);
          this.standRig.rightForearm.rotation.set(-0.9 - punchOsc * 0.5, 0, 0);

          this.heroRig.leftArm.rotation.x = THREE.MathUtils.damp(
            this.heroRig.leftArm.rotation.x,
            -0.55,
            16,
            safeDt,
          );
          this.heroRig.rightArm.rotation.x = THREE.MathUtils.damp(
            this.heroRig.rightArm.rotation.x,
            -1.45,
            18,
            safeDt,
          );
          this.heroRig.leftForearm.rotation.x = THREE.MathUtils.damp(
            this.heroRig.leftForearm.rotation.x,
            -0.8,
            16,
            safeDt,
          );
          this.heroRig.rightForearm.rotation.x = THREE.MathUtils.damp(
            this.heroRig.rightForearm.rotation.x,
            -0.15,
            16,
            safeDt,
          );
        } else if (this.standActionType === 'heavy') {
          this.standRig.torso.rotation.set(0.28, 0, 0);
          this.standRig.leftArm.rotation.set(-2.25, 0.2, -0.25);
          this.standRig.rightArm.rotation.set(-2.25, -0.2, 0.25);
          this.standRig.leftForearm.rotation.set(-0.45, 0, 0);
          this.standRig.rightForearm.rotation.set(-0.45, 0, 0);
        } else {
          const targetLArmX = -stride * 0.72 * speedNorm + (1 - speedNorm) * (-0.12 + breath * 0.05);
          const targetRArmX = stride * 0.72 * speedNorm + (1 - speedNorm) * (-0.12 - breath * 0.05);
          const targetElbow = -0.88 * speedNorm - 0.34 * (1 - speedNorm);

          this.heroRig.leftArm.rotation.set(
            THREE.MathUtils.damp(this.heroRig.leftArm.rotation.x, targetLArmX, 16, safeDt),
            0,
            -0.16,
          );
          this.heroRig.rightArm.rotation.set(
            THREE.MathUtils.damp(this.heroRig.rightArm.rotation.x, targetRArmX, 16, safeDt),
            0,
            0.16,
          );
          this.heroRig.leftForearm.rotation.set(
            THREE.MathUtils.damp(this.heroRig.leftForearm.rotation.x, targetElbow, 16, safeDt),
            0,
            0,
          );
          this.heroRig.rightForearm.rotation.set(
            THREE.MathUtils.damp(this.heroRig.rightForearm.rotation.x, targetElbow, 16, safeDt),
            0,
            0,
          );

          this.standRig.torso.rotation.set(
            THREE.MathUtils.damp(this.standRig.torso.rotation.x, 0.08 + standBreath * 0.04, 12, safeDt),
            THREE.MathUtils.damp(this.standRig.torso.rotation.y, 0, 12, safeDt),
            0,
          );
          this.standRig.leftArm.rotation.set(-0.35 + standBreath * 0.08, 0, -0.28);
          this.standRig.rightArm.rotation.set(-0.35 - standBreath * 0.08, 0, 0.28);
          this.standRig.leftForearm.rotation.set(-0.68, 0, 0);
          this.standRig.rightForearm.rotation.set(-0.68, 0, 0);
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.poseCameraTimer > 0) {
      const frontX = this.playerPos.x + Math.sin(this.playerYaw) * 5.2 - Math.cos(this.playerYaw) * 2.1;
      const frontZ = this.playerPos.z + Math.cos(this.playerYaw) * 5.2 + Math.sin(this.playerYaw) * 2.1;
      const k = 1 - Math.exp(-26 * dt);
      this.camera.position.lerp(_v1.set(frontX, 2.3, frontZ), k);
      this.camera.lookAt(this.playerPos.x, 1.55, this.playerPos.z);
      this.camera.rotation.z += 0.14;
      return;
    }

    // Third-person behind-the-shoulder chase camera framed so characters sit cleanly in clear center!
    const camDist = this.camera.aspect < 1 ? 10.4 : 9.0;
    const camHeight = this.camera.aspect < 1 ? 4.4 : 4.05;
    const desiredX = this.playerPos.x + Math.sin(this.cameraYaw) * camDist;
    const desiredZ = this.playerPos.z + Math.cos(this.cameraYaw) * camDist;

    const k = 1 - Math.exp(-9 * dt);
    this.camera.position.lerp(_v1.set(desiredX, camHeight, desiredZ), k);
    this.camera.lookAt(
      this.playerPos.x - Math.sin(this.cameraYaw) * 3.0,
      1.32,
      this.playerPos.z - Math.cos(this.cameraYaw) * 3.0,
    );

    if (this.cameraTrauma > 0.01) {
      const shake = this.cameraTrauma * this.cameraTrauma * 0.42;
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
      this.camera.rotation.z += (Math.random() - 0.5) * shake * 0.05;
    }
  }

  private buildHudSnapshot(): HudSnapshot {
    const ep = STORY_EPISODES[this.currentEpisodeIdx];
    const currentObj =
      ep.objectives.find((o) => !this.completedObjectiveIds.has(o.id)) ??
      ep.objectives[ep.objectives.length - 1];
    const boss = this.enemies.find((e) => e.isBoss && !e.dead);

    const nearInter = this.getNearestInteractable(5.5);
    const nearSwap = this.getNearestSwapCandidate(6.0);

    let nearbyPrompt: string | null = null;
    if (nearInter) {
      nearbyPrompt = `[E] ${nearInter.def.label}`;
    } else if (nearSwap) {
      nearbyPrompt = this.selectedSwap
        ? `[X] Swap ${this.selectedSwap.property.toUpperCase()} ⇄ ${nearSwap.label}`
        : `[X] Lock Property: ${nearSwap.label} (${nearSwap.property})`;
    }

    return {
      hp: Math.round(this.hp),
      maxHp: Math.round(this.maxHp),
      standEnergy: Math.round(this.standEnergy),
      maxStandEnergy: Math.round(this.maxStandEnergy),
      stylePoints: Math.round(this.stylePoints),
      styleRank: getStyleRank(this.stylePoints),
      combo: this.combo,
      maxCombo: this.maxCombo,
      score: Math.round(this.score),
      bestScore: Math.max(this.profile.bestScore, Math.round(this.score)),
      destroyedCount: this.destroyedCount,
      totalDestructibles: this.totalDestructibles,
      episodeIndex: this.currentEpisodeIdx,
      episodeTitle: ep.title,
      locationName: ep.locationName,
      currentObjectiveTitle: currentObj.title,
      currentObjectiveHint: currentObj.hint,
      completedObjectives: this.completedObjectiveIds.size,
      totalObjectives: ep.objectives.length,
      nearbyPrompt,
      nearbyCanInteract: Boolean(nearInter),
      nearbyCanSwap: Boolean(nearSwap),
      selectedSwapSource: this.selectedSwap
        ? `${this.selectedSwap.label} (${this.selectedSwap.property.toUpperCase()})`
        : null,
      lastSwapMessage: this.lastSwapMessage,
      companionBanter: this.companionBanter,
      enemiesRemaining: this.enemies.filter((e) => !e.dead).length,
      bossName: boss ? 'Arthur Valentine' : null,
      bossStandName: boss ? 'VELVET LEDGER' : null,
      bossHp: boss ? Math.round(boss.hp) : 0,
      bossMaxHp: boss ? Math.round(boss.maxHp) : 1,
      timeStopRemaining: Number(this.timeStopRemaining.toFixed(1)),
      heavyCooldown: Number(this.heavyCooldown.toFixed(1)),
      ultCooldown: Number(this.ultCooldown.toFixed(1)),
      poseCooldown: Number(this.poseCooldown.toFixed(1)),
      dashCooldown: Number(this.dashCooldown.toFixed(1)),
      activePoseBanner: this.activePoseBanner,
      activeCallout: this.activeCallout,
      clockAnomalyActive: this.clockAnomalyActive,
      endingChoice: this.endingChoice,
      outcome: this.outcome,
      clearTime: Math.round(this.clearTime),
      truthScore: this.truthScore,
      cluesFound: this.cluesFound,
    };
  }

  private emitHud(force: boolean): void {
    if (!force && this.phase !== 'playing') return;
    this.onHudUpdate(this.buildHudSnapshot());
  }

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 240);
    const height = Math.max(this.container.clientHeight, 240);
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 66 : aspect > 1.75 ? 54 : 58;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
    if (this.phase === 'customizing') {
      this.snapCustomizingCamera();
      this.renderFrame();
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('contextmenu', this.onContextMenu);

    if (this.floorTextures) {
      this.floorTextures.colorMap.dispose();
      this.floorTextures.bumpMap.dispose();
      this.floorTextures.roughnessMap.dispose();
    }
    this.signTextures.forEach((t) => t.dispose());
    this.contactShadowTex.dispose();
    this.fabricBumpTex.dispose();
    this.metalBumpTex.dispose();
    this.brickBumpTex.dispose();
    Object.values(this.calloutTextures).forEach((t) => t.dispose());
    this.sound.setMusicMood('off');
    this.composer?.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
