import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import type {
  ArmorTexturePreset,
  CharacterBlueprint,
  ClothTexturePreset,
  FacialDetailsConfig,
  MaterialFinish,
} from '../types/studio';

export const STANDARD_BONE_IDS = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'upperArmL',
  'forearmL',
  'handL',
  'upperArmR',
  'forearmR',
  'handR',
  'thighL',
  'shinL',
  'footL',
  'thighR',
  'shinR',
  'footR',
] as const;

export const BONE_LABELS: Record<string, string> = {
  hips: 'Hips (Root)',
  spine: 'Spine',
  chest: 'Chest',
  neck: 'Neck',
  head: 'Head',
  upperArmL: 'L Upper Arm',
  forearmL: 'L Forearm',
  handL: 'L Hand',
  upperArmR: 'R Upper Arm',
  forearmR: 'R Forearm',
  handR: 'R Hand',
  thighL: 'L Thigh',
  shinL: 'L Shin',
  footL: 'L Foot',
  thighR: 'R Thigh',
  shinR: 'R Shin',
  footR: 'R Foot',
};

export interface BuiltRigCharacter {
  rootGroup: THREE.Group;
  bonesMap: Map<string, THREE.Object3D>;
  jointHelpers: THREE.Mesh[];
  boneHelpers: THREE.Mesh[];
  partHandles: THREE.Mesh[];
  sculptMeshes: THREE.Mesh[];
  secondarySprings: THREE.Object3D[];
  hasSkeleton?: boolean;
  skeletonProfile?: CharacterBlueprint['rigProfile'];
  sourceObjectTemplate?: THREE.Object3D;
  sourceModelName?: string;
  updateFaceExpression?: (mouthOpen: number, browLift?: number) => void;
  dispose: () => void;
}

export function prepareSculptableMeshes(
  rootGroup: THREE.Object3D,
  sculptDeltas?: Record<string, number[]>
): THREE.Mesh[] {
  const sculptMeshes: THREE.Mesh[] = [];
  let fallbackIdx = 0;

  rootGroup.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (child.userData.isJointHandle) return;
    if (!child.geometry || !child.geometry.attributes.position) return;

    if (!child.name) {
      child.name = `mesh_part_${fallbackIdx}`;
    }
    fallbackIdx += 1;

    const posAttr = child.geometry.attributes.position;
    if (!child.userData.origPositions) {
      child.userData.origPositions = new Float32Array(posAttr.array as Float32Array);
    }

    const deltas = sculptDeltas?.[child.name];
    if (deltas && deltas.length >= 4) {
      const orig = child.userData.origPositions as Float32Array;
      const arr = posAttr.array as Float32Array;
      arr.set(orig);
      for (let i = 0; i + 3 < deltas.length; i += 4) {
        const vIdx = deltas[i];
        const base = vIdx * 3;
        if (base >= 0 && base + 2 < arr.length) {
          arr[base] = orig[base] + deltas[i + 1];
          arr[base + 1] = orig[base + 1] + deltas[i + 2];
          arr[base + 2] = orig[base + 2] + deltas[i + 3];
        }
      }
      posAttr.needsUpdate = true;
      child.geometry.computeVertexNormals();
      child.geometry.computeBoundingSphere();
    }

    sculptMeshes.push(child);
  });

  return sculptMeshes;
}

export function extractSculptDeltas(meshes: THREE.Mesh[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const mesh of meshes) {
    const orig = mesh.userData.origPositions as Float32Array | undefined;
    const posAttr = mesh.geometry?.attributes?.position;
    if (!orig || !posAttr || !mesh.name) continue;
    const arr = posAttr.array as Float32Array;
    const flat: number[] = [];
    const count = Math.min(posAttr.count, Math.floor(orig.length / 3));
    for (let i = 0; i < count; i++) {
      const b = i * 3;
      const dx = arr[b] - orig[b];
      const dy = arr[b + 1] - orig[b + 1];
      const dz = arr[b + 2] - orig[b + 2];
      if (Math.abs(dx) > 0.0005 || Math.abs(dy) > 0.0005 || Math.abs(dz) > 0.0005) {
        flat.push(
          i,
          Number(dx.toFixed(4)),
          Number(dy.toFixed(4)),
          Number(dz.toFixed(4))
        );
      }
    }
    if (flat.length > 0) {
      out[mesh.name] = flat;
    }
  }
  return out;
}

export function resetSculptedMeshes(meshes: THREE.Mesh[]): void {
  for (const mesh of meshes) {
    const orig = mesh.userData.origPositions as Float32Array | undefined;
    const posAttr = mesh.geometry?.attributes?.position;
    if (!orig || !posAttr) continue;
    (posAttr.array as Float32Array).set(orig);
    posAttr.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingSphere();
  }
}

export interface CustomClothRuntimeAssets {
  patternImageDataUrl?: string;
  garmentBuffer?: ArrayBuffer;
  garmentName?: string;
}

function createProceduralClothTexture(
  preset: ClothTexturePreset,
  baseHex: string,
  accentHex: string,
  tiling: number
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  if (preset === 'denim-twill') {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    for (let i = -256; i < 512; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 256, 256);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    for (let i = -256; i < 512; i += 12) {
      ctx.beginPath();
      ctx.moveTo(i + 4, 0);
      ctx.lineTo(i + 260, 256);
      ctx.stroke();
    }
  } else if (preset === 'knit-wool') {
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2.5;
    for (let y = 8; y < 256; y += 16) {
      for (let x = 8; x < 256; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x - 5, y - 4);
        ctx.lineTo(x, y + 4);
        ctx.lineTo(x + 5, y - 4);
        ctx.stroke();
      }
    }
  } else if (preset === 'cyber-hex') {
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 2;
    const r = 18;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 12; col++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 === 1 ? dy / 2 : 0);
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (Math.PI / 3) * k;
          const px = cx + r * 0.85 * Math.cos(ang);
          const py = cy + r * 0.85 * Math.sin(ang);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  } else if (preset === 'plaid-tartan') {
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.28;
    for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 0, 22, 256);
    for (let y = 0; y < 256; y += 64) ctx.fillRect(0, y, 256, 22);
    ctx.fillStyle = '#0f172a';
    ctx.globalAlpha = 0.22;
    for (let x = 36; x < 256; x += 64) ctx.fillRect(x, 0, 8, 256);
    for (let y = 36; y < 256; y += 64) ctx.fillRect(0, y, 256, 8);
    ctx.globalAlpha = 1;
  } else if (preset === 'sakura-kimono') {
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.65;
    for (let i = 0; i < 14; i++) {
      const cx = ((i * 73) % 220) + 18;
      const cy = ((i * 97) % 220) + 18;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9, 6, 3.5, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  } else if (preset === 'silk-satin') {
    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, 'rgba(255,255,255,0.16)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i < 256; i += 4) {
      ctx.fillRect(i, 0, 1, 256);
      ctx.fillRect(0, i, 256, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const rep = Math.max(1, Math.min(8, tiling || 2));
  tex.repeat.set(rep, rep);
  return tex;
}

function createProceduralArmorTexture(
  preset: ArmorTexturePreset,
  baseHex: string,
  accentHex: string,
  tiling: number
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  if (preset === 'brushed-steel') {
    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, 'rgba(255,255,255,0.22)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.06)');
    grad.addColorStop(1, 'rgba(255,255,255,0.18)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, y, 256, 1);
    }
  } else if (preset === 'carbon-kevlar') {
    for (let y = 0; y < 256; y += 12) {
      for (let x = 0; x < 256; x += 12) {
        ctx.fillStyle = (x + y) % 24 === 0 ? 'rgba(0,0,0,0.36)' : 'rgba(255,255,255,0.09)';
        ctx.fillRect(x, y, 10, 10);
      }
    }
  } else if (preset === 'gold-filigree') {
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.65;
    for (let y = 32; y < 256; y += 64) {
      for (let x = 32; x < 256; x += 64) {
        ctx.beginPath();
        ctx.arc(x, y, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - 16, y);
        ctx.lineTo(x, y - 16);
        ctx.lineTo(x + 16, y);
        ctx.lineTo(x, y + 16);
        ctx.closePath();
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  } else if (preset === 'obsidian-plate') {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(256, 128);
    ctx.moveTo(128, 0);
    ctx.lineTo(128, 256);
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else if (preset === 'titanium-hex') {
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.8;
    const r = 16;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 12; col++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 === 1 ? dy / 2 : 0);
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (Math.PI / 3) * k;
          const px = cx + r * 0.88 * Math.cos(ang);
          const py = cy + r * 0.88 * Math.sin(ang);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
  } else {
    // mecha-panel seams & rivets
    ctx.strokeStyle = 'rgba(0,0,0,0.38)';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 112, 112);
    ctx.strokeRect(136, 8, 112, 112);
    ctx.strokeRect(8, 136, 240, 112);
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.7;
    for (const [rx, ry] of [
      [18, 18],
      [110, 18],
      [146, 18],
      [238, 18],
      [18, 238],
      [238, 238],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const rep = Math.max(1, Math.min(6, tiling || 2));
  tex.repeat.set(rep, rep);
  return tex;
}

function createArmorMetallicMaterial(
  blueprint: CharacterBlueprint,
  colorHex: string
): { material: THREE.MeshPhysicalMaterial; textures: THREE.Texture[] } {
  const armor = blueprint.armor ?? {
    preset: 'brushed-steel',
    metalness: 0.88,
    roughness: 0.24,
    tiling: 2,
    armorPlatedTorso: false,
  };
  const textures: THREE.Texture[] = [];
  const tex = createProceduralArmorTexture(
    armor.preset,
    colorHex,
    blueprint.palette.accent,
    armor.tiling
  );
  if (tex) textures.push(tex);

  const mat = new THREE.MeshPhysicalMaterial({
    color: tex ? new THREE.Color(0xffffff) : new THREE.Color(colorHex),
    map: tex ?? null,
    metalness: THREE.MathUtils.clamp(armor.metalness ?? 0.88, 0, 1),
    roughness: THREE.MathUtils.clamp(armor.roughness ?? 0.24, 0.06, 0.9),
    clearcoat: armor.preset === 'gold-filigree' || armor.preset === 'obsidian-plate' ? 0.65 : 0.3,
    clearcoatRoughness: 0.18,
  });

  return { material: mat, textures };
}

function createMaterial(
  colorHex: string,
  finish: MaterialFinish,
  role: 'armor' | 'cloth' | 'skin' | 'hair' | 'metal' | 'emissive' | 'bark' | 'foliage',
  emissiveHex?: string
): THREE.MeshStandardMaterial {
  const color = new THREE.Color(colorHex);
  const emissive = emissiveHex ? new THREE.Color(emissiveHex) : new THREE.Color(0x000000);

  if (role === 'emissive') {
    return new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: finish === 'arcane-glow' ? 1.8 : 1.15,
      roughness: 0.2,
      metalness: 0.1,
    });
  }

  if (role === 'skin') {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: finish === 'cel-shaded' ? 0.65 : 0.55,
      metalness: 0.02,
    });
  }

  if (role === 'bark') {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 0.9,
      metalness: 0.02,
    });
  }

  if (role === 'foliage') {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 0.68,
      metalness: 0.04,
      emissive: finish === 'arcane-glow' ? emissive : new THREE.Color(0x000000),
      emissiveIntensity: finish === 'arcane-glow' ? 0.25 : 0,
    });
  }

  if (role === 'hair') {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: finish === 'cel-shaded' ? 0.42 : 0.35,
      metalness: 0.12,
    });
  }

  if (role === 'metal' || finish === 'pbr-metallic') {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: role === 'cloth' ? 0.62 : 0.22,
      metalness: role === 'cloth' ? 0.18 : 0.85,
      emissive: finish === 'arcane-glow' ? emissive : new THREE.Color(0x000000),
      emissiveIntensity: finish === 'arcane-glow' ? 0.2 : 0,
    });
  }

  return new THREE.MeshStandardMaterial({
    color,
    roughness: role === 'armor' ? 0.32 : 0.72,
    metalness: role === 'armor' ? 0.38 : 0.06,
  });
}

function createClothPhysicalMaterial(
  blueprint: CharacterBlueprint,
  colorHex: string,
  customAssets?: CustomClothRuntimeAssets
): { material: THREE.MeshPhysicalMaterial; textures: THREE.Texture[] } {
  const cloth = blueprint.cloth ?? { preset: 'woven-matte', tiling: 2, sheen: 0.65 };
  const textures: THREE.Texture[] = [];

  const proceduralTex = createProceduralClothTexture(
    cloth.preset,
    colorHex,
    blueprint.palette.accent,
    cloth.tiling
  );
  if (proceduralTex) textures.push(proceduralTex);

  const mat = new THREE.MeshPhysicalMaterial({
    color: proceduralTex ? new THREE.Color(0xffffff) : new THREE.Color(colorHex),
    map: proceduralTex ?? null,
    roughness: cloth.preset === 'silk-satin' ? 0.34 : 0.82,
    metalness: cloth.preset === 'cyber-hex' ? 0.22 : 0.03,
    sheen: THREE.MathUtils.clamp(cloth.sheen ?? 0.65, 0, 1),
    sheenRoughness: cloth.preset === 'silk-satin' ? 0.25 : 0.55,
    sheenColor: new THREE.Color(blueprint.palette.accent),
  });

  if (customAssets?.patternImageDataUrl && typeof Image !== 'undefined') {
    const img = new Image();
    img.src = customAssets.patternImageDataUrl;
    const customTex = new THREE.Texture(img);
    customTex.colorSpace = THREE.SRGBColorSpace;
    customTex.wrapS = THREE.RepeatWrapping;
    customTex.wrapT = THREE.RepeatWrapping;
    const rep = Math.max(1, Math.min(8, cloth.tiling || 1));
    customTex.repeat.set(rep, rep);
    img.onload = () => {
      customTex.needsUpdate = true;
    };
    mat.color.setHex(0xffffff);
    mat.map = customTex;
    mat.needsUpdate = true;
    textures.push(customTex);
  }

  return { material: mat, textures };
}

function createDynamicFaceController(blueprint: CharacterBlueprint): {
  texture: THREE.CanvasTexture | null;
  update: (mouthOpen: number, browLift?: number) => void;
} {
  if (typeof document === 'undefined') {
    return { texture: null, update: () => {} };
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { texture: null, update: () => {} };

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const facial: FacialDetailsConfig = blueprint.facial ?? {
    eyebrowStyle: 'arched',
    eyebrowColor: blueprint.palette.hair || '#1e293b',
    eyebrowTilt: 0,
    lipStyle: 'natural',
    lipColor: '#d97777',
    lipSyncEnabled: true,
    mouthOpen: 0,
  };

  let lastDrawnMouth = -1;
  let lastDrawnBrow = -1;

  const drawFace = (mouthOpen: number, browLift = 0) => {
    const m = THREE.MathUtils.clamp(mouthOpen, 0, 1);
    const bl = THREE.MathUtils.clamp(browLift, -0.5, 1);
    if (Math.abs(m - lastDrawnMouth) < 0.015 && Math.abs(bl - lastDrawnBrow) < 0.02) {
      return;
    }
    lastDrawnMouth = m;
    lastDrawnBrow = bl;

    // Skin base
    ctx.fillStyle = blueprint.palette.skin;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle cheek blush
    ctx.fillStyle = 'rgba(244, 114, 182, 0.16)';
    ctx.beginPath();
    ctx.ellipse(76, 156, 16, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(180, 156, 16, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    const drawEye = (cx: number) => {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(cx, 128, 15, 20, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = blueprint.palette.emissive;
      ctx.beginPath();
      ctx.ellipse(cx, 131, 11, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx - 4, 122, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 5, 136, 2.2, 0, Math.PI * 2);
      ctx.fill();
    };
    drawEye(92);
    drawEye(164);

    // Eyebrows (arched / sharp / thick / soft + eyebrowTilt + live browLift)
    const drawBrow = (side: -1 | 1) => {
      const cx = side === -1 ? 92 : 164;
      const baseY = 98 - bl * 7;
      const tiltPx = THREE.MathUtils.clamp(facial.eyebrowTilt, -1, 1) * 7 * side;
      ctx.strokeStyle = facial.eyebrowColor || '#1e293b';
      ctx.lineCap = 'round';
      ctx.lineWidth = facial.eyebrowStyle === 'thick' ? 6.5 : facial.eyebrowStyle === 'soft' ? 3.2 : 4.2;

      ctx.beginPath();
      if (facial.eyebrowStyle === 'sharp') {
        ctx.moveTo(cx - 18, baseY - tiltPx);
        ctx.lineTo(cx + (side === -1 ? 4 : -4), baseY - 6);
        ctx.lineTo(cx + 18, baseY + tiltPx);
      } else if (facial.eyebrowStyle === 'soft') {
        ctx.moveTo(cx - 16, baseY + 1);
        ctx.quadraticCurveTo(cx, baseY - 4 - bl * 2, cx + 16, baseY + 1);
      } else {
        ctx.moveTo(cx - 17, baseY - tiltPx * 0.6);
        ctx.quadraticCurveTo(cx, baseY - 8, cx + 17, baseY + tiltPx * 0.6);
      }
      ctx.stroke();
    };
    drawBrow(-1);
    drawBrow(1);

    // Subtle nose dot
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.arc(128, 152, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Lips + Real-Time Mouth / Lip-Sync Aperture
    const mx = 128;
    const my = 175;
    const openH = m * 16;
    const openW = 14 + m * 6;

    if (m > 0.06) {
      // Mouth cavity
      ctx.fillStyle = '#450a0a';
      ctx.beginPath();
      ctx.ellipse(mx, my + openH * 0.25, openW, Math.max(2, openH), 0, 0, Math.PI * 2);
      ctx.fill();

      // Upper teeth highlight when talking
      if (m > 0.22) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(mx - openW * 0.55, my - openH * 0.52, openW * 1.1, Math.min(4.5, openH * 0.4));
      }
      // Tongue
      if (m > 0.35) {
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.ellipse(mx, my + openH * 0.65, openW * 0.5, Math.min(5, openH * 0.38), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Upper & Lower Lip curves
    ctx.strokeStyle = facial.lipColor || '#d97777';
    ctx.fillStyle = facial.lipColor || '#d97777';
    ctx.lineCap = 'round';

    if (facial.lipStyle === 'anime-line' && m <= 0.06) {
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(mx - 12, my);
      ctx.quadraticCurveTo(mx, my + 4, mx + 12, my);
      ctx.stroke();
    } else if (facial.lipStyle === 'smile' && m <= 0.06) {
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(mx - 16, my - 3);
      ctx.quadraticCurveTo(mx, my + 8, mx + 16, my - 3);
      ctx.stroke();
    } else {
      const lipWeight = facial.lipStyle === 'bold' ? 4.5 : 3.0;
      ctx.lineWidth = lipWeight;
      // Upper bow lip
      ctx.beginPath();
      ctx.moveTo(mx - openW, my);
      ctx.quadraticCurveTo(mx - openW * 0.4, my - 4 - openH * 0.35, mx, my - 1.5 - openH * 0.35);
      ctx.quadraticCurveTo(mx + openW * 0.4, my - 4 - openH * 0.35, mx + openW, my);
      ctx.stroke();

      // Lower lip
      ctx.beginPath();
      ctx.moveTo(mx - openW, my);
      ctx.quadraticCurveTo(mx, my + 4 + openH * 1.15, mx + openW, my);
      ctx.stroke();
    }

    tex.needsUpdate = true;
  };

  drawFace(facial.mouthOpen ?? 0, 0);
  return { texture: tex, update: drawFace };
}

function createJointHandle(boneId: string): THREE.Mesh {
  const geo = new THREE.SphereGeometry(0.042, 12, 10);
  const mat = new THREE.MeshBasicMaterial({
    color: boneId === 'hips' ? 0xf59e0b : 0x38bdf8,
    depthTest: false,
    transparent: true,
    opacity: 0.88,
  });
  const handle = new THREE.Mesh(geo, mat);
  handle.renderOrder = 999;
  handle.userData.boneId = boneId;
  handle.userData.isJointHandle = true;
  handle.layers.enable(1);
  return handle;
}

function createPartMidHandle(
  partId: string,
  chainRootId: string,
  chainMidId: string | null,
  endLocalOffsetY: number,
  isArm: boolean
): THREE.Mesh {
  const geo = new THREE.OctahedronGeometry(0.044, 0);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    depthTest: false,
    transparent: true,
    opacity: 0.92,
  });
  const handle = new THREE.Mesh(geo, mat);
  handle.renderOrder = 1000;
  handle.userData.partHandleId = partId;
  handle.userData.partId = partId;
  handle.userData.chainRootId = chainRootId;
  handle.userData.chainMidId = chainMidId;
  handle.userData.endLocalOffsetY = endLocalOffsetY;
  handle.userData.isArm = isArm;
  handle.userData.isJointHandle = true;
  handle.layers.enable(1);
  return handle;
}

const SKELETON_BONE_LINKS: ReadonlyArray<[string, string]> = [
  ['hips', 'spine'],
  ['spine', 'chest'],
  ['chest', 'neck'],
  ['neck', 'head'],
  ['chest', 'upperArmL'],
  ['upperArmL', 'forearmL'],
  ['forearmL', 'handL'],
  ['chest', 'upperArmR'],
  ['upperArmR', 'forearmR'],
  ['forearmR', 'handR'],
  ['hips', 'thighL'],
  ['thighL', 'shinL'],
  ['shinL', 'footL'],
  ['hips', 'thighR'],
  ['thighR', 'shinR'],
  ['shinR', 'footR'],
];

function createSkeletonBoneLinks(
  rootGroup: THREE.Object3D,
  bonesMap: Map<string, THREE.Object3D>,
  disposables: Array<{ dispose: () => void }>
): THREE.Mesh[] {
  const boneHelpers: THREE.Mesh[] = [];
  rootGroup.updateWorldMatrix(true, true);

  const upAxis = new THREE.Vector3(0, 1, 0);
  const childWorld = new THREE.Vector3();
  const childLocal = new THREE.Vector3();
  const dir = new THREE.Vector3();

  for (const [parentId, childId] of SKELETON_BONE_LINKS) {
    const parentBone = bonesMap.get(parentId);
    const childBone = bonesMap.get(childId);
    if (!parentBone || !childBone) continue;

    childBone.getWorldPosition(childWorld);
    childLocal.copy(childWorld);
    parentBone.worldToLocal(childLocal);

    const len = childLocal.length();
    if (len < 0.025) continue;

    dir.copy(childLocal).normalize();
    const radiusTop = Math.max(0.009, Math.min(0.016, len * 0.045));
    const radiusBottom = Math.max(0.016, Math.min(0.032, len * 0.09));
    const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, len, 4, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      depthTest: false,
      transparent: true,
      opacity: 0.72,
    });
    const linkMesh = new THREE.Mesh(geo, mat);
    linkMesh.quaternion.setFromUnitVectors(upAxis, dir);
    linkMesh.position.copy(childLocal).multiplyScalar(0.5);
    linkMesh.renderOrder = 998;
    linkMesh.userData.boneId = parentId;
    linkMesh.userData.targetChildBoneId = childId;
    linkMesh.userData.isJointHandle = true;
    linkMesh.userData.isBoneLink = true;
    linkMesh.layers.enable(1);

    parentBone.add(linkMesh);
    boneHelpers.push(linkMesh);
    disposables.push(geo, mat);
  }

  return boneHelpers;
}

export function buildRiggedCharacter(
  blueprint: CharacterBlueprint,
  customAssets?: CustomClothRuntimeAssets,
  sculptDeltas?: Record<string, number[]>
): BuiltRigCharacter {
  const rootGroup = new THREE.Group();
  rootGroup.name = blueprint.name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'Character';

  const bonesMap = new Map<string, THREE.Object3D>();
  const jointHelpers: THREE.Mesh[] = [];
  const partHandles: THREE.Mesh[] = [];
  const secondarySprings: THREE.Object3D[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const { palette, proportions, materialFinish } = blueprint;
  const hScale = THREE.MathUtils.clamp(proportions.heightScale || 1, 0.65, 1.65);
  const headScale = THREE.MathUtils.clamp(proportions.headScale || 1, 0.72, 1.5);
  const torsoW = THREE.MathUtils.clamp(proportions.torsoWidth || 1, 0.7, 1.45);
  const shoulderW = THREE.MathUtils.clamp(proportions.shoulderWidth || 1, 0.75, 1.45);
  const limbL = THREE.MathUtils.clamp(proportions.limbLength || 1, 0.72, 1.38);

  const muscles = blueprint.muscles ?? {
    overallBulk: 1.0,
    chestPecs: 1.0,
    shouldersDelts: 1.0,
    bicepsForearms: 1.0,
    absCore: 1.0,
    quadsCalves: 1.0,
    muscleDefinition: 0.2,
  };
  const mBulk = THREE.MathUtils.clamp(muscles.overallBulk ?? 1, 0.6, 1.8);
  const mChest = THREE.MathUtils.clamp(muscles.chestPecs ?? 1, 0.6, 1.8) * (0.55 + mBulk * 0.45);
  const mDelts = THREE.MathUtils.clamp(muscles.shouldersDelts ?? 1, 0.6, 1.8) * (0.55 + mBulk * 0.45);
  const mArms = THREE.MathUtils.clamp(muscles.bicepsForearms ?? 1, 0.6, 1.8) * (0.55 + mBulk * 0.45);
  const mAbs = THREE.MathUtils.clamp(muscles.absCore ?? 1, 0.6, 1.8) * (0.6 + mBulk * 0.4);
  const mLegs = THREE.MathUtils.clamp(muscles.quadsCalves ?? 1, 0.6, 1.8) * (0.55 + mBulk * 0.45);
  const mDef = THREE.MathUtils.clamp(muscles.muscleDefinition ?? 0.2, 0, 1);

  const bodyParts = blueprint.bodyParts ?? {
    headVariant: 'default',
    torsoVariant: 'default',
    armVariant: 'default',
    legVariant: 'default',
  };

  const armorPrimary = createArmorMetallicMaterial(blueprint, palette.primary);
  const armorAccent = createArmorMetallicMaterial(blueprint, palette.accent);
  const clothPrimary = createClothPhysicalMaterial(blueprint, palette.primary, customAssets);
  const clothSecondary = createClothPhysicalMaterial(blueprint, palette.secondary, customAssets);
  const matSkin = createMaterial(palette.skin, materialFinish, 'skin');
  const matHair = createMaterial(palette.hair, materialFinish, 'hair');
  const matEmissive = createMaterial(palette.emissive, materialFinish, 'emissive');
  const matBark = createMaterial(palette.primary, materialFinish, 'bark');
  const matFoliage = createMaterial(palette.secondary, materialFinish, 'foliage', palette.emissive);
  const faceCtrl = createDynamicFaceController(blueprint);
  const matFace = new THREE.MeshStandardMaterial({
    color: faceCtrl.texture ? new THREE.Color(0xffffff) : new THREE.Color(palette.skin),
    map: faceCtrl.texture ?? null,
    roughness: 0.52,
    metalness: 0.02,
  });

  const useArmoredTorso =
    Boolean(blueprint.armor?.armorPlatedTorso) || materialFinish === 'pbr-metallic';
  const matTorso = useArmoredTorso ? armorPrimary.material : clothPrimary.material;
  const matArmorTrim = armorAccent.material;

  disposables.push(
    armorPrimary.material,
    ...armorPrimary.textures,
    armorAccent.material,
    ...armorAccent.textures,
    clothPrimary.material,
    ...clothPrimary.textures,
    clothSecondary.material,
    ...clothSecondary.textures,
    matSkin,
    matHair,
    matEmissive,
    matBark,
    matFoliage,
    matFace
  );
  if (faceCtrl.texture) disposables.push(faceCtrl.texture);

  const addJoint = (id: string, parent: THREE.Object3D, pos: [number, number, number]): THREE.Group => {
    const joint = new THREE.Group();
    joint.name = `bone_${id}`;
    joint.position.set(pos[0], pos[1], pos[2]);
    joint.userData.basePosition = new THREE.Vector3(pos[0], pos[1], pos[2]);
    joint.userData.boneId = id;
    joint.userData.boneTarget = id;
    parent.add(joint);
    bonesMap.set(id, joint);

    const helper = createJointHandle(id);
    joint.add(helper);
    jointHelpers.push(helper);
    disposables.push(helper.geometry, helper.material as THREE.Material);
    return joint;
  };

  const profile = blueprint.rigProfile;

  // =========================================================================
  // UNIVERSAL PROFILE 1: QUADRUPED BEAST (Dogs, Wolves, Horses, Cats, Dragons)
  // =========================================================================
  if (profile === 'quadruped-beast') {
    const legUpper = 0.3 * limbL;
    const legLower = 0.28 * limbL;
    const bodyHeight = legUpper + legLower + 0.06;

    const hips = addJoint('hips', rootGroup, [0, bodyHeight, -0.26 * torsoW]);
    const pelvisGeo = new THREE.SphereGeometry(0.16 * torsoW, 16, 14);
    const pelvis = new THREE.Mesh(pelvisGeo, clothSecondary.material);
    pelvis.scale.set(1, 0.92, 1.25);
    pelvis.userData.boneTarget = 'hips';
    pelvis.castShadow = true;
    hips.add(pelvis);

    const spine = addJoint('spine', hips, [0, 0.03, 0.22 * torsoW]);
    const midBodyGeo = new THREE.CylinderGeometry(0.15 * torsoW, 0.145 * torsoW, 0.34, 16, 4);
    const midBody = new THREE.Mesh(midBodyGeo, matTorso);
    midBody.rotation.x = Math.PI / 2;
    midBody.position.z = 0.1;
    midBody.userData.boneTarget = 'spine';
    midBody.castShadow = true;
    spine.add(midBody);

    const chest = addJoint('chest', spine, [0, 0.04, 0.28 * torsoW]);
    const chestGeo = new THREE.SphereGeometry(0.18 * shoulderW, 18, 14);
    const chestMesh = new THREE.Mesh(chestGeo, matTorso);
    chestMesh.scale.set(1, 1.02, 1.18);
    chestMesh.userData.boneTarget = 'chest';
    chestMesh.castShadow = true;
    chest.add(chestMesh);

    const neck = addJoint('neck', chest, [0, 0.12, 0.14]);
    const neckGeo = new THREE.CylinderGeometry(0.085, 0.11, 0.18, 12);
    const neckMesh = new THREE.Mesh(neckGeo, clothPrimary.material);
    neckMesh.position.set(0, 0.08, 0.04);
    neckMesh.rotation.x = 0.35;
    neckMesh.userData.boneTarget = 'neck';
    neck.add(neckMesh);

    const head = addJoint('head', neck, [0, 0.16, 0.08]);
    const headGroup = new THREE.Group();
    headGroup.scale.setScalar(headScale);
    head.add(headGroup);

    const skullGeo = new THREE.SphereGeometry(0.14, 22, 18);
    const skull = new THREE.Mesh(skullGeo, matFace);
    skull.position.set(0, 0.06, 0.04);
    skull.rotation.y = -Math.PI / 2;
    skull.userData.boneTarget = 'head';
    skull.castShadow = true;
    headGroup.add(skull);

    const snoutGeo = new THREE.BoxGeometry(0.11, 0.09, 0.16);
    const snout = new THREE.Mesh(snoutGeo, matSkin);
    snout.position.set(0, 0.02, 0.16);
    snout.userData.boneTarget = 'head';
    headGroup.add(snout);

    const earGeo = new THREE.ConeGeometry(0.046, 0.14, 5);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, matHair);
      ear.position.set(side * 0.09, 0.2, 0.01);
      ear.rotation.z = -side * 0.25;
      ear.userData.boneTarget = 'head';
      headGroup.add(ear);
    }

    // Articulated tail
    const tailGeo = new THREE.ConeGeometry(0.045, 0.46, 8);
    const tail = new THREE.Mesh(tailGeo, matHair);
    tail.position.set(0, 0.1, -0.22);
    tail.rotation.x = -1.15;
    hips.add(tail);
    secondarySprings.push(tail);

    // Optional wings (e.g. winged beast / dragon)
    if (blueprint.backAccessory === 'wings') {
      const wingGeo = new THREE.BoxGeometry(0.62, 0.26, 0.03);
      disposables.push(wingGeo);
      for (const side of [-1, 1]) {
        const w = new THREE.Mesh(wingGeo, clothSecondary.material);
        w.position.set(side * 0.36, 0.18, -0.04);
        w.rotation.z = side * 0.42;
        chest.add(w);
        secondarySprings.push(w);
      }
    }

    const buildBeastLeg = (isFront: boolean, side: -1 | 1) => {
      const suffix = side === -1 ? 'L' : 'R';
      const rootName = `${isFront ? 'upperArm' : 'thigh'}${suffix}`;
      const midName = `${isFront ? 'forearm' : 'shin'}${suffix}`;
      const endName = `${isFront ? 'hand' : 'foot'}${suffix}`;
      const parentJoint = isFront ? chest : hips;
      const offset: [number, number, number] = isFront
        ? [side * 0.15 * shoulderW, -0.04, 0.06]
        : [side * 0.14 * torsoW, -0.03, -0.04];

      const top = addJoint(rootName, parentJoint, offset);
      const upperGeo = new THREE.CapsuleGeometry(0.052, legUpper - 0.08, 6, 12);
      const upperMesh = new THREE.Mesh(upperGeo, clothPrimary.material);
      upperMesh.position.y = -legUpper / 2;
      upperMesh.userData.boneTarget = `mid_${rootName}`;
      upperMesh.castShadow = true;
      top.add(upperMesh);

      const midTop = createPartMidHandle(`mid_${rootName}`, rootName, null, -legUpper / 2, isFront);
      midTop.position.set(0, -legUpper / 2, 0);
      top.add(midTop);
      partHandles.push(midTop);

      const mid = addJoint(midName, top, [0, -legUpper, 0]);
      const lowGeo = new THREE.CapsuleGeometry(0.042, legLower - 0.07, 6, 12);
      const lowMesh = new THREE.Mesh(lowGeo, clothSecondary.material);
      lowMesh.position.y = -legLower / 2;
      lowMesh.userData.boneTarget = `mid_${midName}`;
      lowMesh.castShadow = true;
      mid.add(lowMesh);

      const midLow = createPartMidHandle(`mid_${midName}`, rootName, midName, -legLower / 2, isFront);
      midLow.position.set(0, -legLower / 2, 0);
      mid.add(midLow);
      partHandles.push(midLow);

      const paw = addJoint(endName, mid, [0, -legLower, 0]);
      const pawGeo = new THREE.BoxGeometry(0.095, 0.06, 0.14);
      const pawMesh = new THREE.Mesh(pawGeo, matArmorTrim);
      pawMesh.position.set(0, -0.025, 0.03);
      pawMesh.userData.boneTarget = endName;
      paw.add(pawMesh);

      disposables.push(
        upperGeo,
        lowGeo,
        pawGeo,
        midTop.geometry,
        midTop.material as THREE.Material,
        midLow.geometry,
        midLow.material as THREE.Material
      );
    };

    buildBeastLeg(true, -1);
    buildBeastLeg(true, 1);
    buildBeastLeg(false, -1);
    buildBeastLeg(false, 1);

    disposables.push(pelvisGeo, midBodyGeo, chestGeo, neckGeo, skullGeo, snoutGeo, earGeo, tailGeo);
  }
  // =========================================================================
  // UNIVERSAL PROFILE 2: WINGED CREATURE (Phoenix, Eagle, Dragon, Owl, Griffin)
  // =========================================================================
  else if (profile === 'winged-creature') {
    const legUpper = 0.24 * limbL;
    const legLower = 0.24 * limbL;
    const hips = addJoint('hips', rootGroup, [0, legUpper + legLower + 0.16, 0]);

    const tailFanGeo = new THREE.BoxGeometry(0.32, 0.03, 0.42);
    const tailFan = new THREE.Mesh(tailFanGeo, clothSecondary.material);
    tailFan.position.set(0, -0.02, -0.28);
    tailFan.rotation.x = 0.25;
    hips.add(tailFan);
    secondarySprings.push(tailFan);

    const spine = addJoint('spine', hips, [0, 0.08, 0.05]);
    const chest = addJoint('chest', spine, [0, 0.16, 0.06]);
    const bodyGeo = new THREE.SphereGeometry(0.2 * torsoW, 18, 16);
    const bodyMesh = new THREE.Mesh(bodyGeo, matTorso);
    bodyMesh.scale.set(0.9, 1.3, 1.1);
    bodyMesh.userData.boneTarget = 'chest';
    bodyMesh.castShadow = true;
    chest.add(bodyMesh);

    const neck = addJoint('neck', chest, [0, 0.22, 0.06]);
    const head = addJoint('head', neck, [0, 0.12, 0.04]);
    const headGroup = new THREE.Group();
    headGroup.scale.setScalar(headScale);
    head.add(headGroup);

    const skullGeo = new THREE.SphereGeometry(0.135, 22, 18);
    const skull = new THREE.Mesh(skullGeo, matFace);
    skull.position.y = 0.08;
    skull.rotation.y = -Math.PI / 2;
    skull.userData.boneTarget = 'head';
    headGroup.add(skull);

    const beakGeo = new THREE.ConeGeometry(0.05, 0.16, 5);
    const beak = new THREE.Mesh(beakGeo, matArmorTrim);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.07, 0.17);
    beak.userData.boneTarget = 'head';
    headGroup.add(beak);

    const crestGeo = new THREE.ConeGeometry(0.055, 0.22, 5);
    const crest = new THREE.Mesh(crestGeo, matEmissive);
    crest.position.set(0, 0.22, -0.04);
    crest.rotation.x = -0.55;
    headGroup.add(crest);

    // Sweeping articulated wings mapped onto upperArm -> forearm -> hand!
    const buildWing = (side: -1 | 1) => {
      const suffix = side === -1 ? 'L' : 'R';
      const innerLen = 0.42 * limbL;
      const outerLen = 0.44 * limbL;
      const uArm = addJoint(`upperArm${suffix}`, chest, [side * 0.18 * shoulderW, 0.16, 0]);
      const innerWingGeo = new THREE.BoxGeometry(innerLen, 0.035, 0.28);
      const innerWing = new THREE.Mesh(innerWingGeo, clothPrimary.material);
      innerWing.position.set(side * (innerLen / 2), 0, -0.06);
      innerWing.userData.boneTarget = `mid_upperArm${suffix}`;
      innerWing.castShadow = true;
      uArm.add(innerWing);

      const midU = createPartMidHandle(`mid_upperArm${suffix}`, `upperArm${suffix}`, null, 0, true);
      midU.position.set(side * (innerLen / 2), 0, 0);
      uArm.add(midU);
      partHandles.push(midU);

      const fArm = addJoint(`forearm${suffix}`, uArm, [side * innerLen, 0, 0]);
      const outerWingGeo = new THREE.BoxGeometry(outerLen, 0.025, 0.24);
      const outerWing = new THREE.Mesh(outerWingGeo, clothSecondary.material);
      outerWing.position.set(side * (outerLen / 2), 0, -0.08);
      outerWing.userData.boneTarget = `mid_forearm${suffix}`;
      outerWing.castShadow = true;
      fArm.add(outerWing);

      const midF = createPartMidHandle(`mid_forearm${suffix}`, `upperArm${suffix}`, `forearm${suffix}`, 0, true);
      midF.position.set(side * (outerLen / 2), 0, 0);
      fArm.add(midF);
      partHandles.push(midF);

      const wingTip = addJoint(`hand${suffix}`, fArm, [side * outerLen, 0, 0]);
      const tipGeo = new THREE.ConeGeometry(0.06, 0.24, 4);
      const tip = new THREE.Mesh(tipGeo, matEmissive);
      tip.rotation.z = -side * (Math.PI / 2);
      tip.position.set(side * 0.11, 0, -0.05);
      wingTip.add(tip);

      disposables.push(
        innerWingGeo,
        outerWingGeo,
        tipGeo,
        midU.geometry,
        midU.material as THREE.Material,
        midF.geometry,
        midF.material as THREE.Material
      );
    };
    buildWing(-1);
    buildWing(1);

    for (const side of [-1, 1] as const) {
      const suffix = side === -1 ? 'L' : 'R';
      const thigh = addJoint(`thigh${suffix}`, hips, [side * 0.11, -0.05, 0]);
      const tGeo = new THREE.CapsuleGeometry(0.04, legUpper - 0.06, 6, 10);
      const tMesh = new THREE.Mesh(tGeo, matArmorTrim);
      tMesh.position.y = -legUpper / 2;
      thigh.add(tMesh);

      const shin = addJoint(`shin${suffix}`, thigh, [0, -legUpper, 0]);
      const sGeo = new THREE.CapsuleGeometry(0.032, legLower - 0.06, 6, 10);
      const sMesh = new THREE.Mesh(sGeo, matArmorTrim);
      sMesh.position.y = -legLower / 2;
      shin.add(sMesh);

      const foot = addJoint(`foot${suffix}`, shin, [0, -legLower, 0]);
      const clawGeo = new THREE.BoxGeometry(0.11, 0.045, 0.16);
      const claw = new THREE.Mesh(clawGeo, matArmorTrim);
      claw.position.set(0, -0.02, 0.04);
      foot.add(claw);
      disposables.push(tGeo, sGeo, clawGeo);
    }

    disposables.push(tailFanGeo, bodyGeo, skullGeo, beakGeo, crestGeo);
  }
  // =========================================================================
  // UNIVERSAL PROFILE 3: LIVING TREE / PLANT (Oak, Sakura, Willow, Spirit Tree)
  // =========================================================================
  else if (profile === 'living-tree') {
    const trunkBaseH = 0.55 * limbL;
    const hips = addJoint('hips', rootGroup, [0, 0.25, 0]);
    const rootFlareGeo = new THREE.ConeGeometry(0.32 * torsoW, 0.42, 7);
    const rootFlare = new THREE.Mesh(rootFlareGeo, matBark);
    rootFlare.position.y = -0.05;
    rootFlare.userData.boneTarget = 'hips';
    rootFlare.castShadow = true;
    hips.add(rootFlare);

    const spine = addJoint('spine', hips, [0, 0.24, 0]);
    const lowerTrunkGeo = new THREE.CylinderGeometry(0.16 * torsoW, 0.22 * torsoW, trunkBaseH, 12, 4);
    const lowerTrunk = new THREE.Mesh(lowerTrunkGeo, matBark);
    lowerTrunk.position.y = trunkBaseH / 2;
    lowerTrunk.userData.boneTarget = 'spine';
    lowerTrunk.castShadow = true;
    spine.add(lowerTrunk);

    const chest = addJoint('chest', spine, [0, trunkBaseH, 0]);
    const upperTrunkGeo = new THREE.CylinderGeometry(0.12 * shoulderW, 0.16 * torsoW, 0.42, 12, 4);
    const upperTrunk = new THREE.Mesh(upperTrunkGeo, matBark);
    upperTrunk.position.y = 0.2;
    upperTrunk.userData.boneTarget = 'chest';
    upperTrunk.castShadow = true;
    chest.add(upperTrunk);

    const neck = addJoint('neck', chest, [0, 0.38, 0]);
    const head = addJoint('head', neck, [0, 0.12, 0]);
    const headGroup = new THREE.Group();
    headGroup.scale.setScalar(headScale);
    head.add(headGroup);

    // Spirit face medallion + main lush crown canopy
    const spiritCoreGeo = new THREE.SphereGeometry(0.14, 18, 14);
    const spiritCore = new THREE.Mesh(spiritCoreGeo, matFace);
    spiritCore.position.set(0, -0.08, 0.13);
    spiritCore.rotation.y = -Math.PI / 2;
    spiritCore.userData.boneTarget = 'head';
    headGroup.add(spiritCore);

    const crownGeo = new THREE.DodecahedronGeometry(0.46 * shoulderW, 1);
    const crown = new THREE.Mesh(crownGeo, matFoliage);
    crown.position.y = 0.28;
    crown.scale.set(1.25, 0.92, 1.2);
    crown.userData.boneTarget = 'head';
    crown.castShadow = true;
    headGroup.add(crown);
    secondarySprings.push(crown);

    // Major branches mapped to arms & lower boughs/roots mapped to legs
    const buildBranch = (side: -1 | 1) => {
      const suffix = side === -1 ? 'L' : 'R';
      const bLen = 0.42 * limbL;
      const uArm = addJoint(`upperArm${suffix}`, chest, [side * 0.12, 0.34, 0]);
      const brGeo = new THREE.CylinderGeometry(0.055, 0.085, bLen, 8);
      const br = new THREE.Mesh(brGeo, matBark);
      br.rotation.z = -side * 0.85;
      br.position.set(side * (bLen * 0.38), bLen * 0.32, 0);
      br.userData.boneTarget = `mid_upperArm${suffix}`;
      br.castShadow = true;
      uArm.add(br);

      const midU = createPartMidHandle(`mid_upperArm${suffix}`, `upperArm${suffix}`, null, 0, true);
      midU.position.set(side * (bLen * 0.4), bLen * 0.32, 0);
      uArm.add(midU);
      partHandles.push(midU);

      const fArm = addJoint(`forearm${suffix}`, uArm, [side * (bLen * 0.78), bLen * 0.58, 0]);
      const leafClusterGeo = new THREE.DodecahedronGeometry(0.28 * shoulderW, 1);
      const leafCluster = new THREE.Mesh(leafClusterGeo, matFoliage);
      leafCluster.position.set(side * 0.14, 0.12, 0);
      leafCluster.userData.boneTarget = `mid_forearm${suffix}`;
      leafCluster.castShadow = true;
      fArm.add(leafCluster);
      secondarySprings.push(leafCluster);

      const midF = createPartMidHandle(`mid_forearm${suffix}`, `upperArm${suffix}`, `forearm${suffix}`, 0.15, true);
      midF.position.set(side * 0.14, 0.12, 0);
      fArm.add(midF);
      partHandles.push(midF);

      const hand = addJoint(`hand${suffix}`, fArm, [side * 0.26, 0.18, 0]);
      const blossomGeo = new THREE.OctahedronGeometry(0.075, 0);
      const blossom = new THREE.Mesh(blossomGeo, matEmissive);
      hand.add(blossom);

      // Ground root tendrils mapped to thigh/shin/foot
      const thigh = addJoint(`thigh${suffix}`, hips, [side * 0.18, -0.05, 0]);
      const rootGeo = new THREE.CapsuleGeometry(0.055, 0.26, 5, 8);
      const rootMesh = new THREE.Mesh(rootGeo, matBark);
      rootMesh.rotation.z = side * 0.65;
      rootMesh.position.set(side * 0.12, -0.1, 0.05);
      thigh.add(rootMesh);
      const shin = addJoint(`shin${suffix}`, thigh, [side * 0.22, -0.16, 0.08]);
      const foot = addJoint(`foot${suffix}`, shin, [side * 0.12, -0.06, 0.05]);
      const rootTipGeo = new THREE.SphereGeometry(0.05, 8, 6);
      const rootTip = new THREE.Mesh(rootTipGeo, matFoliage);
      foot.add(rootTip);

      disposables.push(
        brGeo,
        leafClusterGeo,
        blossomGeo,
        rootGeo,
        rootTipGeo,
        midU.geometry,
        midU.material as THREE.Material,
        midF.geometry,
        midF.material as THREE.Material
      );
    };
    buildBranch(-1);
    buildBranch(1);
    disposables.push(rootFlareGeo, lowerTrunkGeo, upperTrunkGeo, spiritCoreGeo, crownGeo);
  }
  // =========================================================================
  // UNIVERSAL PROFILE 4: FANTASY ENTITY / EARTH OBJECT / GOLEM / ELEMENTAL
  // =========================================================================
  else if (profile === 'fantasy-entity') {
    const hips = addJoint('hips', rootGroup, [0, 0.92, 0]);
    const coreRingGeo = new THREE.TorusGeometry(0.24 * torsoW, 0.025, 8, 24);
    const coreRing = new THREE.Mesh(coreRingGeo, matArmorTrim);
    coreRing.rotation.x = Math.PI / 2;
    hips.add(coreRing);

    const spine = addJoint('spine', hips, [0, 0.15, 0]);
    const chest = addJoint('chest', spine, [0, 0.2, 0]);
    const crystalCoreGeo = new THREE.OctahedronGeometry(0.22 * torsoW, 1);
    const crystalCore = new THREE.Mesh(crystalCoreGeo, matTorso);
    crystalCore.scale.set(1, 1.35, 0.9);
    crystalCore.userData.boneTarget = 'chest';
    crystalCore.castShadow = true;
    chest.add(crystalCore);

    const auraGeo = new THREE.TorusGeometry(0.32 * shoulderW, 0.018, 8, 28);
    const aura = new THREE.Mesh(auraGeo, matEmissive);
    aura.position.set(0, 0.05, -0.08);
    chest.add(aura);
    secondarySprings.push(aura);

    const neck = addJoint('neck', chest, [0, 0.28, 0]);
    const head = addJoint('head', neck, [0, 0.14, 0]);
    const headGroup = new THREE.Group();
    headGroup.scale.setScalar(headScale);
    head.add(headGroup);

    const helmGeo = new THREE.SphereGeometry(0.15, 22, 18);
    const helm = new THREE.Mesh(helmGeo, matFace);
    helm.position.y = 0.08;
    helm.rotation.y = -Math.PI / 2;
    helm.userData.boneTarget = 'head';
    headGroup.add(helm);

    const crownHornGeo = new THREE.ConeGeometry(0.05, 0.22, 5);
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(crownHornGeo, matEmissive);
      horn.position.set(side * 0.11, 0.24, 0);
      horn.rotation.z = -side * 0.4;
      headGroup.add(horn);
    }

    for (const side of [-1, 1] as const) {
      const suffix = side === -1 ? 'L' : 'R';
      const uArm = addJoint(`upperArm${suffix}`, chest, [side * 0.28 * shoulderW, 0.18, 0]);
      const pGeo = new THREE.OctahedronGeometry(0.08, 0);
      const pMesh = new THREE.Mesh(pGeo, matArmorTrim);
      pMesh.userData.boneTarget = `mid_upperArm${suffix}`;
      uArm.add(pMesh);

      const midUA = createPartMidHandle(`mid_upperArm${suffix}`, `upperArm${suffix}`, null, -0.13 * limbL, true);
      midUA.position.set(0, -0.13 * limbL, 0);
      uArm.add(midUA);
      partHandles.push(midUA);

      const fArm = addJoint(`forearm${suffix}`, uArm, [0, -0.26 * limbL, 0]);
      const fGeo = new THREE.CylinderGeometry(0.055, 0.04, 0.22 * limbL, 8);
      const fMesh = new THREE.Mesh(fGeo, clothSecondary.material);
      fMesh.position.y = -0.11 * limbL;
      fMesh.userData.boneTarget = `mid_forearm${suffix}`;
      fArm.add(fMesh);

      const midFA = createPartMidHandle(`mid_forearm${suffix}`, `upperArm${suffix}`, `forearm${suffix}`, -0.11 * limbL, true);
      midFA.position.set(0, -0.11 * limbL, 0);
      fArm.add(midFA);
      partHandles.push(midFA);

      const hand = addJoint(`hand${suffix}`, fArm, [0, -0.24 * limbL, 0]);
      const orbGeo = new THREE.OctahedronGeometry(0.06, 0);
      const orb = new THREE.Mesh(orbGeo, matEmissive);
      hand.add(orb);

      const thigh = addJoint(`thigh${suffix}`, hips, [side * 0.13 * torsoW, -0.1, 0]);
      const shin = addJoint(`shin${suffix}`, thigh, [0, -0.34 * limbL, 0]);
      const sMesh = new THREE.Mesh(fGeo, matArmorTrim);
      sMesh.position.y = -0.16 * limbL;
      sMesh.userData.boneTarget = `mid_shin${suffix}`;
      shin.add(sMesh);

      const midSL = createPartMidHandle(`mid_shin${suffix}`, `thigh${suffix}`, `shin${suffix}`, -0.17 * limbL, false);
      midSL.position.set(0, -0.17 * limbL, 0);
      shin.add(midSL);
      partHandles.push(midSL);

      const foot = addJoint(`foot${suffix}`, shin, [0, -0.34 * limbL, 0]);
      const footMesh = new THREE.Mesh(pGeo, matEmissive);
      foot.add(footMesh);

      disposables.push(
        pGeo,
        fGeo,
        orbGeo,
        midUA.geometry,
        midUA.material as THREE.Material,
        midFA.geometry,
        midFA.material as THREE.Material,
        midSL.geometry,
        midSL.material as THREE.Material
      );
    }
    disposables.push(coreRingGeo, crystalCoreGeo, auraGeo, helmGeo, crownHornGeo);
  }
  // =========================================================================
  // STANDARD HUMANOID PROFILES (biped-hero, chibi-stylized, mecha-heavy, agile)
  // =========================================================================
  else {
    const legUpperLen = 0.39 * limbL;
    const legLowerLen = 0.39 * limbL;
    const hipsHeight = legUpperLen + legLowerLen + 0.09;

    const hips = addJoint('hips', rootGroup, [0, hipsHeight, 0]);
    const pelvisGeo = new THREE.CylinderGeometry(0.13 * torsoW, 0.11 * torsoW, 0.14, 16, 4);
    const pelvisMesh = new THREE.Mesh(pelvisGeo, clothSecondary.material);
    pelvisMesh.name = 'mesh_pelvis';
    pelvisMesh.userData.boneTarget = 'hips';
    pelvisMesh.castShadow = true;
    pelvisMesh.receiveShadow = true;
    hips.add(pelvisMesh);

    const beltGeo = new THREE.TorusGeometry(0.135 * torsoW, 0.022, 8, 16);
    const beltMesh = new THREE.Mesh(beltGeo, matArmorTrim);
    beltMesh.name = 'mesh_belt';
    beltMesh.userData.boneTarget = 'hips';
    beltMesh.rotation.x = Math.PI / 2;
    beltMesh.position.y = 0.04;
    hips.add(beltMesh);
    disposables.push(pelvisGeo, beltGeo);

    const spine = addJoint('spine', hips, [0, 0.1, 0]);
    const waistGeo = new THREE.CylinderGeometry(
      0.125 * torsoW * mAbs,
      0.115 * torsoW * mAbs,
      0.17,
      16,
      4
    );
    const waistMesh = new THREE.Mesh(waistGeo, clothSecondary.material);
    waistMesh.name = 'mesh_waist';
    waistMesh.userData.boneTarget = 'spine';
    waistMesh.position.y = 0.08;
    waistMesh.castShadow = true;
    spine.add(waistMesh);

    // Sculpted 6-Pack Abs Relief when muscleDefinition > 0.12
    if (mDef > 0.12) {
      const abGeo = new THREE.SphereGeometry(0.028 * (0.7 + mAbs * 0.35), 10, 8);
      disposables.push(abGeo);
      for (let row = 0; row < 3; row++) {
        for (const side of [-1, 1]) {
          const ab = new THREE.Mesh(abGeo, matTorso);
          ab.scale.set(1.15, 0.78, 0.55 + mDef * 0.45);
          ab.position.set(side * 0.036 * torsoW * mAbs, 0.03 + row * 0.044, 0.112 * torsoW * mAbs);
          ab.userData.boneTarget = 'spine';
          spine.add(ab);
        }
      }
    }

    const chest = addJoint('chest', spine, [0, 0.17, 0]);
    const chestTopW =
      0.165 * shoulderW * (bodyParts.torsoVariant === 'athletic-v' ? 1.12 : 1) * (0.45 + mChest * 0.55);
    const chestBotW =
      0.13 * torsoW * (bodyParts.torsoVariant === 'athletic-v' ? 0.92 : 1) * (0.5 + mAbs * 0.5);
    const chestGeo = new THREE.CylinderGeometry(chestTopW, chestBotW, 0.24, 20, 6);
    const chestMesh = new THREE.Mesh(chestGeo, matTorso);
    chestMesh.name = 'mesh_chest';
    chestMesh.userData.boneTarget = 'chest';
    chestMesh.position.y = 0.12;
    chestMesh.scale.set(1, 1, 0.72 + mChest * 0.28);
    chestMesh.castShadow = true;
    chestMesh.receiveShadow = true;
    chest.add(chestMesh);

    // Sculpted Pectoral Plates (triggered by chestPecs bulk or muscleDefinition)
    if (mDef > 0.08 || mChest > 1.06 || bodyParts.torsoVariant !== 'default') {
      const pecGeo = new THREE.SphereGeometry(0.068 * torsoW * mChest, 14, 10);
      disposables.push(pecGeo);
      for (const side of [-1, 1]) {
        const pec = new THREE.Mesh(
          pecGeo,
          bodyParts.torsoVariant === 'power-armor' ? matArmorTrim : matTorso
        );
        pec.scale.set(1.18, 0.78, 0.55 + mDef * 0.5);
        pec.position.set(
          side * 0.068 * shoulderW,
          0.16,
          0.108 * torsoW * (0.7 + mChest * 0.35)
        );
        pec.userData.boneTarget = 'chest';
        pec.castShadow = true;
        chest.add(pec);
      }
    }

    // Ready-Made Torso Variant Overlays
    if (bodyParts.torsoVariant === 'power-armor') {
      const collarGeo = new THREE.TorusGeometry(0.155 * shoulderW, 0.032, 8, 16);
      const collar = new THREE.Mesh(collarGeo, matArmorTrim);
      collar.rotation.x = Math.PI / 2 - 0.18;
      collar.position.set(0, 0.23, 0);
      chest.add(collar);
      disposables.push(collarGeo);
    } else if (bodyParts.torsoVariant === 'cyber-rig') {
      const ribGeo = new THREE.BoxGeometry(0.24 * torsoW, 0.022, 0.21 * mChest);
      disposables.push(ribGeo);
      for (let r = 0; r < 3; r++) {
        const rib = new THREE.Mesh(ribGeo, r === 1 ? matEmissive : matArmorTrim);
        rib.position.set(0, 0.06 + r * 0.055, 0.01);
        chest.add(rib);
      }
    }

    const emblemGeo = new THREE.OctahedronGeometry(0.042, 0);
    const emblemMesh = new THREE.Mesh(emblemGeo, matEmissive);
    emblemMesh.position.set(0, 0.14, 0.145 * torsoW * (0.7 + mChest * 0.3));
    emblemMesh.scale.set(1, 1.3, 0.45);
    chest.add(emblemMesh);
    disposables.push(waistGeo, chestGeo, emblemGeo);

    if (customAssets?.garmentBuffer && customAssets.garmentName) {
      const ext = customAssets.garmentName.split('.').pop()?.toLowerCase() || '';
      const attachGarment = (obj: THREE.Object3D) => {
        const box = new THREE.Box3().setFromObject(obj);
        const sz = box.getSize(new THREE.Vector3());
        const maxD = Math.max(sz.x, sz.y, sz.z, 0.001);
        obj.scale.multiplyScalar(0.55 / maxD);
        const sBox = new THREE.Box3().setFromObject(obj);
        const sCenter = sBox.getCenter(new THREE.Vector3());
        obj.position.sub(sCenter);
        obj.position.y += 0.08;
        obj.traverse((c) => {
          if (c instanceof THREE.Mesh) {
            c.castShadow = true;
            c.receiveShadow = true;
          }
        });
        chest.add(obj);
      };

      try {
        if (ext === 'glb' || ext === 'gltf') {
          new GLTFLoader().parse(customAssets.garmentBuffer, '', (res) => attachGarment(res.scene));
        } else if (ext === 'obj') {
          const txt = new TextDecoder().decode(customAssets.garmentBuffer);
          attachGarment(new OBJLoader().parse(txt));
        } else if (ext === 'fbx') {
          attachGarment(new FBXLoader().parse(customAssets.garmentBuffer, ''));
        }
      } catch (err) {
        console.warn('Custom garment mesh attachment failed:', err);
      }
    }

    const neck = addJoint('neck', chest, [0, 0.25, 0]);
    const neckGeo = new THREE.CylinderGeometry(
      0.052 * (0.75 + mDelts * 0.25),
      0.064 * (0.75 + mDelts * 0.25),
      0.08,
      10
    );
    const neckMesh = new THREE.Mesh(neckGeo, matSkin);
    neckMesh.position.y = 0.03;
    neck.add(neckMesh);

    const head = addJoint('head', neck, [0, 0.09, 0]);
    const headGroup = new THREE.Group();
    headGroup.scale.setScalar(headScale);
    head.add(headGroup);

    const skullGeo = new THREE.SphereGeometry(0.145, 24, 20);
    const skullMesh = new THREE.Mesh(skullGeo, matFace);
    skullMesh.name = 'mesh_skull';
    skullMesh.userData.boneTarget = 'head';
    skullMesh.position.y = 0.12;
    skullMesh.rotation.y = -Math.PI / 2;
    skullMesh.castShadow = true;
    headGroup.add(skullMesh);
    disposables.push(neckGeo, skullGeo);

    // Ready-Made Head Variants
    if (bodyParts.headVariant === 'hero-sculpt') {
      const jawGeo = new THREE.BoxGeometry(0.145, 0.085, 0.14, 2, 2, 2);
      const jaw = new THREE.Mesh(jawGeo, matSkin);
      jaw.position.set(0, 0.045, 0.045);
      jaw.userData.boneTarget = 'head';
      headGroup.add(jaw);
      disposables.push(jawGeo);
    } else if (bodyParts.headVariant === 'mecha-helm') {
      const cheekGeo = new THREE.BoxGeometry(0.038, 0.13, 0.16);
      const browGeo = new THREE.BoxGeometry(0.24, 0.04, 0.14);
      const brow = new THREE.Mesh(browGeo, matArmorTrim);
      brow.position.set(0, 0.17, 0.095);
      headGroup.add(brow);
      for (const side of [-1, 1]) {
        const cheek = new THREE.Mesh(cheekGeo, matArmorTrim);
        cheek.position.set(side * 0.128, 0.1, 0.03);
        headGroup.add(cheek);
      }
      disposables.push(cheekGeo, browGeo);
    } else if (bodyParts.headVariant === 'beast-muzzle') {
      const muzzleGeo = new THREE.BoxGeometry(0.1, 0.075, 0.14);
      const muzzle = new THREE.Mesh(muzzleGeo, matSkin);
      muzzle.position.set(0, 0.05, 0.14);
      muzzle.userData.boneTarget = 'head';
      headGroup.add(muzzle);
      disposables.push(muzzleGeo);
    }

    const hairCapGeo = new THREE.SphereGeometry(0.153, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const hairCap = new THREE.Mesh(hairCapGeo, matHair);
    hairCap.name = 'mesh_hairCap';
    hairCap.userData.boneTarget = 'head';
    hairCap.position.set(0, 0.128, -0.01);
    hairCap.rotation.x = -0.2;
    hairCap.castShadow = true;
    headGroup.add(hairCap);
    disposables.push(hairCapGeo);

    if (blueprint.hairStyle === 'spiky' || blueprint.hairStyle === 'ponytail') {
      const spikeGeo = new THREE.ConeGeometry(0.042, 0.15, 6);
      disposables.push(spikeGeo);
      for (let i = 0; i < 6; i++) {
        const spike = new THREE.Mesh(spikeGeo, matHair);
        const angle = (i / 6) * Math.PI - Math.PI / 2;
        spike.position.set(Math.sin(angle) * 0.11, 0.23, -0.04 + Math.cos(angle) * 0.05);
        spike.rotation.z = -Math.sin(angle) * 0.65;
        spike.rotation.x = -0.55;
        headGroup.add(spike);
      }
      if (blueprint.hairStyle === 'ponytail') {
        const tailGeo = new THREE.ConeGeometry(0.05, 0.28, 7);
        const tail = new THREE.Mesh(tailGeo, matHair);
        tail.position.set(0, 0.11, -0.2);
        tail.rotation.x = -2.35;
        headGroup.add(tail);
        secondarySprings.push(tail);
        disposables.push(tailGeo);
      }
    } else if (blueprint.hairStyle === 'twin-tails') {
      const tailGeo = new THREE.ConeGeometry(0.045, 0.3, 7);
      disposables.push(tailGeo);
      for (const side of [-1, 1]) {
        const tail = new THREE.Mesh(tailGeo, matHair);
        tail.position.set(side * 0.16, 0.08, -0.06);
        tail.rotation.z = side * 0.45;
        tail.rotation.x = 2.8;
        headGroup.add(tail);
        secondarySprings.push(tail);
      }
    }

    if (blueprint.headgear === 'fox-ears' || blueprint.headgear === 'cat-ears') {
      const earGeo = new THREE.ConeGeometry(0.048, blueprint.headgear === 'fox-ears' ? 0.14 : 0.095, 4);
      disposables.push(earGeo);
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(earGeo, matHair);
        ear.position.set(side * 0.095, 0.27, 0.01);
        ear.rotation.z = -side * 0.32;
        ear.rotation.y = side * 0.25;
        headGroup.add(ear);
      }
    } else if (blueprint.headgear === 'horns') {
      const hornGeo = new THREE.ConeGeometry(0.03, 0.17, 6);
      disposables.push(hornGeo);
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(hornGeo, matArmorTrim);
        horn.position.set(side * 0.09, 0.27, 0.04);
        horn.rotation.z = -side * 0.45;
        horn.rotation.x = 0.28;
        headGroup.add(horn);
      }
    } else if (blueprint.headgear === 'wizard-hat') {
      const brimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.018, 18);
      const coneGeo = new THREE.ConeGeometry(0.14, 0.3, 14);
      const brim = new THREE.Mesh(brimGeo, clothPrimary.material);
      const cone = new THREE.Mesh(coneGeo, clothPrimary.material);
      brim.position.set(0, 0.25, -0.01);
      brim.rotation.x = -0.14;
      cone.position.set(0, 0.39, -0.04);
      cone.rotation.x = -0.22;
      headGroup.add(brim, cone);
      disposables.push(brimGeo, coneGeo);
    } else if (blueprint.headgear === 'halo') {
      const haloGeo = new THREE.TorusGeometry(0.14, 0.014, 8, 24);
      const halo = new THREE.Mesh(haloGeo, matEmissive);
      halo.rotation.x = Math.PI / 2 - 0.18;
      halo.position.set(0, 0.34, -0.03);
      headGroup.add(halo);
      secondarySprings.push(halo);
      disposables.push(haloGeo);
    } else if (blueprint.headgear === 'visor-helm' || blueprint.headgear === 'mecha-crest') {
      const visorGeo = new THREE.BoxGeometry(0.25, 0.06, 0.14);
      const visor = new THREE.Mesh(visorGeo, matEmissive);
      visor.position.set(0, 0.135, 0.105);
      headGroup.add(visor);
      disposables.push(visorGeo);
      if (blueprint.headgear === 'mecha-crest') {
        const crestGeo = new THREE.BoxGeometry(0.025, 0.14, 0.18);
        const crest = new THREE.Mesh(crestGeo, matArmorTrim);
        crest.position.set(0, 0.27, 0.01);
        headGroup.add(crest);
        disposables.push(crestGeo);
      }
    }

    if (blueprint.backAccessory === 'cape' || blueprint.backAccessory === 'scarf') {
      const capeGeo = new THREE.BoxGeometry(
        blueprint.backAccessory === 'cape' ? 0.38 : 0.16,
        blueprint.backAccessory === 'cape' ? 0.68 : 0.42,
        0.03
      );
      const cape = new THREE.Mesh(capeGeo, clothSecondary.material);
      cape.position.set(0, blueprint.backAccessory === 'cape' ? -0.16 : -0.05, -0.17);
      cape.rotation.x = 0.14;
      cape.castShadow = true;
      chest.add(cape);
      secondarySprings.push(cape);
      disposables.push(capeGeo);
    } else if (blueprint.backAccessory === 'jetpack') {
      const packGeo = new THREE.BoxGeometry(0.24, 0.28, 0.14);
      const thrusterGeo = new THREE.CylinderGeometry(0.04, 0.055, 0.14, 10);
      const pack = new THREE.Mesh(packGeo, matArmorTrim);
      pack.position.set(0, 0.12, -0.18);
      chest.add(pack);
      for (const side of [-1, 1]) {
        const thr = new THREE.Mesh(thrusterGeo, matEmissive);
        thr.position.set(side * 0.075, -0.04, -0.2);
        chest.add(thr);
      }
      disposables.push(packGeo, thrusterGeo);
    } else if (blueprint.backAccessory === 'wings') {
      const wingGeo = new THREE.BoxGeometry(0.42, 0.18, 0.025);
      disposables.push(wingGeo);
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(wingGeo, matEmissive);
        wing.position.set(side * 0.28, 0.18, -0.17);
        wing.rotation.z = side * 0.45;
        wing.rotation.y = -side * 0.25;
        chest.add(wing);
        secondarySprings.push(wing);
      }
    } else if (blueprint.backAccessory === 'floating-ring') {
      const ringGeo = new THREE.TorusGeometry(0.26, 0.018, 8, 28);
      const ring = new THREE.Mesh(ringGeo, matEmissive);
      ring.position.set(0, 0.18, -0.22);
      chest.add(ring);
      secondarySprings.push(ring);
      disposables.push(ringGeo);
    }

    const buildArm = (side: -1 | 1) => {
      const suffix = side === -1 ? 'L' : 'R';
      const shoulderX = side * 0.21 * shoulderW * (0.78 + mChest * 0.22);
      const upperArm = addJoint(`upperArm${suffix}`, chest, [shoulderX, 0.21, 0]);

      const pauldronGeo = new THREE.SphereGeometry(0.072 * mDelts, 12, 10);
      const pauldron = new THREE.Mesh(pauldronGeo, mDef > 0.35 ? matTorso : matArmorTrim);
      pauldron.scale.set(1.12, 0.88, 1.05);
      upperArm.add(pauldron);

      const upperLen = 0.26 * limbL;
      const upperGeo = new THREE.CapsuleGeometry(0.046 * mArms, upperLen - 0.08, 8, 14);
      const upperMesh = new THREE.Mesh(upperGeo, clothPrimary.material);
      upperMesh.name = `mesh_upperArm${suffix}`;
      upperMesh.userData.boneTarget = `mid_upperArm${suffix}`;
      upperMesh.position.y = -upperLen / 2;
      upperMesh.castShadow = true;
      upperArm.add(upperMesh);

      if (mDef > 0.12 || mArms > 1.08) {
        const bicepGeo = new THREE.SphereGeometry(0.046 * mArms, 10, 8);
        const bicepPeak = new THREE.Mesh(bicepGeo, matTorso);
        bicepPeak.scale.set(0.85, 1.4, 1.05);
        bicepPeak.position.set(0, -upperLen * 0.45, 0.024 * mArms);
        bicepPeak.userData.boneTarget = `mid_upperArm${suffix}`;
        upperArm.add(bicepPeak);
        disposables.push(bicepGeo);
      }

      const midUpperHandle = createPartMidHandle(
        `mid_upperArm${suffix}`,
        `upperArm${suffix}`,
        null,
        -upperLen / 2,
        true
      );
      midUpperHandle.position.set(0, -upperLen / 2, 0);
      upperArm.add(midUpperHandle);
      partHandles.push(midUpperHandle);
      disposables.push(midUpperHandle.geometry, midUpperHandle.material as THREE.Material);

      const forearm = addJoint(`forearm${suffix}`, upperArm, [0, -upperLen, 0]);
      const foreLen = 0.24 * limbL;
      const foreRadius =
        0.04 *
        mArms *
        (bodyParts.armVariant === 'power-gauntlet' ? 1.32 : bodyParts.armVariant === 'bionic-frame' ? 0.92 : 1.0);
      const foreGeo = new THREE.CapsuleGeometry(foreRadius, foreLen - 0.07, 8, 14);
      const foreMesh = new THREE.Mesh(
        foreGeo,
        bodyParts.armVariant === 'power-gauntlet' || bodyParts.armVariant === 'bionic-frame'
          ? matArmorTrim
          : clothSecondary.material
      );
      foreMesh.name = `mesh_forearm${suffix}`;
      foreMesh.userData.boneTarget = `mid_forearm${suffix}`;
      foreMesh.position.y = -foreLen / 2;
      foreMesh.castShadow = true;
      forearm.add(foreMesh);

      if (bodyParts.armVariant === 'bionic-frame') {
        const ringGeo = new THREE.TorusGeometry(foreRadius * 1.15, 0.012, 8, 16);
        const servoRing = new THREE.Mesh(ringGeo, matEmissive);
        servoRing.rotation.x = Math.PI / 2;
        servoRing.position.y = -foreLen * 0.35;
        forearm.add(servoRing);
        disposables.push(ringGeo);
      }

      const midForeHandle = createPartMidHandle(
        `mid_forearm${suffix}`,
        `upperArm${suffix}`,
        `forearm${suffix}`,
        -foreLen / 2,
        true
      );
      midForeHandle.position.set(0, -foreLen / 2, 0);
      forearm.add(midForeHandle);
      partHandles.push(midForeHandle);
      disposables.push(midForeHandle.geometry, midForeHandle.material as THREE.Material);

      const hand = addJoint(`hand${suffix}`, forearm, [0, -foreLen, 0]);
      const handGeo = new THREE.SphereGeometry(0.045 * (0.7 + mArms * 0.3), 12, 10);
      const handMesh = new THREE.Mesh(
        handGeo,
        bodyParts.armVariant === 'power-gauntlet' ? matArmorTrim : matSkin
      );
      handMesh.name = `mesh_hand${suffix}`;
      handMesh.userData.boneTarget = `hand${suffix}`;
      handMesh.position.y = -0.03;
      hand.add(handMesh);

      if (bodyParts.armVariant === 'clawed-beast') {
        const clawGeo = new THREE.ConeGeometry(0.012, 0.09, 5);
        disposables.push(clawGeo);
        for (let c = -1; c <= 1; c++) {
          const claw = new THREE.Mesh(clawGeo, matArmorTrim);
          claw.position.set(c * 0.022, -0.085, 0.02);
          claw.rotation.x = Math.PI;
          hand.add(claw);
        }
      }
      disposables.push(pauldronGeo, upperGeo, foreGeo, handGeo);

      if (side === 1 && blueprint.weapon !== 'none') {
        if (blueprint.weapon === 'katana' || blueprint.weapon === 'energy-blade') {
          const hiltGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.18, 8);
          const bladeGeo = new THREE.BoxGeometry(0.014, 0.72, 0.042);
          const hilt = new THREE.Mesh(hiltGeo, matArmorTrim);
          const blade = new THREE.Mesh(
            bladeGeo,
            blueprint.weapon === 'energy-blade' ? matEmissive : matArmorTrim
          );
          hilt.position.set(0, -0.04, 0.05);
          hilt.rotation.x = Math.PI / 2;
          blade.position.set(0, -0.04, 0.48);
          blade.rotation.x = Math.PI / 2;
          hand.add(hilt, blade);
          disposables.push(hiltGeo, bladeGeo);
        } else if (blueprint.weapon === 'staff') {
          const rodGeo = new THREE.CylinderGeometry(0.018, 0.016, 1.35, 8);
          const orbGeo = new THREE.OctahedronGeometry(0.065, 1);
          const rod = new THREE.Mesh(rodGeo, matArmorTrim);
          const orb = new THREE.Mesh(orbGeo, matEmissive);
          rod.position.set(0, -0.03, 0.15);
          rod.rotation.x = Math.PI / 2;
          orb.position.set(0, -0.03, 0.85);
          hand.add(rod, orb);
          disposables.push(rodGeo, orbGeo);
        } else if (blueprint.weapon === 'shield') {
          const shieldGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.04, 6);
          const shield = new THREE.Mesh(shieldGeo, armorPrimary.material);
          shield.position.set(0.06, -0.04, 0.08);
          shield.rotation.z = Math.PI / 2;
          hand.add(shield);
          disposables.push(shieldGeo);
        }
      }
    };

    buildArm(-1);
    buildArm(1);

    const buildLeg = (side: -1 | 1) => {
      const suffix = side === -1 ? 'L' : 'R';
      const thigh = addJoint(`thigh${suffix}`, hips, [side * 0.095 * torsoW * (0.75 + mLegs * 0.25), -0.04, 0]);
      const thighGeo = new THREE.CapsuleGeometry(0.058 * mLegs, legUpperLen - 0.1, 8, 14);
      const thighMesh = new THREE.Mesh(thighGeo, clothSecondary.material);
      thighMesh.name = `mesh_thigh${suffix}`;
      thighMesh.userData.boneTarget = `mid_thigh${suffix}`;
      thighMesh.position.y = -legUpperLen / 2;
      thighMesh.castShadow = true;
      thigh.add(thighMesh);

      if (mDef > 0.12 || mLegs > 1.08) {
        const quadGeo = new THREE.SphereGeometry(0.054 * mLegs, 10, 8);
        const quadMesh = new THREE.Mesh(quadGeo, clothSecondary.material);
        quadMesh.scale.set(0.9, 1.75, 0.9);
        quadMesh.position.set(0, -legUpperLen * 0.45, 0.025 * mLegs);
        quadMesh.userData.boneTarget = `mid_thigh${suffix}`;
        thigh.add(quadMesh);
        disposables.push(quadGeo);
      }

      const midThighHandle = createPartMidHandle(
        `mid_thigh${suffix}`,
        `thigh${suffix}`,
        null,
        -legUpperLen / 2,
        false
      );
      midThighHandle.position.set(0, -legUpperLen / 2, 0);
      thigh.add(midThighHandle);
      partHandles.push(midThighHandle);
      disposables.push(midThighHandle.geometry, midThighHandle.material as THREE.Material);

      const shin = addJoint(`shin${suffix}`, thigh, [0, -legUpperLen, 0]);
      const shinR =
        0.05 *
        mLegs *
        (bodyParts.legVariant === 'heavy-greaves' ? 1.32 : bodyParts.legVariant === 'sprinter-blades' ? 0.78 : 1.0);
      const shinGeo = new THREE.CapsuleGeometry(shinR, legLowerLen - 0.1, 8, 14);
      const shinMesh = new THREE.Mesh(
        shinGeo,
        bodyParts.legVariant === 'heavy-greaves' ? matArmorTrim : clothPrimary.material
      );
      shinMesh.name = `mesh_shin${suffix}`;
      shinMesh.userData.boneTarget = `mid_shin${suffix}`;
      shinMesh.position.y = -legLowerLen / 2;
      shinMesh.castShadow = true;
      shin.add(shinMesh);

      if (bodyParts.legVariant === 'digitigrade') {
        const pistonGeo = new THREE.CylinderGeometry(0.015, 0.015, legLowerLen * 0.7, 8);
        const piston = new THREE.Mesh(pistonGeo, matEmissive);
        piston.position.set(0, -legLowerLen * 0.5, -0.055);
        piston.rotation.x = 0.25;
        shin.add(piston);
        disposables.push(pistonGeo);
      }

      const midShinHandle = createPartMidHandle(
        `mid_shin${suffix}`,
        `thigh${suffix}`,
        `shin${suffix}`,
        -legLowerLen / 2,
        false
      );
      midShinHandle.position.set(0, -legLowerLen / 2, 0);
      shin.add(midShinHandle);
      partHandles.push(midShinHandle);
      disposables.push(midShinHandle.geometry, midShinHandle.material as THREE.Material);

      const foot = addJoint(`foot${suffix}`, shin, [0, -legLowerLen, 0]);
      const bootW = bodyParts.legVariant === 'sprinter-blades' ? 0.065 : bodyParts.legVariant === 'heavy-greaves' ? 0.14 : 0.11;
      const bootGeo = new THREE.BoxGeometry(bootW, 0.075, 0.21, 3, 2, 4);
      const bootMesh = new THREE.Mesh(
        bootGeo,
        bodyParts.legVariant === 'sprinter-blades' ? matEmissive : matArmorTrim
      );
      bootMesh.name = `mesh_foot${suffix}`;
      bootMesh.userData.boneTarget = `foot${suffix}`;
      bootMesh.position.set(0, -0.035, 0.045);
      bootMesh.castShadow = true;
      foot.add(bootMesh);
      disposables.push(thighGeo, shinGeo, bootGeo);
    };

    buildLeg(-1);
    buildLeg(1);
  }

  rootGroup.scale.setScalar(hScale);
  const boneHelpers = createSkeletonBoneLinks(rootGroup, bonesMap, disposables);
  const sculptMeshes = prepareSculptableMeshes(rootGroup, sculptDeltas);

  return {
    rootGroup,
    bonesMap,
    jointHelpers,
    boneHelpers,
    partHandles,
    sculptMeshes,
    secondarySprings,
    hasSkeleton: true,
    skeletonProfile: blueprint.rigProfile,
    updateFaceExpression: faceCtrl.update,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

const SKELETON_PARENT_MAP: Record<string, string | null> = {
  hips: null,
  spine: 'hips',
  chest: 'spine',
  neck: 'chest',
  head: 'neck',
  upperArmL: 'chest',
  forearmL: 'upperArmL',
  handL: 'forearmL',
  upperArmR: 'chest',
  forearmR: 'upperArmR',
  handR: 'forearmR',
  thighL: 'hips',
  shinL: 'thighL',
  footL: 'shinL',
  thighR: 'hips',
  shinR: 'thighR',
  footR: 'shinR',
};

function pointToSegmentDistSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-8) {
    const dx = px - ax;
    const dy = py - ay;
    const dz = pz - az;
    return dx * dx + dy * dy + dz * dz;
  }
  let t = ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + abx * t - px;
  const cy = ay + aby * t - py;
  const cz = az + abz * t - pz;
  return cx * cx + cy * cy + cz * cz;
}

function normalizeUploadedObjectClone(sourceObj: THREE.Object3D): THREE.Group {
  const normalized = new THREE.Group();
  const clone = sourceObj.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.scale.set(1, 1, 1);
  clone.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(clone);
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const targetScale = 1.8 / maxDim;
  clone.scale.multiplyScalar(targetScale);
  clone.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(clone);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  clone.position.x -= scaledCenter.x;
  clone.position.z -= scaledCenter.z;
  clone.position.y -= scaledBox.min.y;
  clone.updateMatrixWorld(true);

  normalized.add(clone);
  normalized.updateMatrixWorld(true);
  return normalized;
}

function estimateUploadedJointWorldPositions(
  normalizedGroup: THREE.Object3D,
  profile: CharacterBlueprint['rigProfile']
): Record<string, [number, number, number]> {
  const box = new THREE.Box3().setFromObject(normalizedGroup);
  const size = box.getSize(new THREE.Vector3());
  const H = Math.max(0.4, size.y);
  const W = Math.max(0.28, size.x);
  const D = Math.max(0.2, size.z);
  const halfW = W * 0.5;

  if (profile === 'quadruped-beast') {
    const hipX = Math.min(0.2, halfW * 0.42);
    const bodyY = H * 0.56;
    return {
      hips: [0, bodyY, -D * 0.24],
      spine: [0, bodyY + H * 0.03, 0],
      chest: [0, bodyY + H * 0.06, D * 0.22],
      neck: [0, H * 0.74, D * 0.32],
      head: [0, H * 0.86, D * 0.42],
      upperArmL: [-hipX, bodyY - H * 0.04, D * 0.22],
      forearmL: [-hipX, H * 0.28, D * 0.22],
      handL: [-hipX, H * 0.04, D * 0.24],
      upperArmR: [hipX, bodyY - H * 0.04, D * 0.22],
      forearmR: [hipX, H * 0.28, D * 0.22],
      handR: [hipX, H * 0.04, D * 0.24],
      thighL: [-hipX, bodyY - H * 0.05, -D * 0.24],
      shinL: [-hipX, H * 0.27, -D * 0.24],
      footL: [-hipX, H * 0.04, -D * 0.2],
      thighR: [hipX, bodyY - H * 0.05, -D * 0.24],
      shinR: [hipX, H * 0.27, -D * 0.24],
      footR: [hipX, H * 0.04, -D * 0.2],
    };
  }

  if (profile === 'winged-creature') {
    const wingSpan = Math.max(0.55, halfW * 0.88);
    const hipX = Math.min(0.16, halfW * 0.24);
    return {
      hips: [0, H * 0.48, 0],
      spine: [0, H * 0.57, 0],
      chest: [0, H * 0.69, 0],
      neck: [0, H * 0.8, 0],
      head: [0, H * 0.89, 0],
      upperArmL: [-wingSpan * 0.28, H * 0.74, 0],
      forearmL: [-wingSpan * 0.64, H * 0.72, 0],
      handL: [-wingSpan * 0.96, H * 0.68, 0],
      upperArmR: [wingSpan * 0.28, H * 0.74, 0],
      forearmR: [wingSpan * 0.64, H * 0.72, 0],
      handR: [wingSpan * 0.96, H * 0.68, 0],
      thighL: [-hipX, H * 0.43, 0],
      shinL: [-hipX, H * 0.22, 0],
      footL: [-hipX, H * 0.04, D * 0.14],
      thighR: [hipX, H * 0.43, 0],
      shinR: [hipX, H * 0.22, 0],
      footR: [hipX, H * 0.04, D * 0.14],
    };
  }

  let outerYTotal = 0;
  let outerCount = 0;
  let outerMaxAbsX = 0;
  const tmpV = new THREE.Vector3();
  normalizedGroup.updateMatrixWorld(true);
  normalizedGroup.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || child.userData.isJointHandle || !child.geometry) return;
    const pos = child.geometry.attributes.position;
    if (!pos) return;
    const step = Math.max(1, Math.floor(pos.count / 1200));
    for (let i = 0; i < pos.count; i += step) {
      tmpV.fromBufferAttribute(pos, i).applyMatrix4(child.matrixWorld);
      const absX = Math.abs(tmpV.x);
      if (tmpV.y >= H * 0.42 && tmpV.y <= H * 0.86 && absX > Math.max(0.18, halfW * 0.45)) {
        outerYTotal += tmpV.y;
        outerCount += 1;
        if (absX > outerMaxAbsX) outerMaxAbsX = absX;
      }
    }
  });

  const chibiFactor = profile === 'chibi-stylized' ? 0.86 : 1.0;
  const shoulderY = H * 0.76 * chibiFactor;
  const detectedOuterY = outerCount >= 8 ? outerYTotal / outerCount : H * 0.56 * chibiFactor;
  const handY = THREE.MathUtils.clamp(detectedOuterY, H * 0.36, H * 0.82);
  const forearmY = (shoulderY + handY) * 0.52;

  const armReach = outerMaxAbsX > 0.22 ? Math.min(halfW * 0.94, outerMaxAbsX * 0.92) : Math.max(0.26, halfW * 0.85);
  const shoulderX = Math.min(armReach * 0.44, Math.max(0.14, halfW * 0.36));
  const forearmX = (shoulderX + armReach) * 0.5;
  const hipX = Math.min(0.16, Math.max(0.08, halfW * 0.22));

  return {
    hips: [0, H * 0.49 * chibiFactor, 0],
    spine: [0, H * 0.58 * chibiFactor, 0],
    chest: [0, H * 0.7 * chibiFactor, 0],
    neck: [0, H * 0.81 * chibiFactor, 0],
    head: [0, H * 0.89 * chibiFactor, 0],
    upperArmL: [-shoulderX, shoulderY, 0],
    forearmL: [-forearmX, forearmY, 0],
    handL: [-armReach, handY, 0],
    upperArmR: [shoulderX, shoulderY, 0],
    forearmR: [forearmX, forearmY, 0],
    handR: [armReach, handY, 0],
    thighL: [-hipX, H * 0.44 * chibiFactor, 0],
    shinL: [-hipX, H * 0.23 * chibiFactor, 0],
    footL: [-hipX, H * 0.04, D * 0.14],
    thighR: [hipX, H * 0.44 * chibiFactor, 0],
    shinR: [hipX, H * 0.23 * chibiFactor, 0],
    footR: [hipX, H * 0.04, D * 0.14],
  };
}

function buildAutoSkinnedRigFromTemplate(
  normalizedTemplate: THREE.Object3D,
  rawName: string,
  profile: CharacterBlueprint['rigProfile']
): {
  built: BuiltRigCharacter;
  bounds: { width: number; height: number; depth: number };
  meshNames: string[];
  existingBones: string[];
} {
  const rootGroup = new THREE.Group();
  rootGroup.name = rawName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'Uploaded_Character';

  const jointPositions = estimateUploadedJointWorldPositions(normalizedTemplate, profile);
  const bonesMap = new Map<string, THREE.Object3D>();
  const boneArray: THREE.Bone[] = [];
  const jointHelpers: THREE.Mesh[] = [];
  const partHandles: THREE.Mesh[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  for (const boneId of STANDARD_BONE_IDS) {
    const bone = new THREE.Bone();
    bone.name = `bone_${boneId}`;
    bone.userData.boneId = boneId;
    bone.userData.boneTarget = boneId;
    const worldPos = jointPositions[boneId] ?? [0, 0.9, 0];
    const parentId = SKELETON_PARENT_MAP[boneId];
    if (!parentId) {
      bone.position.set(worldPos[0], worldPos[1], worldPos[2]);
      bone.userData.basePosition = new THREE.Vector3(worldPos[0], worldPos[1], worldPos[2]);
      rootGroup.add(bone);
    } else {
      const parentPos = jointPositions[parentId] ?? [0, 0.9, 0];
      bone.position.set(
        worldPos[0] - parentPos[0],
        worldPos[1] - parentPos[1],
        worldPos[2] - parentPos[2]
      );
      const parentBone = bonesMap.get(parentId);
      if (parentBone) parentBone.add(bone);
      else rootGroup.add(bone);
    }

    boneArray.push(bone);
    bonesMap.set(boneId, bone);

    const helper = createJointHandle(boneId);
    bone.add(helper);
    jointHelpers.push(helper);
    disposables.push(helper.geometry, helper.material as THREE.Material);
  }

  rootGroup.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneArray);
  skeleton.calculateInverses();

  const segments = STANDARD_BONE_IDS.map((boneId, idx) => {
    const a = jointPositions[boneId] ?? [0, 0.9, 0];
    const firstChild = SKELETON_BONE_LINKS.find(([p]) => p === boneId)?.[1];
    let b = firstChild ? jointPositions[firstChild] : undefined;
    if (!b) {
      if (boneId === 'head') b = [a[0], a[1] + 0.18, a[2]];
      else if (boneId === 'handL') b = [a[0] - 0.12, a[1], a[2]];
      else if (boneId === 'handR') b = [a[0] + 0.12, a[1], a[2]];
      else if (boneId === 'footL' || boneId === 'footR') b = [a[0], a[1] - 0.04, a[2] + 0.12];
      else b = a;
    }
    const side: -1 | 0 | 1 = boneId.endsWith('L') ? -1 : boneId.endsWith('R') ? 1 : 0;
    const isArm =
      boneId.includes('upperArm') || boneId.includes('forearm') || boneId.includes('hand');
    return { idx, boneId, ax: a[0], ay: a[1], az: a[2], bx: b[0], by: b[1], bz: b[2], side, isArm };
  });

  const shoulderThresholdX = Math.max(
    0.1,
    Math.min(Math.abs(jointPositions.upperArmL[0]), Math.abs(jointPositions.upperArmR[0])) * 0.78
  );

  const meshNames: string[] = [];
  const sourceMeshes: THREE.Mesh[] = [];
  normalizedTemplate.updateMatrixWorld(true);
  normalizedTemplate.traverse((child) => {
    if (
      child instanceof THREE.Mesh &&
      !child.userData.isJointHandle &&
      child.geometry &&
      child.geometry.attributes.position
    ) {
      sourceMeshes.push(child);
    }
  });

  const sigmaSq = 0.028;

  for (let mIdx = 0; mIdx < sourceMeshes.length; mIdx += 1) {
    const src = sourceMeshes[mIdx];
    const bakedGeo = src.geometry.clone();
    bakedGeo.applyMatrix4(src.matrixWorld);
    if (!bakedGeo.attributes.normal) {
      bakedGeo.computeVertexNormals();
    }

    const posAttr = bakedGeo.attributes.position;
    const vCount = posAttr.count;
    const skinIndices = new Uint16Array(vCount * 4);
    const skinWeights = new Float32Array(vCount * 4);

    for (let v = 0; v < vCount; v += 1) {
      const vx = posAttr.getX(v);
      const vy = posAttr.getY(v);
      const vz = posAttr.getZ(v);

      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let d0 = Infinity;
      let d1 = Infinity;
      let d2 = Infinity;
      let d3 = Infinity;

      for (let s = 0; s < segments.length; s += 1) {
        const seg = segments[s];
        let dSq = pointToSegmentDistSq(vx, vy, vz, seg.ax, seg.ay, seg.az, seg.bx, seg.by, seg.bz);
        if (seg.side === -1 && vx > 0.03) dSq += 0.45;
        else if (seg.side === 1 && vx < -0.03) dSq += 0.45;
        if (seg.isArm && Math.abs(vx) < shoulderThresholdX) {
          dSq += 0.09;
        }

        if (dSq < d0) {
          d3 = d2; b3 = b2;
          d2 = d1; b2 = b1;
          d1 = d0; b1 = b0;
          d0 = dSq; b0 = seg.idx;
        } else if (dSq < d1) {
          d3 = d2; b3 = b2;
          d2 = d1; b2 = b1;
          d1 = dSq; b1 = seg.idx;
        } else if (dSq < d2) {
          d3 = d2; b3 = b2;
          d2 = dSq; b2 = seg.idx;
        } else if (dSq < d3) {
          d3 = dSq; b3 = seg.idx;
        }
      }

      const w0 = Math.exp(-d0 / sigmaSq);
      const w1 = d1 < 0.35 ? Math.exp(-d1 / sigmaSq) : 0;
      const w2 = d2 < 0.25 ? Math.exp(-d2 / sigmaSq) : 0;
      const w3 = d3 < 0.2 ? Math.exp(-d3 / sigmaSq) : 0;
      const wSum = w0 + w1 + w2 + w3;

      const base = v * 4;
      skinIndices[base] = b0;
      skinIndices[base + 1] = b1;
      skinIndices[base + 2] = b2;
      skinIndices[base + 3] = b3;

      if (wSum > 1e-6) {
        skinWeights[base] = w0 / wSum;
        skinWeights[base + 1] = w1 / wSum;
        skinWeights[base + 2] = w2 / wSum;
        skinWeights[base + 3] = w3 / wSum;
      } else {
        skinWeights[base] = 1;
        skinWeights[base + 1] = 0;
        skinWeights[base + 2] = 0;
        skinWeights[base + 3] = 0;
      }
    }

    bakedGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    bakedGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

    let mat: THREE.Material | THREE.Material[];
    if (Array.isArray(src.material) && src.material.length > 0) {
      mat = src.material.map((m) => m.clone());
      for (const m of mat) disposables.push(m);
    } else if (src.material && !Array.isArray(src.material)) {
      mat = src.material.clone();
      disposables.push(mat);
    } else {
      const defMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.52,
        metalness: 0.15,
      });
      mat = defMat;
      disposables.push(defMat);
    }

    const skinnedMesh = new THREE.SkinnedMesh(bakedGeo, mat);
    skinnedMesh.name = src.name || `skinned_mesh_${mIdx}`;
    skinnedMesh.castShadow = true;
    skinnedMesh.receiveShadow = true;
    skinnedMesh.frustumCulled = false;
    rootGroup.add(skinnedMesh);
    skinnedMesh.bind(skeleton, new THREE.Matrix4());

    meshNames.push(skinnedMesh.name);
    disposables.push(bakedGeo);
  }

  for (const side of ['L', 'R'] as const) {
    const uBone = bonesMap.get(`upperArm${side}`);
    const fBone = bonesMap.get(`forearm${side}`);
    const hBone = bonesMap.get(`hand${side}`);
    if (uBone && fBone) {
      const mh = createPartMidHandle(`mid_upperArm${side}`, `upperArm${side}`, null, fBone.position.y * 0.5 || -0.12, true);
      mh.position.copy(fBone.position).multiplyScalar(0.5);
      uBone.add(mh);
      partHandles.push(mh);
      disposables.push(mh.geometry, mh.material as THREE.Material);
    }
    if (fBone && hBone) {
      const mh = createPartMidHandle(
        `mid_forearm${side}`,
        `upperArm${side}`,
        `forearm${side}`,
        -Math.max(0.08, hBone.position.length() * 0.5),
        true
      );
      mh.position.copy(hBone.position).multiplyScalar(0.5);
      fBone.add(mh);
      partHandles.push(mh);
      disposables.push(mh.geometry, mh.material as THREE.Material);
    }
    const tBone = bonesMap.get(`thigh${side}`);
    const sBone = bonesMap.get(`shin${side}`);
    const ftBone = bonesMap.get(`foot${side}`);
    if (tBone && sBone) {
      const mh = createPartMidHandle(`mid_thigh${side}`, `thigh${side}`, null, sBone.position.y * 0.5 || -0.16, false);
      mh.position.copy(sBone.position).multiplyScalar(0.5);
      tBone.add(mh);
      partHandles.push(mh);
      disposables.push(mh.geometry, mh.material as THREE.Material);
    }
    if (sBone && ftBone) {
      const mh = createPartMidHandle(
        `mid_shin${side}`,
        `thigh${side}`,
        `shin${side}`,
        -Math.max(0.08, ftBone.position.length() * 0.5),
        false
      );
      mh.position.copy(ftBone.position).multiplyScalar(0.5);
      sBone.add(mh);
      partHandles.push(mh);
      disposables.push(mh.geometry, mh.material as THREE.Material);
    }
  }

  const boneHelpers = createSkeletonBoneLinks(rootGroup, bonesMap, disposables);
  const sculptMeshes = prepareSculptableMeshes(rootGroup);
  const finalBox = new THREE.Box3().setFromObject(normalizedTemplate);
  const finalSize = finalBox.getSize(new THREE.Vector3());

  return {
    built: {
      rootGroup,
      bonesMap,
      jointHelpers,
      boneHelpers,
      partHandles,
      sculptMeshes,
      secondarySprings: [],
      hasSkeleton: true,
      skeletonProfile: profile,
      sourceObjectTemplate: normalizedTemplate,
      sourceModelName: rawName,
      dispose: () => {
        for (const d of disposables) d.dispose();
      },
    },
    bounds: {
      width: Number(finalSize.x.toFixed(2)),
      height: Number(finalSize.y.toFixed(2)),
      depth: Number(finalSize.z.toFixed(2)),
    },
    meshNames,
    existingBones: boneArray.map((b) => b.name),
  };
}

export function rebuildUploadedRigSkeleton(
  existingRig: BuiltRigCharacter,
  profile: CharacterBlueprint['rigProfile']
): {
  built: BuiltRigCharacter;
  bounds: { width: number; height: number; depth: number };
  meshNames: string[];
  existingBones: string[];
} | null {
  const template =
    existingRig.sourceObjectTemplate ?? normalizeUploadedObjectClone(existingRig.rootGroup);
  const name = existingRig.sourceModelName || existingRig.rootGroup.name || 'Uploaded_Character';
  return buildAutoSkinnedRigFromTemplate(template, name, profile);
}

function wrapObjectIntoBuiltRig(
  loadedObject: THREE.Object3D,
  rawName: string,
  profile: CharacterBlueprint['rigProfile'] = 'biped-hero'
): {
  built: BuiltRigCharacter;
  bounds: { width: number; height: number; depth: number };
  meshNames: string[];
  existingBones: string[];
} {
  const normalizedTemplate = normalizeUploadedObjectClone(loadedObject);

  let nativeSkinnedCount = 0;
  const nativeBones: THREE.Bone[] = [];
  loadedObject.traverse((child) => {
    if (child instanceof THREE.SkinnedMesh) nativeSkinnedCount += 1;
    if (child instanceof THREE.Bone) nativeBones.push(child);
  });

  if (nativeSkinnedCount === 0 || nativeBones.length < 4) {
    return buildAutoSkinnedRigFromTemplate(normalizedTemplate, rawName, profile);
  }

  const box = new THREE.Box3().setFromObject(loadedObject);
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const targetScale = 1.8 / maxDim;
  loadedObject.scale.multiplyScalar(targetScale);

  const scaledBox = new THREE.Box3().setFromObject(loadedObject);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  loadedObject.position.x -= scaledCenter.x;
  loadedObject.position.z -= scaledCenter.z;
  loadedObject.position.y -= scaledBox.min.y;

  const meshNames: string[] = [];
  const existingBones: string[] = [];
  const bonesMap = new Map<string, THREE.Object3D>();
  const jointHelpers: THREE.Mesh[] = [];
  const partHandles: THREE.Mesh[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  loadedObject.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (!child.material || (Array.isArray(child.material) && child.material.length === 0)) {
        child.material = new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          roughness: 0.52,
          metalness: 0.15,
        });
      }
      if (child.name) meshNames.push(child.name);
      if (child.geometry) {
        if (!child.geometry.attributes.normal) {
          child.geometry.computeVertexNormals();
        }
        disposables.push(child.geometry);
      }
    }
    if (child instanceof THREE.Bone) {
      existingBones.push(child.name || 'Bone');
    }
  });

  const rootGroup = new THREE.Group();
  rootGroup.name = rawName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'Uploaded_Character';

  const hipsPivot = new THREE.Group();
  hipsPivot.name = 'bone_hips';
  hipsPivot.position.set(0, 0.9, 0);
  hipsPivot.userData.basePosition = new THREE.Vector3(0, 0.9, 0);
  hipsPivot.userData.boneId = 'hips';
  rootGroup.add(hipsPivot);
  bonesMap.set('hips', hipsPivot);

  loadedObject.position.y -= 0.9;
  hipsPivot.add(loadedObject);

  const normalizedBox = new THREE.Box3().setFromObject(rootGroup);
  const finalSize = normalizedBox.getSize(new THREE.Vector3());

  const anchorOffsets: Record<string, [number, number, number]> = {
    spine: [0, 0.15, 0],
    chest: [0, 0.35, 0],
    neck: [0, 0.56, 0],
    head: [0, 0.68, 0],
    upperArmL: [-0.24, 0.45, 0],
    forearmL: [-0.38, 0.24, 0],
    handL: [-0.46, 0.04, 0],
    upperArmR: [0.24, 0.45, 0],
    forearmR: [0.38, 0.24, 0],
    handR: [0.46, 0.04, 0],
    thighL: [-0.12, -0.08, 0],
    shinL: [-0.12, -0.45, 0],
    footL: [-0.12, -0.82, 0.04],
    thighR: [0.12, -0.08, 0],
    shinR: [0.12, -0.45, 0],
    footR: [0.12, -0.82, 0.04],
  };

  const foundRealBones: THREE.Object3D[] = [];
  loadedObject.traverse((obj) => {
    if (obj instanceof THREE.Bone) foundRealBones.push(obj);
  });

  const findMatchingBone = (id: string): THREE.Object3D | undefined => {
    const lower = id.toLowerCase();
    return foundRealBones.find((b) => {
      const bn = b.name.toLowerCase();
      if (lower === 'head') return bn.includes('head');
      if (lower === 'neck') return bn.includes('neck');
      if (lower === 'chest') return bn.includes('chest') || bn.includes('spine2') || bn.includes('upperchest');
      if (lower === 'spine') return bn === 'spine' || bn.includes('spine1');
      if (lower === 'upperarml') return bn.includes('left') && (bn.includes('arm') || bn.includes('shoulder'));
      if (lower === 'upperarmr') return bn.includes('right') && (bn.includes('arm') || bn.includes('shoulder'));
      if (lower === 'forearml') return bn.includes('left') && (bn.includes('forearm') || bn.includes('lowerarm'));
      if (lower === 'forearmr') return bn.includes('right') && (bn.includes('forearm') || bn.includes('lowerarm'));
      if (lower === 'thighl') return bn.includes('left') && (bn.includes('upleg') || bn.includes('thigh'));
      if (lower === 'thighr') return bn.includes('right') && (bn.includes('upleg') || bn.includes('thigh'));
      if (lower === 'shinl') return bn.includes('left') && (bn.includes('leg') || bn.includes('shin') || bn.includes('calf'));
      if (lower === 'shinr') return bn.includes('right') && (bn.includes('leg') || bn.includes('shin') || bn.includes('calf'));
      return false;
    });
  };

  for (const [id, offset] of Object.entries(anchorOffsets)) {
    const matched = findMatchingBone(id);
    if (matched) {
      matched.userData.boneId = id;
      bonesMap.set(id, matched);
      const helper = createJointHandle(id);
      matched.add(helper);
      jointHelpers.push(helper);
      disposables.push(helper.geometry, helper.material as THREE.Material);
    } else {
      const proxy = new THREE.Group();
      proxy.name = `bone_${id}`;
      proxy.position.set(offset[0], offset[1], offset[2]);
      proxy.userData.boneId = id;
      hipsPivot.add(proxy);
      bonesMap.set(id, proxy);
      const helper = createJointHandle(id);
      proxy.add(helper);
      jointHelpers.push(helper);
      disposables.push(helper.geometry, helper.material as THREE.Material);
    }
  }

  for (const side of ['L', 'R'] as const) {
    const uBone = bonesMap.get(`upperArm${side}`);
    if (uBone) {
      const mh = createPartMidHandle(`mid_upperArm${side}`, `upperArm${side}`, null, -0.12, true);
      mh.position.set(0, -0.12, 0);
      uBone.add(mh);
      partHandles.push(mh);
      disposables.push(mh.geometry, mh.material as THREE.Material);
    }
    const fBone = bonesMap.get(`forearm${side}`);
    if (fBone) {
      const mh = createPartMidHandle(`mid_forearm${side}`, `upperArm${side}`, `forearm${side}`, -0.1, true);
      mh.position.set(0, -0.09, 0);
      fBone.add(mh);
      partHandles.push(mh);
      disposables.push(mh.geometry, mh.material as THREE.Material);
    }
    const tBone = bonesMap.get(`thigh${side}`);
    if (tBone) {
      const mh = createPartMidHandle(`mid_thigh${side}`, `thigh${side}`, null, -0.16, false);
      mh.position.set(0, -0.16, 0);
      tBone.add(mh);
      partHandles.push(mh);
      disposables.push(mh.geometry, mh.material as THREE.Material);
    }
    const sBone = bonesMap.get(`shin${side}`);
    if (sBone) {
      const mh = createPartMidHandle(`mid_shin${side}`, `thigh${side}`, `shin${side}`, -0.15, false);
      mh.position.set(0, -0.15, 0);
      sBone.add(mh);
      partHandles.push(mh);
      disposables.push(mh.geometry, mh.material as THREE.Material);
    }
  }

  const hipsHelper = createJointHandle('hips');
  hipsPivot.add(hipsHelper);
  jointHelpers.push(hipsHelper);
  disposables.push(hipsHelper.geometry, hipsHelper.material as THREE.Material);

  const boneHelpers = createSkeletonBoneLinks(rootGroup, bonesMap, disposables);
  const sculptMeshes = prepareSculptableMeshes(rootGroup);

  return {
    built: {
      rootGroup,
      bonesMap,
      jointHelpers,
      boneHelpers,
      partHandles,
      sculptMeshes,
      secondarySprings: [],
      hasSkeleton: true,
      skeletonProfile: profile,
      sourceObjectTemplate: normalizedTemplate,
      sourceModelName: rawName,
      dispose: () => {
        for (const d of disposables) d.dispose();
      },
    },
    bounds: {
      width: Number(finalSize.x.toFixed(2)),
      height: Number(finalSize.y.toFixed(2)),
      depth: Number(finalSize.z.toFixed(2)),
    },
    meshNames,
    existingBones,
  };
}

export async function loadUploadedCharacterModel(
  file: File,
  profile: CharacterBlueprint['rigProfile'] = 'biped-hero'
): Promise<{
  built: BuiltRigCharacter;
  bounds: { width: number; height: number; depth: number };
  meshNames: string[];
  existingBones: string[];
}> {
  const results = await loadUploadedCharactersFromFile(file, false, profile);
  return results[0];
}

export async function loadUploadedCharactersFromFile(
  file: File,
  splitMultiCharacters = false,
  profile: CharacterBlueprint['rigProfile'] = 'biped-hero'
): Promise<
  Array<{
    name: string;
    built: BuiltRigCharacter;
    bounds: { width: number; height: number; depth: number };
    meshNames: string[];
    existingBones: string[];
  }>
> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const buffer = await file.arrayBuffer();

  let loadedObject: THREE.Object3D;

  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buffer, '', (res) => resolve(res), reject);
    });
    loadedObject = gltf.scene;
  } else if (ext === 'obj') {
    const text = new TextDecoder().decode(buffer);
    const loader = new OBJLoader();
    loadedObject = loader.parse(text);
  } else if (ext === 'fbx') {
    const loader = new FBXLoader();
    loadedObject = loader.parse(buffer, '');
  } else {
    throw new Error(`Unsupported 3D format ".${ext}". Upload .glb, .gltf, .obj, or .fbx.`);
  }

  const baseName = file.name.replace(/\.[^.]+$/, '');

  let candidateContainer = loadedObject;
  while (
    candidateContainer.children.length === 1 &&
    !(candidateContainer.children[0] instanceof THREE.Mesh) &&
    candidateContainer.children[0].children.length > 0
  ) {
    candidateContainer = candidateContainer.children[0];
  }

  if (splitMultiCharacters) {
    const meshChildren = candidateContainer.children.filter((ch) => {
      let hasMesh = false;
      ch.traverse((n) => {
        if (n instanceof THREE.Mesh) hasMesh = true;
      });
      return hasMesh;
    });
    if (meshChildren.length >= 2) {
      return meshChildren.map((child, idx) => {
        const charName = child.name?.trim() || `${baseName}_${idx + 1}`;
        const wrapped = wrapObjectIntoBuiltRig(child, charName, profile);
        return { name: charName, ...wrapped };
      });
    }
  }

  const wrapped = wrapObjectIntoBuiltRig(loadedObject, baseName, profile);
  return [{ name: baseName, ...wrapped }];
}
