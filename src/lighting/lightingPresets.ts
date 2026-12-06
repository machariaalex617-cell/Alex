import * as THREE from 'three';
import type { StageLightingConfig } from '../types/studio';

export type LightingPreset = 'studio' | 'sunset' | 'cyber';

export interface ResolvedLightingColors {
  keyColor: number;
  fillColor: number;
  fillIntensity: number;
  rimColor: number;
  ambientSky: number;
  ambientGround: number;
  ambientIntensity: number;
}

export function resolveLightingPresetColors(preset: LightingPreset): ResolvedLightingColors {
  if (preset === 'sunset') {
    return {
      keyColor: 0xffd2a1,
      fillColor: 0xa78bfa,
      fillIntensity: 0.72,
      rimColor: 0xf97316,
      ambientSky: 0xfecdd3,
      ambientGround: 0x3b2638,
      ambientIntensity: 0.85,
    };
  }
  if (preset === 'cyber') {
    return {
      keyColor: 0x67e8f9,
      fillColor: 0xe879f9,
      fillIntensity: 0.9,
      rimColor: 0x22d3ee,
      ambientSky: 0x38bdf8,
      ambientGround: 0x1e1b4b,
      ambientIntensity: 0.9,
    };
  }
  return {
    keyColor: 0xfff8eb,
    fillColor: 0x93c5fd,
    fillIntensity: 0.82,
    rimColor: 0xfbbf24,
    ambientSky: 0xf8fafc,
    ambientGround: 0x1e293b,
    ambientIntensity: 1.0,
  };
}

export function applyLightingConfigToScene(
  cfg: StageLightingConfig,
  hemiLight: THREE.HemisphereLight,
  keyLight: THREE.DirectionalLight,
  fillLight: THREE.DirectionalLight,
  rimLight: THREE.DirectionalLight
): void {
  const palette = resolveLightingPresetColors(cfg.preset);
  keyLight.color.setHex(palette.keyColor);
  fillLight.color.setHex(palette.fillColor);
  rimLight.color.setHex(palette.rimColor);
  hemiLight.color.setHex(palette.ambientSky);
  hemiLight.groundColor.setHex(palette.ambientGround);
  hemiLight.intensity = palette.ambientIntensity;
  fillLight.intensity = palette.fillIntensity;

  const azRad = THREE.MathUtils.degToRad(cfg.sunAzimuthDeg ?? 38);
  const elRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(cfg.sunElevationDeg ?? 48, 8, 86));
  const dist = 6.5;
  keyLight.position.set(
    Math.cos(elRad) * Math.sin(azRad) * dist,
    Math.sin(elRad) * dist,
    Math.cos(elRad) * Math.cos(azRad) * dist
  );

  const shadowDark = THREE.MathUtils.clamp(cfg.shadowDarkness ?? 0.65, 0.1, 0.98);
  keyLight.intensity = THREE.MathUtils.clamp(cfg.keyIntensity ?? 2.2, 0.2, 3.8);
  rimLight.intensity = THREE.MathUtils.clamp(cfg.rimIntensity ?? 1.4, 0, 3.0);

  if (cfg.shadowMode === 'off') {
    keyLight.castShadow = false;
  } else {
    keyLight.castShadow = true;
    if (cfg.shadowMode === 'crisp-anime') {
      keyLight.shadow.radius = 0.6;
      keyLight.intensity = Math.max(keyLight.intensity, 2.35);
      fillLight.intensity = Math.max(0.28, palette.fillIntensity * (1 - shadowDark * 0.65));
      hemiLight.intensity = Math.max(0.45, palette.ambientIntensity * (1 - shadowDark * 0.45));
    } else if (cfg.shadowMode === 'dramatic-noir') {
      keyLight.shadow.radius = 1.6;
      keyLight.intensity = Math.max(keyLight.intensity, 2.7);
      fillLight.intensity = Math.max(0.16, palette.fillIntensity * (1 - shadowDark * 0.8));
      hemiLight.intensity = Math.max(0.28, palette.ambientIntensity * (1 - shadowDark * 0.65));
    } else {
      keyLight.shadow.radius = 2.6;
      fillLight.intensity = Math.max(0.35, palette.fillIntensity * (1.15 - shadowDark * 0.45));
      hemiLight.intensity = Math.max(0.55, palette.ambientIntensity * (1.1 - shadowDark * 0.3));
    }
  }
}
