import { ComfyClient } from './comfy';
import { useSettingsStore } from '../store/useSettingsStore';
import { fileToDataUrl, imageAspect } from './image';

export interface NodeMedia {
  url: string;
  kind: 'image' | 'video';
  /** Natural width / height, used by reference cards to keep the original proportion. */
  aspect?: number;
  sessionOnly?: boolean;
}

function videoAspect(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const objectUrl = URL.createObjectURL(file);
    const done = (value?: number) => {
      URL.revokeObjectURL(objectUrl);
      resolve(value);
    };
    video.preload = 'metadata';
    video.onloadedmetadata = () =>
      done(video.videoHeight ? video.videoWidth / video.videoHeight : undefined);
    video.onerror = () => done();
    video.src = objectUrl;
  });
}

/**
 * Images are compressed and kept as data URLs.
 * Videos are uploaded to ComfyUI's input folder so the node survives a reload.
 * If ComfyUI is offline, video falls back to an object URL for this session.
 */
export async function fileToNodeMedia(file: File): Promise<NodeMedia> {
  if (file.type.startsWith('image/')) {
    const url = await fileToDataUrl(file);
    return { url, kind: 'image', aspect: await imageAspect(url) };
  }

  if (file.type.startsWith('video/')) {
    const aspect = await videoAspect(file);
    if (file.size > 150_000_000) {
      throw new Error('Video is over 150 MB — use a shorter clip');
    }
    const settings = useSettingsStore.getState();
    if (settings.useComfy) {
      try {
        const client = new ComfyClient({ baseUrl: settings.baseUrl, apiKey: settings.apiKey });
        const uploaded = await client.uploadImage(file, file.name);
        return {
          url: client.viewUrl({
            filename: uploaded.name,
            subfolder: uploaded.subfolder,
            type: 'input',
          }),
          kind: 'video',
          aspect,
        };
      } catch {
        // Fall through to a session-only object URL.
      }
    }
    return { url: URL.createObjectURL(file), kind: 'video', aspect, sessionOnly: true };
  }

  throw new Error('Use an image or video file');
}
