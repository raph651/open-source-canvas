import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Filter,
  FoldVertical,
  FolderOpen,
  Image as ImageIcon,
  LayoutGrid,
  List,
  ListChecks,
  Maximize2,
  MessageSquarePlus,
  MoreHorizontal,
  PanelLeftClose,
  Pencil,
  Play,
  Plus,
  Scan,
  Search,
  SquareDashed,
  Tag as TagIcon,
  Timeline as TimelineIcon,
  Trash2,
  Type,
  UnfoldVertical,
  Video as VideoIcon,
  X,
} from 'lucide-react';
import { Logo } from './Logo';
import { useCanvasStore } from '../store/useCanvasStore';
import {
  ASSET_TAG_COLOR,
  ASSET_TAGS,
  assetDownloadName,
  buildAssetItems,
  countAssets,
  sectionAssets,
  type AssetItem,
} from '../lib/assetLibrary';
import type { AssetConnectTarget, AssetMediaInput, AssetTag } from '../types';

interface AssetsPanelProps {
  onClose: () => void;
  onDuplicate: (items: AssetMediaInput[]) => void;
  onConnect: (items: AssetMediaInput[], target: 'text' | 'image' | 'video') => void;
  onAddToChat: () => void;
  onFocusNode: (nodeId: string) => void;
}

type PanelTab = 'canvas' | 'all';
type ViewMode = 'grid' | 'list';

const VIEW_STORAGE_KEY = 'framegraph.asset-view.v1';
const ALL_KINDS: Array<'image' | 'video'> = ['image', 'video'];

function readViewMode(): ViewMode {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function mediaInput(item: AssetItem): AssetMediaInput {
  return { url: item.url, kind: item.kind, name: item.name, aspect: item.aspect };
}

function triggerDownload(href: string, filename: string) {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

async function downloadItem(item: AssetItem) {
  const filename = assetDownloadName(item);
  let sameOrigin = true;
  try {
    const target = new URL(item.url, window.location.href);
    sameOrigin =
      target.origin === window.location.origin ||
      target.protocol === 'data:' ||
      target.protocol === 'blob:';
  } catch {
    sameOrigin = true;
  }
  // Same-origin media downloads must start inside the click gesture; awaiting fetch first makes
  // browsers drop the download, especially from a menu that is closing.
  if (sameOrigin) {
    triggerDownload(item.url, filename);
    return;
  }
  try {
    const response = await fetch(item.url);
    if (!response.ok) throw new Error(`download failed: ${response.status}`);
    const blob = await response.blob();
    const href = URL.createObjectURL(blob);
    triggerDownload(href, filename);
    window.setTimeout(() => URL.revokeObjectURL(href), 1500);
  } catch {
    // Cross-origin media can refuse fetch; the browser download attribute still works for many URLs.
    const anchor = document.createElement('a');
    anchor.href = item.url;
    anchor.download = filename;
    anchor.target = '_blank';
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }
}

export function AssetsPanel({ onClose, onDuplicate, onConnect, onAddToChat, onFocusNode }: AssetsPanelProps) {
  const doc = useCanvasStore((state) => (state.activeId ? state.docs[state.activeId] ?? null : null));
  const assets = useCanvasStore((state) => state.assets);
  const assetTags = useCanvasStore((state) => state.assetTags);
  const setAssetTag = useCanvasStore((state) => state.setAssetTag);
  const removeAssets = useCanvasStore((state) => state.removeAssets);
  const deleteNodes = useCanvasStore((state) => state.deleteNodes);
  const clearNodeOutputs = useCanvasStore((state) => state.clearNodeOutputs);
  const renameAsset = useCanvasStore((state) => state.renameAsset);
  const updateNodeData = useCanvasStore((state) => state.updateNodeData);
  const showToast = useCanvasStore((state) => state.showToast);

  const [tab, setTab] = useState<PanelTab>('canvas');
  const [query, setQuery] = useState('');
  const [shownKinds, setShownKinds] = useState<Set<'image' | 'video'>>(new Set(ALL_KINDS));
  const [tagFilter, setTagFilter] = useState<AssetTag[]>([]);
  const [grouped, setGrouped] = useState(true);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<ViewMode>(readViewMode);
  const [selected, setSelected] = useState<string[]>([]);
  const [multiSelect, setMultiSelect] = useState(false);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [cardMenu, setCardMenu] = useState<{ item: AssetItem; left: number; top: number } | null>(null);
  const [renameTarget, setRenameTarget] = useState<AssetItem | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [menu, setMenu] = useState<'filter' | 'layout' | 'add' | null>(null);
  const [addSubmenu, setAddSubmenu] = useState(false);
  const [addPinned, setAddPinned] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const cardMenuRef = useRef<HTMLDivElement>(null);
  const lastClickedIndex = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, viewMode);
    } catch {
      // Private mode can block storage; the choice still lasts for this session.
    }
  }, [viewMode]);

  const allItems = useMemo(
    () => buildAssetItems(doc, assets, assetTags, 'all'),
    [doc, assets, assetTags],
  );
  const tabItems = useMemo(
    () => (tab === 'canvas' ? allItems.filter((item) => item.onCanvas) : allItems),
    [allItems, tab],
  );
  const searched = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return tabItems;
    return tabItems.filter(
      (item) =>
        item.displayName.toLowerCase().includes(needle) ||
        item.name.toLowerCase().includes(needle),
    );
  }, [tabItems, query]);
  const counts = useMemo(() => countAssets(searched), [searched]);
  const filtered = useMemo(() => {
    const tags = new Set(tagFilter);
    return searched.filter(
      (item) =>
        shownKinds.has(item.kind) && (tags.size === 0 || (item.tag ? tags.has(item.tag) : false)),
    );
  }, [searched, shownKinds, tagFilter]);
  const sections = useMemo(
    () => sectionAssets(filtered, grouped, tab),
    [filtered, grouped, tab],
  );
  const visible = useMemo(() => sections.flatMap((section) => section.items), [sections]);
  const visibleKeys = useMemo(() => new Set(visible.map((item) => item.key)), [visible]);
  const itemByKey = useMemo(() => new Map(allItems.map((item) => [item.key, item])), [allItems]);
  const selectedItems = useMemo(
    () => selected.map((key) => itemByKey.get(key)).filter((item): item is AssetItem => Boolean(item)),
    [selected, itemByKey],
  );
  const previewItem = previewKey ? itemByKey.get(previewKey) : undefined;
  const cardMenuItem = cardMenu ? itemByKey.get(cardMenu.item.key) ?? cardMenu.item : null;

  // Keep selection honest when the visible set changes (tab switch, search, filter or delete).
  useEffect(() => {
    setSelected((current) => {
      const next = current.filter((key) => visibleKeys.has(key));
      return next.length === current.length ? current : next;
    });
  }, [visibleKeys]);

  useEffect(() => {
    if (!previewKey) return;
    const item = itemByKey.get(previewKey);
    if (!item || (tab === 'canvas' && !item.onCanvas)) setPreviewKey(null);
  }, [previewKey, itemByKey, tab]);

  useEffect(() => {
    if (!menu) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (toolsRef.current?.contains(event.target as Node)) return;
      setMenu(null);
      setAddPinned(false);
    };
    document.addEventListener('pointerdown', closeOnOutside, true);
    return () => document.removeEventListener('pointerdown', closeOnOutside, true);
  }, [menu]);

  useEffect(() => {
    if (!cardMenu) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (cardMenuRef.current?.contains(event.target as Node)) return;
      if ((event.target as Element | null)?.closest?.('.assetlib-card__more, .assetlib-row__more')) return;
      setCardMenu(null);
    };
    document.addEventListener('pointerdown', closeOnOutside, true);
    return () => document.removeEventListener('pointerdown', closeOnOutside, true);
  }, [cardMenu]);

  useEffect(() => {
    if (menu !== 'add') setAddSubmenu(false);
  }, [menu]);

  const filterOnlyDirty =
    shownKinds.size !== ALL_KINDS.length || tagFilter.length > 0 || !grouped;

  const clearFilters = () => {
    setShownKinds(new Set(ALL_KINDS));
    setTagFilter([]);
    setGrouped(true);
  };

  const clearEverything = () => {
    clearFilters();
    setQuery('');
  };

  const toggleKind = (kind: 'image' | 'video') => {
    setShownKinds((current) => {
      const next = new Set(current);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  };

  const toggleTag = (tag: AssetTag) => {
    setTagFilter((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag],
    );
  };

  const toggleSelected = (item: AssetItem, event?: { shiftKey?: boolean }) => {
    const index = visible.findIndex((candidate) => candidate.key === item.key);
    if (event?.shiftKey && lastClickedIndex.current !== null && index >= 0) {
      const from = Math.min(lastClickedIndex.current, index);
      const to = Math.max(lastClickedIndex.current, index);
      const range = visible.slice(from, to + 1).map((candidate) => candidate.key);
      setMultiSelect(true);
      setSelected((current) => [...new Set([...current, ...range])]);
      lastClickedIndex.current = index;
      return;
    }
    lastClickedIndex.current = index >= 0 ? index : null;
    if (!multiSelect) {
      // A plain click picks one asset. Multi-select is a mode, not a shortcut to select everything.
      setSelected((current) =>
        current.length === 1 && current[0] === item.key ? [] : [item.key],
      );
      return;
    }
    setSelected((current) =>
      current.includes(item.key)
        ? current.filter((key) => key !== item.key)
        : [...current, item.key],
    );
  };

  const expandAll = () => setCollapsed(new Set());
  const collapseAll = () =>
    setCollapsed(new Set(visible.map((item) => item.groupId).filter((id): id is string => Boolean(id))));

  const downloadSelected = () => {
    if (!selectedItems.length) return;
    showToast(
      `Downloading ${selectedItems.length} asset${selectedItems.length === 1 ? '' : 's'}…`,
    );
    // Fire all same-origin downloads inside the click gesture; browsers drop anchors queued
    // behind an await.
    for (const item of selectedItems) void downloadItem(item);
  };

  const deleteItems = (items: AssetItem[]) => {
    if (!items.length) return;
    const nodeIds = items
      .filter((item) => item.nodeKind !== 'model')
      .map((item) => item.nodeId)
      .filter((id): id is string => Boolean(id));
    const generatedIds = items
      .filter((item) => item.nodeKind === 'model')
      .map((item) => item.nodeId)
      .filter((id): id is string => Boolean(id));
    // In "On canvas" a shelf record stays in the library when its canvas node is removed; in
    // "All" the card represents the whole asset, so delete both copies.
    const shelfIds =
      tab === 'all'
        ? items.map((item) => item.assetId).filter((id): id is string => Boolean(id))
        : items
            .filter((item) => !item.nodeId)
            .map((item) => item.assetId)
            .filter((id): id is string => Boolean(id));
    const uniqueShelfIds = [...new Set(shelfIds)];
    if (generatedIds.length) clearNodeOutputs([...new Set(generatedIds)]);
    if (nodeIds.length) deleteNodes([...new Set(nodeIds)]);
    if (uniqueShelfIds.length) removeAssets(uniqueShelfIds);
    const removedKeys = new Set(items.map((item) => item.key));
    setSelected((current) => current.filter((key) => !removedKeys.has(key)));
    if (previewKey && removedKeys.has(previewKey)) setPreviewKey(null);
    showToast(`${items.length} item${items.length === 1 ? '' : 's'} removed`);
  };

  const removeSelected = () => {
    if (!selectedItems.length) return;
    deleteItems(selectedItems);
    setSelected([]);
    setMenu(null);
  };

  // Adding nodes is a canvas action: leave the preview so the narrower dock and the new nodes are visible.
  const withoutPreview = (action: () => void) => {
    if (!previewKey) {
      action();
      return;
    }
    setPreviewKey(null);
    window.requestAnimationFrame(action);
  };

  const duplicateItems = (items: AssetItem[]) => {
    if (!items.length) return;
    withoutPreview(() => {
      onDuplicate(items.map(mediaInput));
      // On phones the dock covers the whole stage; close it so the new node is visible.
      if (window.matchMedia('(max-width: 900px)').matches) onClose();
    });
  };

  const connectItems = (items: AssetItem[], target: AssetConnectTarget) => {
    if (!items.length) return;
    if (target === 'timeline') {
      showToast('Timeline is coming soon');
      return;
    }
    withoutPreview(() => {
      onConnect(items.map(mediaInput), target);
      if (window.matchMedia('(max-width: 900px)').matches) onClose();
    });
  };

  const connectSelected = (target: AssetConnectTarget) => {
    setMenu(null);
    setAddPinned(false);
    connectItems(selectedItems, target);
    setSelected([]);
  };

  const duplicateSelected = () => {
    setMenu(null);
    setAddPinned(false);
    duplicateItems(selectedItems);
    setSelected([]);
  };

  const addToChat = () => {
    setMenu(null);
    setAddPinned(false);
    setCardMenu(null);
    onAddToChat();
  };

  const handleCardClick = (item: AssetItem, event?: { shiftKey?: boolean }) => {
    // Multi-select is for choosing several assets; the preview card would cover the grid.
    if (multiSelect || event?.shiftKey) {
      toggleSelected(item, event);
      setPreviewKey(null);
      if (item.nodeId) onFocusNode(item.nodeId);
      return;
    }
    const wasSelected = selected.includes(item.key);
    const willDeselect = wasSelected && selected.length === 1;
    toggleSelected(item, event);
    if (willDeselect) {
      setPreviewKey(null);
      return;
    }
    setPreviewKey(item.key);
    if (item.nodeId) onFocusNode(item.nodeId);
  };

  const deselectItem = (item: AssetItem) => {
    setSelected((current) => current.filter((key) => key !== item.key));
    if (previewKey === item.key) setPreviewKey(null);
    if (cardMenu?.item.key === item.key) setCardMenu(null);
    lastClickedIndex.current = null;
  };

  const openCardMenu = (item: AssetItem, event: ReactMouseEvent<HTMLElement>) => {
    event.stopPropagation();
    if (cardMenu?.item.key === item.key) {
      setCardMenu(null);
      return;
    }
    setMenu(null);
    setAddPinned(false);
    const width = 252;
    const height = 400;
    const rect = event.currentTarget.getBoundingClientRect();
    const anchorX = event.clientX || rect.right;
    const anchorY = event.clientY || rect.top;
    setCardMenu({
      item,
      left: Math.max(12, Math.min(anchorX + 8, window.innerWidth - width - 12)),
      top: Math.max(12, Math.min(anchorY - 12, window.innerHeight - height - 12)),
    });
  };

  const closePreview = () => {
    const nodeId = previewItem?.nodeId;
    setPreviewKey(null);
    if (nodeId) window.requestAnimationFrame(() => onFocusNode(nodeId));
  };

  const openRename = (item: AssetItem) => {
    setCardMenu(null);
    setRenameTarget(item);
    setRenameDraft(item.displayName);
  };

  const saveRename = () => {
    const target = renameTarget;
    const name = renameDraft.trim();
    if (!target || !name) return;
    if (target.assetId) renameAsset(target.assetId, name);
    if (target.nodeId) {
      // The library, the node header and the mention handle all need the new name.
      updateNodeData(target.nodeId, { title: name, label: name });
    }
    setRenameTarget(null);
    setRenameDraft('');
  };

  const setItemTag = (item: AssetItem, tag: AssetTag | null) => {
    setAssetTag(item.url, item.tag === tag ? null : tag);
  };

  const handlePanelKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const target = event.target;
    const typing =
      target instanceof Element && Boolean(target.closest('input, textarea, [contenteditable="true"]'));
    if (event.key === 'Escape') {
      if (renameTarget) {
        setRenameTarget(null);
        setRenameDraft('');
      } else if (cardMenu) {
        setCardMenu(null);
      } else if (menu) {
        setMenu(null);
        setAddPinned(false);
      } else if (previewKey) {
        closePreview();
      } else if (selected.length) {
        setSelected([]);
      } else {
        onClose();
      }
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (typing) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      setMultiSelect(true);
      setSelected(visible.map((item) => item.key));
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && selected.length) {
      event.preventDefault();
      removeSelected();
    }
  };

  const activeFilterCount =
    (shownKinds.size !== ALL_KINDS.length ? 1 : 0) + tagFilter.length + (grouped ? 0 : 1);
  const groupCount = visible.filter((item) => item.groupId).length;
  // Outside multi-select a lone asset is just a highlight; entering the mode numbers it as 1.
  const showSelectionNumbers = multiSelect || selected.length > 1;

  return (
    <aside
      className={`assetlib${multiSelect ? ' is-multiselect' : ''}`}
      aria-label="Asset library"
      onKeyDown={handlePanelKeyDown}
      tabIndex={-1}
    >
      <div className="assetlib__main">
      <header className="assetlib__head">
        <span className="assetlib__mark">
          <Logo compact />
        </span>
        <div className="assetlib__title">
          <span className="assetlib__eyebrow">Asset library</span>
          <strong title={doc?.title}>{doc?.title?.trim() || 'Untitled canvas'}</strong>
        </div>
        <button
          type="button"
          className="assetlib__close"
          onClick={onClose}
          data-tooltip="Close library"
          aria-label="Close asset library"
        >
          <PanelLeftClose size={17} />
        </button>
      </header>

      <div className="assetlib__tools" ref={toolsRef}>
        {(!multiSelect || selected.length === 0) && (
          <div className="assetlib__tabs" role="tablist" aria-label="Asset scope">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'canvas'}
              className={tab === 'canvas' ? 'assetlib__tab is-active' : 'assetlib__tab'}
              onClick={() => setTab('canvas')}
            >
              On canvas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'all'}
              className={tab === 'all' ? 'assetlib__tab is-active' : 'assetlib__tab'}
              onClick={() => setTab('all')}
            >
              All
            </button>
          </div>
        )}

        <div className="assetlib__searchrow">
          <label className="assetlib-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tab === 'canvas' ? 'Search in this canvas…' : 'Search all assets…'}
              aria-label={tab === 'canvas' ? 'Search in this canvas' : 'Search all assets'}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                data-tooltip="Clear search"
                aria-label="Clear search"
              >
                <X size={12} />
              </button>
            )}
          </label>

          <div className="assetlib__iconbar">
            <button
              type="button"
              className={multiSelect ? 'assetlib__icon is-active' : 'assetlib__icon'}
              onClick={() => {
                if (multiSelect) {
                  // Leave the mode and return the library to its untouched state.
                  setMultiSelect(false);
                  setSelected([]);
                  setPreviewKey(null);
                  setCardMenu(null);
                  setMenu(null);
                  setAddPinned(false);
                  lastClickedIndex.current = null;
                  return;
                }
                setMultiSelect(true);
                setPreviewKey(null);
              }}
              data-tooltip={multiSelect ? 'Exit multi-select' : 'Multi-select'}
              aria-label={multiSelect ? 'Turn off multi-select' : 'Multi-select'}
              aria-pressed={multiSelect}
            >
              <ListChecks size={17} />
            </button>

            <div className="assetlib__popwrap">
              <button
                type="button"
                className={menu === 'filter' || activeFilterCount ? 'assetlib__icon is-active' : 'assetlib__icon'}
                onClick={() => setMenu((current) => (current === 'filter' ? null : 'filter'))}
                data-tooltip="Filter"
                aria-label="Filter assets"
                aria-expanded={menu === 'filter'}
              >
                <Filter size={17} />
                {activeFilterCount > 0 && <span className="assetlib__badge">{activeFilterCount}</span>}
              </button>
              {menu === 'filter' && (
                <div className="assetlib-pop assetlib-pop--filter" role="dialog" aria-label="Filter assets">
                  <span className="assetlib-pop__label">Node types</span>
                  <button
                    type="button"
                    className={shownKinds.has('image') ? 'assetlib-pop__row is-on' : 'assetlib-pop__row'}
                    onClick={() => toggleKind('image')}
                  >
                    <ImageIcon size={14} />
                    <span>Images</span>
                    <em>{counts.images}</em>
                    {shownKinds.has('image') && <Check size={14} className="assetlib-pop__check" />}
                  </button>
                  <button
                    type="button"
                    className={shownKinds.has('video') ? 'assetlib-pop__row is-on' : 'assetlib-pop__row'}
                    onClick={() => toggleKind('video')}
                  >
                    <VideoIcon size={14} />
                    <span>Videos</span>
                    <em>{counts.videos}</em>
                    {shownKinds.has('video') && <Check size={14} className="assetlib-pop__check" />}
                  </button>
                  <button
                    type="button"
                    className={grouped ? 'assetlib-pop__row is-on' : 'assetlib-pop__row'}
                    onClick={() => setGrouped((value) => !value)}
                    disabled={counts.groups === 0}
                    title="Group assets by the canvas groups they live in"
                  >
                    <SquareDashed size={14} />
                    <span>Groups</span>
                    <em>{counts.groups}</em>
                    {grouped && <Check size={14} className="assetlib-pop__check" />}
                  </button>

                  <span className="assetlib-pop__sep" />
                  <span className="assetlib-pop__label">Tag types</span>
                  <div className="assetlib-tagrow">
                    {ASSET_TAGS.map((tag) => {
                      const on = tagFilter.includes(tag.id);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          className={on ? 'assetlib-tagdot is-on' : 'assetlib-tagdot'}
                          style={{ ['--tag-color' as string]: tag.color }}
                          title={`${tag.label}${on ? ' (filtering)' : ''}`}
                          aria-pressed={on}
                          aria-label={`Filter by ${tag.label}`}
                          onClick={() => toggleTag(tag.id)}
                        >
                          {on && <Check size={12} />}
                        </button>
                      );
                    })}
                  </div>

                  <span className="assetlib-pop__sep" />
                  <button
                    type="button"
                    className="assetlib-pop__clear"
                    disabled={!filterOnlyDirty}
                    onClick={clearFilters}
                  >
                    Clear all
                  </button>
                </div>
              )}
            </div>

            <div className="assetlib__popwrap">
              <button
                type="button"
                className={menu === 'layout' ? 'assetlib__icon is-active' : 'assetlib__icon'}
                onClick={() => setMenu((current) => (current === 'layout' ? null : 'layout'))}
                data-tooltip="Layout"
                aria-label="Layout"
                aria-expanded={menu === 'layout'}
              >
                {viewMode === 'grid' ? <LayoutGrid size={17} /> : <List size={17} />}
              </button>
              {menu === 'layout' && (
                <div className="assetlib-pop assetlib-pop--layout" role="dialog" aria-label="Layout">
                  <span className="assetlib-pop__label">Layout mode</span>
                  <button
                    type="button"
                    className={viewMode === 'list' ? 'assetlib-pop__row is-on' : 'assetlib-pop__row'}
                    onClick={() => {
                      setViewMode('list');
                      setMenu(null);
                    }}
                  >
                    <List size={14} />
                    <span>List view</span>
                    {viewMode === 'list' && <Check size={14} className="assetlib-pop__check" />}
                  </button>
                  <button
                    type="button"
                    className={viewMode === 'grid' ? 'assetlib-pop__row is-on' : 'assetlib-pop__row'}
                    onClick={() => {
                      setViewMode('grid');
                      setMenu(null);
                    }}
                  >
                    <LayoutGrid size={14} />
                    <span>Grid view</span>
                    {viewMode === 'grid' && <Check size={14} className="assetlib-pop__check" />}
                  </button>

                  <span className="assetlib-pop__sep" />
                  <span className="assetlib-pop__label">Group settings</span>
                  <button
                    type="button"
                    className="assetlib-pop__row"
                    onClick={expandAll}
                    disabled={!grouped || !groupCount}
                  >
                    <UnfoldVertical size={14} />
                    <span>Expand all groups</span>
                  </button>
                  <button
                    type="button"
                    className="assetlib-pop__row"
                    onClick={collapseAll}
                    disabled={!grouped || !groupCount}
                  >
                    <FoldVertical size={14} />
                    <span>Collapse all groups</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {multiSelect && selected.length > 0 && (
          <div className="assetlib__selection" role="toolbar" aria-label="Selected assets">
            <span className="assetlib__selection-count">
              <strong>{selected.length}</strong> selected
            </span>
            <div className="assetlib__selection-actions">
              <div
                className="assetlib-addwrap"
                onMouseEnter={() => setMenu('add')}
                onMouseLeave={() => {
                  if (!addPinned) setMenu(null);
                }}
              >
                <button
                  type="button"
                  className={menu === 'add' ? 'assetlib__selbtn is-active' : 'assetlib__selbtn'}
                  onClick={() => {
                    if (menu === 'add' && addPinned) {
                      setMenu(null);
                      setAddPinned(false);
                    } else {
                      setMenu('add');
                      setAddPinned(true);
                    }
                  }}
                  onFocus={() => setMenu('add')}
                  data-tooltip="Add to…"
                  aria-label="Add to…"
                  aria-haspopup="menu"
                  aria-expanded={menu === 'add'}
                >
                  <span className="assetlib__scanplus">
                    <Scan size={16} />
                    <Plus size={8} />
                  </span>
                </button>

                {menu === 'add' && (
                  <div className="assetlib-addmenu">
                    <div className="assetlib-addmenu__panel" role="menu" aria-label="Add selected assets to">
                    <span className="assetlib-pop__label">Add to…</span>
                    <div
                      className={addSubmenu ? 'assetlib-addrow is-open' : 'assetlib-addrow'}
                      role="menuitem"
                      aria-haspopup="menu"
                      aria-expanded={addSubmenu}
                      tabIndex={0}
                      onMouseEnter={() => setAddSubmenu(true)}
                      onFocus={() => setAddSubmenu(true)}
                      onClick={() => setAddSubmenu((value) => !value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setAddSubmenu((value) => !value);
                        }
                      }}
                    >
                      <Plus size={15} />
                      <span>Reference and connect to…</span>
                      <ChevronRight size={14} className="assetlib-addrow__chevron" />
                      {addSubmenu && (
                        <div className="assetlib-submenu" role="menu" aria-label="Create node">
                          <button type="button" role="menuitem" onClick={() => connectSelected('text')}>
                            <Type size={15} />
                            <span>Text</span>
                          </button>
                          <button type="button" role="menuitem" onClick={() => connectSelected('image')}>
                            <ImageIcon size={15} />
                            <span>Image</span>
                          </button>
                          <button type="button" role="menuitem" onClick={() => connectSelected('video')}>
                            <VideoIcon size={15} />
                            <span>Video</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="is-soon"
                            onClick={() => connectSelected('timeline')}
                          >
                            <TimelineIcon size={15} />
                            <span>Timeline</span>
                            <em>Soon</em>
                          </button>
                        </div>
                      )}
                    </div>
                    <button type="button" className="assetlib-addrow" role="menuitem" onClick={duplicateSelected}>
                      <SquareDashed size={15} />
                      <span>Duplicate to canvas</span>
                    </button>
                    <button type="button" className="assetlib-addrow" role="menuitem" onClick={addToChat}>
                      <MessageSquarePlus size={15} />
                      <span>Add to chat</span>
                      <em>Soon</em>
                    </button>
                    </div>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="assetlib__selbtn"
                onClick={() => void downloadSelected()}
                data-tooltip="Download"
                aria-label="Download selected"
              >
                <Download size={16} />
              </button>
              <span className="assetlib__divider" />
              <button
                type="button"
                className="assetlib__selbtn is-danger"
                onClick={removeSelected}
                data-tooltip="Delete"
                aria-label="Delete selected"
              >
                <Trash2 size={16} />
              </button>
              <button
                type="button"
                className="assetlib__selbtn"
                onClick={() => setSelected([])}
                data-tooltip="Cancel selection"
                aria-label="Cancel selection"
              >
                <X size={17} />
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="assetlib__scroll">
        {visible.length === 0 ? (
          <div className="assetlib-empty">
            <span className="assetlib-empty__icon">
              <FolderOpen size={22} />
            </span>
            <strong>
              {query.trim() || tagFilter.length || shownKinds.size < ALL_KINDS.length
                ? 'No matching assets'
                : tab === 'canvas'
                  ? 'Nothing on this canvas yet'
                  : 'No assets yet'}
            </strong>
            <span>
              {query.trim() || tagFilter.length || shownKinds.size < ALL_KINDS.length
                ? 'Try another search, or clear the filters to see everything.'
                : 'Drop an image or video on the canvas, or generate a render.'}
            </span>
            {(query.trim() || tagFilter.length || shownKinds.size < ALL_KINDS.length) && (
              <button type="button" onClick={clearEverything}>
                Clear search and filters
              </button>
            )}
          </div>
        ) : (
          sections.map((section) => {
            const isCollapsed = collapsed.has(section.id);
            return (
              <section className={`assetlib-section${section.id === 'ungrouped' ? ' assetlib-section--ungrouped' : ''}`} key={section.id}>
                {section.title && (
                  <button
                    type="button"
                    className="assetlib-section__head"
                    onClick={() =>
                      setCollapsed((current) => {
                        const next = new Set(current);
                        if (next.has(section.id)) next.delete(section.id);
                        else next.add(section.id);
                        return next;
                      })
                    }
                    aria-expanded={!isCollapsed}
                  >
                    {section.collapsible && (
                      isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />
                    )}
                    <span>{section.title}</span>
                    <em>{section.items.length}</em>
                  </button>
                )}
                {!isCollapsed && (
                  viewMode === 'grid' ? (
                    <div className="assetlib-grid">
                      {section.items.map((item) => (
                        <AssetCard
                          key={item.key}
                          item={item}
                          selectedIndex={selected.indexOf(item.key)}
                          isSelected={selected.includes(item.key)}
                          showNumber={showSelectionNumbers}
                          selectMode={multiSelect}
                          menuOpen={cardMenu?.item.key === item.key}
                          onSelect={(event) => handleCardClick(item, event)}
                          onDeselect={() => deselectItem(item)}
                          onMenu={(event) => openCardMenu(item, event)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="assetlib-list">
                      {section.items.map((item) => (
                        <AssetRow
                          key={item.key}
                          item={item}
                          selectedIndex={selected.indexOf(item.key)}
                          isSelected={selected.includes(item.key)}
                          showNumber={showSelectionNumbers}
                          selectMode={multiSelect}
                          menuOpen={cardMenu?.item.key === item.key}
                          onSelect={(event) => handleCardClick(item, event)}
                          onDeselect={() => deselectItem(item)}
                          onMenu={(event) => openCardMenu(item, event)}
                        />
                      ))}
                    </div>
                  )
                )}
              </section>
            );
          })
        )}
      </div>

      <footer className="assetlib__foot">
        <span>
          {multiSelect && selected.length
            ? `${selected.length} selected`
            : `${visible.length} item${visible.length === 1 ? '' : 's'}${
                visible.length !== tabItems.length ? ` of ${tabItems.length}` : ''
              }`}
        </span>
        <span>Click to preview · drag to canvas</span>
      </footer>
      </div>

      {previewItem && !multiSelect && selected.length <= 1 &&
        createPortal(
          <AssetPreview item={previewItem} onClose={closePreview} />,
          document.body,
        )}

      {cardMenu && cardMenuItem &&
        createPortal(
          <AssetCardMenu
            item={cardMenuItem}
            left={cardMenu.left}
            top={cardMenu.top}
            menuRef={cardMenuRef}
            canFocus={Boolean(cardMenuItem.nodeId)}
            onClose={() => setCardMenu(null)}
            onDuplicate={() => {
              duplicateItems([cardMenuItem]);
              setCardMenu(null);
            }}
            onConnect={(target) => {
              connectItems([cardMenuItem], target);
              setCardMenu(null);
            }}
            onAddToChat={addToChat}
            onFocus={() => {
              if (cardMenuItem.nodeId) onFocusNode(cardMenuItem.nodeId);
              setCardMenu(null);
            }}
            onRename={() => openRename(cardMenuItem)}
            onDownload={() => {
              void downloadItem(cardMenuItem);
              showToast(`Downloading ${cardMenuItem.displayName}…`);
              setCardMenu(null);
            }}
            onTag={(tag) => setItemTag(cardMenuItem, tag)}
            onDelete={() => {
              deleteItems([cardMenuItem]);
              setCardMenu(null);
            }}
          />,
          document.body,
        )}

      {renameTarget &&
        createPortal(
          <div className="assetlib-dialog" role="presentation" onClick={() => setRenameTarget(null)}>
            <form
              className="assetlib-dialog__card"
              role="dialog"
              aria-modal="true"
              aria-label="Rename asset"
              onClick={(event) => event.stopPropagation()}
              onSubmit={(event) => {
                event.preventDefault();
                saveRename();
              }}
            >
              <span className="assetlib-pop__label">Rename asset</span>
              <input
                autoFocus
                value={renameDraft}
                onChange={(event) => setRenameDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setRenameTarget(null);
                  }
                }}
                aria-label="Asset name"
              />
              <div className="assetlib-dialog__actions">
                <button type="button" onClick={() => setRenameTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="is-primary" disabled={!renameDraft.trim()}>
                  Save
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}
    </aside>
  );
}

interface AssetCardProps {
  item: AssetItem;
  isSelected: boolean;
  selectedIndex: number;
  showNumber: boolean;
  selectMode: boolean;
  menuOpen: boolean;
  onSelect: (event?: { shiftKey?: boolean }) => void;
  onDeselect: () => void;
  onMenu: (event: ReactMouseEvent<HTMLElement>) => void;
}

function AssetCard({ item, isSelected, selectedIndex, showNumber, selectMode, menuOpen, onSelect, onDeselect, onMenu }: AssetCardProps) {
  return (
    <div
      className={`assetlib-card${isSelected ? ' is-selected' : ''}${menuOpen ? ' is-menu-open' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      aria-label={`${item.displayName}${isSelected ? `, selected${showNumber ? ` number ${selectedIndex + 1}` : ''}` : ''}`}
      title={item.onCanvas ? `${item.name} · on canvas` : `${item.name} · in library`}
      draggable
      onClick={onSelect}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onDeselect();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect();
        }
      }}
      onDragStart={(event) => {
        event.dataTransfer.setData(
          'application/x-framegraph-asset-item',
          JSON.stringify(mediaInput(item)),
        );
        event.dataTransfer.setData('text/plain', item.name);
        event.dataTransfer.effectAllowed = 'copy';
      }}
    >
      <div className="assetlib-card__media">
        {item.kind === 'video' ? (
          <video
            src={item.url}
            muted
            loop
            playsInline
            preload="metadata"
            onMouseEnter={(event) => void event.currentTarget.play().catch(() => {})}
            onMouseLeave={(event) => {
              event.currentTarget.pause();
              event.currentTarget.currentTime = 0;
            }}
          />
        ) : (
          <img src={item.url} alt="" loading="lazy" draggable={false} />
        )}
        {isSelected ? (
          showNumber ? <span className="assetlib-card__num">{selectedIndex + 1}</span> : null
        ) : selectMode ? (
          <span className="assetlib-card__check">
            <Check size={10} />
          </span>
        ) : null}
        {item.kind === 'video' && (
          <span className="assetlib-card__play">
            <Play size={9} fill="currentColor" />
          </span>
        )}
        <button
          type="button"
          className={menuOpen ? 'assetlib-card__more is-open' : 'assetlib-card__more'}
          onClick={(event) => {
            event.stopPropagation();
            onMenu(event);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          title="More options"
          aria-label="More options"
        >
          <MoreHorizontal size={16} />
        </button>
      </div>
      <div className="assetlib-card__meta">
        {item.tag && (
          <span
            className="assetlib-tagmark"
            style={{ background: ASSET_TAG_COLOR[item.tag] }}
            title={ASSET_TAGS.find((tag) => tag.id === item.tag)?.label}
          />
        )}
        <strong>{item.displayName}</strong>
      </div>
    </div>
  );
}

interface AssetRowProps {
  item: AssetItem;
  isSelected: boolean;
  selectedIndex: number;
  showNumber: boolean;
  selectMode: boolean;
  menuOpen: boolean;
  onSelect: (event?: { shiftKey?: boolean }) => void;
  onDeselect: () => void;
  onMenu: (event: ReactMouseEvent<HTMLElement>) => void;
}

function AssetRow({ item, isSelected, selectedIndex, showNumber, selectMode, menuOpen, onSelect, onDeselect, onMenu }: AssetRowProps) {
  return (
    <div
      className={`assetlib-row${isSelected ? ' is-selected' : ''}${menuOpen ? ' is-menu-open' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      aria-label={item.displayName}
      title={item.onCanvas ? `${item.name} · on canvas` : `${item.name} · in library`}
      draggable
      onClick={onSelect}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onDeselect();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect();
        }
      }}
      onDragStart={(event) => {
        event.dataTransfer.setData(
          'application/x-framegraph-asset-item',
          JSON.stringify(mediaInput(item)),
        );
        event.dataTransfer.setData('text/plain', item.name);
        event.dataTransfer.effectAllowed = 'copy';
      }}
    >
      <span
        className={
          isSelected
            ? showNumber
              ? 'assetlib-row__num is-on'
              : 'assetlib-row__num is-plain'
            : selectMode
              ? 'assetlib-row__num'
              : 'assetlib-row__num is-plain'
        }
      >
        {isSelected ? (showNumber ? selectedIndex + 1 : null) : selectMode ? <Check size={10} /> : null}
      </span>
      <span className="assetlib-row__media">
        {item.kind === 'video' ? (
          <video src={item.url} muted loop playsInline preload="metadata" />
        ) : (
          <img src={item.url} alt="" loading="lazy" draggable={false} />
        )}
      </span>
      <span className="assetlib-row__body">
        <strong>
          {item.tag && (
            <span
              className="assetlib-tagmark"
              style={{ background: ASSET_TAG_COLOR[item.tag] }}
              title={ASSET_TAGS.find((tag) => tag.id === item.tag)?.label}
            />
          )}
          {item.displayName}
        </strong>
        <em>
          {item.kind} · {item.onCanvas ? 'on canvas' : item.source}
        </em>
      </span>
      <button
        type="button"
        className={menuOpen ? 'assetlib-row__more is-open' : 'assetlib-row__more'}
        onClick={(event) => {
          event.stopPropagation();
          onMenu(event);
        }}
        onPointerDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        title="More options"
        aria-label="More options"
      >
        <MoreHorizontal size={15} />
      </button>
    </div>
  );
}

interface AssetPreviewProps {
  item: AssetItem;
  onClose: () => void;
}

function AssetPreview({ item, onClose }: AssetPreviewProps) {
  return (
    <aside className="asset-preview-card" aria-label={`Preview of ${item.displayName}`}>
      {item.kind === 'video' ? (
        <video src={item.url} controls playsInline preload="metadata" />
      ) : (
        <img src={item.url} alt={item.displayName} />
      )}
      <button
        type="button"
        className="asset-preview-card__close"
        onClick={onClose}
        data-tooltip="Close preview"
        aria-label="Close preview"
      >
        <X size={15} />
      </button>
    </aside>
  );
}

interface AssetCardMenuProps {
  item: AssetItem;
  left: number;
  top: number;
  menuRef: React.RefObject<HTMLDivElement | null>;
  canFocus: boolean;
  onClose: () => void;
  onDuplicate: () => void;
  onConnect: (target: AssetConnectTarget) => void;
  onAddToChat: () => void;
  onFocus: () => void;
  onRename: () => void;
  onDownload: () => void;
  onTag: (tag: AssetTag | null) => void;
  onDelete: () => void;
}

function AssetCardMenu({
  item,
  left,
  top,
  menuRef,
  canFocus,
  onClose,
  onDuplicate,
  onConnect,
  onAddToChat,
  onFocus,
  onRename,
  onDownload,
  onTag,
  onDelete,
}: AssetCardMenuProps) {
  const [submenu, setSubmenu] = useState(false);
  const flipSubmenu = left + 252 + 190 > window.innerWidth;

  return (
    <div
      className="assetlib-cardmenu"
      role="menu"
      aria-label={`${item.displayName} options`}
      style={{ left, top }}
      ref={menuRef}
    >
      <button type="button" className="assetlib-addrow" role="menuitem" onClick={onDuplicate}>
        <SquareDashed size={15} />
        <span>Duplicate</span>
      </button>

      <div
        className={submenu ? 'assetlib-addrow is-open' : 'assetlib-addrow'}
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={submenu}
        tabIndex={0}
        onMouseEnter={() => setSubmenu(true)}
        onFocus={() => setSubmenu(true)}
        onClick={() => setSubmenu((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setSubmenu((value) => !value);
          }
        }}
      >
        <Plus size={15} />
        <span>Reference and connect to…</span>
        <ChevronRight size={14} className="assetlib-addrow__chevron" />
        {submenu && (
          <div
            className={flipSubmenu ? 'assetlib-submenu is-left' : 'assetlib-submenu'}
            role="menu"
            aria-label="Create node"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onConnect('text');
                onClose();
              }}
            >
              <Type size={15} />
              <span>Text</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onConnect('image');
                onClose();
              }}
            >
              <ImageIcon size={15} />
              <span>Image</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onConnect('video');
                onClose();
              }}
            >
              <VideoIcon size={15} />
              <span>Video</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="is-soon"
              onClick={() => {
                onConnect('timeline');
                onClose();
              }}
            >
              <TimelineIcon size={15} />
              <span>Timeline</span>
              <em>Soon</em>
            </button>
          </div>
        )}
      </div>

      <button type="button" className="assetlib-addrow" role="menuitem" onClick={onAddToChat}>
        <MessageSquarePlus size={15} />
        <span>Add to chat</span>
        <em>Soon</em>
      </button>

      <button
        type="button"
        className="assetlib-addrow"
        role="menuitem"
        onClick={onFocus}
        disabled={!canFocus}
        title={canFocus ? 'Focus the canvas on this asset' : 'This asset is not on the canvas'}
      >
        <Maximize2 size={15} />
        <span>Focus on canvas</span>
      </button>

      <button type="button" className="assetlib-addrow" role="menuitem" onClick={onRename}>
        <Pencil size={15} />
        <span>Rename</span>
      </button>

      <button type="button" className="assetlib-addrow" role="menuitem" onClick={onDownload}>
        <Download size={15} />
        <span>Download</span>
      </button>

      <div className="assetlib-cardmenu__tagrow">
        <span className="assetlib-pop__label">
          <TagIcon size={12} /> Tag
        </span>
        <div className="assetlib-tagrow">
          <button
            type="button"
            className={!item.tag ? 'assetlib-tagdot assetlib-tagdot--none is-on' : 'assetlib-tagdot assetlib-tagdot--none'}
            title="No tag"
            aria-pressed={!item.tag}
            aria-label="No tag"
            onClick={() => onTag(null)}
          />
          {ASSET_TAGS.map((tag) => {
            const on = item.tag === tag.id;
            return (
              <button
                key={tag.id}
                type="button"
                className={on ? 'assetlib-tagdot is-on' : 'assetlib-tagdot'}
                style={{ ['--tag-color' as string]: tag.color }}
                title={`${tag.label}${on ? ' (click to clear)' : ''}`}
                aria-pressed={on}
                aria-label={`Tag ${tag.label}`}
                onClick={() => onTag(tag.id)}
              >
                {on && <Check size={12} />}
              </button>
            );
          })}
        </div>
      </div>

      <span className="assetlib-cardmenu__divider" />

      <button
        type="button"
        className="assetlib-addrow is-danger"
        role="menuitem"
        onClick={onDelete}
      >
        <Trash2 size={15} />
        <span>Delete</span>
      </button>
    </div>
  );
}
