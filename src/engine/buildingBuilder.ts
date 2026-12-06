import * as THREE from 'three';
import type { BuildingBlueprint, StageBuildingInstance, StageMediaProp } from '../types/studio';

function createFacadeTexture(baseColor: string, accentColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle architectural panel seams
  ctx.strokeStyle = accentColor;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  for (let x = 0; x < 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function buildStageBuilding(instance: StageBuildingInstance): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = `building_${instance.id}`;
  group.visible = instance.visible;
  group.position.set(instance.position[0], instance.position[1], instance.position[2]);
  group.rotation.y = instance.rotationY;
  group.scale.setScalar(instance.scale);

  const disposables: Array<{ dispose: () => void }> = [];
  const bp: BuildingBlueprint = instance.blueprint;
  const { palette, footprint, floors, roofType, modules } = bp;

  const wallTex = createFacadeTexture(palette.wallPrimary, palette.trim);
  disposables.push(wallTex);

  const materials: Record<string, THREE.MeshStandardMaterial> = {
    wallPrimary: new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.78,
      metalness: 0.08,
    }),
    wallSecondary: new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.wallSecondary),
      roughness: 0.72,
      metalness: 0.12,
    }),
    roof: new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.roof),
      roughness: 0.55,
      metalness: 0.25,
    }),
    trim: new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.trim),
      roughness: 0.42,
      metalness: 0.45,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.glass),
      roughness: 0.12,
      metalness: 0.65,
      emissive: new THREE.Color(palette.glass),
      emissiveIntensity: 0.18,
    }),
    emissiveSign: new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.emissiveSign),
      emissive: new THREE.Color(palette.emissiveSign),
      emissiveIntensity: 1.5,
      roughness: 0.25,
    }),
  };

  Object.values(materials).forEach((m) => disposables.push(m));

  // Ground foundation plinth
  const fw = Math.max(1.8, Math.min(10, footprint.width || 4));
  const fd = Math.max(1.8, Math.min(10, footprint.depth || 3.5));
  const fh = Math.max(1.0, Math.min(2.6, footprint.floorHeight || 1.5));
  const totalHeight = Math.max(1.5, Math.min(14, (floors || 2) * fh));

  const plinthGeo = new THREE.BoxGeometry(fw + 0.4, 0.16, fd + 0.4);
  const plinth = new THREE.Mesh(plinthGeo, materials.trim);
  plinth.position.y = 0.08;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);
  disposables.push(plinthGeo);

  const hasMainVolume = modules.some((m) => m.kind === 'main-volume');
  if (!hasMainVolume) {
    const coreGeo = new THREE.BoxGeometry(fw, totalHeight, fd);
    const core = new THREE.Mesh(coreGeo, materials.wallPrimary);
    core.position.y = totalHeight / 2 + 0.16;
    core.castShadow = true;
    core.receiveShadow = true;
    group.add(core);
    disposables.push(coreGeo);
  }

  for (const mod of modules) {
    const w = Math.max(0.25, Math.min(10, mod.size[0] || 1));
    const h = Math.max(0.2, Math.min(14, mod.size[1] || 1));
    const d = Math.max(0.2, Math.min(10, mod.size[2] || 1));
    const mat = materials[mod.materialRole] || materials.wallPrimary;

    if (mod.kind === 'pillar-row') {
      const count = Math.max(2, Math.min(6, Math.round(w / 0.8)));
      const pGeo = new THREE.CylinderGeometry(0.11, 0.13, h, 10);
      disposables.push(pGeo);
      for (let i = 0; i < count; i++) {
        const px = -w / 2 + (i / Math.max(1, count - 1)) * w;
        const pillar = new THREE.Mesh(pGeo, mat);
        pillar.position.set(mod.position[0] + px, Math.max(h / 2, mod.position[1]), mod.position[2]);
        pillar.castShadow = true;
        group.add(pillar);
      }
      continue;
    }

    if (mod.kind === 'window-grid') {
      const cols = Math.max(2, Math.min(5, Math.round(w / 0.8)));
      const rows = Math.max(1, Math.min(4, Math.round(h / 1.1)));
      const paneGeo = new THREE.BoxGeometry((w * 0.72) / cols, (h * 0.65) / rows, 0.08);
      disposables.push(paneGeo);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const pane = new THREE.Mesh(paneGeo, materials.glass);
          const ox = -w * 0.35 + (c / Math.max(1, cols - 1)) * (w * 0.7);
          const oy = -h * 0.3 + (r / Math.max(1, rows - 1)) * (h * 0.6);
          pane.position.set(mod.position[0] + ox, Math.max(0.6, mod.position[1] + oy), mod.position[2]);
          pane.rotation.y = mod.rotationY || 0;
          group.add(pane);
        }
      }
      continue;
    }

    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(mod.position[0], Math.max(h / 2 + 0.1, mod.position[1]), mod.position[2]);
    mesh.rotation.y = mod.rotationY || 0;
    mesh.castShadow = mod.kind !== 'neon-sign';
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo);
  }

  // Roof Crown matching architectural roofType
  const roofY = totalHeight + 0.16;
  if (roofType === 'gabled') {
    const roofGeo = new THREE.ConeGeometry(Math.max(fw, fd) * 0.75, 1.25, 4);
    const roof = new THREE.Mesh(roofGeo, materials.roof);
    roof.position.y = roofY + 0.55;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    group.add(roof);
    disposables.push(roofGeo);
  } else if (roofType === 'pagoda-tiered') {
    for (let t = 0; t < 2; t++) {
      const scale = 1 - t * 0.28;
      const tierGeo = new THREE.ConeGeometry(Math.max(fw, fd) * 0.78 * scale, 0.55, 4);
      const tier = new THREE.Mesh(tierGeo, materials.roof);
      tier.position.y = roofY + 0.25 + t * 0.52;
      tier.rotation.y = Math.PI / 4;
      tier.castShadow = true;
      group.add(tier);
      disposables.push(tierGeo);
    }
  } else if (roofType === 'dome') {
    const domeGeo = new THREE.SphereGeometry(Math.min(fw, fd) * 0.42, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const dome = new THREE.Mesh(domeGeo, materials.roof);
    dome.position.y = roofY;
    dome.castShadow = true;
    group.add(dome);
    disposables.push(domeGeo);
  } else {
    const parapetGeo = new THREE.BoxGeometry(fw + 0.22, 0.22, fd + 0.22);
    const parapet = new THREE.Mesh(parapetGeo, materials.trim);
    parapet.position.y = roofY + 0.11;
    parapet.castShadow = true;
    group.add(parapet);
    disposables.push(parapetGeo);
  }

  return {
    group,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function buildStageMediaProp(prop: StageMediaProp): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = `prop_${prop.id}`;
  group.visible = prop.visible;
  group.position.set(prop.position[0], prop.position[1], prop.position[2]);
  group.rotation.y = prop.rotationY;
  group.scale.setScalar(prop.scale || 1);
  group.userData.stageBuildingId = prop.id;
  group.userData.stagePropId = prop.id;

  const disposables: Array<{ dispose: () => void }> = [];
  const w = Math.max(0.4, Math.min(4.5, prop.width || 1.4));
  const h = Math.max(0.4, Math.min(4.5, prop.height || 1.4));
  const d = Math.max(0.08, Math.min(1.5, prop.depth || 0.25));

  const tex = new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(tex);

  const mainMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: prop.shapeMode === 'holo-standee' ? 0.25 : 0.5,
    metalness: prop.shapeMode === 'extruded-crate' ? 0.25 : 0.12,
    side: THREE.DoubleSide,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.78,
    roughness: 0.28,
  });
  disposables.push(mainMat, frameMat);

  let mainMesh: THREE.Mesh;
  if (prop.shapeMode === 'sculpted-relief') {
    const geo = new THREE.PlaneGeometry(w, h, 36, 36);
    mainMesh = new THREE.Mesh(geo, mainMat);
    mainMesh.position.y = h / 2 + 0.14;
    mainMesh.castShadow = true;
    mainMesh.receiveShadow = true;
    disposables.push(geo);

    const backingGeo = new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.08);
    const backing = new THREE.Mesh(backingGeo, frameMat);
    backing.position.set(0, h / 2 + 0.14, -0.05);
    backing.castShadow = true;
    group.add(backing);
    disposables.push(backingGeo);
  } else if (prop.shapeMode === 'extruded-crate') {
    const geo = new THREE.BoxGeometry(w, h, Math.max(0.3, d));
    mainMesh = new THREE.Mesh(geo, mainMat);
    mainMesh.position.y = h / 2 + 0.06;
    mainMesh.castShadow = true;
    mainMesh.receiveShadow = true;
    disposables.push(geo);
  } else {
    const geo = new THREE.PlaneGeometry(w, h, 4, 4);
    mainMesh = new THREE.Mesh(geo, mainMat);
    mainMesh.position.y = h / 2 + 0.12;
    mainMesh.castShadow = true;
    disposables.push(geo);
  }

  mainMesh.userData.stageBuildingId = prop.id;
  mainMesh.userData.stagePropId = prop.id;
  group.add(mainMesh);

  // Pedestal base
  const plinthGeo = new THREE.CylinderGeometry(Math.max(w, d) * 0.45, Math.max(w, d) * 0.52, 0.1, 16);
  const plinth = new THREE.Mesh(plinthGeo, frameMat);
  plinth.position.y = 0.05;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  plinth.userData.stageBuildingId = prop.id;
  group.add(plinth);
  disposables.push(plinthGeo);

  // Hydrate image texture and apply luminance relief heightmap in browser
  if (typeof Image !== 'undefined' && typeof document !== 'undefined' && prop.imageDataUrl) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      tex.image = img;
      tex.needsUpdate = true;

      if (prop.shapeMode === 'sculpted-relief') {
        try {
          const c = document.createElement('canvas');
          c.width = 48;
          c.height = 48;
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, 48, 48);
            const px = ctx.getImageData(0, 0, 48, 48).data;
            const pos = mainMesh.geometry.attributes.position;
            const uv = mainMesh.geometry.attributes.uv;
            for (let i = 0; i < pos.count; i++) {
              const u = Math.max(0, Math.min(47, Math.floor(uv.getX(i) * 47)));
              const v = Math.max(0, Math.min(47, Math.floor((1 - uv.getY(i)) * 47)));
              const idx = (v * 48 + u) * 4;
              const lum = (0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2]) / 255;
              pos.setZ(i, lum * d);
            }
            pos.needsUpdate = true;
            mainMesh.geometry.computeVertexNormals();
          }
        } catch {
          // Safe ignore if pixel read is blocked
        }
      }
    };
    img.src = prop.imageDataUrl;
  }

  return {
    group,
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|mkv|avi|ogv|3gp|mpeg|mpg)$/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i;

export async function extractMediaPartsFromFile(
  file: File
): Promise<Array<{ data: string; mimeType: string; previewUrl: string }>> {
  const isImage = file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name);
  const isVideo = file.type.startsWith('video/') || VIDEO_EXT_RE.test(file.name);

  if (isImage) {
    const rawUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });
    // Downscale into crisp max-512px JPEG preview so Firestore sync stays compact and fast
    const compactUrl = await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 512;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const cw = Math.max(32, Math.round((img.width || 256) * scale));
        const ch = Math.max(32, Math.round((img.height || 256) * scale));
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const ctx = c.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        resolve(c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => resolve(rawUrl);
      img.src = rawUrl;
    });
    const base64 = compactUrl.split(',')[1] || '';
    const mimeType = compactUrl.startsWith('data:image/jpeg') ? 'image/jpeg' : file.type || 'image/png';
    return [{ data: base64, mimeType, previewUrl: compactUrl }];
  }

  if (isVideo) {
    const videoUrl = URL.createObjectURL(file);
    try {
      const video = document.createElement('video');
      video.src = videoUrl;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';

      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          reject(new Error(`Video format "${file.name}" timed out while decoding in browser.`));
        }, 8000);
        video.onloadeddata = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.onloadedmetadata = () => {
          if (video.readyState >= 2) {
            window.clearTimeout(timer);
            resolve();
          }
        };
        video.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error(`Browser could not decode "${file.name}". Try MP4/WebM/MOV (H.264/VP9).`));
        };
      });

      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1.5;
      const timestamps = [duration * 0.15, duration * 0.5, duration * 0.85];
      const canvas = document.createElement('canvas');
      const vw = video.videoWidth || 640;
      const vh = video.videoHeight || 360;
      const targetW = Math.min(512, vw);
      const targetH = Math.max(64, Math.round(targetW * (vh / Math.max(1, vw))));
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d')!;

      const frames: Array<{ data: string; mimeType: string; previewUrl: string }> = [];
      for (const t of timestamps) {
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 1200);
          video.onseeked = () => {
            window.clearTimeout(timer);
            resolve();
          };
          try {
            video.currentTime = Math.min(duration, Math.max(0, t));
          } catch {
            window.clearTimeout(timer);
            resolve();
          }
        });
        ctx.drawImage(video, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        frames.push({
          data: dataUrl.split(',')[1] || '',
          mimeType: 'image/jpeg',
          previewUrl: dataUrl,
        });
      }
      return frames;
    } finally {
      URL.revokeObjectURL(videoUrl);
    }
  }

  throw new Error('Please upload any image (.png, .jpg, .webp) or video (.mp4, .webm, .mov, .mkv, .avi).');
}
