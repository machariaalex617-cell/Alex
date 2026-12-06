import type { ArmorTexturePreset, ClothTexturePreset } from '../types/studio';

export const CLOTH_PRESETS: Array<{ id: ClothTexturePreset; label: string }> = [
  { id: 'woven-matte', label: 'Woven Linen' },
  { id: 'denim-twill', label: 'Denim Twill' },
  { id: 'silk-satin', label: 'Silk Satin' },
  { id: 'knit-wool', label: 'Knit Wool' },
  { id: 'cyber-hex', label: 'Cyber Hex' },
  { id: 'plaid-tartan', label: 'Plaid Tartan' },
  { id: 'sakura-kimono', label: 'Sakura Silk' },
];

export const ARMOR_PRESETS: Array<{ id: ArmorTexturePreset; label: string }> = [
  { id: 'brushed-steel', label: 'Brushed Steel' },
  { id: 'carbon-kevlar', label: 'Carbon Kevlar' },
  { id: 'gold-filigree', label: 'Gold Filigree' },
  { id: 'obsidian-plate', label: 'Obsidian Plate' },
  { id: 'titanium-hex', label: 'Titanium Hex' },
  { id: 'mecha-panel', label: 'Mecha Panel' },
];
