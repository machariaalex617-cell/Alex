import type {
  AnimationProject,
  BuildingBlueprint,
  CharacterBlueprint,
  CloudRenderReport,
  InterpolationMode,
  RigProfile,
} from '../types/studio';

async function postJson<TResponse>(
  url: string,
  body: unknown,
  headers?: Record<string, string>
): Promise<TResponse> {
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(headers ?? {}),
    },
    body: JSON.stringify(body),
  });
  const data = (await resp.json().catch(() => ({}))) as TResponse & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || `Request to ${url} failed (HTTP ${resp.status}).`);
  }
  return data;
}

export interface GeneratedMotionKeyframesPayload {
  clipName: string;
  interpolation: InterpolationMode;
  keyframes: Array<{
    frame: number;
    rootOffset: number[];
    boneRotations: Array<{ boneId: string; rx: number; ry: number; rz: number }>;
  }>;
}

export interface AutoRigServerResult {
  rigProfile: RigProfile;
  riggingNotes: string;
  ikChains: AnimationProject['rigData']['ikChains'];
  boneConstraints: AnimationProject['rigData']['boneConstraints'];
}

export interface MediaTo3DPropSpec {
  name: string;
  shapeMode: 'sculpted-relief' | 'holo-standee' | 'extruded-crate';
  width: number;
  height: number;
  depth: number;
}

export const aiService = {
  async generateCharacter(prompt: string, style: string): Promise<CharacterBlueprint> {
    const data = await postJson<{ blueprint?: CharacterBlueprint }>('/api/ai/generate-character', {
      prompt,
      style,
    });
    if (!data.blueprint) {
      throw new Error('Failed to generate 3D character blueprint.');
    }
    return data.blueprint;
  },

  async runAutoRig(payload: {
    modelName: string;
    sourceType: CharacterBlueprint['sourceType'];
    meshNames: string[];
    existingBones: string[];
    bounds?: { width: number; height: number; depth: number };
  }): Promise<AutoRigServerResult> {
    const data = await postJson<{ rigResult?: AutoRigServerResult }>('/api/ai/auto-rig', payload);
    if (!data.rigResult) {
      throw new Error('Auto-rigging returned empty configuration.');
    }
    return data.rigResult;
  },

  async generateMotion(payload: {
    prompt: string;
    durationFrames: number;
    boneIds: string[];
    characterStyle: string;
  }): Promise<GeneratedMotionKeyframesPayload> {
    const data = await postJson<{ motion?: GeneratedMotionKeyframesPayload }>(
      '/api/ai/generate-motion',
      payload
    );
    if (!data.motion || !Array.isArray(data.motion.keyframes) || data.motion.keyframes.length === 0) {
      throw new Error('AI motion response contained no keyframes.');
    }
    return data.motion;
  },

  async generateBuilding(payload: {
    mediaParts: Array<{ data: string; mimeType: string }>;
    prompt: string;
    style: string;
  }): Promise<BuildingBlueprint> {
    const data = await postJson<{ building?: BuildingBlueprint }>('/api/ai/generate-building', payload);
    if (!data.building) {
      throw new Error('Failed to build 3D architecture from prompt/media.');
    }
    return data.building;
  },

  async mediaTo3D(payload: {
    mediaParts: Array<{ data: string; mimeType: string }>;
    mode: 'character' | 'prop' | 'motion';
    prompt: string;
    style: string;
    durationFrames: number;
    boneIds?: string[];
  }): Promise<{
    blueprint?: CharacterBlueprint;
    character?: CharacterBlueprint;
    propSpec?: MediaTo3DPropSpec;
    prop?: MediaTo3DPropSpec;
    motion?: GeneratedMotionKeyframesPayload;
  }> {
    return postJson('/api/ai/media-to-3d', payload);
  },

  async evaluateRenderFeedback(payload: {
    imageDataUrl: string;
    projectTitle: string;
    frame: number;
    preset: string;
    keyframeCount: number;
  }): Promise<{
    scores: CloudRenderReport['scores'];
    critiqueSummary: string;
    suggestions: string[];
  }> {
    const data = await postJson<{
      report?: {
        scores: CloudRenderReport['scores'];
        critiqueSummary: string;
        suggestions: string[];
      };
    }>('/api/render/feedback', payload);
    if (!data.report) {
      throw new Error('Cloud render critique returned empty output.');
    }
    return data.report;
  },

  async generateSpeechTts(payload: {
    text: string;
    voiceName: string;
    style?: string;
  }): Promise<{ audioDataUrl: string; voiceName: string }> {
    const data = await postJson<{ audioDataUrl?: string; voiceName?: string }>('/api/ai/tts', payload);
    if (!data.audioDataUrl) {
      throw new Error('TTS service did not return an audio payload.');
    }
    return {
      audioDataUrl: data.audioDataUrl,
      voiceName: data.voiceName || payload.voiceName,
    };
  },

  async getOwnerStatus(idToken: string): Promise<{ authorized: boolean; hasOpenAIKey: boolean }> {
    const resp = await fetch('/api/owner/status', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) {
      return { authorized: false, hasOpenAIKey: false };
    }
    const data = (await resp.json()) as { authorized?: boolean; hasOpenAIKey?: boolean };
    return {
      authorized: Boolean(data.authorized),
      hasOpenAIKey: Boolean(data.hasOpenAIKey),
    };
  },

  async runOwnerChatGpt(
    idToken: string,
    payload: {
      model: 'gpt-4o-mini' | 'gpt-4o' | 'gpt-4.1';
      action: 'chat' | 'character' | 'motion';
      sceneContext: string;
      durationFrames: number;
      boneIds: string[];
      messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    }
  ): Promise<{
    action?: 'chat' | 'character' | 'motion';
    reply?: string;
    blueprint?: Partial<CharacterBlueprint>;
    motion?: {
      clipName?: string;
      interpolation?: InterpolationMode;
      keyframes?: Array<{
        frame: number;
        rootOffset?: number[];
        boneRotations?: Array<{ boneId: string; rx: number; ry: number; rz: number }>;
      }>;
    };
  }> {
    return postJson('/api/owner/chatgpt', payload, {
      Authorization: `Bearer ${idToken}`,
    });
  },
};
