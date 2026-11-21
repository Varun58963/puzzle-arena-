import { useEffect, useRef, useState } from 'react';
import type { PuzzleDifficulty } from '../types/arena';
import { soundFx } from '../lib/sound';

interface PieceState {
  id: number;
  row: number;
  col: number;
  top: -1 | 0 | 1;
  right: -1 | 0 | 1;
  bottom: -1 | 0 | 1;
  left: -1 | 0 | 1;
  x: number;
  y: number;
  locked: boolean;
  path: Path2D;
  snapFlashUntil: number;
  errorFlashUntil: number;
}

interface SavedBoardState {
  lockedIds: number[];
  positions: Record<number, { nx: number; ny: number }>;
}

interface LayoutMetrics {
  width: number;
  height: number;
  boardX: number;
  boardY: number;
  boardSize: number;
  cellSize: number;
  tabDepth: number;
  isPortrait: boolean;
}

interface JigsawCanvasProps {
  imageUrl: string;
  difficulty: PuzzleDifficulty;
  seed: number;
  scrambleSeed?: number;
  disabled?: boolean;
  showReferenceGhost?: boolean;
  storageKey?: string;
  onPieceLocked: (placedCount: number, totalPieces: number) => void;
  onIncorrectDrop?: (incorrectCount: number) => void;
  onComplete: () => void;
}

function createRng(seed: number) {
  let state = (seed >>> 0) || 123456789;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function traceJigsawEdge(
  path: Path2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dir: -1 | 0 | 1,
  tabDepth: number
) {
  if (dir === 0) {
    path.lineTo(x2, y2);
    return;
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = dy / len;
  const ny = -dx / len;

  const pt = (t: number, h: number): [number, number] => [
    x1 + ux * (t * len) + nx * (h * tabDepth * dir),
    y1 + uy * (t * len) + ny * (h * tabDepth * dir),
  ];

  const [s1x, s1y] = pt(0.35, 0);
  path.lineTo(s1x, s1y);

  const [c1aX, c1aY] = pt(0.37, 0.05);
  const [c1bX, c1bY] = pt(0.42, 0.22);
  const [n1x, n1y] = pt(0.39, 0.36);
  path.bezierCurveTo(c1aX, c1aY, c1bX, c1bY, n1x, n1y);

  const [c2aX, c2aY] = pt(0.35, 0.58);
  const [c2bX, c2bY] = pt(0.37, 1.0);
  const [apexX, apexY] = pt(0.5, 1.0);
  path.bezierCurveTo(c2aX, c2aY, c2bX, c2bY, apexX, apexY);

  const [c3aX, c3aY] = pt(0.63, 1.0);
  const [c3bX, c3bY] = pt(0.65, 0.58);
  const [n2x, n2y] = pt(0.61, 0.36);
  path.bezierCurveTo(c3aX, c3aY, c3bX, c3bY, n2x, n2y);

  const [c4aX, c4aY] = pt(0.58, 0.22);
  const [c4bX, c4bY] = pt(0.63, 0.05);
  const [s2x, s2y] = pt(0.65, 0);
  path.bezierCurveTo(c4aX, c4aY, c4bX, c4bY, s2x, s2y);

  path.lineTo(x2, y2);
}

function buildPiecePath(
  cellSize: number,
  tabDepth: number,
  top: -1 | 0 | 1,
  right: -1 | 0 | 1,
  bottom: -1 | 0 | 1,
  left: -1 | 0 | 1
): Path2D {
  const path = new Path2D();
  path.moveTo(0, 0);
  traceJigsawEdge(path, 0, 0, cellSize, 0, top, tabDepth);
  traceJigsawEdge(path, cellSize, 0, cellSize, cellSize, right, tabDepth);
  traceJigsawEdge(path, cellSize, cellSize, 0, cellSize, bottom, tabDepth);
  traceJigsawEdge(path, 0, cellSize, 0, 0, left, tabDepth);
  path.closePath();
  return path;
}

function computeLayout(width: number, height: number, gridSize: number): LayoutMetrics {
  const isPortrait = width < height * 1.05;
  const pad = Math.max(12, Math.min(26, width * 0.03));

  let boardSize: number;
  let boardX: number;
  let boardY: number;

  if (isPortrait) {
    const heightRatio = gridSize >= 5 ? 0.44 : 0.49;
    boardSize = Math.floor(Math.min(width - pad * 2, height * heightRatio));
    boardX = Math.floor((width - boardSize) / 2);
    boardY = Math.floor(pad + 4);
  } else {
    boardSize = Math.floor(Math.min(height - pad * 2, width * 0.5));
    boardX = Math.floor(pad + 10);
    boardY = Math.floor((height - boardSize) / 2);
  }

  boardSize = Math.max(150, boardSize);
  const cellSize = boardSize / gridSize;
  const tabDepth = cellSize * 0.22;

  return {
    width,
    height,
    boardX,
    boardY,
    boardSize,
    cellSize,
    tabDepth,
    isPortrait,
  };
}

export function JigsawCanvas({
  imageUrl,
  difficulty,
  seed,
  scrambleSeed = 0,
  disabled = false,
  showReferenceGhost = false,
  storageKey,
  onPieceLocked,
  onIncorrectDrop,
  onComplete,
}: JigsawCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const piecesRef = useRef<PieceState[]>([]);
  const layoutRef = useRef<LayoutMetrics | null>(null);
  const activeDragRef = useRef<{
    pieceId: number;
    offsetX: number;
    offsetY: number;
    pointerId: number;
  } | null>(null);
  const incorrectCountRef = useRef(0);
  const completedRef = useRef(false);

  const [imageReady, setImageReady] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  const gridSize = Math.round(Math.sqrt(difficulty));

  const callbacksRef = useRef({ onPieceLocked, onIncorrectDrop, onComplete });
  callbacksRef.current = { onPieceLocked, onIncorrectDrop, onComplete };

  const ghostRef = useRef(showReferenceGhost);
  ghostRef.current = showReferenceGhost;

  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const persistBoardState = (pieces: PieceState[], layout: LayoutMetrics) => {
    if (!storageKey) return;
    try {
      const lockedIds: number[] = [];
      const positions: Record<number, { nx: number; ny: number }> = {};
      for (const p of pieces) {
        if (p.locked) {
          lockedIds.push(p.id);
        } else {
          positions[p.id] = {
            nx: p.x / Math.max(1, layout.width),
            ny: p.y / Math.max(1, layout.height),
          };
        }
      }
      const payload: SavedBoardState = { lockedIds, positions };
      sessionStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // ignore storage quota
    }
  };

  // Load image and build crisp offscreen square canvas
  useEffect(() => {
    let cancelled = false;
    setImageReady(false);
    setImageError(null);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const offscreen = document.createElement('canvas');
      const res = 720;
      offscreen.width = res;
      offscreen.height = res;
      const ctx = offscreen.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0E172E';
        ctx.fillRect(0, 0, res, res);

        const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        let drawW = res;
        let drawH = res;
        let drawX = 0;
        let drawY = 0;
        if (imgAspect > 1) {
          drawH = res / imgAspect;
          drawY = (res - drawH) / 2;
        } else if (imgAspect < 1) {
          drawW = res * imgAspect;
          drawX = (res - drawW) / 2;
        }
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
      }
      sourceCanvasRef.current = offscreen;
      setImageReady(true);
    };
    img.onerror = () => {
      if (cancelled) return;
      setImageError('Failed to load puzzle image.');
    };
    img.src = imageUrl;

    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  // Initialize pieces & handle container resizing + animation render loop
  useEffect(() => {
    if (!imageReady || !containerRef.current || !canvasRef.current) return;

    piecesRef.current = [];
    layoutRef.current = null;
    activeDragRef.current = null;
    completedRef.current = false;

    const container = containerRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const buildOrResizePieces = (width: number, height: number) => {
      const nextLayout = computeLayout(width, height, gridSize);
      const prevLayout = layoutRef.current;
      layoutRef.current = nextLayout;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      if (piecesRef.current.length === 0) {
        let savedState: SavedBoardState | null = null;
        if (storageKey) {
          try {
            const raw = sessionStorage.getItem(storageKey);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) {
                savedState = { lockedIds: parsed, positions: {} };
              } else if (parsed && Array.isArray(parsed.lockedIds)) {
                savedState = parsed as SavedBoardState;
              }
            }
          } catch {
            // ignore
          }
        }
        const savedLocked = new Set<number>(savedState?.lockedIds || []);

        // Deterministic edge cut geometry shared fairly across all competitors
        const edgeRng = createRng(seed + difficulty * 97);
        const hEdges: (-1 | 1)[][] = [];
        for (let r = 0; r < gridSize - 1; r++) {
          hEdges[r] = [];
          for (let c = 0; c < gridSize; c++) {
            hEdges[r][c] = edgeRng() > 0.5 ? 1 : -1;
          }
        }
        const vEdges: (-1 | 1)[][] = [];
        for (let r = 0; r < gridSize; r++) {
          vEdges[r] = [];
          for (let c = 0; c < gridSize - 1; c++) {
            vEdges[r][c] = edgeRng() > 0.5 ? 1 : -1;
          }
        }

        // Independent per-participant piece scramble order and offsets
        const posRng = createRng(seed + scrambleSeed * 7919 + difficulty * 31);
        const margin = nextLayout.tabDepth + 10;
        const trayXMin = nextLayout.isPortrait
          ? margin
          : nextLayout.boardX + nextLayout.boardSize + margin + 16;
        const trayXMax = Math.max(trayXMin + 10, width - nextLayout.cellSize - margin);
        const trayYMin = nextLayout.isPortrait
          ? nextLayout.boardY + nextLayout.boardSize + margin + 14
          : margin + 10;
        const trayYMax = Math.max(trayYMin + 10, height - nextLayout.cellSize - margin);

        const indices = Array.from({ length: difficulty }, (_, i) => i);
        for (let i = indices.length - 1; i > 0; i--) {
          const j = Math.floor(posRng() * (i + 1));
          [indices[i], indices[j]] = [indices[j], indices[i]];
        }

        const created: PieceState[] = [];
        const colsInTray = Math.max(
          2,
          Math.floor((trayXMax - trayXMin + nextLayout.cellSize) / (nextLayout.cellSize * 1.12))
        );
        const rowsInTray = Math.max(1, Math.ceil(difficulty / colsInTray));

        indices.forEach((id, orderIdx) => {
          const row = Math.floor(id / gridSize);
          const col = id % gridSize;
          const top: -1 | 0 | 1 = row === 0 ? 0 : (-hEdges[row - 1][col] as -1 | 1);
          const right: -1 | 0 | 1 = col === gridSize - 1 ? 0 : vEdges[row][col];
          const bottom: -1 | 0 | 1 = row === gridSize - 1 ? 0 : hEdges[row][col];
          const left: -1 | 0 | 1 = col === 0 ? 0 : (-vEdges[row][col - 1] as -1 | 1);

          const isLocked = savedLocked.has(id);
          const savedPos = savedState?.positions?.[id];

          const tCol = orderIdx % colsInTray;
          const tRow = Math.floor(orderIdx / colsInTray);
          const slotW = (trayXMax - trayXMin) / Math.max(1, colsInTray - 1);
          const slotH = (trayYMax - trayYMin) / Math.max(1, rowsInTray - 1);

          const baseX =
            colsInTray <= 1 ? (trayXMin + trayXMax) / 2 : trayXMin + tCol * slotW;
          const baseY =
            rowsInTray <= 1 ? (trayYMin + trayYMax) / 2 : trayYMin + tRow * slotH;

          const jitterX = (posRng() - 0.5) * Math.min(18, nextLayout.cellSize * 0.25);
          const jitterY = (posRng() - 0.5) * Math.min(18, nextLayout.cellSize * 0.25);

          const x = isLocked
            ? nextLayout.boardX + col * nextLayout.cellSize
            : savedPos
              ? Math.min(width - nextLayout.cellSize - margin, Math.max(margin, savedPos.nx * width))
              : Math.min(trayXMax, Math.max(trayXMin, baseX + jitterX));
          const y = isLocked
            ? nextLayout.boardY + row * nextLayout.cellSize
            : savedPos
              ? Math.min(height - nextLayout.cellSize - margin, Math.max(margin, savedPos.ny * height))
              : Math.min(trayYMax, Math.max(trayYMin, baseY + jitterY));

          created.push({
            id,
            row,
            col,
            top,
            right,
            bottom,
            left,
            x,
            y,
            locked: isLocked,
            path: buildPiecePath(
              nextLayout.cellSize,
              nextLayout.tabDepth,
              top,
              right,
              bottom,
              left
            ),
            snapFlashUntil: 0,
            errorFlashUntil: 0,
          });
        });

        created.sort((a, b) => (a.locked ? 0 : 1) - (b.locked ? 0 : 1));
        piecesRef.current = created;

        const lockedCount = created.filter((p) => p.locked).length;
        if (lockedCount > 0) {
          callbacksRef.current.onPieceLocked(lockedCount, difficulty);
          if (lockedCount >= difficulty && !completedRef.current) {
            completedRef.current = true;
            callbacksRef.current.onComplete();
          }
        }
      } else if (prevLayout) {
        const scaleX = width / Math.max(1, prevLayout.width);
        const scaleY = height / Math.max(1, prevLayout.height);
        const margin = nextLayout.tabDepth + 6;

        piecesRef.current = piecesRef.current.map((p) => {
          const nextPath = buildPiecePath(
            nextLayout.cellSize,
            nextLayout.tabDepth,
            p.top,
            p.right,
            p.bottom,
            p.left
          );
          if (p.locked) {
            return {
              ...p,
              x: nextLayout.boardX + p.col * nextLayout.cellSize,
              y: nextLayout.boardY + p.row * nextLayout.cellSize,
              path: nextPath,
            };
          }
          return {
            ...p,
            x: Math.min(width - nextLayout.cellSize - margin, Math.max(margin, p.x * scaleX)),
            y: Math.min(height - nextLayout.cellSize - margin, Math.max(margin, p.y * scaleY)),
            path: nextPath,
          };
        });
      }
    };

    const rect = container.getBoundingClientRect();
    buildOrResizePieces(Math.max(300, rect.width), Math.max(360, rect.height));

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, entry.contentRect.width);
        const h = Math.max(360, entry.contentRect.height);
        buildOrResizePieces(w, h);
      }
    });
    observer.observe(container);

    let rafId = 0;
    const render = () => {
      const layout = layoutRef.current;
      const src = sourceCanvasRef.current;
      if (layout && src) {
        const dpr = canvas.width / Math.max(1, layout.width);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, layout.width, layout.height);

        const now = performance.now();
        const { boardX, boardY, boardSize, cellSize } = layout;

        // Target Puzzle Board Frame
        ctx.save();
        ctx.fillStyle = 'rgba(10, 17, 36, 0.9)';
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(boardX - 4, boardY - 4, boardSize + 8, boardSize + 8, 12);
        ctx.fill();
        ctx.stroke();

        if (ghostRef.current) {
          ctx.globalAlpha = 0.2;
          ctx.drawImage(src, boardX, boardY, boardSize, boardSize);
          ctx.globalAlpha = 1;
        }

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        for (let i = 1; i < gridSize; i++) {
          const gx = boardX + i * cellSize;
          const gy = boardY + i * cellSize;
          ctx.beginPath();
          ctx.moveTo(gx, boardY);
          ctx.lineTo(gx, boardY + boardSize);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(boardX, gy);
          ctx.lineTo(boardX + boardSize, gy);
          ctx.stroke();
        }
        ctx.restore();

        // Tray Guide
        ctx.save();
        ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
        ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
        if (layout.isPortrait) {
          ctx.fillText('Drag pieces onto the board above', boardX, boardY + boardSize + 18);
        } else {
          ctx.fillText('Piece Staging Zone', boardX + boardSize + 24, 24);
        }
        ctx.restore();

        // Draw Pieces
        const activeId = activeDragRef.current?.pieceId ?? -1;
        for (const piece of piecesRef.current) {
          const isDragging = piece.id === activeId;
          ctx.save();
          ctx.translate(piece.x, piece.y);

          if (isDragging) {
            ctx.translate(cellSize / 2, cellSize / 2);
            ctx.scale(1.05, 1.05);
            ctx.translate(-cellSize / 2, -cellSize / 2);
            ctx.shadowColor = 'rgba(79, 70, 229, 0.55)';
            ctx.shadowBlur = 18;
            ctx.shadowOffsetY = 8;
          } else if (!piece.locked) {
            ctx.shadowColor = 'rgba(2, 6, 23, 0.65)';
            ctx.shadowBlur = 10;
            ctx.shadowOffsetY = 4;
          }

          ctx.save();
          ctx.clip(piece.path);
          ctx.drawImage(
            src,
            -piece.col * cellSize,
            -piece.row * cellSize,
            boardSize,
            boardSize
          );
          ctx.restore();

          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;

          if (now < piece.snapFlashUntil) {
            ctx.strokeStyle = '#34D399';
            ctx.lineWidth = 3;
          } else if (now < piece.errorFlashUntil) {
            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 3;
          } else if (isDragging) {
            ctx.strokeStyle = '#818CF8';
            ctx.lineWidth = 2.5;
          } else if (piece.locked) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
            ctx.lineWidth = 1;
          } else {
            ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
            ctx.lineWidth = 1.5;
          }
          ctx.stroke(piece.path);
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [imageReady, difficulty, gridSize, seed, scrambleSeed, storageKey]);

  const getLocalPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabledRef.current || completedRef.current) return;
    const canvas = canvasRef.current;
    const layout = layoutRef.current;
    if (!canvas || !layout) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x, y } = getLocalPointer(e.clientX, e.clientY);

    ctx.setTransform(1, 0, 0, 1, 0, 0);

    let hitPiece: PieceState | null = null;
    for (let i = piecesRef.current.length - 1; i >= 0; i--) {
      const piece = piecesRef.current[i];
      if (piece.locked) continue;
      if (ctx.isPointInPath(piece.path, x - piece.x, y - piece.y)) {
        hitPiece = piece;
        break;
      }
    }

    if (!hitPiece) {
      let bestDist = 18 + layout.cellSize * 0.48;
      for (let i = piecesRef.current.length - 1; i >= 0; i--) {
        const piece = piecesRef.current[i];
        if (piece.locked) continue;
        const cx = piece.x + layout.cellSize / 2;
        const cy = piece.y + layout.cellSize / 2;
        const d = Math.hypot(x - cx, y - cy);
        if (d < bestDist) {
          bestDist = d;
          hitPiece = piece;
        }
      }
    }

    if (!hitPiece) return;

    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);

    piecesRef.current = [
      ...piecesRef.current.filter((p) => p.id !== hitPiece!.id),
      hitPiece,
    ];

    activeDragRef.current = {
      pieceId: hitPiece.id,
      offsetX: x - hitPiece.x,
      offsetY: y - hitPiece.y,
      pointerId: e.pointerId,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = activeDragRef.current;
    const layout = layoutRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !layout) return;
    if (disabledRef.current) {
      activeDragRef.current = null;
      return;
    }

    e.preventDefault();
    const { x, y } = getLocalPointer(e.clientX, e.clientY);
    const pad = 6;
    const minX = -layout.tabDepth + pad;
    const maxX = layout.width - layout.cellSize + layout.tabDepth - pad;
    const minY = -layout.tabDepth + pad;
    const maxY = layout.height - layout.cellSize + layout.tabDepth - pad;

    const nextX = Math.min(maxX, Math.max(minX, x - drag.offsetX));
    const nextY = Math.min(maxY, Math.max(minY, y - drag.offsetY));

    const target = piecesRef.current.find((p) => p.id === drag.pieceId);
    if (target) {
      target.x = nextX;
      target.y = nextY;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = activeDragRef.current;
    const layout = layoutRef.current;
    const canvas = canvasRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !layout) return;

    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    activeDragRef.current = null;

    const piece = piecesRef.current.find((p) => p.id === drag.pieceId);
    if (!piece || piece.locked) return;

    const targetX = layout.boardX + piece.col * layout.cellSize;
    const targetY = layout.boardY + piece.row * layout.cellSize;
    const dist = Math.hypot(piece.x - targetX, piece.y - targetY);
    const snapTolerance = Math.max(24, layout.cellSize * 0.32);

    if (dist <= snapTolerance) {
      piece.x = targetX;
      piece.y = targetY;
      piece.locked = true;
      piece.snapFlashUntil = performance.now() + 450;

      const locked = piecesRef.current.filter((p) => p.locked);
      const unlocked = piecesRef.current.filter((p) => !p.locked);
      piecesRef.current = [...locked, ...unlocked];

      persistBoardState(piecesRef.current, layout);

      const placedCount = locked.length;
      if (placedCount >= difficulty && !completedRef.current) {
        completedRef.current = true;
        soundFx.playVictory();
        callbacksRef.current.onPieceLocked(placedCount, difficulty);
        callbacksRef.current.onComplete();
      } else {
        soundFx.playSnap();
        callbacksRef.current.onPieceLocked(placedCount, difficulty);
      }
      return;
    }

    // Persist moved unlocked piece position too
    persistBoardState(piecesRef.current, layout);

    const pieceCenterX = piece.x + layout.cellSize / 2;
    const pieceCenterY = piece.y + layout.cellSize / 2;
    const insideBoard =
      pieceCenterX >= layout.boardX &&
      pieceCenterX <= layout.boardX + layout.boardSize &&
      pieceCenterY >= layout.boardY &&
      pieceCenterY <= layout.boardY + layout.boardSize;

    if (insideBoard) {
      piece.errorFlashUntil = performance.now() + 450;
      incorrectCountRef.current += 1;
      soundFx.playPenalty();
      callbacksRef.current.onIncorrectDrop?.(incorrectCountRef.current);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full min-h-[420px] select-none overflow-hidden rounded-2xl border border-slate-800/80 bg-[#070C1B]"
    >
      {!imageReady && !imageError && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
          Preparing jigsaw pieces...
        </div>
      )}

      {imageError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-sm text-amber-300">
          <p>{imageError}</p>
        </div>
      )}

      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ touchAction: 'none' }}
        className="block h-full w-full cursor-grab active:cursor-grabbing"
      />
    </div>
  );
}
