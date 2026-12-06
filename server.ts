import 'dotenv/config';
import fs from 'fs';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const OWNER_EMAIL = 'machariaalex617@gmail.com';

// Initialize Firebase Admin SDK strictly for ID Token verification (no IAM required)
try {
  if (getApps().length === 0) {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const cfg = fs.existsSync(cfgPath)
      ? (JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string })
      : {};
    initializeApp({
      projectId: cfg.projectId || process.env.GOOGLE_CLOUD_PROJECT || undefined,
    });
  }
} catch (err) {
  console.warn('Firebase Admin init warning:', err);
}

// Shared Gemini SDK client (Server-Side Only)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const MODEL_NAME = 'gemini-4-hydrogen';

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

function requireGeminiKey(res: express.Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to use Gemini AI features.',
    });
    return false;
  }
  return true;
}

async function verifyOwnerRequest(
  req: express.Request,
  res: express.Response
): Promise<{ uid: string; email: string } | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Owner authentication token required.' });
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Owner authentication token required.' });
    return null;
  }
  try {
    const decoded = await getAuth().verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    if (email !== OWNER_EMAIL || decoded.email_verified !== true) {
      res.status(403).json({ error: 'Access restricted to the verified studio owner.' });
      return null;
    }
    return { uid: decoded.uid, email };
  } catch (err) {
    console.warn('Owner token verification failed:', err);
    res.status(401).json({ error: 'Invalid or expired authentication session. Please sign in again.' });
    return null;
  }
}

function ensureWavDataUrl(base64Audio: string, mimeType?: string): string {
  const buf = Buffer.from(base64Audio, 'base64');
  // If already a valid RIFF/WAV or encoded MP3/OGG/WEBM container, return directly
  const isRiff = buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF';
  const normalizedMime = (mimeType || '').toLowerCase();
  if (isRiff) {
    return `data:audio/wav;base64,${base64Audio}`;
  }
  if (normalizedMime.includes('mp3') || normalizedMime.includes('mpeg') || normalizedMime.includes('ogg') || normalizedMime.includes('webm')) {
    return `data:${normalizedMime};base64,${base64Audio}`;
  }
  // Wrap headerless linear PCM (24kHz mono 16-bit LE) from Gemini TTS in a standard 44-byte RIFF/WAV header
  let sampleRate = 24000;
  const rateMatch = normalizedMime.match(/rate=(\d+)/);
  if (rateMatch) {
    const parsedRate = Number(rateMatch[1]);
    if (Number.isFinite(parsedRate) && parsedRate >= 8000 && parsedRate <= 96000) {
      sampleRate = parsedRate;
    }
  }
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + buf.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(buf.length, 40);
  const wavBuf = Buffer.concat([header, buf]);
  return `data:audio/wav;base64,${wavBuf.toString('base64')}`;
}

function parseJsonSafe<T>(text: string | undefined, fallbackMsg: string): T {
  if (!text) {
    throw new Error(fallbackMsg);
  }
  const cleaned = text.trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
  return JSON.parse(cleaned) as T;
}

// --- Real-Time Collaboration WebSocket Room State ---
interface RoomParticipant {
  ws: WebSocket;
  clientId: string;
  uid: string;
  displayName: string;
  device: 'desktop' | 'mobile';
  color: string;
  frame: number;
  isAlive: boolean;
}

const rooms = new Map<string, Map<string, RoomParticipant>>();
const roomLatestState = new Map<string, { frame: number; updatedAt: number; senderName: string }>();

function broadcastToRoom(
  projectId: string,
  payload: Record<string, unknown>,
  excludeClientId?: string
): void {
  const room = rooms.get(projectId);
  if (!room) return;
  const serialized = JSON.stringify(payload);
  for (const [cid, participant] of room.entries()) {
    if (cid === excludeClientId) continue;
    if (participant.ws.readyState === WebSocket.OPEN) {
      participant.ws.send(serialized);
    }
  }
}

function broadcastPresence(projectId: string): void {
  const room = rooms.get(projectId);
  if (!room) return;
  const members = Array.from(room.values()).map((p) => ({
    clientId: p.clientId,
    uid: p.uid,
    displayName: p.displayName,
    device: p.device,
    color: p.color,
    frame: p.frame,
  }));
  broadcastToRoom(projectId, {
    type: 'presence:update',
    projectId,
    members,
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));
  app.use(express.static(path.resolve(__dirname, 'public')));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
      activeRooms: rooms.size,
      timestamp: Date.now(),
    });
  });

  // Owner-Only ChatGPT Status & Proxy (strictly locked to verified studio owner)
  app.get('/api/owner/status', async (req, res) => {
    const owner = await verifyOwnerRequest(req, res);
    if (!owner) return;
    res.json({
      authorized: true,
      ownerEmail: owner.email,
      hasOpenAIKey: Boolean(process.env.OPENAI_API_KEY),
    });
  });

  app.post('/api/owner/chatgpt', async (req, res) => {
    const owner = await verifyOwnerRequest(req, res);
    if (!owner) return;

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'OPENAI_API_KEY is not configured. Add OPENAI_API_KEY in AI Studio Settings > Secrets to enable your Owner ChatGPT assistant.',
      });
      return;
    }

    try {
      const { messages, model, action, sceneContext, durationFrames, boneIds } = req.body as {
        messages?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
        model?: string;
        action?: 'chat' | 'character' | 'motion';
        sceneContext?: string;
        durationFrames?: number;
        boneIds?: string[];
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'Messages array is required.' });
        return;
      }

      const allowedModels = ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1', 'gpt-4.1-mini'];
      const chosenModel = allowedModels.includes(model || '') ? model! : 'gpt-4o-mini';
      const chosenAction = action || 'chat';

      let systemPrompt =
        'You are the owner-only ChatGPT creative director inside Axumi Forge Studio (a 3D character, rigging, sculpting, keyframe animation, and stage suite). Be concise, practical, and directly helpful.';
      if (sceneContext) {
        systemPrompt += `\nCurrent Studio Scene State: ${sceneContext.slice(0, 1200)}`;
      }

      if (chosenAction === 'character') {
        systemPrompt = `You are designing a 3D stylized character/creature/tree blueprint for Axumi Forge Studio.
Respond ONLY with raw JSON matching:
{
  "name": "Short Name",
  "archetype": "Species/Role",
  "style": "Niji Anime",
  "materialFinish": "cel-shaded" | "pbr-metallic" | "matte-vinyl" | "arcane-glow",
  "palette": { "primary": "#hex", "secondary": "#hex", "accent": "#hex", "skin": "#hex", "hair": "#hex", "emissive": "#hex" },
  "proportions": { "heightScale": 1.0, "headScale": 1.0, "torsoWidth": 1.0, "shoulderWidth": 1.0, "limbLength": 1.0 },
  "headgear": "none" | "fox-ears" | "horns" | "wizard-hat" | "mecha-crest" | "halo" | "visor-helm" | "cat-ears",
  "backAccessory": "none" | "cape" | "scarf" | "jetpack" | "wings" | "katana-sheath" | "floating-ring",
  "weapon": "none" | "katana" | "staff" | "shield" | "energy-blade",
  "hairStyle": "spiky" | "bob" | "twin-tails" | "ponytail" | "slicked" | "hooded",
  "rigProfile": "biped-hero" | "chibi-stylized" | "mecha-heavy" | "agile-acrobat" | "quadruped-beast" | "winged-creature" | "living-tree" | "fantasy-entity"
}`;
      } else if (chosenAction === 'motion') {
        const maxFrame = Math.min(Math.max(Number(durationFrames || 60), 24), 240);
        const validBones =
          boneIds && boneIds.length > 0
            ? boneIds
            : ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'forearmL', 'upperArmR', 'forearmR', 'thighL', 'shinL', 'thighR', 'shinR'];
        systemPrompt = `You are generating 3D keyframe animation data for Axumi Forge Studio over frames 0..${maxFrame}.
Available boneIds: ${validBones.join(', ')}.
Respond ONLY with raw JSON matching:
{
  "clipName": "Motion Name",
  "interpolation": "cubic" | "easeInOut" | "overshoot" | "linear",
  "keyframes": [
    {
      "frame": 0,
      "rootOffset": [0, 0, 0],
      "boneRotations": [{ "boneId": "hips", "rx": 0, "ry": 0, "rz": 0 }]
    }
  ]
}
Include 5 to 8 keyframes from 0 to ${maxFrame}.`;
      }

      const sanitizedMessages = messages
        .slice(-12)
        .filter((m) => m && typeof m.content === 'string' && m.content.trim())
        .map((m) => ({
          role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
          content: m.content.trim().slice(0, 4000),
        }));

      const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: chosenModel,
          temperature: chosenAction === 'chat' ? 0.7 : 0.4,
          ...(chosenAction !== 'chat' ? { response_format: { type: 'json_object' } } : {}),
          messages: [{ role: 'system', content: systemPrompt }, ...sanitizedMessages],
        }),
      });

      const payload = (await upstream.json()) as {
        error?: { message?: string };
        choices?: Array<{ message?: { content?: string } }>;
      };
      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: payload?.error?.message || `OpenAI API returned HTTP ${upstream.status}`,
        });
        return;
      }

      const content = payload.choices?.[0]?.message?.content || '';
      if (chosenAction === 'character') {
        const blueprint = parseJsonSafe<Record<string, unknown>>(content, 'ChatGPT returned empty character JSON.');
        res.json({ action: 'character', blueprint, reply: `Spawned "${String(blueprint.name || 'Character')}" via ChatGPT (${chosenModel}).` });
        return;
      }
      if (chosenAction === 'motion') {
        const motion = parseJsonSafe<Record<string, unknown>>(content, 'ChatGPT returned empty motion JSON.');
        res.json({ action: 'motion', motion, reply: `Generated "${String(motion.clipName || 'Motion')}" keyframes via ChatGPT (${chosenModel}).` });
        return;
      }

      res.json({ action: 'chat', reply: content, model: chosenModel });
    } catch (err) {
      console.error('Owner ChatGPT route failed:', err);
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  // 1. Niji-Style Prompt-to-3D Character Generator
  app.post('/api/ai/generate-character', async (req, res) => {
    try {
      if (!requireGeminiKey(res)) return;
      const { prompt, style } = req.body as { prompt?: string; style?: string };
      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Prompt is required.' });
        return;
      }

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Design an articulated 3D stylized subject blueprint inspired by: "${prompt.trim()}" in the visual aesthetic "${style || 'Niji Anime'}".
The subject can be a humanoid, an animal (quadruped-beast or winged-creature), a tree/plant (living-tree), an Earth object, or a fantasy creature/entity (fantasy-entity).
Pick the exact matching rigProfile:
- "quadruped-beast" for four-legged animals (wolves, dogs, cats, horses, deer, bears, tigers, quadruped dragons)
- "winged-creature" for birds, eagles, owls, phoenixes, winged dragons, griffins
- "living-tree" for trees, sakura, oaks, willows, plants, ents, botanical spirits
- "fantasy-entity" for floating golems, elementals, crystals, magic staffs/constructs, Earth machines/vehicles
- "biped-hero" / "chibi-stylized" / "mecha-heavy" / "agile-acrobat" for humanoids.
Choose vivid harmonious hex colors (for trees: primary=bark brown, secondary=leaf/blossom foliage, emissive=glow), fitting armor/facial styles, and balanced proportions.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: 'Short subject name (2-3 words)' },
              archetype: { type: Type.STRING, description: 'Species, class, or type' },
              style: { type: Type.STRING, description: 'Visual style label' },
              materialFinish: {
                type: Type.STRING,
                enum: ['cel-shaded', 'pbr-metallic', 'matte-vinyl', 'arcane-glow'],
              },
              palette: {
                type: Type.OBJECT,
                properties: {
                  primary: { type: Type.STRING },
                  secondary: { type: Type.STRING },
                  accent: { type: Type.STRING },
                  skin: { type: Type.STRING },
                  hair: { type: Type.STRING },
                  emissive: { type: Type.STRING },
                },
                required: ['primary', 'secondary', 'accent', 'skin', 'hair', 'emissive'],
              },
              proportions: {
                type: Type.OBJECT,
                properties: {
                  heightScale: { type: Type.NUMBER },
                  headScale: { type: Type.NUMBER },
                  torsoWidth: { type: Type.NUMBER },
                  shoulderWidth: { type: Type.NUMBER },
                  limbLength: { type: Type.NUMBER },
                },
                required: ['heightScale', 'headScale', 'torsoWidth', 'shoulderWidth', 'limbLength'],
              },
              headgear: {
                type: Type.STRING,
                enum: ['none', 'fox-ears', 'horns', 'wizard-hat', 'mecha-crest', 'halo', 'visor-helm', 'cat-ears'],
              },
              backAccessory: {
                type: Type.STRING,
                enum: ['none', 'cape', 'scarf', 'jetpack', 'wings', 'katana-sheath', 'floating-ring'],
              },
              weapon: {
                type: Type.STRING,
                enum: ['none', 'katana', 'staff', 'shield', 'energy-blade'],
              },
              hairStyle: {
                type: Type.STRING,
                enum: ['spiky', 'bob', 'twin-tails', 'ponytail', 'slicked', 'hooded'],
              },
              rigProfile: {
                type: Type.STRING,
                enum: [
                  'biped-hero',
                  'chibi-stylized',
                  'mecha-heavy',
                  'agile-acrobat',
                  'quadruped-beast',
                  'winged-creature',
                  'living-tree',
                  'fantasy-entity',
                ],
              },
              armor: {
                type: Type.OBJECT,
                properties: {
                  preset: {
                    type: Type.STRING,
                    enum: ['brushed-steel', 'carbon-kevlar', 'gold-filigree', 'obsidian-plate', 'titanium-hex', 'mecha-panel'],
                  },
                  metalness: { type: Type.NUMBER },
                  roughness: { type: Type.NUMBER },
                  tiling: { type: Type.NUMBER },
                  armorPlatedTorso: { type: Type.BOOLEAN },
                },
              },
            },
            required: [
              'name',
              'archetype',
              'style',
              'materialFinish',
              'palette',
              'proportions',
              'headgear',
              'backAccessory',
              'weapon',
              'hairStyle',
              'rigProfile',
            ],
          },
        },
      });

      const blueprint = parseJsonSafe<Record<string, unknown>>(
        response.text,
        'Gemini returned an empty character blueprint.'
      );
      res.json({ blueprint });
    } catch (err) {
      console.error('Character generation failed:', err);
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  // 2. AI-Assisted Auto-Rigging
  app.post('/api/ai/auto-rig', async (req, res) => {
    try {
      if (!requireGeminiKey(res)) return;
      const { modelName, bounds, meshNames, existingBones, sourceType } = req.body as {
        modelName?: string;
        bounds?: { width: number; height: number; depth: number };
        meshNames?: string[];
        existingBones?: string[];
        sourceType?: string;
      };

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Analyze this 3D character and produce an AI-assisted humanoid skeletal rig & IK configuration.
Model: ${modelName || 'Custom Character'} (${sourceType || 'uploaded-model'})
Bounds: ${JSON.stringify(bounds || { width: 0.9, height: 1.8, depth: 0.5 })}
Meshes: ${JSON.stringify((meshNames || []).slice(0, 24))}
Existing Bones: ${JSON.stringify((existingBones || []).slice(0, 32))}

Return optimal joint constraints, symmetry pairs, stiffness for smooth mobile interpolation, IK chains, and concise rigging notes.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              rigProfile: {
                type: Type.STRING,
                enum: [
                  'biped-hero',
                  'chibi-stylized',
                  'mecha-heavy',
                  'agile-acrobat',
                  'quadruped-beast',
                  'winged-creature',
                  'living-tree',
                  'fantasy-entity',
                ],
              },
              riggingNotes: { type: Type.STRING },
              ikChains: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    targetBone: { type: Type.STRING },
                    chainBones: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: ['name', 'targetBone', 'chainBones'],
                },
              },
              boneConstraints: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    boneId: { type: Type.STRING },
                    maxAngleDeg: { type: Type.NUMBER },
                    damping: { type: Type.NUMBER },
                    symmetryPair: { type: Type.STRING },
                  },
                  required: ['boneId', 'maxAngleDeg', 'damping', 'symmetryPair'],
                },
              },
            },
            required: ['rigProfile', 'riggingNotes', 'ikChains', 'boneConstraints'],
          },
        },
      });

      const rigResult = parseJsonSafe<Record<string, unknown>>(
        response.text,
        'Gemini returned an empty auto-rig configuration.'
      );
      res.json({ rigResult });
    } catch (err) {
      console.error('Auto-rig failed:', err);
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  // 3. AI Keyframe Motion Generator (Smooth Mobile Interpolation)
  app.post('/api/ai/generate-motion', async (req, res) => {
    try {
      if (!requireGeminiKey(res)) return;
      const { prompt, durationFrames, boneIds, characterStyle } = req.body as {
        prompt?: string;
        durationFrames?: number;
        boneIds?: string[];
        characterStyle?: string;
      };

      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'Motion prompt is required.' });
        return;
      }

      const maxFrame = Math.min(Math.max(Number(durationFrames || 60), 24), 240);
      const validBones = boneIds && boneIds.length > 0
        ? boneIds
        : [
            'hips', 'spine', 'chest', 'neck', 'head',
            'upperArmL', 'forearmL', 'upperArmR', 'forearmR',
            'thighL', 'shinL', 'thighR', 'shinR',
          ];

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Generate a smooth, physically grounded 3D keyframe animation for "${prompt.trim()}" on a ${characterStyle || 'stylized'} character.
Frame range: 0 to ${maxFrame}. Produce 5 to 8 well-spaced keyframes (always including frame 0 and frame ${maxFrame}) with anticipation, apex, and follow-through.
Available boneIds: ${validBones.join(', ')}.
Rotations (rx, ry, rz) are in radians (typically between -1.6 and 1.6). rootOffset [x, y, z] shifts hips in meters (y=0 is ground).`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              clipName: { type: Type.STRING },
              interpolation: {
                type: Type.STRING,
                enum: ['cubic', 'easeInOut', 'overshoot', 'linear'],
              },
              keyframes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    frame: { type: Type.INTEGER },
                    rootOffset: {
                      type: Type.ARRAY,
                      items: { type: Type.NUMBER },
                    },
                    boneRotations: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          boneId: { type: Type.STRING },
                          rx: { type: Type.NUMBER },
                          ry: { type: Type.NUMBER },
                          rz: { type: Type.NUMBER },
                        },
                        required: ['boneId', 'rx', 'ry', 'rz'],
                      },
                    },
                  },
                  required: ['frame', 'rootOffset', 'boneRotations'],
                },
              },
            },
            required: ['clipName', 'interpolation', 'keyframes'],
          },
        },
      });

      const motion = parseJsonSafe<Record<string, unknown>>(
        response.text,
        'Gemini returned empty motion keyframes.'
      );
      res.json({ motion });
    } catch (err) {
      console.error('Motion generation failed:', err);
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  // 4. Image / Video to 3D Building Generator
  app.post('/api/ai/generate-building', async (req, res) => {
    try {
      if (!requireGeminiKey(res)) return;
      const { mediaParts, prompt, style } = req.body as {
        mediaParts?: Array<{ data: string; mimeType: string }>;
        prompt?: string;
        style?: string;
      };

      if ((!mediaParts || mediaParts.length === 0) && (!prompt || !prompt.trim())) {
        res.status(400).json({ error: 'Upload an image/video or provide a building description.' });
        return;
      }

      const parts: Array<{ inlineData: { data: string; mimeType: string } } | { text: string }> = [];
      for (const media of (mediaParts || []).slice(0, 4)) {
        if (media?.data && media?.mimeType) {
          parts.push({
            inlineData: {
              data: media.data,
              mimeType: media.mimeType,
            },
          });
        }
      }

      parts.push({
        text: `Reconstruct the building(s) or architectural structure shown in the uploaded image(s)/video frames into a modular 3D Building Blueprint for a 3D animation stage.
User note: "${(prompt || '').trim() || 'Match the architecture in the uploaded reference.'}"
Target rendering style: "${style || 'Stylized 3D Studio'}".
Decompose the building into 6 to 16 crisp modular 3D architectural parts (main volumes, wings, towers, pillars, doorway, window grids, balconies, awnings, rooftop units, neon signs) centered around x=0, z=0, with ground at y=0. Keep width and depth roughly 2.5 to 8 meters and floorHeight around 1.2 to 2.2 meters so it fits harmoniously behind/around a 1.8m character.`,
      });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              architecturalStyle: { type: Type.STRING },
              floors: { type: Type.INTEGER },
              footprint: {
                type: Type.OBJECT,
                properties: {
                  width: { type: Type.NUMBER },
                  depth: { type: Type.NUMBER },
                  floorHeight: { type: Type.NUMBER },
                },
                required: ['width', 'depth', 'floorHeight'],
              },
              roofType: {
                type: Type.STRING,
                enum: ['flat-parapet', 'gabled', 'pagoda-tiered', 'dome', 'sawtooth-industrial'],
              },
              palette: {
                type: Type.OBJECT,
                properties: {
                  wallPrimary: { type: Type.STRING },
                  wallSecondary: { type: Type.STRING },
                  roof: { type: Type.STRING },
                  trim: { type: Type.STRING },
                  glass: { type: Type.STRING },
                  emissiveSign: { type: Type.STRING },
                },
                required: ['wallPrimary', 'wallSecondary', 'roof', 'trim', 'glass', 'emissiveSign'],
              },
              modules: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    kind: {
                      type: Type.STRING,
                      enum: [
                        'main-volume',
                        'wing',
                        'tower',
                        'awning',
                        'balcony',
                        'window-grid',
                        'doorway',
                        'rooftop-unit',
                        'neon-sign',
                        'pillar-row',
                      ],
                    },
                    position: {
                      type: Type.ARRAY,
                      items: { type: Type.NUMBER },
                    },
                    size: {
                      type: Type.ARRAY,
                      items: { type: Type.NUMBER },
                    },
                    rotationY: { type: Type.NUMBER },
                    materialRole: {
                      type: Type.STRING,
                      enum: ['wallPrimary', 'wallSecondary', 'roof', 'trim', 'glass', 'emissiveSign'],
                    },
                  },
                  required: ['kind', 'position', 'size', 'rotationY', 'materialRole'],
                },
              },
            },
            required: ['name', 'architecturalStyle', 'floors', 'footprint', 'roofType', 'palette', 'modules'],
          },
        },
      });

      const building = parseJsonSafe<Record<string, unknown>>(
        response.text,
        'Gemini returned an empty building blueprint.'
      );
      res.json({ building });
    } catch (err) {
      console.error('Building generation failed:', err);
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  // 4b. Image / Video to 3D Subject (Character, Animal/Tree/Fantasy, Stage 3D Relief Prop, or Video Motion)
  app.post('/api/ai/media-to-3d', async (req, res) => {
    try {
      if (!requireGeminiKey(res)) return;
      const { mediaParts, prompt, mode, boneIds, durationFrames } = req.body as {
        mediaParts?: Array<{ data: string; mimeType: string }>;
        prompt?: string;
        mode?: 'character' | 'prop' | 'motion';
        boneIds?: string[];
        durationFrames?: number;
      };

      if (!mediaParts || mediaParts.length === 0) {
        res.status(400).json({ error: 'Upload an image or video first.' });
        return;
      }

      const parts: Array<{ inlineData: { data: string; mimeType: string } } | { text: string }> = [];
      for (const media of mediaParts.slice(0, 4)) {
        if (media?.data && media?.mimeType) {
          parts.push({ inlineData: { data: media.data, mimeType: media.mimeType } });
        }
      }

      const targetMode = mode || 'character';

      if (targetMode === 'prop') {
        parts.push({
          text: `Analyze the uploaded image or video frame to turn it into a 3D stage object/prop.
User note: "${(prompt || '').trim() || 'Match the uploaded subject cleanly.'}"
Choose the best shapeMode:
- "sculpted-relief" for characters, animals, trees, faces, artifacts, shields, or organic reliefs
- "holo-standee" for crisp signs, banners, magical portals, or posters
- "extruded-crate" for boxes, machines, vehicles, furniture, or blocky props.
Return width (0.8..3.0), height (0.8..3.0), and depth (0.12..0.8) in meters.`,
        });

        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: { parts },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                shapeMode: {
                  type: Type.STRING,
                  enum: ['sculpted-relief', 'holo-standee', 'extruded-crate'],
                },
                width: { type: Type.NUMBER },
                height: { type: Type.NUMBER },
                depth: { type: Type.NUMBER },
              },
              required: ['name', 'shapeMode', 'width', 'height', 'depth'],
            },
          },
        });
        const propSpec = parseJsonSafe<Record<string, unknown>>(
          response.text,
          'Gemini returned empty 3D prop metadata.'
        );
        res.json({ mode: 'prop', propSpec, prop: propSpec });
        return;
      }

      if (targetMode === 'motion') {
        const maxFrame = Math.min(Math.max(Number(durationFrames || 60), 24), 240);
        const validBones =
          boneIds && boneIds.length > 0
            ? boneIds
            : [
                'hips', 'spine', 'chest', 'neck', 'head',
                'upperArmL', 'forearmL', 'upperArmR', 'forearmR',
                'thighL', 'shinL', 'thighR', 'shinR',
              ];

        parts.push({
          text: `Observe the sequence of uploaded video frames or reference pose image and extract 5 to 8 smooth 3D keyframe poses over frames 0..${maxFrame}.
User note: "${(prompt || '').trim() || 'Match the motion shown across frames.'}"
Available boneIds: ${validBones.join(', ')}. Rotations (rx, ry, rz) in radians (-1.8..1.8), rootOffset [x, y, z] in meters.`,
        });

        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: { parts },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                clipName: { type: Type.STRING },
                interpolation: {
                  type: Type.STRING,
                  enum: ['cubic', 'easeInOut', 'overshoot', 'linear'],
                },
                keyframes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      frame: { type: Type.INTEGER },
                      rootOffset: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                      boneRotations: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            boneId: { type: Type.STRING },
                            rx: { type: Type.NUMBER },
                            ry: { type: Type.NUMBER },
                            rz: { type: Type.NUMBER },
                          },
                          required: ['boneId', 'rx', 'ry', 'rz'],
                        },
                      },
                    },
                    required: ['frame', 'rootOffset', 'boneRotations'],
                  },
                },
              },
              required: ['clipName', 'interpolation', 'keyframes'],
            },
          },
        });
        const motion = parseJsonSafe<Record<string, unknown>>(
          response.text,
          'Gemini returned empty video motion keyframes.'
        );
        res.json({ mode: 'motion', motion });
        return;
      }

      // Default mode === 'character' (transforms any image/video of a person, animal, tree, or fantasy being into an articulated 3D blueprint)
      parts.push({
        text: `Transform the subject shown in the uploaded image(s)/video frames into a full articulated 3D blueprint (can be humanoid, animal/quadruped-beast, winged-creature, living-tree, or fantasy-entity).
User note: "${(prompt || '').trim() || 'Faithfully capture colors, proportions, armor/cloth, and species/silhouette.'}"`,
      });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              archetype: { type: Type.STRING },
              style: { type: Type.STRING },
              materialFinish: {
                type: Type.STRING,
                enum: ['cel-shaded', 'pbr-metallic', 'matte-vinyl', 'arcane-glow'],
              },
              palette: {
                type: Type.OBJECT,
                properties: {
                  primary: { type: Type.STRING },
                  secondary: { type: Type.STRING },
                  accent: { type: Type.STRING },
                  skin: { type: Type.STRING },
                  hair: { type: Type.STRING },
                  emissive: { type: Type.STRING },
                },
                required: ['primary', 'secondary', 'accent', 'skin', 'hair', 'emissive'],
              },
              proportions: {
                type: Type.OBJECT,
                properties: {
                  heightScale: { type: Type.NUMBER },
                  headScale: { type: Type.NUMBER },
                  torsoWidth: { type: Type.NUMBER },
                  shoulderWidth: { type: Type.NUMBER },
                  limbLength: { type: Type.NUMBER },
                },
                required: ['heightScale', 'headScale', 'torsoWidth', 'shoulderWidth', 'limbLength'],
              },
              headgear: {
                type: Type.STRING,
                enum: ['none', 'fox-ears', 'horns', 'wizard-hat', 'mecha-crest', 'halo', 'visor-helm', 'cat-ears'],
              },
              backAccessory: {
                type: Type.STRING,
                enum: ['none', 'cape', 'scarf', 'jetpack', 'wings', 'katana-sheath', 'floating-ring'],
              },
              weapon: {
                type: Type.STRING,
                enum: ['none', 'katana', 'staff', 'shield', 'energy-blade'],
              },
              hairStyle: {
                type: Type.STRING,
                enum: ['spiky', 'bob', 'twin-tails', 'ponytail', 'slicked', 'hooded'],
              },
              rigProfile: {
                type: Type.STRING,
                enum: [
                  'biped-hero',
                  'chibi-stylized',
                  'mecha-heavy',
                  'agile-acrobat',
                  'quadruped-beast',
                  'winged-creature',
                  'living-tree',
                  'fantasy-entity',
                ],
              },
            },
            required: [
              'name',
              'archetype',
              'style',
              'materialFinish',
              'palette',
              'proportions',
              'headgear',
              'backAccessory',
              'weapon',
              'hairStyle',
              'rigProfile',
            ],
          },
        },
      });

      const blueprint = parseJsonSafe<Record<string, unknown>>(
        response.text,
        'Gemini returned empty 3D character blueprint from media.'
      );
      res.json({ mode: 'character', blueprint, character: blueprint });
    } catch (err) {
      console.error('Media-to-3D failed:', err);
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  // 5. Cloud-Based Rendering Quick Feedback (Multimodal Frame Critique)
  app.post('/api/render/feedback', async (req, res) => {
    try {
      if (!requireGeminiKey(res)) return;
      const { imageDataUrl, projectTitle, frame, preset, keyframeCount } = req.body as {
        imageDataUrl?: string;
        projectTitle?: string;
        frame?: number;
        preset?: string;
        keyframeCount?: number;
      };

      if (!imageDataUrl || typeof imageDataUrl !== 'string') {
        res.status(400).json({ error: 'Rendered frame image is required.' });
        return;
      }

      const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) {
        res.status(400).json({ error: 'Invalid image data URL.' });
        return;
      }

      const mimeType = match[1];
      const base64Data = match[2];

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: `You are a senior 3D animation & look-dev supervisor reviewing a cloud quick-render frame.
Project: "${projectTitle || 'Untitled Shot'}", Frame: ${frame ?? 0}, Lighting Preset: ${preset || 'Studio Three-Point'}, Keyframes in Timeline: ${keyframeCount ?? 0}.
Inspect the rendered 3D image for silhouette clarity, line of action, weight & balance, rim/key lighting contrast, and stage staging. Return concise scores (1-100) and 4 actionable improvements.`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              critiqueSummary: { type: Type.STRING },
              scores: {
                type: Type.OBJECT,
                properties: {
                  silhouette: { type: Type.INTEGER },
                  lighting: { type: Type.INTEGER },
                  balance: { type: Type.INTEGER },
                  appeal: { type: Type.INTEGER },
                },
                required: ['silhouette', 'lighting', 'balance', 'appeal'],
              },
              suggestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['critiqueSummary', 'scores', 'suggestions'],
          },
        },
      });

      const report = parseJsonSafe<Record<string, unknown>>(
        response.text,
        'Cloud render critique returned empty output.'
      );
      res.json({ report });
    } catch (err) {
      console.error('Cloud render feedback failed:', err);
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  // 6. AI Character Voiceover (TTS) for CapCut-Style Voice Track
  app.post('/api/ai/tts', async (req, res) => {
    try {
      if (!requireGeminiKey(res)) return;
      const { text, voiceName, style } = req.body as {
        text?: string;
        voiceName?: string;
        style?: string;
      };
      if (!text || !text.trim()) {
        res.status(400).json({ error: 'Dialogue text is required.' });
        return;
      }
      const allowedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
      const chosenVoice = allowedVoices.includes(voiceName || '') ? voiceName! : 'Kore';

      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: text.trim().slice(0, 400),
                speechMetadata: {
                  style: (style || 'Expressive anime voice actor').slice(0, 120),
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: chosenVoice },
            },
          },
        },
      });

      const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const base64Audio = inlineData?.data;
      if (!base64Audio) {
        res.status(500).json({ error: 'Voice generator returned empty audio.' });
        return;
      }

      const audioDataUrl = ensureWavDataUrl(base64Audio, inlineData?.mimeType);
      res.json({
        audioDataUrl,
        voiceName: chosenVoice,
      });
    } catch (err) {
      console.error('TTS generation failed:', err);
      res.status(500).json({ error: getErrorMessage(err) });
    }
  });

  const httpServer = http.createServer(app);

  // Mount Vite or Static Production Dist
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer, path: '/__vite_hmr' },
        hmr: disableHmr ? false : { server: httpServer, path: '/__vite_hmr' },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const wss = new WebSocketServer({ noServer: true });
  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  wss.on('connection', (ws) => {
    let joinedProjectId = '';
    let clientId = '';

    ws.on('pong', () => {
      if (joinedProjectId && clientId) {
        const p = rooms.get(joinedProjectId)?.get(clientId);
        if (p) p.isAlive = true;
      }
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          projectId?: string;
          clientId?: string;
          uid?: string;
          displayName?: string;
          device?: 'desktop' | 'mobile';
          color?: string;
          frame?: number;
          [key: string]: unknown;
        };

        if (msg.type === 'room:join' && msg.projectId && msg.clientId) {
          if (joinedProjectId && clientId) {
            rooms.get(joinedProjectId)?.delete(clientId);
            broadcastPresence(joinedProjectId);
          }

          joinedProjectId = msg.projectId;
          clientId = msg.clientId;
          if (!rooms.has(joinedProjectId)) {
            rooms.set(joinedProjectId, new Map());
          }
          const room = rooms.get(joinedProjectId)!;
          room.set(clientId, {
            ws,
            clientId,
            uid: msg.uid || 'guest',
            displayName: msg.displayName || 'Animator',
            device: msg.device === 'mobile' ? 'mobile' : 'desktop',
            color: msg.color || '#38BDF8',
            frame: typeof msg.frame === 'number' ? msg.frame : 0,
            isAlive: true,
          });

          broadcastPresence(joinedProjectId);
          const latest = roomLatestState.get(joinedProjectId);
          if (latest && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'room:state', projectId: joinedProjectId, ...latest }));
          }
          return;
        }

        if (!joinedProjectId || !clientId) return;

        if (msg.type === 'timeline:scrub' && typeof msg.frame === 'number') {
          const p = rooms.get(joinedProjectId)?.get(clientId);
          if (p) p.frame = msg.frame;
          roomLatestState.set(joinedProjectId, {
            frame: msg.frame,
            updatedAt: Date.now(),
            senderName: p?.displayName || 'Animator',
          });
          broadcastToRoom(joinedProjectId, msg, clientId);
          return;
        }

        if (
          msg.type === 'pose:delta' ||
          msg.type === 'comment:added' ||
          msg.type === 'comment:resolved' ||
          msg.type === 'version:created' ||
          msg.type === 'version:reverted' ||
          msg.type === 'project:synced'
        ) {
          broadcastToRoom(joinedProjectId, msg, clientId);
        }
      } catch (err) {
        console.warn('WebSocket message parse error:', err);
      }
    });

    ws.on('close', () => {
      if (joinedProjectId && clientId) {
        const room = rooms.get(joinedProjectId);
        if (room) {
          room.delete(clientId);
          if (room.size === 0) {
            rooms.delete(joinedProjectId);
          } else {
            broadcastPresence(joinedProjectId);
          }
        }
      }
    });
  });

  const heartbeatInterval = setInterval(() => {
    for (const [projectId, room] of rooms.entries()) {
      let changed = false;
      for (const [cid, p] of room.entries()) {
        if (!p.isAlive) {
          p.ws.terminate();
          room.delete(cid);
          changed = true;
          continue;
        }
        p.isAlive = false;
        if (p.ws.readyState === WebSocket.OPEN) {
          p.ws.ping();
        }
      }
      if (room.size === 0) {
        rooms.delete(projectId);
      } else if (changed) {
        broadcastPresence(projectId);
      }
    }
  }, 30000);

  httpServer.on('close', () => clearInterval(heartbeatInterval));

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Axumi Forge Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
