import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Handle, NodeResizer, NodeToolbar, Position, useUpdateNodeInternals, useViewport, type NodeProps } from '@xyflow/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Bold,
  ChevronDown,
  Clock3,
  Clapperboard,
  Download,
  Frame,
  Image as ImageIcon,
  ImagePlus,
  Check,
  Italic,
  Layers,
  LayoutGrid,
  LoaderCircle,
  Maximize2,
  MoreHorizontal,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Tag as TagIcon,
  Ungroup,
  X,
} from 'lucide-react';
import { ASPECTS, MODELS, MODEL_BY_ID, NODE_META } from '../data';
import { useCanvasStore } from '../store/useCanvasStore';
import { useComfyQueue } from '../store/useComfyQueue';
import { fileToNodeMedia } from '../lib/media';
import type { CanvasNode, ModelId } from '../types';
import { Artwork } from './Artwork';
import { HoverVideo } from './VideoStill';
import { Logo } from './Logo';
import { ModelPicker } from './ModelPicker';
import { GenerationTypePicker, type GenerationFamily } from './GenerationTypePicker';
import { MentionMenu } from './MentionMenu';
import { PromptMirror, syncMirrorScroll, syncPromptMirror } from './PromptMirror';
import { ToolPicker } from './ToolPicker';
import { buildMentionGroups, buildMentionLookup, mentionHandle, PROMPT_PLACEHOLDER, type MentionItem } from '../lib/mentions';
import { announcePopover, subscribePopoverOpen } from '../lib/popoverBus';
import { useSettingsStore } from '../store/useSettingsStore';
import { aspectLabel } from '../lib/format';
import { runTimeLabel } from '../lib/runTime';
import { ASSET_TAGS, ASSET_TAG_COLOR } from '../lib/assetLibrary';

const STATUS_LABEL: Record<string, string> = {
  idle: 'Idle',
  queued: 'Queued',
  running: 'Rendering',
  done: 'Ready',
  error: 'Needs input',
};

export function CanvasNodeView({ id, data, selected }: NodeProps<CanvasNode>) {
  const meta = NODE_META[data.kind];
  const accentColor =
    data.kind === 'prompt' || data.kind === 'reference' || data.kind === 'note' ||
    data.kind === 'shape' || data.kind === 'table'
      ? 'var(--accent-soft)'
      : meta.color;
  const model = (data.model ? MODEL_BY_ID[data.model] : null) ?? MODELS[0];
  const measured = useSettingsStore((state) => state.runTimes[model.id]);
  const estimate = runTimeLabel(model, measured);
  // A generation shows the name you gave it (double-click the title), otherwise its model's name.
  const modelName = model?.name ?? data.title;
  const nodeTitle =
    data.kind === 'model'
      ? data.label?.trim() || modelName
      : data.kind === 'reference'
        ? (data.previewUrl && data.label?.trim()) || data.title
        : data.title;
  const setSelected = useCanvasStore((state) => state.setSelected);
  const openDetails = useCanvasStore((state) => state.openDetails);
  const openPage = useCanvasStore((state) => state.openPage);
  const storeSelected = useCanvasStore((state) => state.selectedId === id);
  const storeSelectedIds = useCanvasStore((state) => state.selectedIds);
  const updateNodeInternals = useUpdateNodeInternals();
  const updateNodeData = useCanvasStore((state) => state.updateNodeData);
  const groupSelection = useCanvasStore((state) => state.groupSelection);
  const layoutGroup = useCanvasStore((state) => state.layoutGroup);
  const resizeNode = useCanvasStore((state) => state.resizeNode);
  const snapshotHistory = useCanvasStore((state) => state.snapshotHistory);
  const doc = useCanvasStore((state) => (state.activeId ? state.docs[state.activeId] : null));
  const assets = useCanvasStore((state) => state.assets);
  const assetTags = useCanvasStore((state) => state.assetTags);
  const referenceTag = data.previewUrl ? assetTags[data.previewUrl] : undefined;
  const setAssetTag = useCanvasStore((state) => state.setAssetTag);
  const setGroupTag = useCanvasStore((state) => state.setGroupTag);
  const run = useCanvasStore((state) => state.run);
  const running = useCanvasStore((state) => state.running);
  const progress = useComfyQueue((state) => state.nodeProgress[id]);
  const cancelNode = useComfyQueue((state) => state.cancelNode);
  const addAsset = useCanvasStore((state) => state.addAsset);
  const showToast = useCanvasStore((state) => state.showToast);
  const ungroupSelection = useCanvasStore((state) => state.ungroupSelection);
  const undo = useCanvasStore((state) => state.undo);
  const redo = useCanvasStore((state) => state.redo);
  const storedWidth = useCanvasStore((state) => {
    const doc = state.activeId ? state.docs[state.activeId] : null;
    return doc?.nodes.find((node) => node.id === id)?.width ?? null;
  });
  const storedHeight = useCanvasStore((state) => {
    const doc = state.activeId ? state.docs[state.activeId] : null;
    return doc?.nodes.find((node) => node.id === id)?.height ?? null;
  });
  const pageNodeCount = useCanvasStore((state) =>
    data.kind === 'page' && data.pageId ? state.docs[data.pageId]?.nodes.length ?? 0 : 0,
  );
  const position = useCanvasStore((state) => {
    const doc = state.activeId ? state.docs[state.activeId] : null;
    return doc?.nodes.find((item) => item.id === id)?.position ?? null;
  });
  const addNode = useCanvasStore((state) => state.addNode);
  const onConnect = useCanvasStore((state) => state.onConnect);
  const fileRef = useRef<HTMLInputElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const pendingCaretRef = useRef<number | null>(null);
  const [mention, setMention] = useState<{ query: string; start: number; end: number } | null>(null);
  const [tableMenu, setTableMenu] = useState<'color' | 'more' | null>(null);
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const [groupRenaming, setGroupRenaming] = useState(false);
  const [groupLayoutOpen, setGroupLayoutOpen] = useState(false);
  const [groupLayoutPos, setGroupLayoutPos] = useState<{ left: number; top: number } | null>(null);
  const groupRootRef = useRef<HTMLDivElement>(null);
  const groupMemberCount = useCanvasStore((state) => {
    const active = state.activeId ? state.docs[state.activeId] : null;
    return active?.nodes.filter((node) => node.parentId === id).length ?? 0;
  });
  const { zoom } = useViewport();
  const groupLayoutTimerRef = useRef<number | null>(null);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [expanded, setExpanded] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // Height of a model node when it is not selected. The in/out handles stay at this height so the edges do not slide
  // down when the node grows to show its prompt and controls.
  const [restingHeight, setRestingHeight] = useState<number | null>(null);
  // The prompt box only keeps the mouse wheel for itself when it has more text than fits; otherwise the wheel pans the canvas.
  const [promptOverflows, setPromptOverflows] = useState(false);
  // The real pixel size of the output once it has loaded, for the caption under it.
  const [outputSize, setOutputSize] = useState<{ url: string; width: number; height: number } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const commitName = () => {
    setRenaming(false);
    const next = nameDraft.trim().slice(0, 24);
    if (next !== (data.label ?? '')) updateNodeData(id, { label: next || undefined });
  };
  const [quickNumberMenu, setQuickNumberMenu] = useState<'duration' | 'batch' | null>(null);
  const quickNumberSource = `node-number-${id}`;
  const [quickNumberPos, setQuickNumberPos] = useState<{ left: number; top: number; width: number } | null>(null);

  const uploadReference = async (file?: File) => {
    if (!file) return;
    try {
      const media = await fileToNodeMedia(file);
      updateNodeData(id, {
        previewUrl: media.url,
        mediaKind: media.kind,
        mediaAspect: media.aspect,
        label: file.name.replace(/\.[^.]+$/, '').slice(0, 22).toUpperCase(),
        title: media.kind === 'video' ? 'Video' : 'Image',
      });
      addAsset({ url: media.url, kind: media.kind, name: file.name, source: 'upload', aspect: media.aspect });
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error));
    }
  };
  const switchGenerationFamily = (family: GenerationFamily) => {
    const nextId: ModelId = family === 'video' ? 'ltx-video-2b' : 'sd-turbo';
    const nextModel = MODEL_BY_ID[nextId];
    updateNodeData(id, {
      model: nextId,
      title: family === 'video' ? 'Video Generation' : 'Image Generation',
      resolution: nextModel?.resolutions?.[0] ?? (family === 'video' ? '720p' : '1k'),
      duration: family === 'video' ? data.duration ?? 4 : data.duration,
      generateAudio: family === 'video',
      outputUrl: undefined,
      outputKind: undefined,
      status: 'idle',
    });
  };

  const connectedUrl = useCanvasStore((state) => {
    const doc = state.activeId ? state.docs[state.activeId] : null;
    const edge = doc?.edges.find((item) => item.target === id);
    const source = edge ? doc?.nodes.find((item) => item.id === edge.source) : null;
    return source?.data.outputUrl ?? null;
  });
  const connectedKind = useCanvasStore((state) => {
    const doc = state.activeId ? state.docs[state.activeId] : null;
    const edge = doc?.edges.find((item) => item.target === id);
    const source = edge ? doc?.nodes.find((item) => item.id === edge.source) : null;
    return source?.data.outputKind ?? null;
  });

  const resolutionOptions =
    model?.resolutions ?? (model?.family === 'video' ? ['720p', '1080p'] : ['1k', '2k', '4k']);
  const status = data.status ?? 'idle';
  const outputUrl = data.kind === 'output' ? connectedUrl : data.outputUrl;
  const outputKind = data.kind === 'output' ? connectedKind : data.outputKind;
  const isVideo =
    data.mediaKind === 'video' ||
    Boolean(data.previewUrl?.startsWith('data:video')) ||
    /\.(mp4|webm|mov)(\?|$)/i.test(data.previewUrl ?? '');
  const mediaUrl =
    data.kind === 'reference'
      ? data.previewUrl
      : data.kind === 'model' || data.kind === 'output'
        ? outputUrl ?? undefined
        : undefined;
  const mediaIsVideo = data.kind === 'reference' ? isVideo : outputKind === 'video';
  const mediaLabel = data.label?.trim() || data.title || 'Main version';
  const framelessMedia = Boolean(mediaUrl) && (data.kind === 'model' || data.kind === 'output');
  const mediaAspect =
    data.mediaAspect && data.mediaAspect > 0 ? data.mediaAspect : null;
  const referenceAspect = data.kind === 'reference' ? mediaAspect : null;
  const intrinsicAspect =
    data.kind === 'reference' ? referenceAspect : framelessMedia ? mediaAspect : null;

  const syncMention = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const match = /(?:^|\s)@([\p{L}\p{N}_-]*)$/u.exec(before);
    if (!match) {
      setMention(null);
      return;
    }
    setMention({ query: match[1].toLowerCase(), start: caret - match[1].length - 1, end: caret });
  };

  const chooseMention = (item: MentionItem) => {
    if (!mention) return;
    const value = promptRef.current?.value ?? data.prompt ?? '';
    let sourceId = item.nodeId;
    let tokenLabel = item.label;
    if (item.assetId) {
      tokenLabel = item.label.slice(0, 22).toUpperCase();
      const baseX = Math.max(40, (position?.x ?? 300) - 340);
      let y = position?.y ?? 200;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const occupied = (doc?.nodes ?? []).some(
          (node) => Math.abs(node.position.x - baseX) < 250 && Math.abs(node.position.y - y) < 190,
        );
        if (!occupied) break;
        y += 210;
      }
      sourceId = addNode(
        'reference',
        { x: baseX, y },
        undefined,
        {
          previewUrl: item.url,
          mediaKind: item.kind === 'video' ? 'video' : 'image',
          title: item.kind === 'video' ? 'Video' : 'Image',
          label: tokenLabel,
        },
        false,
      );
    }
    if (sourceId && !item.linked) {
      onConnect({ source: sourceId, target: id, sourceHandle: null, targetHandle: null });
    }
    const token = `@${mentionHandle(tokenLabel)} `;
    updateNodeData(id, {
      prompt: `${value.slice(0, mention.start)}${token}${value.slice(mention.end)}`,
    });
    const caret = mention.start + token.length;
    pendingCaretRef.current = caret;
    setMention(null);
    window.requestAnimationFrame(() => promptRef.current?.focus());
  };

  const mentionGroups = mention ? buildMentionGroups(doc, id, assets, mention.query) : [];
  const mentionLookup = buildMentionLookup(doc, id, assets);

  const toggleQuickNumber = (menu: 'duration' | 'batch', button: HTMLButtonElement) => {
    if (quickNumberMenu === menu) {
      setQuickNumberMenu(null);
      return;
    }
    const rect = button.getBoundingClientRect();
    const width = menu === 'batch' ? 186 : 196;
    const height = menu === 'batch' ? 92 : 84;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const top = rect.top - height - 8 < 8 ? rect.bottom + 8 : rect.top - height - 8;
    setQuickNumberPos({ left, top, width });
    announcePopover(quickNumberSource);
    setQuickNumberMenu(menu);
  };

  useLayoutEffect(() => {
    const field = promptRef.current;
    if (!field || data.kind !== 'model') return;
    const atEnd = field.selectionEnd === field.value.length;
    const scrollTop = field.scrollTop;
    field.style.height = 'auto';
    const maxHeight = 220;
    field.style.height = `${Math.min(field.scrollHeight, maxHeight)}px`;
    field.style.overflowY = field.scrollHeight > maxHeight ? 'auto' : 'hidden';
    field.scrollTop = atEnd ? field.scrollHeight : scrollTop;
    syncMirrorScroll(field);
  }, [data.prompt, data.kind, selected, storeSelected]);

  useLayoutEffect(() => {
    const pending = pendingCaretRef.current;
    if (pending === null) return;
    const field = promptRef.current;
    if (!field) return;
    pendingCaretRef.current = null;
    field.focus();
    field.setSelectionRange(pending, pending);
    syncMirrorScroll(field);
  }, [data.prompt]);

  useEffect(() => subscribePopoverOpen(quickNumberSource, () => setQuickNumberMenu(null)), [quickNumberSource]);

  useEffect(() => {
    if (!quickNumberMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.node__quick-number-wrap, .node-number-popover')) return;
      setQuickNumberMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setQuickNumberMenu(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [quickNumberMenu]);

  useEffect(() => {
    if (!tagMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest(`[data-node-tag="${id}"]`)) return;
      setTagMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTagMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [tagMenuOpen, id]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  useEffect(() => {
    if (!groupLayoutOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.group-layout-menu, [data-group-layout]')) return;
      setGroupLayoutOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setGroupLayoutOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [groupLayoutOpen]);

  // The reference label is outside the media box. Re-measure so the selection/resize frame
  // hugs the image instead of carrying a stale header-height block below it.
  useLayoutEffect(() => {
    if (data.kind !== 'reference' && !framelessMedia) return;
    const frame = window.requestAnimationFrame(() => updateNodeInternals(id));
    return () => window.cancelAnimationFrame(frame);
  }, [data.kind, data.mediaAspect, framelessMedia, id, updateNodeInternals]);

  // Moving a node (including a group layout) must refresh its handle bounds so edges stay attached.
  useLayoutEffect(() => {
    const frame = window.requestAnimationFrame(() => updateNodeInternals(id));
    return () => window.cancelAnimationFrame(frame);
  }, [id, position?.x, position?.y, updateNodeInternals]);

  const isSelected = Boolean(selected || storeSelected);

  const gallery = (() => {
    const ids = storeSelectedIds.length ? storeSelectedIds : [id];
    const items = ids.flatMap((nodeId) => {
      const node = doc?.nodes.find((item) => item.id === nodeId);
      if (!node) return [];
      if (node.data.kind === 'reference' && node.data.previewUrl) {
        return [{
          url: node.data.previewUrl,
          video: node.data.mediaKind === 'video',
          label: node.data.label?.trim() || node.data.title || 'Reference',
        }];
      }
      if ((node.data.kind === 'model' || node.data.kind === 'output') && node.data.outputUrl) {
        return [{
          url: node.data.outputUrl,
          video: node.data.outputKind === 'video',
          label: node.data.label?.trim() || node.data.title || 'Generation',
        }];
      }
      return [];
    });
    if (items.length) return items;
    return mediaUrl ? [{ url: mediaUrl, video: mediaIsVideo, label: mediaLabel }] : [];
  })();

  const recordMediaAspect = (aspect: number) => {
    if (!mediaUrl || !Number.isFinite(aspect) || aspect <= 0) return;
    if (data.mediaAspect && Math.abs(data.mediaAspect - aspect) < 0.01) return;
    updateNodeData(id, { mediaAspect: aspect });
  };

  const downloadMedia = () => {
    const url = mediaUrl;
    if (!url) return;
    const base =
      (mediaLabel || 'asset')
        .replace(/[\\/:*?"<>|]+/g, '-')
        .replace(/^\.+/, '')
        .trim() || 'asset';
    let extension = mediaIsVideo ? 'mp4' : 'png';
    if (url.startsWith('data:')) {
      const mime = url.slice(5, url.indexOf(';'));
      const sub = mime.split('/')[1];
      if (sub) extension = sub === 'jpeg' ? 'jpg' : sub;
    } else {
      try {
        const found = new URL(url, window.location.href).pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1];
        if (found) extension = found;
      } catch {
        // Keep the media-kind default.
      }
    }
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${base}.${extension}`;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    showToast(`Downloading ${base}.${extension}…`);
  };
  useLayoutEffect(() => {
    const box = promptRef.current;
    setPromptOverflows(Boolean(box && box.scrollHeight > box.clientHeight + 1));
  }, [data.prompt, isSelected]);
  useEffect(() => {
    const element = rootRef.current;
    if (!element || data.kind !== 'model' || isSelected) return;
    const measure = () => setRestingHeight(element.offsetHeight || null);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [data.kind, isSelected]);
  if (data.kind === 'page') {
    return (
      <div
        className={[
          'node',
          'node--page',
          selected || storeSelected ? 'node--selected' : '',
        ].join(' ')}
        style={{
          ['--node-accent' as string]: 'var(--accent-soft)',
          width: storedWidth ?? undefined,
          height: storedHeight ?? undefined,
        }}
      >
        <NodeResizer
          minWidth={260}
          minHeight={180}
          isVisible={selected || storeSelected}
          lineClassName="node-resizer__line"
          handleClassName="node-resizer__handle"
        />
        <span className="page-node__tag">{data.title || 'Page'}</span>
        <div
          className="page-node__card"
          onDoubleClick={(event) => {
            event.stopPropagation();
            openPage(id);
          }}
          title="Double-click to open this page"
        >
          <strong>{pageNodeCount > 0 ? `${pageNodeCount} node${pageNodeCount === 1 ? '' : 's'}` : 'Empty page'}</strong>
          <small>Double-click to enter</small>
        </div>
      </div>
    );
  }

  const startGroupResize = (
    event: ReactPointerEvent<HTMLElement>,
    mode: 'bottom' | 'right' | 'corner',
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const root = groupRootRef.current;
    if (!root) return;
    snapshotHistory('resize');
    const startX = event.clientX;
    const startY = event.clientY;
    const startWidth = root.offsetWidth;
    const startHeight = root.offsetHeight;
    const onMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startX) / Math.max(zoom, 0.1);
      const dy = (moveEvent.clientY - startY) / Math.max(zoom, 0.1);
      const width = mode === 'bottom' ? startWidth : Math.max(160, startWidth + dx);
      const height = mode === 'right' ? startHeight : Math.max(120, startHeight + dy);
      resizeNode(id, Math.round(width), Math.round(height));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const clearGroupLayoutTimer = () => {
    if (groupLayoutTimerRef.current !== null) {
      window.clearTimeout(groupLayoutTimerRef.current);
      groupLayoutTimerRef.current = null;
    }
  };
  const openGroupLayout = (button: HTMLElement) => {
    clearGroupLayoutTimer();
    const rect = button.getBoundingClientRect();
    setGroupLayoutPos({
      left: Math.min(rect.left, window.innerWidth - 228),
      top: rect.bottom + 8,
    });
    setGroupLayoutOpen(true);
  };
  const scheduleGroupLayoutClose = () => {
    clearGroupLayoutTimer();
    groupLayoutTimerRef.current = window.setTimeout(() => {
      setGroupLayoutOpen(false);
      groupLayoutTimerRef.current = null;
    }, 160);
  };

  if (data.kind === 'group') {
    const groupTag = data.tag ?? null;
    const commitGroupName = () => {
      const name = groupNameDraft.trim();
      if (name) updateNodeData(id, { title: name });
      setGroupRenaming(false);
    };
    return (
      <div
        ref={groupRootRef}
        className={`node node--group ${selected ? 'node--selected' : ''}`}
        style={groupTag ? { ['--group-tag' as string]: ASSET_TAG_COLOR[groupTag] } : undefined}
      >
        <NodeToolbar
          isVisible={selected || storeSelected}
          position={Position.Top}
          offset={52}
          className="media-toolbar group-toolbar"
        >
          <div
            className="media-toolbar__bar nodrag"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="media-toolbar__btn"
              data-tooltip="Ungroup"
              aria-label="Ungroup"
              onClick={() => {
                setSelected(id);
                ungroupSelection();
              }}
            >
              <Ungroup size={15} />
            </button>
            <span className="media-toolbar__divider" aria-hidden="true" />
            <button
              type="button"
              className="media-toolbar__btn media-toolbar__btn--layout"
              data-tooltip={groupMemberCount < 2 ? 'At least 2 members are required' : 'Layout'}
              data-group-layout
              aria-label="Group layout"
              aria-haspopup="menu"
              aria-expanded={groupLayoutOpen}
              disabled={groupMemberCount < 2}
              aria-disabled={groupMemberCount < 2}
              onMouseEnter={(event) => {
                if (groupMemberCount >= 2) openGroupLayout(event.currentTarget);
              }}
              onMouseLeave={scheduleGroupLayoutClose}
              onClick={(event) => {
                event.stopPropagation();
                if (groupMemberCount < 2) return;
                if (groupLayoutOpen) {
                  setGroupLayoutOpen(false);
                } else {
                  openGroupLayout(event.currentTarget);
                }
              }}
            >
              <LayoutGrid size={15} />
              <ChevronDown
                size={10}
                className={groupLayoutOpen ? 'group-layout-chevron is-open' : 'group-layout-chevron'}
              />
            </button>
          </div>
        </NodeToolbar>
        {groupLayoutOpen && groupLayoutPos &&
          createPortal(
            <div
              className="group-layout-menu"
              style={{ left: groupLayoutPos.left, top: groupLayoutPos.top }}
              role="menu"
              aria-label="Group layout"
              onMouseEnter={clearGroupLayoutTimer}
              onMouseLeave={scheduleGroupLayoutClose}
            >
              <button type="button" onClick={() => { layoutGroup(id, 'grid'); setGroupLayoutOpen(false); }}>
                <LayoutGrid size={14} /> Grid
              </button>
              <button type="button" onClick={() => { layoutGroup(id, 'auto'); setGroupLayoutOpen(false); }}>
                <Sparkles size={14} /> Auto layout
              </button>
              <span className="group-layout-menu__sep" />
              <button type="button" onClick={() => { layoutGroup(id, 'horizontal'); setGroupLayoutOpen(false); }}>
                <ArrowRight size={14} /> Arrange horizontally
              </button>
              <button type="button" onClick={() => { layoutGroup(id, 'vertical'); setGroupLayoutOpen(false); }}>
                <ArrowDown size={14} /> Arrange vertically
              </button>
            </div>,
            document.body,
          )}
        <div className="node-group__head">
          <span className="node-group__icon" aria-hidden="true">
            <Frame size={12} />
          </span>
          {groupRenaming ? (
            <input
              className="node-group__title node-group__title--edit nodrag"
              autoFocus
              maxLength={40}
              value={groupNameDraft}
              placeholder={data.title}
              aria-label="Group name"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => setGroupNameDraft(event.target.value)}
              onBlur={commitGroupName}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === 'Enter') event.currentTarget.blur();
                if (event.key === 'Escape') setGroupRenaming(false);
              }}
            />
          ) : (
            <span
              className="node-group__title"
              title="Double-click to rename"
              onDoubleClick={(event) => {
                event.stopPropagation();
                setGroupNameDraft(data.title);
                setGroupRenaming(true);
              }}
            >
              {data.title}
            </span>
          )}
          <div className="node__tag node-group__tag" data-node-tag={id}>
            <button
              type="button"
              className={groupTag ? 'node__tag-btn is-set' : 'node__tag-btn'}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                setTagMenuOpen((value) => !value);
              }}
              data-tooltip="Tag group"
              aria-label="Tag group"
              aria-haspopup="menu"
              aria-expanded={tagMenuOpen}
            >
              {groupTag ? (
                <span className="node__tag-dot" style={{ background: ASSET_TAG_COLOR[groupTag] }} />
              ) : (
                <TagIcon size={11} />
              )}
            </button>
            {tagMenuOpen && (
              <div className="node__tag-menu node-group__tag-menu" role="menu" aria-label="Group tag colour">
                <button
                  type="button"
                  className={!groupTag ? 'node__tag-option node__tag-option--none is-on' : 'node__tag-option node__tag-option--none'}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    setGroupTag(id, null);
                    setTagMenuOpen(false);
                  }}
                  title="No tag"
                  aria-label="No tag"
                />
                {ASSET_TAGS.map((tag) => {
                  const on = groupTag === tag.id;
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      className={on ? 'node__tag-option is-on' : 'node__tag-option'}
                      style={{ ['--tag-color' as string]: tag.color }}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        setGroupTag(id, on ? null : tag.id);
                        setTagMenuOpen(false);
                      }}
                      title={tag.label}
                      aria-pressed={on}
                      aria-label={`Tag group ${tag.label}`}
                    >
                      {on && <Check size={11} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <span
          className="node-group__resize-handle is-bottom nodrag"
          onPointerDown={(event) => startGroupResize(event, 'bottom')}
          title="Resize group"
        />
        <span
          className="node-group__resize-handle is-right nodrag"
          onPointerDown={(event) => startGroupResize(event, 'right')}
          title="Resize group"
        />
        <span
          className="node-group__resize-handle is-corner nodrag"
          onPointerDown={(event) => startGroupResize(event, 'corner')}
          title="Resize group"
        />
      </div>
    );
  }

  // A node the user sized by hand does not grow, so its handles can stay centred.
  const handleStyle =
    data.kind === 'model' && storedHeight == null
      ? { height: restingHeight ?? 213, bottom: 'auto' as const }
      : undefined;

  return (
    <div
      ref={rootRef}
      className={[
        'node',
        `node--${data.kind}`,
        framelessMedia ? 'node--frameless' : '',
        selected || storeSelected ? 'node--selected' : '',
        status !== 'idle' ? `node--${status}` : '',
      ].join(' ')}
      style={{
        ['--node-accent' as string]: accentColor,
        width: storedWidth ?? undefined,
        height: intrinsicAspect ? undefined : storedHeight ?? undefined,
      }}
    >
      <NodeResizer
        minWidth={220}
        minHeight={data.kind === 'model' ? 300 : data.kind === 'table' ? 220 : 120}
        isVisible={selected || storeSelected}
        keepAspectRatio={Boolean(intrinsicAspect)}
        lineClassName="node-resizer__line"
        handleClassName="node-resizer__handle"
      />
      {mediaUrl && (data.kind === 'reference' || framelessMedia) && (
        <NodeToolbar
          isVisible={isSelected && storeSelected}
          position={Position.Top}
          offset={46}
          className="media-toolbar"
        >
          <div
            className="media-toolbar__bar nodrag"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="media-toolbar__btn"
              data-tooltip="Expand view"
              aria-label="Expand view"
              onClick={() => setExpanded(true)}
            >
              <Maximize2 size={15} />
            </button>
            <span className="media-toolbar__divider" aria-hidden="true" />
            <button
              type="button"
              className="media-toolbar__btn"
              data-tooltip="Download"
              aria-label="Download"
              onClick={downloadMedia}
            >
              <Download size={15} />
            </button>
            {data.kind === 'model' && (
              <>
                <span className="media-toolbar__divider" aria-hidden="true" />
                <button
                  type="button"
                  className="media-toolbar__btn"
                  title="Generation settings"
                  aria-label="Generation settings"
                  onClick={() => openDetails(id, true)}
                >
                  <SlidersHorizontal size={15} />
                </button>
              </>
            )}
            {storeSelectedIds.length > 1 && (
              <>
                <span className="media-toolbar__divider" aria-hidden="true" />
                <button
                  type="button"
                  className="media-toolbar__btn"
                  onClick={() => groupSelection()}
                  data-tooltip="Group"
                  aria-label={`Group ${storeSelectedIds.length} selected nodes`}
                >
                  <Frame size={15} />
                </button>
              </>
            )}
          </div>
        </NodeToolbar>
      )}
      {data.kind !== 'prompt' && data.kind !== 'reference' && data.kind !== 'note' && data.kind !== 'shape' && data.kind !== 'table' && (
        <Handle type="target" position={Position.Left} className="node-handle node-handle--in" style={handleStyle} />
      )}

      <div className="node__head">
        {data.kind === 'reference' && (
          <span className="node__ref-kind" title={isVideo ? 'Video reference' : 'Image reference'}>
            {isVideo ? <Clapperboard size={11} /> : <ImageIcon size={11} />}
          </span>
        )}
        {data.kind === 'model' && renaming ? (
          <input
            className="node__title node__title--edit nodrag nopan"
            autoFocus
            maxLength={40}
            value={nameDraft}
            placeholder={modelName}
            aria-label="Generation name"
            onChange={(event) => setNameDraft(event.target.value)}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={commitName}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Enter') commitName();
              if (event.key === 'Escape') setRenaming(false);
            }}
          />
        ) : (
          <span
            className="node__title"
            title={data.kind === 'model' ? 'Double-click to rename' : undefined}
            onDoubleClick={
              data.kind === 'model'
                ? (event) => {
                    event.stopPropagation();
                    setNameDraft(data.label?.trim() || '');
                    setRenaming(true);
                  }
                : undefined
            }
          >
            {nodeTitle}
          </span>
        )}
        {data.kind === 'model' && (
          <GenerationTypePicker
            variant="node"
            family={model?.family === 'video' ? 'video' : 'image'}
            label={modelName}
            onChange={switchGenerationFamily}
          />
        )}
        {status !== 'idle' && data.kind !== 'note' && data.kind !== 'table' && !framelessMedia && (
          <span className={`node__status node__status--${status}`}>
            {status === 'running' || status === 'queued' ? (
              <LoaderCircle size={11} className="spin" />
            ) : status === 'error' ? (
              <AlertTriangle size={11} />
            ) : (
              <span className="node__status-dot" />
            )}
            {status === 'running' && progress?.stage === 'queued' ? 'Queued' : STATUS_LABEL[status]}
          </span>
        )}
        {data.kind === 'reference' && data.previewUrl && (
          <div className={tagMenuOpen ? 'node__tag nodrag is-open' : 'node__tag nodrag'} data-node-tag={id}>
            <button
              type="button"
              className={referenceTag ? 'node__tag-btn is-set' : 'node__tag-btn'}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                setTagMenuOpen((value) => !value);
              }}
              title={referenceTag ? 'Change tag' : 'Tag this asset'}
              aria-label="Change tag"
              aria-haspopup="menu"
              aria-expanded={tagMenuOpen}
            >
              {referenceTag ? (
                <span className="node__tag-dot" style={{ background: ASSET_TAG_COLOR[referenceTag] }} />
              ) : (
                <TagIcon size={12} />
              )}
            </button>
            {tagMenuOpen && (
              <div className="node__tag-menu" role="menu" aria-label="Tag colour">
                <button
                  type="button"
                  className={!referenceTag ? 'node__tag-option node__tag-option--none is-on' : 'node__tag-option node__tag-option--none'}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    setAssetTag(data.previewUrl!, null);
                    setTagMenuOpen(false);
                  }}
                  title="No tag"
                  aria-pressed={!referenceTag}
                  aria-label="No tag"
                />
                {ASSET_TAGS.map((tag) => {
                  const on = referenceTag === tag.id;
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      className={on ? 'node__tag-option is-on' : 'node__tag-option'}
                      style={{ ['--tag-color' as string]: tag.color }}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        setAssetTag(data.previewUrl!, on ? null : tag.id);
                        setTagMenuOpen(false);
                      }}
                      title={`${tag.label}${on ? ' (click to clear)' : ''}`}
                      aria-pressed={on}
                      aria-label={`Tag ${tag.label}`}
                    >
                      {on && <Check size={11} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="node__body">
        {data.kind === 'prompt' && (
          <>
            <p className={data.prompt?.trim() ? 'node__prompt' : 'node__prompt node__prompt--empty'}>
              {data.prompt?.trim() || 'Write the direction in the inspector. Then connect it to a model.'}
            </p>
          </>
        )}

        {data.kind === 'model' && (
          <>
            {outputUrl ? (
              <div
                className={`node__media${mediaAspect ? ' node__media--intrinsic' : ''}`}
                style={mediaAspect ? { aspectRatio: `${mediaAspect}` } : undefined}
              >
                {outputKind === 'video' ? (
                  <video
                    src={outputUrl}
                    autoPlay
                    muted
                    loop
                    playsInline
                    onLoadedMetadata={(event) => {
                      const video = event.currentTarget;
                      if (video.videoWidth && video.videoHeight) {
                        recordMediaAspect(video.videoWidth / video.videoHeight);
                      }
                    }}
                  />
                ) : (
                  <img
                    src={outputUrl}
                    alt={`${data.title} output`}
                    draggable={false}
                    onLoad={(event) => {
                      const image = event.currentTarget;
                      recordMediaAspect(image.naturalWidth / image.naturalHeight);
                    }}
                  />
                )}
                {outputKind === 'video' && (
                  <span className="node__play"><Play size={12} fill="currentColor" /> LTX</span>
                )}
                <span className="node__media-tag node__media-tag--icon" title={outputKind === 'video' ? 'Video' : 'Image'} aria-label={outputKind === 'video' ? 'Video' : 'Image'}>
                  {outputKind === 'video' ? <Clapperboard size={12} /> : <ImageIcon size={12} />}
                </span>
              </div>
            ) : status === 'error' ? (
              <div className="node__render node__render--error">
                <AlertTriangle size={18} />
                <strong>
                  {data.error?.toLowerCase().includes('wrapper') ? 'API wrapper required' : 'Needs an input'}
                </strong>
                <small>{data.error ?? 'Connect a prompt or reference.'}</small>
              </div>
            ) : status === 'running' || status === 'queued' ? (
              <div className="node__render node__render--running">
                <span className="node__orb" style={{ background: model?.accent }} />
                <LoaderCircle size={18} className="spin" />
                <strong>{status === 'queued' || progress?.stage === 'queued' ? 'Queued' : 'Rendering'}</strong>
                <small>{model?.name} · {model?.family}</small>
              </div>
            ) : (
              <div className="node__render node__render--empty">
                <span className="node__watermark" aria-hidden="true">
                  <Logo compact />
                </span>
              </div>
            )}

            {(status === 'running' || status === 'queued') && (
              <div className="node__progress nodrag" onPointerDown={(event) => event.stopPropagation()}>
                <div className={progress?.percent === undefined ? 'queue-bar queue-bar--busy' : 'queue-bar'}>
                  <span style={progress?.percent === undefined ? undefined : { width: `${Math.round(progress.percent * 100)}%` }} />
                </div>
                <div className="node__progress-row">
                  <span title={progress?.detail}>{progress?.detail ?? (status === 'queued' ? 'Waiting for its turn' : 'Starting')}</span>
                  {status === 'running' && (
                    <button type="button" onClick={() => cancelNode(id)} title="Cancel this render" aria-label="Cancel this render">
                      <X size={11} />
                    </button>
                  )}
                </div>
              </div>
            )}

            {(selected || storeSelected) && (
            <div
              className="node__quick nodrag"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
            >
                <div className="node__quick-composer">
                  <div className="prompt-field prompt-field--node">
                  <PromptMirror value={data.prompt ?? ''} lookup={mentionLookup} />
                  <textarea
                    ref={promptRef}
                    className={promptOverflows ? 'nowheel' : undefined}
                    value={data.prompt ?? ''}
                    placeholder={PROMPT_PLACEHOLDER}
                    rows={4}
                    onFocus={() => openDetails(id)}
                    onChange={(event) => {
                      const caret = event.target.selectionStart ?? event.target.value.length;
                      pendingCaretRef.current = caret;
                      updateNodeData(id, { prompt: event.target.value });
                      syncMention(event.target.value, caret);
                    }}
                    onKeyUp={(event) => syncMention(event.currentTarget.value, event.currentTarget.selectionStart ?? 0)}
                    onClick={(event) => syncMention(event.currentTarget.value, event.currentTarget.selectionStart ?? 0)}
                    onBlur={() => window.setTimeout(() => setMention(null), 140)}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                      const mod = event.metaKey || event.ctrlKey;
                      if (mod && event.key.toLowerCase() === 'z') {
                        event.preventDefault();
                        if (event.shiftKey) redo(true);
                        else undo(true);
                        return;
                      }
                      if (mod && event.key.toLowerCase() === 'y') {
                        event.preventDefault();
                        redo(true);
                        return;
                      }
                      if (event.key === 'Escape' && mention) {
                        event.preventDefault();
                        setMention(null);
                      }
                    }}
                    onScroll={syncPromptMirror}
                  />
                  </div>
                  {mention && <MentionMenu groups={mentionGroups} onSelect={chooseMention} />}
                </div>
                  <div className="node__quick-meta-row">
                    <ToolPicker
                      className="node__quick-chip"
                      variant="node"
                      label="Resolution"
                      value={data.resolution ?? (model?.family === 'video' ? '720p' : '1k')}
                      options={resolutionOptions}
                      onChange={(next) => updateNodeData(id, { resolution: next })}
                    />
                    <ToolPicker
                      className="node__quick-chip"
                      variant="node"
                      label="Aspect ratio"
                      value={data.aspect ?? '1:1'}
                      options={ASPECTS}
                      display="aspect"
                      onChange={(next) => updateNodeData(id, { aspect: next as typeof data.aspect })}
                    />

                    {model?.family === 'video' && (
                      <div className="node__quick-number-wrap">
                        <button
                          type="button"
                          className={quickNumberMenu === 'duration' ? 'node__quick-number is-active' : 'node__quick-number'}
                          title="Clip duration"
                          data-tooltip="Duration"
                          aria-label="Clip duration"
                          aria-expanded={quickNumberMenu === 'duration'}
                          onClick={(event) => toggleQuickNumber('duration', event.currentTarget)}
                        >
                          <Clock3 size={9} /> {data.duration ?? 4}s
                        </button>
                      </div>
                    )}

                    <div className="node__quick-number-wrap">
                      <button
                        type="button"
                        className={quickNumberMenu === 'batch' ? 'node__quick-number is-active' : 'node__quick-number'}
                        title="Number of Generations"
                        data-tooltip="Number of Generations"
                        aria-label="Number of Generations"
                        aria-expanded={quickNumberMenu === 'batch'}
                        onClick={(event) => toggleQuickNumber('batch', event.currentTarget)}
                      >
                        <Layers size={9} /> {data.batch ?? 1}
                      </button>
                    </div>
                  </div>
                  {quickNumberMenu && quickNumberPos &&
                    createPortal(
                      <div
                        className={quickNumberMenu === 'batch' ? 'node-number-popover node-number-popover--portal node-number-popover--batch' : 'node-number-popover node-number-popover--portal'}
                        style={{ left: quickNumberPos.left, top: quickNumberPos.top, width: quickNumberPos.width }}
                      >
                        {quickNumberMenu === 'duration' ? (
                          <>
                            <div className="node-number-popover__head">
                              <span>Duration</span>
                              <strong>{data.duration ?? 4}s</strong>
                            </div>
                            <input
                              type="range"
                              min={2}
                              max={15}
                              step={1}
                              value={data.duration ?? 4}
                              aria-label="Clip duration in seconds"
                              onChange={(event) => updateNodeData(id, { duration: Number(event.target.value) })}
                            />
                            <div className="node-number-popover__ticks"><span>2s</span><span>15s</span></div>
                          </>
                        ) : (
                          <>
                            <div className="node-number-popover__head">
                              <span>Number of Generations</span>
                            </div>
                            <div className="node-number-popover__cells" role="radiogroup" aria-label="Number of Generations">
                              {[1, 2, 3, 4].map((count) => (
                                <button
                                  key={count}
                                  type="button"
                                  role="radio"
                                  aria-checked={(data.batch ?? 1) === count}
                                  aria-label={`${count} generation${count === 1 ? '' : 's'}`}
                                  className={(data.batch ?? 1) === count ? 'is-active' : ''}
                                  onClick={() => updateNodeData(id, { batch: count })}
                                >
                                  {count}
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                      </div>,
                      document.body,
                    )}
                  <div className="node__quick-foot">
                    <ModelPicker
                      variant="node"
                      value={(data.model ?? 'sd-turbo') as ModelId}
                      onChange={(next) => {
                        const nextModel = MODEL_BY_ID[next];
                        const nextResolutions = nextModel?.resolutions ?? (nextModel?.family === 'video' ? ['720p', '1080p'] : ['1k', '2k', '4k']);
                        updateNodeData(id, {
                          model: next,
                          title:
                            data.title === 'Image Generation' || data.title === 'Video Generation'
                              ? nextModel?.family === 'video'
                                ? 'Video Generation'
                                : 'Image Generation'
                              : data.title,
                          resolution: nextResolutions.includes(data.resolution ?? '')
                            ? data.resolution
                            : nextResolutions[0],
                          outputUrl: undefined,
                          outputKind: undefined,
                          status: 'idle',
                        });
                      }}
                    />
                    <div className="node__quick-actions">
                      <button
                        type="button"
                        className="node__quick-generate"
                        onClick={() => void run('selected')}
                        disabled={running}
                      >
                        {running ? <LoaderCircle size={10} className="spin" /> : <Sparkles size={10} />}
                        {running ? 'Rendering' : 'Generate'}
                        {!running && estimate && <span title={estimate.title}>{estimate.label}</span>}
                      </button>
                      <button
                        type="button"
                        className="node__quick-more"
                        title="Open settings"
                        aria-label="Open settings"
                        onClick={() => openDetails(id, true)}
                      >
                        <Maximize2 size={11} />
                      </button>
                    </div>
                  </div>
            </div>
            )}
          </>
        )}

        {data.kind === 'reference' && (
          <>
            <div
              className={`node__media node__media--reference${referenceAspect ? ' node__media--intrinsic' : ''}`}
              style={referenceAspect ? { aspectRatio: `${referenceAspect}` } : undefined}
            >
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"
                hidden
                onChange={(event) => void uploadReference(event.target.files?.[0])}
              />
              {data.previewUrl ? (
                <>
                  {isVideo ? (
                    <HoverVideo src={data.previewUrl} onAspect={recordMediaAspect} />
                  ) : (
                    <img
                      src={data.previewUrl}
                      alt={data.label ?? 'Reference'}
                      draggable={false}
                      onLoad={(event) => {
                        const image = event.currentTarget;
                        recordMediaAspect(image.naturalWidth / image.naturalHeight);
                      }}
                    />
                  )}
                </>
              ) : (
                <button
                  className="node__upload nodrag"
                  onClick={(event) => {
                    event.stopPropagation();
                    fileRef.current?.click();
                  }}
                >
                  <ImagePlus size={18} />
                  <strong>Drop or click</strong>
                  <small>PNG · JPG · MP4 · WebM</small>
                </button>
              )}
            </div>
          </>
        )}

        {data.kind === 'output' && (
          <>
            <div
              className={`node__media node__media--output${mediaAspect ? ' node__media--intrinsic' : ''}`}
              style={mediaAspect ? { aspectRatio: `${mediaAspect}` } : undefined}
            >
              {outputUrl ? (
                outputKind === 'video' ? (
                  <video
                    src={outputUrl}
                    autoPlay
                    muted
                    loop
                    playsInline
                    onLoadedMetadata={(event) => {
                      const video = event.currentTarget;
                      setOutputSize({ url: outputUrl, width: video.videoWidth, height: video.videoHeight });
                      if (video.videoWidth && video.videoHeight) {
                        recordMediaAspect(video.videoWidth / video.videoHeight);
                      }
                    }}
                  />
                ) : (
                  <img
                    src={outputUrl}
                    alt="Final output"
                    draggable={false}
                    onLoad={(event) => {
                      const image = event.currentTarget;
                      setOutputSize({ url: outputUrl, width: image.naturalWidth, height: image.naturalHeight });
                      recordMediaAspect(image.naturalWidth / image.naturalHeight);
                    }}
                  />
                )
              ) : (
                <div className="node__render node__render--quiet">
                  <strong>No output</strong>
                </div>
              )}
              {outputUrl && (
                <span className="node__media-tag node__media-tag--icon" title={outputKind === 'video' ? 'Video' : 'Image'} aria-label={outputKind === 'video' ? 'Video' : 'Image'}>
                  {outputKind === 'video' ? <Clapperboard size={12} /> : <ImageIcon size={12} />}
                </span>
              )}
            </div>
            {outputUrl && outputSize?.url === outputUrl && outputSize.width > 0 && (
              <div className="node__meta-line" title="Aspect ratio and size in pixels">
                {aspectLabel(outputSize.width, outputSize.height)} · {outputSize.width} × {outputSize.height}
              </div>
            )}
          </>
        )}

        {data.kind === 'note' && (
          <div className={`node__note-wrap ${data.variant === 'sticky' ? 'node__note-wrap--sticky' : 'node__note-wrap--text'}`}>
            <textarea
              className="node__note-input nodrag"
              value={data.note ?? ''}
              onChange={(event) => updateNodeData(id, { note: event.target.value })}
              placeholder={data.variant === 'sticky' ? 'Write on the sticky note…' : 'Add text to the board…'}
              rows={data.variant === 'sticky' ? 6 : 3}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onFocus={() => setSelected(null)}
            />
          </div>
        )}

        {data.kind === 'shape' && (
          <div className="node__shape">
            <svg viewBox="0 0 220 150" role="img" aria-label={`${data.shape ?? 'rect'} shape`}>
              <defs>
                <linearGradient id={`shape-fill-${id}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" className="node__shape-stop-a" />
                  <stop offset="100%" className="node__shape-stop-b" />
                </linearGradient>
              </defs>
              {data.shape === 'ellipse' ? (
                <ellipse cx="110" cy="75" rx="102" ry="66" fill={`url(#shape-fill-${id})`} className="node__shape-stroke" strokeWidth="1.6" />
              ) : data.shape === 'diamond' ? (
                <polygon points="110,8 212,75 110,142 8,75" fill={`url(#shape-fill-${id})`} className="node__shape-stroke" strokeWidth="1.6" />
              ) : (
                <rect x="8" y="8" width="204" height="134" rx="16" fill={`url(#shape-fill-${id})`} className="node__shape-stroke" strokeWidth="1.6" />
              )}
            </svg>
          </div>
        )}

        {data.kind === 'table' && (() => {
          const table = data.table ?? { columns: ['Beat', 'Shot', 'Note'], rows: [] };
          const tableStyle = data.tableStyle ?? {};
          const patchTable = (next: { columns: string[]; rows: string[][] }) => updateNodeData(id, { table: next });
          const patchStyle = (patch: Partial<NonNullable<typeof data.tableStyle>>) =>
            updateNodeData(id, { tableStyle: { ...tableStyle, ...patch } });
          const setCell = (rowIndex: number, columnIndex: number, value: string) => {
            const rows = table.rows.map((row, r) =>
              r === rowIndex ? row.map((cell, c) => (c === columnIndex ? value : cell)) : row,
            );
            patchTable({ columns: table.columns, rows });
          };
          const addRow = () =>
            patchTable({ columns: table.columns, rows: [...table.rows, table.columns.map(() => '')] });
          const addColumn = () =>
            patchTable({
              columns: [...table.columns, `Col ${table.columns.length + 1}`],
              rows: table.rows.map((row) => [...row, '']),
            });
          const fontSize = tableStyle.size === 'small' ? 10 : tableStyle.size === 'large' ? 14 : 12;
          const align = tableStyle.align ?? 'left';
          const AlignIcon = align === 'center' ? AlignCenter : align === 'right' ? AlignRight : AlignLeft;
          const cellStyle = {
            fontWeight: tableStyle.bold ? 650 : 400,
            fontStyle: tableStyle.italic ? 'italic' : 'normal',
            textAlign: align,
            fontSize,
            color: tableStyle.color,
          } as const;
          return (
            <>
              <NodeToolbar
                isVisible={selected || storeSelected}
                position={Position.Top}
                offset={14}
                className="table-toolbar"
              >
                <div
                  className="table-toolbar__bar nodrag"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    className="table-tool"
                    title="Text color"
                    aria-label="Text color"
                    onClick={() => setTableMenu(tableMenu === 'color' ? null : 'color')}
                  >
                    <span
                      className="table-tool__color"
                      style={{ background: tableStyle.color ?? '#f3f0fb' }}
                    />
                    <ChevronDown size={9} />
                  </button>
                  <select
                    className="table-tool table-tool--size"
                    value={tableStyle.size ?? 'medium'}
                    aria-label="Text size"
                    onChange={(event) => patchStyle({ size: event.target.value as 'small' | 'medium' | 'large' })}
                  >
                    <option value="small">Small</option>
                    <option value="medium">Medium</option>
                    <option value="large">Large</option>
                  </select>
                  <button
                    type="button"
                    className={tableStyle.bold ? 'table-tool is-active' : 'table-tool'}
                    aria-pressed={tableStyle.bold ?? false}
                    title="Bold"
                    onClick={() => patchStyle({ bold: !tableStyle.bold })}
                  >
                    <Bold size={13} />
                  </button>
                  <button
                    type="button"
                    className={tableStyle.italic ? 'table-tool is-active' : 'table-tool'}
                    aria-pressed={tableStyle.italic ?? false}
                    title="Italic"
                    onClick={() => patchStyle({ italic: !tableStyle.italic })}
                  >
                    <Italic size={13} />
                  </button>
                  <button
                    type="button"
                    className="table-tool"
                    title={`Align ${align}`}
                    onClick={() =>
                      patchStyle({ align: align === 'left' ? 'center' : align === 'center' ? 'right' : 'left' })
                    }
                  >
                    <AlignIcon size={13} />
                  </button>
                  <button
                    type="button"
                    className={tableMenu === 'more' ? 'table-tool is-active' : 'table-tool'}
                    title="More"
                    aria-label="More table actions"
                    onClick={() => setTableMenu(tableMenu === 'more' ? null : 'more')}
                  >
                    <MoreHorizontal size={14} />
                  </button>
                </div>
                {tableMenu === 'color' && (
                  <div className="table-toolbar__menu">
                    {['#f3f0fb', 'var(--accent-soft)', 'var(--accent)', '#8bd3ff', '#6ee7b7', '#fcd34d', '#fda4af'].map((color) => (
                      <button
                        key={color}
                        type="button"
                        className={tableStyle.color === color ? 'table-color is-selected' : 'table-color'}
                        style={{ background: color }}
                        aria-label={`Text color ${color}`}
                        onClick={() => {
                          patchStyle({ color });
                          setTableMenu(null);
                        }}
                      />
                    ))}
                  </div>
                )}
                {tableMenu === 'more' && (
                  <div className="table-toolbar__menu table-toolbar__menu--list">
                    <button type="button" onClick={() => { addRow(); setTableMenu(null); }}>Add row</button>
                    <button type="button" onClick={() => { addColumn(); setTableMenu(null); }}>Add column</button>
                    <button
                      type="button"
                      onClick={() => {
                        patchTable({ columns: table.columns, rows: table.rows.map((row) => row.map(() => '')) });
                        setTableMenu(null);
                      }}
                    >
                      Clear cells
                    </button>
                  </div>
                )}
              </NodeToolbar>

              <div
                className="node__table-wrap nodrag"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => event.stopPropagation()}
              >
                <table className="node__table">
                  <thead>
                    <tr>
                      {table.columns.map((column, columnIndex) => (
                        <th key={columnIndex}>
                          <input
                            value={column}
                            aria-label={`Column ${columnIndex + 1}`}
                            style={cellStyle}
                            onChange={(event) => {
                              const columns = table.columns.map((item, index) =>
                                index === columnIndex ? event.target.value : item,
                              );
                              patchTable({ columns, rows: table.rows });
                            }}
                          />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {table.columns.map((_, columnIndex) => (
                          <td key={columnIndex}>
                            <input
                              value={row[columnIndex] ?? ''}
                              aria-label={`Row ${rowIndex + 1} column ${columnIndex + 1}`}
                              style={cellStyle}
                              onChange={(event) => setCell(rowIndex, columnIndex, event.target.value)}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button
                  type="button"
                  className="table-plus table-plus--row"
                  title="Add row"
                  aria-label="Add row"
                  onClick={addRow}
                >
                  <Plus size={12} />
                </button>
                <button
                  type="button"
                  className="table-plus table-plus--col"
                  title="Add column"
                  aria-label="Add column"
                  onClick={addColumn}
                >
                  <Plus size={12} />
                </button>
              </div>
            </>
          );
        })()}
      </div>

      {data.kind !== 'output' && data.kind !== 'note' && data.kind !== 'shape' && data.kind !== 'table' && (
        <Handle type="source" position={Position.Right} className="node-handle node-handle--out" style={handleStyle} />
      )}
      {data.kind === 'reference' && (
        <span className="node-ref-plus" aria-hidden="true">
          <Plus size={11} />
        </span>
      )}
      {expanded && mediaUrl &&
        createPortal(
          <div
            className="media-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={`${mediaLabel} expanded view`}
          >
            <div className="media-lightbox__bar">
              <span className="media-lightbox__label">
                {gallery.length > 1 ? `${gallery.length} selected` : mediaLabel}
              </span>
              <div className="media-lightbox__actions">
                <button
                  type="button"
                  className="media-lightbox__btn"
                  onClick={downloadMedia}
                  title="Download"
                  aria-label="Download"
                >
                  <Download size={16} />
                </button>
                <button
                  type="button"
                  className="media-lightbox__btn"
                  onClick={() => setExpanded(false)}
                  title="Close"
                  aria-label="Close expanded view"
                >
                  <X size={17} />
                </button>
              </div>
            </div>
            <div className="media-lightbox__stage media-lightbox__stage--grid">
              {gallery.map((item) => (
                <figure className="media-lightbox__tile" key={`${item.url}-${item.label}`}>
                  {item.video ? (
                    <video src={item.url} muted loop playsInline preload="metadata" />
                  ) : (
                    <img src={item.url} alt={item.label} />
                  )}
                  <figcaption>{item.label}</figcaption>
                </figure>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
