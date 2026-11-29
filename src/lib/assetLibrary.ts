import type { AssetTag, CanvasAsset, CanvasDoc, CanvasNode, NodeKind } from '../types';

export interface AssetTagDef {
  id: AssetTag;
  label: string;
  color: string;
}

export const ASSET_TAGS: AssetTagDef[] = [
  { id: 'cyan', label: 'Cyan', color: '#67e8f9' },
  { id: 'blue', label: 'Blue', color: '#818cf8' },
  { id: 'purple', label: 'Purple', color: '#c084fc' },
  { id: 'orange', label: 'Orange', color: '#fdba74' },
  { id: 'yellow', label: 'Yellow', color: '#fef08a' },
];

export const ASSET_TAG_COLOR: Record<AssetTag, string> = Object.fromEntries(
  ASSET_TAGS.map((tag) => [tag.id, tag.color]),
) as Record<AssetTag, string>;

/** One card in the asset library: either a shelf record, a media node on the canvas, or both. */
export interface AssetItem {
  key: string;
  url: string;
  kind: 'image' | 'video';
  name: string;
  displayName: string;
  source: CanvasAsset['source'] | 'canvas';
  createdAt: number;
  onCanvas: boolean;
  assetId?: string;
  nodeId?: string;
  nodeKind?: NodeKind;
  groupId?: string;
  groupTitle?: string;
  tag?: AssetTag;
  aspect?: number;
}

export interface AssetSection {
  id: string;
  title: string | null;
  /** Groups drawn from the canvas can be collapsed from the layout menu. */
  collapsible: boolean;
  items: AssetItem[];
}

export interface AssetCounts {
  images: number;
  videos: number;
  groups: number;
}

function mediaForNode(node: CanvasNode): { url: string; kind: 'image' | 'video' } | null {
  const data = node.data;
  if (data.outputUrl) {
    return {
      url: data.outputUrl,
      kind: data.outputKind === 'video' ? 'video' : 'image',
    };
  }
  if (data.previewUrl) {
    return { url: data.previewUrl, kind: data.mediaKind === 'video' ? 'video' : 'image' };
  }
  return null;
}

/** File names read cleaner without a ".jpg" in a small grid cell. */
export function assetDisplayName(name: string): string {
  const cleaned = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/\s+/g, ' ').trim();
  return cleaned || name;
}

function uniqueBaseName(name: string): string {
  return name.replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 60) || 'asset';
}

export function assetDownloadName(item: AssetItem): string {
  const base = uniqueBaseName(item.name).replace(/[\\/:*?"<>|]+/g, '-');
  const fromName = item.name.match(/\.([a-z0-9]{2,5})$/i)?.[1];
  let fromUrl: string | undefined;
  try {
    const path = new URL(item.url, window.location.href).pathname;
    fromUrl = path.match(/\.([a-z0-9]{2,5})$/i)?.[1];
  } catch {
    fromUrl = undefined;
  }
  const extension = (fromName ?? fromUrl ?? (item.kind === 'video' ? 'mp4' : 'png')).toLowerCase();
  return `${base}.${extension}`;
}

/**
 * Build the library from the shelf plus the media currently on this canvas.
 * Shelf records and canvas nodes that share a URL become one card, so tagging either copy tags both.
 */
export function buildAssetItems(
  doc: CanvasDoc | null,
  assets: CanvasAsset[],
  tags: Record<string, AssetTag>,
  scope: 'canvas' | 'all',
): AssetItem[] {
  const shelfByUrl = new Map(assets.map((asset) => [asset.url, asset]));
  const groups = new Map(
    (doc?.nodes ?? [])
      .filter((node) => node.data.kind === 'group')
      .map((node) => [node.id, node.data.title || 'Group']),
  );

  const canvasItems: AssetItem[] = [];
  const coveredUrls = new Set<string>();
  for (const node of doc?.nodes ?? []) {
    const media = mediaForNode(node);
    if (!media) continue;
    const asset = shelfByUrl.get(media.url);
    coveredUrls.add(media.url);
    const name =
      asset?.name ||
      node.data.label?.trim() ||
      node.data.title?.trim() ||
      (media.kind === 'video' ? 'Video' : 'Image');
    const groupId = node.parentId && groups.has(node.parentId) ? node.parentId : undefined;
    canvasItems.push({
      key: `node:${node.id}`,
      url: media.url,
      kind: media.kind,
      name,
      displayName: assetDisplayName(name),
      source: asset?.source ?? 'canvas',
      createdAt: asset?.createdAt ?? 0,
      onCanvas: true,
      assetId: asset?.id,
      nodeId: node.id,
      nodeKind: node.data.kind,
      groupId,
      groupTitle: groupId ? groups.get(groupId) : undefined,
      tag: tags[media.url],
      aspect: node.data.mediaAspect ?? asset?.aspect,
    });
  }

  if (scope === 'canvas') return canvasItems;

  const offCanvas: AssetItem[] = assets
    .filter((asset) => !coveredUrls.has(asset.url))
    .map((asset) => ({
      key: `asset:${asset.id}`,
      url: asset.url,
      kind: asset.kind,
      name: asset.name,
      displayName: assetDisplayName(asset.name),
      source: asset.source,
      createdAt: asset.createdAt,
      onCanvas: false,
      assetId: asset.id,
      tag: tags[asset.url],
      aspect: asset.aspect,
    }));

  return [...canvasItems, ...offCanvas];
}

export function countAssets(items: AssetItem[]): AssetCounts {
  const groups = new Set<string>();
  let images = 0;
  let videos = 0;
  for (const item of items) {
    if (item.kind === 'video') videos += 1;
    else images += 1;
    if (item.groupId) groups.add(item.groupId);
  }
  return { images, videos, groups: groups.size };
}

/**
 * Group cards by the canvas groups they live in. Off-canvas shelf assets collect under "Library".
 * With grouping turned off everything lands in one flat section.
 */
export function sectionAssets(
  items: AssetItem[],
  grouped: boolean,
  scope: 'canvas' | 'all',
): AssetSection[] {
  if (!grouped) {
    return [{ id: 'flat', title: null, collapsible: false, items }];
  }

  const sections = new Map<string, AssetSection>();
  const ungrouped: AssetItem[] = [];

  for (const item of items) {
    if (item.groupId) {
      const section = sections.get(item.groupId) ?? {
        id: item.groupId,
        title: item.groupTitle ?? 'Group',
        collapsible: true,
        items: [],
      };
      section.items.push(item);
      sections.set(item.groupId, section);
    } else {
      ungrouped.push(item);
    }
  }

  const result = [...sections.values()];
  const hasGroups = result.length > 0;
  const ungroupedCanvas = ungrouped.filter((item) => item.onCanvas);
  const offCanvas = ungrouped.filter((item) => !item.onCanvas);

  if (ungroupedCanvas.length) {
    result.push({
      id: 'ungrouped',
      title: null,
      collapsible: false,
      items: ungroupedCanvas,
    });
  }
  if (offCanvas.length) {
    result.push({
      id: 'library',
      title: scope === 'all' && (hasGroups || ungroupedCanvas.length) ? 'Library' : null,
      collapsible: false,
      items: offCanvas,
    });
  }
  return result;
}
