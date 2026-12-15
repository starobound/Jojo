import * as THREE from 'three';
import {
  DestructibleKind,
  EnemyArchetype,
  HeroConfig,
  NpcAppearance,
  PhysicalProperty,
  PoseId,
  StandConfig,
} from './types';

export type CelFlashMaterial = THREE.MeshToonMaterial | THREE.MeshStandardMaterial;

export interface ArticulatedRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  auraMeshes: THREE.Mesh[];
  hitFlashMaterials: CelFlashMaterial[];
}

let cachedAnimeGradient: THREE.DataTexture | null = null;
let cachedOutlineMat: THREE.MeshBasicMaterial | null = null;

function getAnimeGradientMap(): THREE.DataTexture {
  if (cachedAnimeGradient) return cachedAnimeGradient;
  // Crisp 4-band anime cel-shading gradient (shadow -> midtone -> lit -> bright rim)
  const bands = new Uint8Array([96, 168, 226, 255]);
  const tex = new THREE.DataTexture(bands, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedAnimeGradient = tex;
  return tex;
}

function getAnimeOutlineMaterial(): THREE.MeshBasicMaterial {
  if (cachedOutlineMat) return cachedOutlineMat;
  cachedOutlineMat = new THREE.MeshBasicMaterial({
    color: '#090612',
    side: THREE.BackSide,
  });
  return cachedOutlineMat;
}

function makeToonMat(
  color: string | number,
  emissive?: string | number,
  emissiveIntensity = 0,
  bumpMap?: THREE.Texture,
  doubleSide = false,
): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: getAnimeGradientMap(),
    bumpMap: bumpMap ?? null,
    bumpScale: bumpMap ? 0.018 : 0,
    emissive:
      emissive !== undefined ? new THREE.Color(emissive) : new THREE.Color(0x000000),
    emissiveIntensity,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

function makeMat(
  color: string | number,
  roughness: number,
  metalness: number,
  emissive?: string | number,
  emissiveIntensity = 0,
  bumpMap?: THREE.Texture,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    bumpMap: bumpMap ?? null,
    bumpScale: bumpMap ? 0.025 : 0,
    emissive:
      emissive !== undefined ? new THREE.Color(emissive) : new THREE.Color(0x000000),
    emissiveIntensity,
  });
}

/**
 * Normal-extruded BackSide shell creating crisp anime manga ink linework around smooth geometry.
 */
function createOutlineMesh(
  geo: THREE.BufferGeometry,
  thickness = 0.015,
): THREE.Mesh {
  const outGeo = geo.clone();
  if (!outGeo.attributes.normal) {
    outGeo.computeVertexNormals();
  }
  const pos = outGeo.attributes.position;
  const norm = outGeo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + norm.getX(i) * thickness,
      pos.getY(i) + norm.getY(i) * thickness,
      pos.getZ(i) + norm.getZ(i) * thickness,
    );
  }
  pos.needsUpdate = true;
  const outline = new THREE.Mesh(outGeo, getAnimeOutlineMaterial());
  outline.castShadow = false;
  outline.receiveShadow = false;
  return outline;
}

function addCelMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  outlineThickness = 0.014,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  if (outlineThickness > 0) {
    mesh.add(createOutlineMesh(geo, outlineThickness));
  }
  parent.add(mesh);
  return mesh;
}

function addShadows(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const m = child as THREE.Mesh;
    if (m.isMesh && m.material !== cachedOutlineMat) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
}

/**
 * High-poly sculpted anime head (~960 triangles) with tapered chin, cheekbones, and subtle nose bridge.
 */
function createAnimeHeadGeometry(radius = 0.21): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 32, 24);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / radius; // -1..1
    y *= 1.1;
    if (ny < 0) {
      const jawT = Math.min(1, -ny);
      const narrow = 1 - jawT * 0.28;
      x *= narrow;
      z *= 1 - jawT * 0.1;
      if (z > 0) {
        z += jawT * 0.026 * (1 - Math.min(1, Math.abs(x) / (radius * 0.72)));
      }
      if (ny < -0.72) {
        y -= (-ny - 0.72) * 0.036;
      }
    } else {
      x *= 0.97;
    }

    if (z > radius * 0.7 && Math.abs(x) < radius * 0.16 && ny > -0.3 && ny < 0.08) {
      const ridge =
        (1 - Math.abs(x) / (radius * 0.16)) *
        (1 - Math.abs(ny + 0.11) / 0.2);
      z += Math.max(0, ridge) * 0.024;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted humanoid torso (~640 triangles) with athletic V-taper, pectoral definition, and waist overlap.
 */
function createHumanoidTorsoGeometry(
  chestScaleX = 1.0,
  height = 0.68,
): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.01, -0.04),
    new THREE.Vector2(0.215, 0.0),
    new THREE.Vector2(0.205, height * 0.22), // athletic waist
    new THREE.Vector2(0.23, height * 0.45), // ribs
    new THREE.Vector2(0.29, height * 0.74), // broad chest / lats
    new THREE.Vector2(0.26, height * 0.92), // upper shoulders
    new THREE.Vector2(0.115, height), // neck collar base
    new THREE.Vector2(0.01, height),
  ];
  const geo = new THREE.LatheGeometry(profile, 32);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / height;
    x *= 1.15 * chestScaleX;
    z *= 0.68;

    if (z > 0.02 && ny > 0.52 && ny < 0.86) {
      const pec = Math.sin(((ny - 0.52) / 0.34) * Math.PI);
      const centerDip = Math.exp(-Math.pow(x / 0.05, 2)) * 0.022;
      z += pec * 0.036 - centerDip;
    } else if (z < -0.02 && Math.abs(x) < 0.06 && ny > 0.25 && ny < 0.85) {
      z += 0.016;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted muscular limb segment (~256 triangles) for upper/lower arms and thighs/calves.
 */
function createMuscleLimbGeometry(
  rTop: number,
  rPeak: number,
  rBot: number,
  length: number,
  peakAt = 0.38,
): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(rTop, -0.015),
    new THREE.Vector2(rPeak, -length * peakAt),
    new THREE.Vector2((rPeak + rBot) * 0.52, -length * 0.72),
    new THREE.Vector2(rBot, -length + 0.015),
    new THREE.Vector2(0.01, -length),
  ];
  const geo = new THREE.LatheGeometry(profile, 16);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted anime boot (~240 triangles) with contoured ankle, instep, and toe cap.
 */
function createAnimeBootGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.11, 16, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 0.85;
    let y = pos.getY(i) * 0.72;
    let z = pos.getZ(i) * 1.48 + 0.04;
    if (y < -0.02) {
      y = -0.065; // flat sole resting cleanly
    }
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Adds curved anime eyes (iris, pupil, dual specular highlights, lash arch, JoJo brow) to a sculpted head.
 */
function addAnimeFaceDetails(
  head: THREE.Group,
  eyeColor: string,
  hairMat: THREE.Material,
  skinMat: THREE.Material,
  yCenter = 0.2,
  zFront = 0.184,
): void {
  const scleraMat = makeToonMat('#ffffff', '#ffffff', 0.28);
  const irisMat = makeToonMat(eyeColor, eyeColor, 0.22);
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#090612' });
  const highlightMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const lashMat = new THREE.MeshBasicMaterial({ color: '#090612' });
  const mouthMat = new THREE.MeshBasicMaterial({ color: '#4c1d24' });

  for (const side of [-1, 1] as const) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.072, yCenter, zFront);
    eyeGroup.rotation.y = side * 0.22;

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), scleraMat);
    sclera.scale.set(1.22, 0.76, 0.35);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.023, 12, 10), irisMat);
    iris.scale.set(0.95, 1.05, 0.35);
    iris.position.set(-side * 0.004, -0.002, 0.008);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), pupilMat);
    pupil.scale.set(1, 1.15, 0.4);
    pupil.position.set(-side * 0.004, -0.002, 0.013);

    const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), highlightMat);
    catchlight.position.set(side * 0.007, 0.009, 0.016);

    const lash = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.014, 0.018), lashMat);
    lash.position.set(0, 0.026, 0.009);
    lash.rotation.z = side * -0.08;

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.016, 0.02), hairMat);
    brow.position.set(0, 0.052, 0.008);
    brow.rotation.z = side * -0.18;

    eyeGroup.add(sclera, iris, pupil, catchlight, lash, brow);
    head.add(eyeGroup);
  }

  // Sculpted ears
  const earGeo = new THREE.SphereGeometry(0.044, 10, 8);
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.42, 1.05, 0.7);
    ear.position.set(side * 0.195, yCenter - 0.015, -0.01);
    head.add(ear);
  }

  // Confident anime mouth line placed clearly above chin
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.012, 0.018), mouthMat);
  mouth.position.set(0.004, yCenter - 0.092, zFront + 0.002);
  mouth.rotation.z = 0.06;
  head.add(mouth);
}

export function buildCustomHeroRig(
  config: HeroConfig,
  shadowTex: THREE.Texture,
  fabricBump?: THREE.Texture,
  metalBump?: THREE.Texture,
): ArticulatedRig {
  const root = new THREE.Group();
  const hitFlashMaterials: CelFlashMaterial[] = [];

  const fabricMat = makeToonMat(config.primaryColor, undefined, 0, fabricBump, true);
  const accentMat = makeMat(
    config.accentColor,
    0.22,
    0.86,
    config.accentColor,
    0.16,
    metalBump,
  );
  const skinMat = makeToonMat(config.skinColor);
  const hairMat = makeToonMat(config.hairColor, config.hairColor, 0.06);
  const bootMat = makeToonMat('#12121a');

  hitFlashMaterials.push(fabricMat, accentMat, skinMat);

  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(0.72, 24),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.75,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.018;
  root.add(shadowPlane);

  const hips = new THREE.Group();
  hips.position.y = 0.94;
  root.add(hips);

  // Sculpted humanoid pelvis
  const pelvisGeo = new THREE.SphereGeometry(0.24, 18, 12);
  pelvisGeo.scale(1.18, 0.58, 0.78);
  addCelMesh(hips, pelvisGeo, fabricMat, 0.012);

  const beltGeo = new THREE.TorusGeometry(0.23, 0.036, 10, 24);
  const belt = addCelMesh(hips, beltGeo, accentMat, 0.01);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.16, 0.84, 1);
  belt.position.y = 0.09;

  const buckle = addCelMesh(hips, new THREE.OctahedronGeometry(0.075, 1), accentMat, 0.008);
  buckle.position.set(0, 0.09, 0.21);

  // Articulated 2-segment humanoid legs (thigh + knee/shin + sculpted boot)
  const thighGeo = createMuscleLimbGeometry(0.118, 0.128, 0.092, 0.42, 0.36);
  const shinGeo = createMuscleLimbGeometry(0.092, 0.1, 0.068, 0.42, 0.3);
  const bootGeo = createAnimeBootGeometry();
  const cuffGeo = new THREE.TorusGeometry(0.078, 0.022, 8, 16);

  const buildLeg = (side: -1 | 1): { leg: THREE.Group; shin: THREE.Group } => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.155, -0.04, 0);
    addCelMesh(leg, thighGeo, fabricMat, 0.012);

    const shin = new THREE.Group();
    shin.position.y = -0.42;
    leg.add(shin);
    addCelMesh(shin, shinGeo, fabricMat, 0.011);

    const kneeCap = addCelMesh(shin, new THREE.SphereGeometry(0.088, 12, 10), fabricMat, 0.01);
    kneeCap.position.set(0, 0, 0.02);

    const boot = addCelMesh(shin, bootGeo, bootMat, 0.012);
    boot.position.set(0, -0.42, 0.03);

    const bootCuff = addCelMesh(shin, cuffGeo, accentMat, 0.008);
    bootCuff.rotation.x = Math.PI / 2;
    bootCuff.position.set(0, -0.35, 0);

    return { leg, shin };
  };

  const legL = buildLeg(-1);
  const legR = buildLeg(1);
  const leftLeg = legL.leg;
  const rightLeg = legR.leg;
  const leftShin = legL.shin;
  const rightShin = legR.shin;
  hips.add(leftLeg, rightLeg);

  const torso = new THREE.Group();
  torso.position.y = 0.08;
  hips.add(torso);

  const chestGeo = createHumanoidTorsoGeometry(1.0, 0.64);
  addCelMesh(torso, chestGeo, fabricMat, 0.014);

  // Sculpted Outfit Silhouettes
  if (config.outfitStyle === 'trench_coat') {
    const skirtGeo = new THREE.CylinderGeometry(
      0.27,
      0.44,
      0.74,
      20,
      2,
      true,
      Math.PI * 0.14,
      Math.PI * 1.72,
    );
    const coatSkirt = addCelMesh(torso, skirtGeo, fabricMat, 0.01);
    coatSkirt.position.y = -0.22;
    coatSkirt.rotation.y = Math.PI;

    const collarGeo = new THREE.CylinderGeometry(
      0.19,
      0.22,
      0.18,
      18,
      1,
      true,
      Math.PI * 0.2,
      Math.PI * 1.6,
    );
    const collar = addCelMesh(torso, collarGeo, fabricMat, 0.01);
    collar.position.set(0, 0.66, -0.02);
    collar.rotation.y = Math.PI;

    const chainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.18, 0.56, 0.17),
      new THREE.Vector3(-0.08, 0.44, 0.22),
      new THREE.Vector3(0.08, 0.44, 0.22),
      new THREE.Vector3(0.18, 0.56, 0.17),
    ]);
    addCelMesh(torso, new THREE.TubeGeometry(chainCurve, 16, 0.024, 8, false), accentMat, 0.008);
  } else if (config.outfitStyle === 'heart_crop') {
    const chestCutout = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 14, 12),
      skinMat,
    );
    chestCutout.scale.set(1.0, 1.1, 0.35);
    chestCutout.position.set(0, 0.41, 0.16);
    torso.add(chestCutout);

    for (const side of [-1, 1] as const) {
      const lapelCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.11, 0.62, 0.13),
        new THREE.Vector3(side * 0.19, 0.4, 0.19),
        new THREE.Vector3(side * 0.11, 0.14, 0.18),
      ]);
      addCelMesh(torso, new THREE.TubeGeometry(lapelCurve, 12, 0.036, 8, false), accentMat, 0.008);
    }
  } else if (config.outfitStyle === 'velvet_cape') {
    const capeGeo = new THREE.CylinderGeometry(
      0.24,
      0.48,
      0.92,
      18,
      2,
      true,
      Math.PI * 0.68,
      Math.PI * 0.64,
    );
    const cape = addCelMesh(torso, capeGeo, accentMat, 0.012);
    cape.position.set(0, 0.14, -0.06);
    cape.rotation.x = 0.12;

    const brooch = addCelMesh(torso, new THREE.OctahedronGeometry(0.085, 1), accentMat, 0.008);
    brooch.position.set(0, 0.54, 0.21);
  } else {
    const stripe = addCelMesh(
      torso,
      new THREE.TorusGeometry(0.24, 0.038, 10, 24),
      accentMat,
      0.008,
    );
    stripe.rotation.x = Math.PI / 2;
    stripe.scale.set(1.18, 0.78, 1);
    stripe.position.y = 0.2;

    const scarf = addCelMesh(
      torso,
      new THREE.TorusGeometry(0.18, 0.055, 12, 24),
      accentMat,
      0.012,
    );
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.63;
  }

  // Articulated 2-segment humanoid arms (upper arm + elbow/forearm + sculpted fist)
  const upperArmGeo = createMuscleLimbGeometry(0.092, 0.098, 0.074, 0.3, 0.4);
  const forearmGeo = createMuscleLimbGeometry(0.074, 0.08, 0.058, 0.28, 0.28);
  const pauldronGeo = new THREE.SphereGeometry(0.13, 14, 12);
  pauldronGeo.scale(1.15, 0.72, 1.05);
  const fistGeo = new THREE.SphereGeometry(0.074, 12, 10);
  fistGeo.scale(0.95, 1.1, 1.05);

  const buildArm = (side: -1 | 1): { arm: THREE.Group; forearm: THREE.Group } => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.36, 0.54, 0);

    const pauldron = addCelMesh(arm, pauldronGeo, accentMat, 0.01);
    pauldron.position.set(side * 0.02, 0.02, 0);

    addCelMesh(arm, upperArmGeo, fabricMat, 0.011);

    const forearm = new THREE.Group();
    forearm.position.y = -0.3;
    arm.add(forearm);
    addCelMesh(forearm, forearmGeo, fabricMat, 0.01);

    const cuff = addCelMesh(
      forearm,
      new THREE.TorusGeometry(0.064, 0.018, 8, 16),
      accentMat,
      0.007,
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.23;

    const fist = addCelMesh(forearm, fistGeo, skinMat, 0.01);
    fist.position.y = -0.31;

    return { arm, forearm };
  };

  const armL = buildArm(-1);
  const armR = buildArm(1);
  const leftArm = armL.arm;
  const rightArm = armR.arm;
  const leftForearm = armL.forearm;
  const rightForearm = armR.forearm;
  torso.add(leftArm, rightArm);

  // Sculpted neck & anime head
  const head = new THREE.Group();
  head.position.y = 0.67;
  torso.add(head);

  const neck = addCelMesh(
    head,
    new THREE.CylinderGeometry(0.072, 0.09, 0.18, 16),
    skinMat,
    0.01,
  );
  neck.position.y = 0.06;

  const craniumGeo = createAnimeHeadGeometry(0.21);
  const cranium = addCelMesh(head, craniumGeo, skinMat, 0.012);
  cranium.position.y = 0.27;

  addAnimeFaceDetails(head, config.accentColor, hairMat, skinMat, 0.26, 0.194);

  // Sculpted high-poly anime hairstyles
  const hairCapGeo = new THREE.SphereGeometry(0.224, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const hairCap = addCelMesh(head, hairCapGeo, hairMat, 0.012);
  hairCap.position.set(0, 0.305, -0.02);
  hairCap.rotation.x = -0.22;

  if (config.hairStyle === 'pompadour') {
    const pompCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.36, -0.12),
      new THREE.Vector3(0, 0.51, 0.06),
      new THREE.Vector3(0, 0.47, 0.32),
    ]);
    const pompGeo = new THREE.TubeGeometry(pompCurve, 18, 0.14, 14, false);
    const pomp = addCelMesh(head, pompGeo, hairMat, 0.012);
    pomp.scale.set(1.05, 0.88, 1.0);
    for (const side of [-1, 1] as const) {
      const sideburn = addCelMesh(head, new THREE.ConeGeometry(0.055, 0.22, 8), hairMat, 0.008);
      sideburn.position.set(side * 0.165, 0.22, 0.09);
      sideburn.rotation.x = Math.PI;
    }
  } else if (config.hairStyle === 'chain_cap') {
    const crown = addCelMesh(
      head,
      new THREE.CylinderGeometry(0.215, 0.228, 0.19, 20),
      fabricMat,
      0.012,
    );
    crown.position.set(0, 0.45, -0.015);
    const brimGeo = new THREE.CylinderGeometry(0.255, 0.255, 0.032, 18, 1, false, -0.85, 1.7);
    const brim = addCelMesh(head, brimGeo, fabricMat, 0.01);
    brim.position.set(0, 0.375, 0.085);
    brim.rotation.x = 0.08;

    const badge = addCelMesh(head, new THREE.OctahedronGeometry(0.056, 1), accentMat, 0.008);
    badge.position.set(0, 0.455, 0.222);

    for (let i = -2; i <= 2; i++) {
      const strand = addCelMesh(head, new THREE.ConeGeometry(0.065, 0.26, 8), hairMat, 0.008);
      strand.position.set(i * 0.07, 0.24, -0.19);
      strand.rotation.x = Math.PI - 0.35;
    }
  } else if (config.hairStyle === 'heart_braids') {
    for (let i = -1; i <= 1; i++) {
      const roll = addCelMesh(
        head,
        new THREE.TorusGeometry(0.068, 0.038, 12, 20),
        hairMat,
        0.009,
      );
      roll.position.set(i * 0.115, 0.45, 0.15);
    }
    const braidCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.28, -0.2),
      new THREE.Vector3(0, 0.08, -0.26),
      new THREE.Vector3(0.04, -0.12, -0.23),
    ]);
    addCelMesh(head, new THREE.TubeGeometry(braidCurve, 14, 0.052, 10, false), hairMat, 0.01);
  } else if (config.hairStyle === 'rockstar_mane') {
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const cone = addCelMesh(head, new THREE.ConeGeometry(0.085, 0.34, 10), hairMat, 0.009);
      cone.position.set(Math.cos(angle) * 0.14, 0.41, Math.sin(angle) * 0.14);
      cone.rotation.z = -Math.cos(angle) * 0.65;
      cone.rotation.x = Math.sin(angle) * 0.65;
    }
  } else {
    for (const side of [-1, 1] as const) {
      const bun = addCelMesh(head, new THREE.SphereGeometry(0.115, 16, 14), hairMat, 0.011);
      bun.position.set(side * 0.22, 0.46, -0.02);
      const ring = addCelMesh(
        head,
        new THREE.TorusGeometry(0.115, 0.02, 10, 18),
        accentMat,
        0.007,
      );
      ring.position.copy(bun.position);
      const bangCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.08, 0.38, 0.16),
        new THREE.Vector3(side * 0.17, 0.22, 0.16),
        new THREE.Vector3(side * 0.15, 0.08, 0.12),
      ]);
      addCelMesh(head, new THREE.TubeGeometry(bangCurve, 10, 0.032, 8, false), hairMat, 0.008);
    }
  }

  addShadows(root);

  return {
    root,
    hips,
    torso,
    head,
    leftArm,
    rightArm,
    leftForearm,
    rightForearm,
    leftLeg,
    rightLeg,
    leftShin,
    rightShin,
    auraMeshes: [],
    hitFlashMaterials,
  };
}

export function buildCustomStandRig(
  config: StandConfig,
  metalBump?: THREE.Texture,
): ArticulatedRig {
  const root = new THREE.Group();
  const auraMeshes: THREE.Mesh[] = [];
  const hitFlashMaterials: CelFlashMaterial[] = [];

  const bodyMat = makeToonMat(config.primaryColor, config.auraColor, 0.2, metalBump, true);
  const metalMat = makeMat(
    config.metallicColor,
    0.16,
    0.9,
    config.metallicColor,
    0.18,
    metalBump,
  );
  const auraMat = new THREE.MeshStandardMaterial({
    color: config.auraColor,
    roughness: 0.1,
    metalness: 0.1,
    emissive: new THREE.Color(config.auraColor),
    emissiveIntensity: 0.95,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });

  hitFlashMaterials.push(bodyMat, metalMat);

  const hips = new THREE.Group();
  hips.position.y = 1.24;
  root.add(hips);

  // Sculpted pelvis-waist overlap so zero air gap appears between torso & legs
  const pelvisGeo = new THREE.SphereGeometry(0.235, 20, 14);
  pelvisGeo.scale(1.16, 0.65, 0.78);
  addCelMesh(hips, pelvisGeo, bodyMat, 0.012);

  const belt = addCelMesh(
    hips,
    new THREE.TorusGeometry(0.215, 0.036, 10, 24),
    metalMat,
    0.01,
  );
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.14, 0.82, 1);
  belt.position.y = 0.08;

  const thighGeo = createMuscleLimbGeometry(0.118, 0.135, 0.09, 0.44, 0.36);
  const shinGeo = createMuscleLimbGeometry(0.094, 0.105, 0.058, 0.46, 0.26);

  const buildStandLeg = (side: -1 | 1): { leg: THREE.Group; shin: THREE.Group } => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.16, -0.02, 0);
    addCelMesh(leg, thighGeo, bodyMat, 0.012);

    const shin = new THREE.Group();
    shin.position.y = -0.42;
    leg.add(shin);
    addCelMesh(shin, shinGeo, metalMat, 0.011);

    const kneeGuard = addCelMesh(shin, new THREE.OctahedronGeometry(0.088, 1), metalMat, 0.008);
    kneeGuard.position.set(0, 0, 0.035);

    return { leg, shin };
  };
  const legL = buildStandLeg(-1);
  const legR = buildStandLeg(1);
  const leftLeg = legL.leg;
  const rightLeg = legR.leg;
  const leftShin = legL.shin;
  const rightShin = legR.shin;
  hips.add(leftLeg, rightLeg);

  const torso = new THREE.Group();
  torso.position.y = 0.06;
  hips.add(torso);

  const chestScaleX =
    config.chassis === 'brawler' ? 1.2 : config.chassis === 'phantom' ? 0.94 : 1.08;
  const chestGeo = createHumanoidTorsoGeometry(chestScaleX, 0.68);
  addCelMesh(torso, chestGeo, bodyMat, 0.014);

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 1), auraMat);
  core.position.set(0, 0.44, 0.22);
  torso.add(core);
  auraMeshes.push(core);

  const chestPlate = addCelMesh(
    torso,
    new THREE.TorusGeometry(0.24 * chestScaleX, 0.032, 10, 24),
    metalMat,
    0.008,
  );
  chestPlate.rotation.x = Math.PI / 2;
  chestPlate.scale.set(1.1, 0.72, 1);
  chestPlate.position.y = 0.34;

  if (config.chassis === 'sovereign') {
    const gearRing = addCelMesh(
      torso,
      new THREE.TorusGeometry(0.56, 0.034, 12, 32),
      metalMat,
      0.01,
    );
    gearRing.position.set(0, 0.52, -0.26);
  } else if (config.chassis === 'alchemist') {
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.022, 10, 28), auraMat);
    orbit.position.set(0, 0.44, -0.18);
    orbit.rotation.set(Math.PI / 2.6, 0.25, 0.35);
    torso.add(orbit);
    auraMeshes.push(orbit);
  } else if (config.chassis === 'phantom') {
    for (const side of [-1, 1] as const) {
      const scarfCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.16, 0.58, -0.14),
        new THREE.Vector3(side * 0.26, 0.26, -0.32),
        new THREE.Vector3(side * 0.3, -0.08, -0.44),
      ]);
      const scarf = new THREE.Mesh(
        new THREE.TubeGeometry(scarfCurve, 14, 0.045, 8, false),
        auraMat,
      );
      torso.add(scarf);
      auraMeshes.push(scarf);
    }
  }

  const upperArmGeo = createMuscleLimbGeometry(0.108, 0.125, 0.088, 0.34, 0.42);
  const forearmGeo = createMuscleLimbGeometry(0.09, 0.104, 0.076, 0.33, 0.34);

  const buildStandArm = (side: -1 | 1): { arm: THREE.Group; forearm: THREE.Group } => {
    const arm = new THREE.Group();
    arm.position.set(side * (0.4 * chestScaleX), 0.56, 0);

    if (config.shoulders === 'spiked_pauldrons') {
      const padGeo = new THREE.SphereGeometry(0.165, 14, 12);
      padGeo.scale(1.22, 0.78, 1.12);
      addCelMesh(arm, padGeo, metalMat, 0.01);
      const spike = addCelMesh(arm, new THREE.ConeGeometry(0.06, 0.3, 8), metalMat, 0.008);
      spike.position.set(side * 0.11, 0.17, 0);
      spike.rotation.z = -side * 0.45;
    } else if (config.shoulders === 'wing_blades') {
      const wing = addCelMesh(arm, new THREE.ConeGeometry(0.14, 0.46, 8), metalMat, 0.01);
      wing.position.set(side * 0.18, 0.12, -0.05);
      wing.rotation.z = -side * 1.1;
    } else if (config.shoulders === 'orbital_rings') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.028, 10, 24), auraMat);
      ring.rotation.y = Math.PI / 2;
      arm.add(ring);
      auraMeshes.push(ring);
    } else {
      const crest = addCelMesh(arm, new THREE.OctahedronGeometry(0.155, 1), metalMat, 0.01);
      crest.scale.set(1.28, 0.88, 1.08);
    }

    addCelMesh(arm, upperArmGeo, bodyMat, 0.012);

    const forearm = new THREE.Group();
    forearm.position.y = -0.31;
    arm.add(forearm);
    addCelMesh(forearm, forearmGeo, metalMat, 0.012);

    const elbowBall = addCelMesh(forearm, new THREE.SphereGeometry(0.088, 12, 10), bodyMat, 0.009);
    elbowBall.position.y = 0;

    const knuckleAura = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), auraMat);
    knuckleAura.position.y = -0.33;
    auraMeshes.push(knuckleAura);
    forearm.add(knuckleAura);

    return { arm, forearm };
  };

  const armL = buildStandArm(-1);
  const armR = buildStandArm(1);
  const leftArm = armL.arm;
  const rightArm = armR.arm;
  const leftForearm = armL.forearm;
  const rightForearm = armR.forearm;
  torso.add(leftArm, rightArm);

  const head = new THREE.Group();
  head.position.y = 0.67;
  torso.add(head);

  const neck = addCelMesh(head, new THREE.CylinderGeometry(0.08, 0.095, 0.18, 14), bodyMat, 0.01);
  neck.position.y = 0.06;

  const helmGeo = createAnimeHeadGeometry(0.205);
  const helm = addCelMesh(head, helmGeo, bodyMat, 0.013);
  helm.position.y = 0.27;

  // Stand fierce anime eyes, brows & jaw armor plate
  const browMat = new THREE.MeshBasicMaterial({ color: '#090612' });
  for (const side of [-1, 1] as const) {
    const glowingEye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), auraMat);
    glowingEye.scale.set(1.35, 0.65, 0.45);
    glowingEye.position.set(side * 0.072, 0.275, 0.188);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.016, 0.02), browMat);
    brow.position.set(side * 0.072, 0.305, 0.194);
    brow.rotation.z = side * -0.22;
    head.add(glowingEye, brow);
    auraMeshes.push(glowingEye);
  }
  const jawPlate = addCelMesh(head, new THREE.BoxGeometry(0.14, 0.085, 0.07), metalMat, 0.008);
  jawPlate.position.set(0, 0.15, 0.165);

  if (config.crest === 'pharaoh') {
    const crown = addCelMesh(
      head,
      new THREE.CylinderGeometry(0.21, 0.17, 0.22, 18),
      metalMat,
      0.01,
    );
    crown.position.y = 0.49;
    // Flowing Stand hair behind crown (Star Platinum style!)
    for (let i = -2; i <= 2; i++) {
      const spike = addCelMesh(head, new THREE.ConeGeometry(0.068, 0.34, 8), bodyMat, 0.009);
      spike.position.set(i * 0.072, 0.34, -0.21);
      spike.rotation.x = Math.PI - 0.55;
    }
  } else if (config.crest === 'twin_horns') {
    for (const side of [-1, 1] as const) {
      const horn = addCelMesh(head, new THREE.ConeGeometry(0.065, 0.42, 10), metalMat, 0.008);
      horn.position.set(side * 0.16, 0.5, 0.06);
      horn.rotation.z = -side * 0.38;
      horn.rotation.x = 0.2;
    }
  } else if (config.crest === 'halo_visor') {
    const halo = addCelMesh(
      head,
      new THREE.TorusGeometry(0.28, 0.03, 10, 28),
      metalMat,
      0.008,
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.54;
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.1, 16, 1, true, -0.9, 1.8),
      auraMat,
    );
    visor.position.set(0, 0.27, 0.01);
    head.add(visor);
    auraMeshes.push(visor);
  } else {
    for (const side of [-1, 1] as const) {
      const plume = addCelMesh(head, new THREE.ConeGeometry(0.08, 0.42, 10), metalMat, 0.008);
      plume.position.set(side * 0.14, 0.5, -0.05);
      plume.rotation.z = -side * 0.5;
      plume.rotation.x = -0.35;
    }
  }

  addShadows(root);

  return {
    root,
    hips,
    torso,
    head,
    leftArm,
    rightArm,
    leftForearm,
    rightForearm,
    leftLeg,
    rightLeg,
    leftShin,
    rightShin,
    auraMeshes,
    hitFlashMaterials,
  };
}

export function buildNpcCharacterRig(
  appearance: NpcAppearance,
  shadowTex: THREE.Texture,
): THREE.Group {
  const root = new THREE.Group();
  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(0.7, 20),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.018;
  root.add(shadowPlane);

  const skin = makeToonMat('#f1c29b');
  let coatColor = '#1e293b';
  let accentColor = '#facc15';
  let eyeColor = '#38bdf8';
  if (appearance === 'jotaro') {
    coatColor = '#18181b';
    accentColor = '#facc15';
    eyeColor = '#10b981';
  } else if (appearance === 'rohan') {
    coatColor = '#16a34a';
    accentColor = '#fef08a';
    eyeColor = '#22c55e';
  } else if (appearance === 'polnareff') {
    coatColor = '#1e293b';
    accentColor = '#e2e8f0';
    eyeColor = '#3b82f6';
  } else if (appearance === 'toby') {
    coatColor = '#15803d';
    accentColor = '#fb923c';
    eyeColor = '#f59e0b';
  } else if (appearance === 'noa') {
    coatColor = '#581c87';
    accentColor = '#e879f9';
    eyeColor = '#c084fc';
  } else if (appearance === 'arthur') {
    coatColor = '#f8fafc';
    accentColor = '#dc2626';
    eyeColor = '#ef4444';
  } else if (appearance === 'tenant_old_young') {
    coatColor = '#0284c7';
    accentColor = '#fb923c';
    eyeColor = '#0ea5e9';
  } else if (appearance === 'takahashi') {
    coatColor = '#334155';
    accentColor = '#38bdf8';
    eyeColor = '#64748b';
  }

  const coat = makeToonMat(coatColor, undefined, 0, undefined, true);
  const accent = makeMat(accentColor, 0.25, 0.78, accentColor, 0.16);
  const bootMat = makeToonMat('#111827');
  const hairMat = makeToonMat(
    appearance === 'polnareff'
      ? '#e2e8f0'
      : appearance === 'arthur'
        ? '#facc15'
        : appearance === 'toby'
          ? '#9a3412'
          : appearance === 'noa'
            ? '#3b0764'
            : appearance === 'rohan'
              ? '#15803d'
              : '#18181b',
  );

  // Articulated humanoid legs & boots (named pivots for companion walk cycles!)
  const legGeo = createMuscleLimbGeometry(0.105, 0.115, 0.068, 0.78, 0.35);
  const bootGeo = createAnimeBootGeometry();
  for (const side of [-1, 1] as const) {
    const legPivot = new THREE.Group();
    legPivot.name = side === -1 ? 'leftLeg' : 'rightLeg';
    legPivot.position.set(side * 0.15, 0.86, 0);
    addCelMesh(legPivot, legGeo, coat, 0.011);
    const boot = addCelMesh(legPivot, bootGeo, bootMat, 0.01);
    boot.position.set(0, -0.78, 0.02);
    root.add(legPivot);
  }

  // Sculpted humanoid torso & tailored V-neck collar (no floating donut rings!)
  const torsoGeo = createHumanoidTorsoGeometry(0.98, 0.68);
  const torso = addCelMesh(root, torsoGeo, coat, 0.013);
  torso.position.y = 0.82;

  for (const side of [-1, 1] as const) {
    const lapelCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.09, 1.48, -0.02),
      new THREE.Vector3(side * 0.16, 1.4, 0.13),
      new THREE.Vector3(side * 0.03, 1.24, 0.17),
    ]);
    addCelMesh(root, new THREE.TubeGeometry(lapelCurve, 10, 0.026, 8, false), accent, 0.007);
  }

  // Articulated muscular arms & hands (named pivots for companion walk cycles!)
  const armGeo = createMuscleLimbGeometry(0.082, 0.088, 0.056, 0.56, 0.38);
  const handGeo = new THREE.SphereGeometry(0.064, 10, 8);
  for (const side of [-1, 1] as const) {
    const armPivot = new THREE.Group();
    armPivot.name = side === -1 ? 'leftArm' : 'rightArm';
    armPivot.position.set(side * 0.34, 1.38, 0);
    armPivot.rotation.z = side * 0.1;
    addCelMesh(armPivot, armGeo, coat, 0.01);
    const hand = addCelMesh(armPivot, handGeo, skin, 0.008);
    hand.position.set(0, -0.56, 0.02);
    root.add(armPivot);
  }

  // Sculpted anime head & expressive anime face
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.48;
  root.add(headGroup);

  const neck = addCelMesh(
    headGroup,
    new THREE.CylinderGeometry(0.068, 0.085, 0.16, 14),
    skin,
    0.008,
  );
  neck.position.y = 0.05;

  const headMesh = addCelMesh(headGroup, createAnimeHeadGeometry(0.195), skin, 0.012);
  headMesh.position.y = 0.25;

  addAnimeFaceDetails(headGroup, eyeColor, hairMat, skin, 0.245, 0.18);

  const hairCap = addCelMesh(
    headGroup,
    new THREE.SphereGeometry(0.208, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat,
    0.011,
  );
  hairCap.position.set(0, 0.28, -0.02);
  hairCap.rotation.x = -0.22;

  // Iconic JoJo & Main Cast sculpted silhouettes
  if (appearance === 'jotaro') {
    const cap = addCelMesh(
      headGroup,
      new THREE.CylinderGeometry(0.205, 0.215, 0.19, 18),
      coat,
      0.011,
    );
    cap.position.y = 0.43;
    const brim = addCelMesh(
      headGroup,
      new THREE.CylinderGeometry(0.235, 0.235, 0.03, 16, 1, false, -0.85, 1.7),
      coat,
      0.008,
    );
    brim.position.set(0, 0.355, 0.08);
    brim.rotation.x = 0.08;
    const badge = addCelMesh(headGroup, new THREE.OctahedronGeometry(0.052, 1), accent, 0.007);
    badge.position.set(0, 0.435, 0.21);
    const chainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.14, -0.03, 0.16),
      new THREE.Vector3(0, -0.13, 0.2),
      new THREE.Vector3(0.14, -0.03, 0.16),
    ]);
    addCelMesh(headGroup, new THREE.TubeGeometry(chainCurve, 12, 0.022, 8, false), accent, 0.006);
  } else if (appearance === 'polnareff') {
    const towerHair = addCelMesh(
      headGroup,
      new THREE.CylinderGeometry(0.21, 0.155, 0.64, 18),
      accent,
      0.012,
    );
    towerHair.position.y = 0.64;
  } else if (appearance === 'rohan') {
    const headband = addCelMesh(
      headGroup,
      new THREE.TorusGeometry(0.205, 0.028, 10, 22),
      accent,
      0.008,
    );
    headband.rotation.x = Math.PI / 2;
    headband.position.y = 0.36;
    const sketchPad = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.38, 0.04),
      makeToonMat('#f8fafc'),
    );
    sketchPad.position.set(0.42, -0.42, 0.24);
    sketchPad.rotation.x = -0.45;
    headGroup.add(sketchPad);
  } else if (appearance === 'arthur') {
    const tie = addCelMesh(headGroup, new THREE.ConeGeometry(0.055, 0.38, 8), accent, 0.007);
    tie.position.set(0, -0.26, 0.19);
    tie.rotation.x = Math.PI;
    const ledger = addCelMesh(headGroup, new THREE.BoxGeometry(0.32, 0.42, 0.07), accent, 0.008);
    ledger.position.set(0.66, 0.12, 0.14);
    ledger.rotation.y = -0.4;
  } else if (appearance === 'noa') {
    for (const side of [-1, 1] as const) {
      const bangCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.12, 0.34, 0.12),
        new THREE.Vector3(side * 0.18, 0.16, 0.12),
        new THREE.Vector3(side * 0.16, -0.02, 0.08),
      ]);
      addCelMesh(headGroup, new THREE.TubeGeometry(bangCurve, 10, 0.036, 8, false), hairMat, 0.008);
    }
    const crescent = addCelMesh(
      headGroup,
      new THREE.TorusGeometry(0.18, 0.018, 8, 20, Math.PI * 1.3),
      accent,
      0.006,
    );
    crescent.position.set(0.24, 0.44, -0.06);
    crescent.rotation.z = -0.5;
  } else if (appearance === 'toby') {
    const goggles = addCelMesh(
      headGroup,
      new THREE.TorusGeometry(0.195, 0.025, 10, 22),
      accent,
      0.007,
    );
    goggles.rotation.x = Math.PI / 2;
    goggles.position.y = 0.37;
    const lensL = addCelMesh(headGroup, new THREE.CylinderGeometry(0.048, 0.048, 0.03, 12), accent, 0.006);
    lensL.rotation.x = Math.PI / 2;
    lensL.position.set(-0.06, 0.37, 0.19);
    const lensR = lensL.clone();
    lensR.position.x = 0.06;
    headGroup.add(lensR);
  } else if (appearance === 'tenant_old_young') {
    const cap = addCelMesh(
      headGroup,
      new THREE.CylinderGeometry(0.21, 0.21, 0.12, 16),
      accent,
      0.009,
    );
    cap.position.set(0, 0.4, 0.02);
  }

  // Quest Beacon Crystal + Ground Ring for Interactable NPCs
  const ring = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.2, 0),
    makeMat('#facc15', 0.2, 0.5, '#facc15', 0.95),
  );
  ring.position.y = 2.75;
  ring.name = 'beacon';
  root.add(ring);

  const groundRing = new THREE.Mesh(
    new THREE.RingGeometry(0.82, 1.0, 28),
    new THREE.MeshBasicMaterial({
      color: '#facc15',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.y = 0.03;
  groundRing.name = 'npcRing';
  root.add(groundRing);

  addShadows(root);
  return root;
}

export function buildSwappablePropMesh(
  kind:
    | 'feather_statue'
    | 'brazier'
    | 'ice_block'
    | 'bouncy_ball'
    | 'glass_urn'
    | 'steel_safe',
  property: PhysicalProperty,
): THREE.Group {
  const group = new THREE.Group();
  const basePedestal = addCelMesh(
    group,
    new THREE.CylinderGeometry(0.65, 0.78, 0.26, 16),
    makeToonMat('#334155'),
    0.012,
  );
  basePedestal.position.y = 0.13;

  if (kind === 'feather_statue') {
    const mat = makeToonMat('#f8fafc', '#38bdf8', 0.25);
    const feather = addCelMesh(group, new THREE.ConeGeometry(0.36, 1.58, 12), mat, 0.012);
    feather.position.y = 1.1;
    feather.rotation.z = 0.2;
  } else if (kind === 'brazier') {
    const bowl = addCelMesh(
      group,
      new THREE.CylinderGeometry(0.55, 0.32, 0.55, 16),
      makeMat('#1e293b', 0.35, 0.8),
      0.01,
    );
    bowl.position.y = 0.55;
    const flame = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 1),
      makeMat('#f97316', 0.15, 0.1, '#f97316', 0.95),
    );
    flame.position.y = 1.08;
    group.add(flame);
  } else if (kind === 'ice_block') {
    const ice = addCelMesh(
      group,
      new THREE.DodecahedronGeometry(0.68, 1),
      makeToonMat('#67e8f9', '#22d3ee', 0.42),
      0.012,
    );
    ice.position.y = 0.92;
  } else if (kind === 'bouncy_ball') {
    const ball = addCelMesh(
      group,
      new THREE.SphereGeometry(0.64, 20, 16),
      makeToonMat('#ec4899', '#f472b6', 0.28),
      0.014,
    );
    ball.position.y = 0.92;
    const stripe = addCelMesh(
      group,
      new THREE.TorusGeometry(0.65, 0.075, 10, 24),
      makeToonMat('#facc15'),
      0.008,
    );
    stripe.position.y = 0.92;
  } else if (kind === 'glass_urn') {
    const urn = addCelMesh(
      group,
      new THREE.CylinderGeometry(0.38, 0.24, 1.2, 16),
      makeToonMat('#bae6fd', '#38bdf8', 0.35),
      0.012,
    );
    urn.position.y = 0.86;
  } else {
    const safe = addCelMesh(
      group,
      new THREE.CylinderGeometry(0.74, 0.78, 1.55, 16),
      makeMat('#1e1b4b', 0.3, 0.85),
      0.014,
    );
    safe.position.y = 1.04;
  }

  // Aura ring showing current PhysicalProperty color
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.82, 0.05, 8, 24),
    makeMat(getPropertyHexColor(property), 0.2, 0.2, getPropertyHexColor(property), 0.9),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.08;
  ring.name = 'propRing';
  group.add(ring);

  addShadows(group);
  return group;
}

export function getPropertyHexColor(prop: PhysicalProperty): string {
  switch (prop) {
    case 'featherlight':
      return '#38bdf8';
    case 'ultra_heavy':
      return '#64748b';
    case 'blazing':
      return '#f97316';
    case 'frozen':
      return '#22d3ee';
    case 'bouncy':
      return '#ec4899';
    case 'fragile':
      return '#eab308';
    default:
      return '#94a3b8';
  }
}

export function applyPoseToRigs(
  poseId: PoseId,
  hero: ArticulatedRig,
  stand: ArticulatedRig,
  blend: number,
): void {
  const b = THREE.MathUtils.clamp(blend, 0, 1);
  const lerp = THREE.MathUtils.lerp;

  const targets: Record<
    PoseId,
    {
      torsoRot: [number, number, number];
      headRot: [number, number, number];
      lArmRot: [number, number, number];
      rArmRot: [number, number, number];
      lForearmRot: [number, number, number];
      rForearmRot: [number, number, number];
      standTorso: [number, number, number];
      standLArm: [number, number, number];
      standRArm: [number, number, number];
      standLForearmRot: [number, number, number];
      standRForearmRot: [number, number, number];
    }
  > = {
    backbend: {
      torsoRot: [-0.48, 0.28, -0.18],
      headRot: [0.32, -0.35, 0.15],
      lArmRot: [-2.1, 0.3, -0.65],
      rArmRot: [-0.85, -0.4, 0.8],
      lForearmRot: [-0.55, 0, 0.2],
      rForearmRot: [-0.95, 0, -0.35],
      standTorso: [-0.32, -0.3, 0.12],
      standLArm: [-2.4, 0.2, -0.5],
      standRArm: [-1.4, -0.2, 0.9],
      standLForearmRot: [-0.4, 0, 0],
      standRForearmRot: [-0.6, 0, 0],
    },
    point_destiny: {
      torsoRot: [0.14, -0.45, 0.08],
      headRot: [-0.08, 0.48, -0.1],
      lArmRot: [0.35, 0.2, -0.4],
      rArmRot: [-1.52, 0.15, 0.08],
      lForearmRot: [-0.85, 0, -0.35],
      rForearmRot: [-0.1, 0, 0],
      standTorso: [0.1, -0.25, 0],
      standLArm: [-0.4, 0, -0.5],
      standRArm: [-1.55, 0, 0.1],
      standLForearmRot: [-0.7, 0, 0],
      standRForearmRot: [-0.1, 0, 0],
    },
    hand_mask: {
      torsoRot: [-0.15, 0.35, 0.22],
      headRot: [0.12, -0.28, -0.24],
      lArmRot: [-1.85, -0.5, 0.35],
      rArmRot: [0.45, 0.3, 0.85],
      lForearmRot: [-1.25, -0.4, 0],
      rForearmRot: [-0.6, 0, 0],
      standTorso: [-0.1, -0.2, -0.12],
      standLArm: [-1.8, -0.3, -0.4],
      standRArm: [-1.8, 0.3, 0.4],
      standLForearmRot: [-0.5, 0, 0],
      standRForearmRot: [-0.5, 0, 0],
    },
    pillar_flex: {
      torsoRot: [-0.28, 0, 0],
      headRot: [-0.25, 0.15, 0],
      lArmRot: [-2.2, 0.5, -0.85],
      rArmRot: [-2.2, -0.5, 0.85],
      lForearmRot: [-1.05, 0, 0],
      rForearmRot: [-1.05, 0, 0],
      standTorso: [-0.2, 0, 0],
      standLArm: [-2.3, 0.4, -0.75],
      standRArm: [-2.3, -0.4, 0.75],
      standLForearmRot: [-0.95, 0, 0],
      standRForearmRot: [-0.95, 0, 0],
    },
    wryyy_arch: {
      torsoRot: [-0.6, 0, 0.1],
      headRot: [-0.35, 0, -0.14],
      lArmRot: [-0.9, -0.5, -1.2],
      rArmRot: [-0.9, 0.5, 1.2],
      lForearmRot: [-0.65, 0, -0.25],
      rForearmRot: [-0.65, 0, 0.25],
      standTorso: [-0.45, 0, 0],
      standLArm: [-1.1, -0.4, -1.25],
      standRArm: [-1.1, 0.4, 1.25],
      standLForearmRot: [-0.55, 0, 0],
      standRForearmRot: [-0.55, 0, 0],
    },
  };

  const t = targets[poseId];
  hero.torso.rotation.set(
    lerp(hero.torso.rotation.x, t.torsoRot[0], b),
    lerp(hero.torso.rotation.y, t.torsoRot[1], b),
    lerp(hero.torso.rotation.z, t.torsoRot[2], b),
  );
  hero.head.rotation.set(
    lerp(hero.head.rotation.x, t.headRot[0], b),
    lerp(hero.head.rotation.y, t.headRot[1], b),
    lerp(hero.head.rotation.z, t.headRot[2], b),
  );
  hero.leftArm.rotation.set(
    lerp(hero.leftArm.rotation.x, t.lArmRot[0], b),
    lerp(hero.leftArm.rotation.y, t.lArmRot[1], b),
    lerp(hero.leftArm.rotation.z, t.lArmRot[2], b),
  );
  hero.rightArm.rotation.set(
    lerp(hero.rightArm.rotation.x, t.rArmRot[0], b),
    lerp(hero.rightArm.rotation.y, t.rArmRot[1], b),
    lerp(hero.rightArm.rotation.z, t.rArmRot[2], b),
  );
  hero.leftForearm.rotation.set(
    lerp(hero.leftForearm.rotation.x, t.lForearmRot[0], b),
    lerp(hero.leftForearm.rotation.y, t.lForearmRot[1], b),
    lerp(hero.leftForearm.rotation.z, t.lForearmRot[2], b),
  );
  hero.rightForearm.rotation.set(
    lerp(hero.rightForearm.rotation.x, t.rForearmRot[0], b),
    lerp(hero.rightForearm.rotation.y, t.rForearmRot[1], b),
    lerp(hero.rightForearm.rotation.z, t.rForearmRot[2], b),
  );

  stand.torso.rotation.set(
    lerp(stand.torso.rotation.x, t.standTorso[0], b),
    lerp(stand.torso.rotation.y, t.standTorso[1], b),
    lerp(stand.torso.rotation.z, t.standTorso[2], b),
  );
  stand.leftArm.rotation.set(
    lerp(stand.leftArm.rotation.x, t.standLArm[0], b),
    lerp(stand.leftArm.rotation.y, t.standLArm[1], b),
    lerp(stand.leftArm.rotation.z, t.standLArm[2], b),
  );
  stand.rightArm.rotation.set(
    lerp(stand.rightArm.rotation.x, t.standRArm[0], b),
    lerp(stand.rightArm.rotation.y, t.standRArm[1], b),
    lerp(stand.rightArm.rotation.z, t.standRArm[2], b),
  );
  stand.leftForearm.rotation.set(
    lerp(stand.leftForearm.rotation.x, t.standLForearmRot[0], b),
    lerp(stand.leftForearm.rotation.y, t.standLForearmRot[1], b),
    lerp(stand.leftForearm.rotation.z, t.standLForearmRot[2], b),
  );
  stand.rightForearm.rotation.set(
    lerp(stand.rightForearm.rotation.x, t.standRForearmRot[0], b),
    lerp(stand.rightForearm.rotation.y, t.standRForearmRot[1], b),
    lerp(stand.rightForearm.rotation.z, t.standRForearmRot[2], b),
  );
}

export function buildEnemyRig(
  archetype: EnemyArchetype,
  shadowTex: THREE.Texture,
): {
  root: THREE.Group;
  body: THREE.Group;
  standFloat: THREE.Group | null;
  flashMaterials: CelFlashMaterial[];
  scale: number;
} {
  const root = new THREE.Group();
  const flashMaterials: CelFlashMaterial[] = [];

  const isBoss = archetype === 'boss_arthur_valentine';
  const scale = isBoss ? 1.4 : archetype === 'contract_golem' ? 1.3 : 1.05;

  const paletteMap: Record<
    EnemyArchetype,
    { main: string; accent: string; glow: string }
  > = {
    regret_phantom: { main: '#312e81', accent: '#f97316', glow: '#fb923c' },
    casino_cheater: { main: '#831843', accent: '#ec4899', glow: '#f472b6' },
    funeral_doppelganger: { main: '#1e293b', accent: '#38bdf8', glow: '#22d3ee' },
    contract_golem: { main: '#451a03', accent: '#facc15', glow: '#fbbf24' },
    safeguard_sentinel: { main: '#18181b', accent: '#10b981', glow: '#34d399' },
    boss_arthur_valentine: { main: '#f8fafc', accent: '#dc2626', glow: '#facc15' },
  };
  const pal = paletteMap[archetype];

  const mainMat = makeToonMat(pal.main, undefined, 0, undefined, true);
  const accentMat = makeMat(pal.accent, 0.22, 0.86, pal.glow, 0.28);
  const skinMat = makeToonMat('#eab996');
  flashMaterials.push(mainMat, accentMat);

  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(0.68 * scale, 20),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.018;
  root.add(shadowPlane);

  const body = new THREE.Group();
  body.scale.setScalar(scale);
  root.add(body);

  const legGeo = createMuscleLimbGeometry(0.105, 0.116, 0.068, 0.78, 0.35);
  const bootGeo = createAnimeBootGeometry();
  for (const side of [-1, 1] as const) {
    const leg = addCelMesh(body, legGeo, mainMat, 0.011);
    leg.position.set(side * 0.15, 0.86, 0);
    const boot = addCelMesh(body, bootGeo, mainMat, 0.01);
    boot.position.set(side * 0.15, 0.08, 0.02);
  }

  const torso = addCelMesh(body, createHumanoidTorsoGeometry(1.02, 0.64), mainMat, 0.013);
  torso.position.y = 0.82;

  const shoulderTrim = addCelMesh(
    body,
    new THREE.TorusGeometry(0.24, 0.042, 10, 22),
    accentMat,
    0.008,
  );
  shoulderTrim.rotation.x = Math.PI / 2;
  shoulderTrim.scale.set(1.2, 0.78, 1);
  shoulderTrim.position.y = 1.38;

  const armGeo = createMuscleLimbGeometry(0.084, 0.092, 0.058, 0.56, 0.38);
  for (const side of [-1, 1] as const) {
    const arm = addCelMesh(body, armGeo, mainMat, 0.01);
    arm.position.set(side * 0.35, 1.38, 0);
    arm.rotation.z = side * 0.12;
  }

  const head = addCelMesh(body, createAnimeHeadGeometry(0.19), skinMat, 0.012);
  head.position.y = 1.66;

  const visor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.21, 0.09, 16, 1, true, -0.9, 1.8),
    accentMat,
  );
  visor.position.set(0, 1.68, 0.01);
  body.add(visor);

  let standFloat: THREE.Group | null = null;
  if (isBoss || archetype === 'contract_golem') {
    standFloat = new THREE.Group();
    standFloat.position.set(-0.9, 1.85, -0.65);
    const sTorso = addCelMesh(
      standFloat,
      createHumanoidTorsoGeometry(1.06, 0.68),
      accentMat,
      0.012,
    );
    sTorso.position.y = -0.25;
    const sHead = addCelMesh(standFloat, createAnimeHeadGeometry(0.2), accentMat, 0.012);
    sHead.position.y = 0.62;
    const sRing = addCelMesh(
      standFloat,
      new THREE.TorusGeometry(0.62, 0.045, 10, 26),
      accentMat,
      0.008,
    );
    sRing.position.z = -0.22;
    body.add(standFloat);
  }

  addShadows(root);
  return { root, body, standFloat, flashMaterials, scale };
}

export function buildDestructibleMesh(kind: DestructibleKind): {
  group: THREE.Group;
  radius: number;
  maxHp: number;
  explosive: boolean;
  debrisColor: string;
} {
  const group = new THREE.Group();

  if (kind === 'car') {
    const colors = ['#ef4444', '#3b82f6', '#eab308', '#10b981'];
    const bodyColor = colors[Math.floor(Math.random() * colors.length)];
    const paint = makeMat(bodyColor, 0.22, 0.65);
    const glass = makeMat('#0f172a', 0.08, 0.9);
    const tire = makeMat('#18181b', 0.85, 0.05);
    const chrome = makeMat('#e2e8f0', 0.15, 0.95);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 3.6), paint);
    chassis.position.y = 0.55;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.55, 1.85), glass);
    cabin.position.set(0, 1.1, -0.15);
    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.18, 0.22), chrome);
    bumperF.position.set(0, 0.35, 1.84);
    const headlightL = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.16, 0.08),
      makeMat('#fef08a', 0.2, 0.1, '#fef08a', 0.6),
    );
    headlightL.position.set(-0.62, 0.6, 1.82);
    const headlightR = headlightL.clone();
    headlightR.position.x = 0.62;

    group.add(chassis, cabin, bumperF, headlightL, headlightR);

    for (const [wx, wz] of [
      [-0.95, 1.1],
      [0.95, 1.1],
      [-0.95, -1.1],
      [0.95, -1.1],
    ]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14), tire);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.34, wz);
      group.add(wheel);
    }

    addShadows(group);
    return { group, radius: 1.8, maxHp: 75, explosive: true, debrisColor: bodyColor };
  }

  if (kind === 'pillar') {
    const stone = makeMat('#e2e8f0', 0.78, 0.05);
    const trim = makeMat('#facc15', 0.28, 0.82);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.4, 1.5), stone);
    base.position.y = 0.2;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.62, 3.6, 16), stone);
    shaft.position.y = 2.2;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.38, 1.55), trim);
    cap.position.y = 4.18;
    group.add(base, shaft, cap);
    addShadows(group);
    return { group, radius: 0.9, maxHp: 80, explosive: false, debrisColor: '#cbd5e1' };
  }

  if (kind === 'vending') {
    const body = makeMat('#ec4899', 0.3, 0.45);
    const screen = makeMat('#38bdf8', 0.1, 0.2, '#38bdf8', 0.75);
    const trim = makeMat('#f8fafc', 0.4, 0.3);
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.25, 2.2, 0.95), body);
    box.position.y = 1.1;
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.15, 0.08), screen);
    front.position.set(0, 1.35, 0.48);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.32, 0.1), trim);
    slot.position.set(0, 0.45, 0.48);
    group.add(box, front, slot);
    addShadows(group);
    return { group, radius: 0.85, maxHp: 45, explosive: true, debrisColor: '#ec4899' };
  }

  if (kind === 'cafe_table') {
    const wood = makeMat('#78350f', 0.75, 0.05);
    const cloth = makeMat('#f43f5e', 0.82, 0.02);
    const metal = makeMat('#cbd5e1', 0.25, 0.85);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.35, 10), metal);
    pole.position.y = 1.18;
    const tabletop = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.1, 16), wood);
    tabletop.position.y = 0.82;
    const umbrella = new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.65, 12), cloth);
    umbrella.position.y = 2.4;
    group.add(pole, tabletop, umbrella);
    addShadows(group);
    return { group, radius: 0.9, maxHp: 30, explosive: false, debrisColor: '#f43f5e' };
  }

  if (kind === 'obelisk') {
    const rock = makeMat('#312e81', 0.55, 0.2);
    const crystal = makeMat('#a855f7', 0.15, 0.5, '#c084fc', 0.85);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 1.3), rock);
    base.position.y = 0.25;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.56, 2.8, 6), rock);
    spire.position.y = 1.9;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystal);
    gem.position.y = 3.55;
    group.add(base, spire, gem);
    addShadows(group);
    return { group, radius: 0.85, maxHp: 55, explosive: true, debrisColor: '#a855f7' };
  }

  if (kind === 'lamp') {
    const iron = makeMat('#1e293b', 0.35, 0.8);
    const bulb = makeMat('#fef08a', 0.1, 0.1, '#facc15', 0.9);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.45, 10), iron);
    base.position.y = 0.22;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.3, 10), iron);
    post.position.y = 2.05;
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), bulb);
    lantern.position.y = 3.85;
    group.add(base, post, lantern);
    addShadows(group);
    return { group, radius: 0.55, maxHp: 28, explosive: false, debrisColor: '#facc15' };
  }

  if (kind === 'crate') {
    const crateMat = makeMat('#f59e0b', 0.65, 0.15);
    const hazardMat = makeMat('#ef4444', 0.35, 0.2, '#ef4444', 0.25);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 1.05), crateMat);
    body.position.y = 0.525;
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.24, 1.1), hazardMat);
    band.position.y = 0.525;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 12), hazardMat);
    cap.position.y = 1.1;
    group.add(body, band, cap);
    addShadows(group);
    return { group, radius: 0.78, maxHp: 25, explosive: true, debrisColor: '#f59e0b' };
  }

  const wood = makeMat('#92400e', 0.75, 0.05);
  const iron = makeMat('#0f172a', 0.35, 0.8);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.62), wood);
  seat.position.y = 0.5;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.48, 0.1), wood);
  back.position.set(0, 0.85, -0.26);
  back.rotation.x = -0.15;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.6), iron);
  legL.position.set(-0.78, 0.25, 0);
  const legR = legL.clone();
  legR.position.x = 0.78;
  group.add(seat, back, legL, legR);
  addShadows(group);
  return { group, radius: 0.95, maxHp: 32, explosive: false, debrisColor: '#92400e' };
}

export function buildRoadRollerGroup(): THREE.Group {
  const group = new THREE.Group();
  const yellow = makeMat('#facc15', 0.28, 0.65, '#eab308', 0.12);
  const steel = makeMat('#475569', 0.25, 0.9);
  const dark = makeMat('#090612', 0.5, 0.4);

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 3.2, 18), steel);
  drum.rotation.z = Math.PI / 2;
  drum.position.set(0, 1.35, 1.8);

  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.5, 3.4), yellow);
  hull.position.set(0, 1.75, -0.5);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.3, 1.6), dark);
  cab.position.set(0, 3.1, -0.7);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.22, 1.85), yellow);
  roof.position.set(0, 3.82, -0.7);

  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.4, 10), steel);
  exhaust.position.set(1.05, 3.2, 0.6);

  group.add(drum, hull, cab, roof, exhaust);
  addShadows(group);
  return group;
}
