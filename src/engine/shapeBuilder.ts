import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  AxumiModifierConfig,
  AxumiShapeKind,
  StageShapeObject,
} from '../types/studio';

export const AXUMI_SHAPE_CATALOG: Array<{
  kind: AxumiShapeKind;
  label: string;
  short: string;
  defaultColor: string;
  defaultEmissive: string;
  defaultEmissiveIntensity: number;
}> = [
  { kind: 'cube', label: 'Cube', short: 'Cube', defaultColor: '#38bdf8', defaultEmissive: '#0284c7', defaultEmissiveIntensity: 0.08 },
  { kind: 'sphere', label: 'UV Sphere', short: 'Sphere', defaultColor: '#f59e0b', defaultEmissive: '#d97706', defaultEmissiveIntensity: 0.12 },
  { kind: 'cylinder', label: 'Cylinder', short: 'Cylinder', defaultColor: '#10b981', defaultEmissive: '#059669', defaultEmissiveIntensity: 0.08 },
  { kind: 'cone', label: 'Cone', short: 'Cone', defaultColor: '#f43f5e', defaultEmissive: '#e11d48', defaultEmissiveIntensity: 0.1 },
  { kind: 'torus', label: 'Torus Ring', short: 'Torus', defaultColor: '#a855f7', defaultEmissive: '#9333ea', defaultEmissiveIntensity: 0.2 },
  { kind: 'icosahedron', label: 'Crystal Gem', short: 'Crystal', defaultColor: '#22d3ee', defaultEmissive: '#06b6d4', defaultEmissiveIntensity: 0.35 },
  { kind: 'pyramid', label: 'Pyramid', short: 'Pyramid', defaultColor: '#eab308', defaultEmissive: '#ca8a04', defaultEmissiveIntensity: 0.1 },
  { kind: 'capsule', label: 'Capsule', short: 'Capsule', defaultColor: '#ec4899', defaultEmissive: '#db2777', defaultEmissiveIntensity: 0.1 },
  { kind: 'torus-knot', label: 'Torus Knot', short: 'Knot', defaultColor: '#6366f1', defaultEmissive: '#4f46e5', defaultEmissiveIntensity: 0.25 },
  { kind: 'plane', label: 'Stage Card', short: 'Plane', defaultColor: '#64748b', defaultEmissive: '#334155', defaultEmissiveIntensity: 0.05 },
  { kind: 'gear', label: 'Cog Gear', short: 'Gear', defaultColor: '#94a3b8', defaultEmissive: '#f59e0b', defaultEmissiveIntensity: 0.12 },
  { kind: 'orb-light', label: 'Glow Orb + Light', short: 'Orb Light', defaultColor: '#fef08a', defaultEmissive: '#fde047', defaultEmissiveIntensity: 1.8 },
  { kind: 'part-head', label: 'Ready Head Bust', short: 'Head Part', defaultColor: '#fde2c8', defaultEmissive: '#38bdf8', defaultEmissiveIntensity: 0.06 },
  { kind: 'part-torso', label: 'Ready Muscular Torso', short: 'Torso Part', defaultColor: '#334155', defaultEmissive: '#f59e0b', defaultEmissiveIntensity: 0.08 },
  { kind: 'part-arm', label: 'Ready Muscular Arm', short: 'Arm Part', defaultColor: '#fde2c8', defaultEmissive: '#0284c7', defaultEmissiveIntensity: 0.06 },
  { kind: 'part-hand', label: 'Ready Sculpted Hand', short: 'Hand Part', defaultColor: '#fde2c8', defaultEmissive: '#38bdf8', defaultEmissiveIntensity: 0.05 },
  { kind: 'part-leg', label: 'Ready Muscular Leg', short: 'Leg Part', defaultColor: '#1e293b', defaultEmissive: '#38bdf8', defaultEmissiveIntensity: 0.06 },
  { kind: 'part-wing', label: 'Ready Wing Blade', short: 'Wing Part', defaultColor: '#6366f1', defaultEmissive: '#38bdf8', defaultEmissiveIntensity: 0.28 },
];

export function createDefaultModifiers(): AxumiModifierConfig {
  return {
    twist: 0,
    taper: 0,
    bend: 0,
    morphToSphere: 0,
    bevelSegments: 2,
    flatShading: false,
    wireframe: false,
    autoSpinY: 0,
    autoFloat: 0,
  };
}

export function createDefaultStageShape(
  kind: AxumiShapeKind,
  index = 0,
  parentBoneId: string | null = null
): StageShapeObject {
  const meta = AXUMI_SHAPE_CATALOG.find((c) => c.kind === kind) ?? AXUMI_SHAPE_CATALOG[0];
  const angle = index * 0.9;
  const radius = parentBoneId ? 0 : 1.35 + (index % 3) * 0.45;
  const px = parentBoneId ? 0 : Number((Math.cos(angle) * radius).toFixed(2));
  const pz = parentBoneId ? 0.18 : Number((Math.sin(angle) * radius * 0.7).toFixed(2));
  const py = parentBoneId ? 0 : kind === 'plane' ? 0.05 : 0.75 + (index % 2) * 0.35;

  return {
    id: `shape_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: `${meta.short} ${index + 1}`,
    kind,
    color: meta.defaultColor,
    emissiveColor: meta.defaultEmissive,
    emissiveIntensity: meta.defaultEmissiveIntensity,
    roughness: kind === 'icosahedron' || kind === 'gear' ? 0.22 : 0.38,
    metalness: kind === 'gear' || kind === 'torus-knot' ? 0.75 : 0.18,
    opacity: kind === 'icosahedron' ? 0.92 : 1,
    position: [px, py, pz],
    rotation: [kind === 'plane' ? -Math.PI / 2 : 0, 0, 0],
    scale: parentBoneId ? [0.24, 0.24, 0.24] : [0.55, 0.55, 0.55],
    visible: true,
    parentBoneId,
    modifiers: createDefaultModifiers(),
  };
}

function createGearGeometry(segLevel: number): THREE.BufferGeometry {
  const teeth = 10;
  const outerR = 0.54;
  const innerR = 0.4;
  const holeR = 0.16;
  const shape = new THREE.Shape();

  const totalSteps = teeth * 4;
  for (let i = 0; i <= totalSteps; i++) {
    const t = (i / totalSteps) * Math.PI * 2;
    const stepInTooth = i % 4;
    const r = stepInTooth === 1 || stepInTooth === 2 ? outerR : innerR;
    const x = Math.cos(t) * r;
    const y = Math.sin(t) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    steps: Math.max(1, segLevel),
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: Math.max(1, Math.min(3, segLevel)),
  });
  geo.center();
  return geo;
}

function normalizeMergeable(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) {
    const count = out.attributes.position.count;
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return out;
}

function buildReadyBodyPartGeometry(kind: AxumiShapeKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'part-head') {
    const skull = new THREE.SphereGeometry(0.28, 20, 16);
    skull.translate(0, 0.12, 0);
    const jaw = new THREE.BoxGeometry(0.26, 0.16, 0.24, 4, 3, 4);
    jaw.translate(0, -0.06, 0.05);
    const neck = new THREE.CylinderGeometry(0.11, 0.13, 0.2, 14, 3);
    neck.translate(0, -0.22, -0.02);
    parts.push(skull, jaw, neck);
  } else if (kind === 'part-torso') {
    const upperChest = new THREE.CylinderGeometry(0.32, 0.22, 0.42, 18, 6);
    upperChest.translate(0, 0.14, 0);
    const abs = new THREE.CylinderGeometry(0.21, 0.2, 0.3, 16, 5);
    abs.translate(0, -0.2, 0);
    const pecL = new THREE.SphereGeometry(0.14, 14, 10);
    pecL.scale(1.15, 0.85, 0.7);
    pecL.translate(-0.12, 0.18, 0.17);
    const pecR = pecL.clone();
    pecR.translate(0.24, 0, 0);
    parts.push(upperChest, abs, pecL, pecR);
  } else if (kind === 'part-arm') {
    const delt = new THREE.SphereGeometry(0.14, 14, 10);
    delt.translate(0, 0.36, 0);
    const bicep = new THREE.CapsuleGeometry(0.095, 0.28, 8, 12);
    bicep.translate(0, 0.16, 0.015);
    const forearm = new THREE.CapsuleGeometry(0.08, 0.28, 8, 12);
    forearm.rotateX(-0.35);
    forearm.translate(0, -0.14, 0.08);
    const fist = new THREE.BoxGeometry(0.12, 0.13, 0.14, 2, 2, 2);
    fist.translate(0, -0.34, 0.15);
    parts.push(delt, bicep, forearm, fist);
  } else if (kind === 'part-hand') {
    const palm = new THREE.BoxGeometry(0.24, 0.26, 0.09, 4, 4, 2);
    const thumb = new THREE.CapsuleGeometry(0.032, 0.11, 5, 8);
    thumb.rotateZ(0.65);
    thumb.translate(-0.15, -0.02, 0.03);
    parts.push(palm, thumb);
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.CapsuleGeometry(0.026, 0.16 - Math.abs(i - 1.5) * 0.02, 5, 8);
      finger.translate(-0.085 + i * 0.056, 0.22, 0);
      parts.push(finger);
    }
  } else if (kind === 'part-leg') {
    const quad = new THREE.CapsuleGeometry(0.13, 0.34, 8, 14);
    quad.translate(0, 0.24, 0.015);
    const calf = new THREE.CapsuleGeometry(0.095, 0.32, 8, 14);
    calf.translate(0, -0.18, -0.015);
    const boot = new THREE.BoxGeometry(0.18, 0.12, 0.34, 3, 2, 4);
    boot.translate(0, -0.42, 0.08);
    parts.push(quad, calf, boot);
  } else {
    // part-wing
    const spar = new THREE.CylinderGeometry(0.03, 0.045, 0.85, 8, 4);
    spar.rotateZ(-Math.PI / 2);
    spar.translate(0.15, 0.14, 0);
    parts.push(spar);
    for (let i = 0; i < 5; i++) {
      const feather = new THREE.BoxGeometry(0.16, 0.56 - i * 0.07, 0.025, 2, 4, 1);
      feather.rotateZ(-0.22 - i * 0.08);
      feather.translate(-0.2 + i * 0.18, -0.02 + i * 0.02, 0);
      parts.push(feather);
    }
  }
  const merged = BufferGeometryUtils.mergeGeometries(parts.map(normalizeMergeable), false);
  parts.forEach((p) => p.dispose());
  merged.center();
  return merged;
}

function buildBaseShapeGeometry(kind: AxumiShapeKind, segLevel: number): THREE.BufferGeometry {
  const s = Math.max(1, Math.min(4, Math.round(segLevel)));
  const sub = s * 6;
  switch (kind) {
    case 'sphere':
    case 'orb-light':
      return new THREE.SphereGeometry(0.5, 16 + s * 8, 12 + s * 6);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.45, 0.45, 1.0, 16 + s * 8, sub, false);
    case 'cone':
      return new THREE.ConeGeometry(0.5, 1.0, 16 + s * 8, sub, false);
    case 'torus':
      return new THREE.TorusGeometry(0.42, 0.15, 10 + s * 4, 24 + s * 10);
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(0.54, s - 1);
    case 'pyramid':
      return new THREE.ConeGeometry(0.56, 1.0, 4, sub, false);
    case 'capsule':
      return new THREE.CapsuleGeometry(0.32, 0.55, 4 + s * 2, 14 + s * 6);
    case 'torus-knot':
      return new THREE.TorusKnotGeometry(0.36, 0.11, 48 + s * 20, 8 + s * 4, 2, 3);
    case 'plane':
      return new THREE.PlaneGeometry(1.4, 1.4, sub, sub);
    case 'gear':
      return createGearGeometry(s);
    case 'part-head':
    case 'part-torso':
    case 'part-arm':
    case 'part-hand':
    case 'part-leg':
    case 'part-wing':
      return buildReadyBodyPartGeometry(kind);
    case 'cube':
    default:
      return new THREE.BoxGeometry(0.92, 0.92, 0.92, sub, sub, sub);
  }
}

export interface BuiltStageShape {
  group: THREE.Group;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  pointLight?: THREE.PointLight;
  origPositions: Float32Array;
  lastDeformHash: string;
  applyDeformers: (mods: AxumiModifierConfig, morphOverride?: number) => void;
  updateAppearance: (shape: StageShapeObject, glowOverride?: number) => void;
  dispose: () => void;
}

export function applyShapeModifiersToGeometry(
  geometry: THREE.BufferGeometry,
  origPositions: Float32Array,
  mods: AxumiModifierConfig,
  morphOverride?: number
): void {
  const posAttr = geometry.attributes.position;
  if (!posAttr) return;
  const arr = posAttr.array as Float32Array;

  const twist = mods.twist || 0;
  const taper = mods.taper || 0;
  const bend = mods.bend || 0;
  const morph = THREE.MathUtils.clamp(
    morphOverride !== undefined ? morphOverride : mods.morphToSphere || 0,
    0,
    1
  );

  for (let i = 0; i < arr.length; i += 3) {
    let x = origPositions[i];
    let y = origPositions[i + 1];
    let z = origPositions[i + 2];

    // Morph-to-Sphere Axumi Shape Key
    if (morph > 0.001) {
      const len = Math.hypot(x, y, z);
      if (len > 1e-5) {
        const targetR = 0.52;
        const sx = (x / len) * targetR;
        const sy = (y / len) * targetR;
        const sz = (z / len) * targetR;
        x = x + (sx - x) * morph;
        y = y + (sy - y) * morph;
        z = z + (sz - z) * morph;
      }
    }

    // Taper along Y
    if (Math.abs(taper) > 0.001) {
      const hNorm = THREE.MathUtils.clamp(y + 0.5, 0, 1);
      const scaleXZ = Math.max(0.12, 1 + taper * (hNorm - 0.5) * 2);
      x *= scaleXZ;
      z *= scaleXZ;
    }

    // Twist around Y
    if (Math.abs(twist) > 0.001) {
      const ang = twist * y;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const nx = x * cosA - z * sinA;
      const nz = x * sinA + z * cosA;
      x = nx;
      z = nz;
    }

    // Simple Bend along X/Y plane
    if (Math.abs(bend) > 0.001) {
      const bendShift = bend * y * y * 0.85;
      x += bendShift;
      y -= Math.abs(bend) * Math.abs(x) * 0.12;
    }

    arr[i] = x;
    arr[i + 1] = y;
    arr[i + 2] = z;
  }

  posAttr.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

export function buildStageShape(shape: StageShapeObject): BuiltStageShape {
  const group = new THREE.Group();
  group.name = `stage_shape_${shape.id}`;
  group.userData.stageBuildingId = shape.id;
  group.userData.stageShapeId = shape.id;

  const geometry = buildBaseShapeGeometry(shape.kind, shape.modifiers.bevelSegments);
  const origPositions = new Float32Array(
    (geometry.attributes.position.array as Float32Array).slice()
  );

  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(shape.color),
    emissive: new THREE.Color(shape.emissiveColor),
    emissiveIntensity: shape.emissiveIntensity,
    roughness: shape.roughness,
    metalness: shape.metalness,
    transparent: shape.opacity < 0.99,
    opacity: shape.opacity,
    flatShading: shape.modifiers.flatShading,
    wireframe: shape.modifiers.wireframe,
    side: shape.kind === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = shape.kind !== 'orb-light';
  mesh.receiveShadow = true;
  mesh.userData.stageBuildingId = shape.id;
  mesh.userData.stageShapeId = shape.id;
  group.add(mesh);

  let pointLight: THREE.PointLight | undefined;
  if (shape.kind === 'orb-light') {
    pointLight = new THREE.PointLight(
      new THREE.Color(shape.emissiveColor || shape.color),
      Math.max(0.4, shape.emissiveIntensity * 1.6),
      6.5,
      1.6
    );
    group.add(pointLight);
  }

  group.position.set(shape.position[0], shape.position[1], shape.position[2]);
  group.rotation.set(shape.rotation[0], shape.rotation[1], shape.rotation[2], 'XYZ');
  group.scale.set(shape.scale[0], shape.scale[1], shape.scale[2]);
  group.visible = shape.visible;

  let lastDeformHash = '';

  const applyDeformers = (mods: AxumiModifierConfig, morphOverride?: number) => {
    const effMorph = morphOverride !== undefined ? morphOverride : mods.morphToSphere;
    const hash = `${mods.twist.toFixed(3)}|${mods.taper.toFixed(3)}|${mods.bend.toFixed(3)}|${effMorph.toFixed(3)}`;
    if (hash === lastDeformHash) return;
    lastDeformHash = hash;
    applyShapeModifiersToGeometry(geometry, origPositions, mods, effMorph);
  };

  const updateAppearance = (next: StageShapeObject, glowOverride?: number) => {
    material.color.set(next.color);
    material.emissive.set(next.emissiveColor);
    const effGlow = glowOverride !== undefined ? glowOverride : next.emissiveIntensity;
    material.emissiveIntensity = effGlow;
    material.roughness = next.roughness;
    material.metalness = next.metalness;
    const nextTrans = next.opacity < 0.99;
    if (material.transparent !== nextTrans) {
      material.transparent = nextTrans;
      material.needsUpdate = true;
    }
    material.opacity = next.opacity;
    if (material.flatShading !== next.modifiers.flatShading) {
      material.flatShading = next.modifiers.flatShading;
      material.needsUpdate = true;
    }
    material.wireframe = next.modifiers.wireframe;
    if (pointLight) {
      pointLight.color.set(next.emissiveColor || next.color);
      pointLight.intensity = Math.max(0.1, effGlow * 1.6);
    }
  };

  applyDeformers(shape.modifiers);

  return {
    group,
    mesh,
    material,
    pointLight,
    origPositions,
    lastDeformHash,
    applyDeformers,
    updateAppearance,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      pointLight?.dispose();
    },
  };
}
