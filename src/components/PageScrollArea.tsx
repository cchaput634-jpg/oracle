import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import { ChevronDown, ChevronUp } from "lucide-react";

interface PageScrollAreaProps {
  children: ReactNode;
}

const MIN_THUMB_HEIGHT = 44;
const STEP_RATIO = 0.35;
const HOLD_DELAY_MS = 280;
const HOLD_INTERVAL_MS = 50;
const HOLD_STEP_PX = 42;

export function PageScrollArea({ children }: PageScrollAreaProps) {
  const { pathname } = useLocation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const [canScroll, setCanScroll] = useState(false);
  const [thumbHeight, setThumbHeight] = useState(MIN_THUMB_HEIGHT);
  const [thumbTop, setThumbTop] = useState(0);
  const [scrollPercent, setScrollPercent] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    startY: number;
    startScrollTop: number;
    maxThumbTop: number;
    maxScrollTop: number;
  } | null>(null);

  const holdTimeoutRef = useRef<number | null>(null);
  const holdIntervalRef = useRef<number | null>(null);

  const updateMetrics = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const { scrollTop, scrollHeight, clientHeight } = el;
    const maxScroll = scrollHeight - clientHeight;

    if (maxScroll <= 2) {
      setCanScroll(false);
      setScrollPercent(0);
      return;
    }

    setCanScroll(true);

    const trackHeight = trackRef.current?.clientHeight ?? Math.max(clientHeight - 96, 80);
    const ratio = clientHeight / scrollHeight;
    const nextThumbHeight = Math.max(
      MIN_THUMB_HEIGHT,
      Math.min(trackHeight, Math.round(trackHeight * ratio))
    );
    const maxThumbTop = Math.max(trackHeight - nextThumbHeight, 0);
    const progress = Math.min(1, Math.max(0, scrollTop / maxScroll));

    setThumbHeight(nextThumbHeight);
    setThumbTop(progress * maxThumbTop);
    setScrollPercent(Math.round(progress * 100));
  }, []);

  // Remise en haut de page à chaque changement de route
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    const raf = window.requestAnimationFrame(updateMetrics);
    return () => window.cancelAnimationFrame(raf);
  }, [pathname, updateMetrics]);

  // Suivi dynamique de la taille du viewport et du contenu
  useEffect(() => {
    const scrollEl = scrollRef.current;
    const contentEl = contentRef.current;
    if (!scrollEl || !contentEl) return;

    updateMetrics();

    const ro = new ResizeObserver(() => {
      updateMetrics();
    });
    ro.observe(scrollEl);
    ro.observe(contentEl);

    window.addEventListener("resize", updateMetrics);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateMetrics);
    };
  }, [updateMetrics]);

  // Recalcule la hauteur du rail dès qu'il devient visible
  useEffect(() => {
    if (!canScroll) return;
    const raf = window.requestAnimationFrame(updateMetrics);
    return () => window.cancelAnimationFrame(raf);
  }, [canScroll, updateMetrics]);

  const stopHoldScroll = useCallback(() => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  }, []);

  useEffect(() => stopHoldScroll, [stopHoldScroll]);

  const scrollByStep = useCallback((direction: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(160, Math.round(el.clientHeight * STEP_RATIO));
    el.scrollBy({ top: direction * step, behavior: "smooth" });
  }, []);

  const handleArrowPointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    direction: -1 | 1
  ) => {
    e.preventDefault();
    stopHoldScroll();
    scrollByStep(direction);

    holdTimeoutRef.current = window.setTimeout(() => {
      holdIntervalRef.current = window.setInterval(() => {
        scrollRef.current?.scrollBy({
          top: direction * HOLD_STEP_PX,
          behavior: "auto",
        });
      }, HOLD_INTERVAL_MS);
    }, HOLD_DELAY_MS);
  };

  const handleThumbPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = scrollRef.current;
    const track = trackRef.current;
    if (!el || !track) return;

    const maxScrollTop = el.scrollHeight - el.clientHeight;
    const maxThumbTop = Math.max(track.clientHeight - thumbHeight, 1);

    dragStateRef.current = {
      startY: e.clientY,
      startScrollTop: el.scrollTop,
      maxThumbTop,
      maxScrollTop,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleThumbPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const el = scrollRef.current;
    if (!drag || !el) return;

    const deltaY = e.clientY - drag.startY;
    const nextScrollTop =
      drag.startScrollTop + (deltaY / drag.maxThumbTop) * drag.maxScrollTop;
    el.scrollTop = Math.min(drag.maxScrollTop, Math.max(0, nextScrollTop));
  };

  const handleThumbPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current) {
      dragStateRef.current = null;
      setIsDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleTrackPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    const track = trackRef.current;
    if (!el || !track) return;

    const rect = track.getBoundingClientRect();
    const clickY = e.clientY - rect.top;
    const maxThumbTop = Math.max(rect.height - thumbHeight, 1);
    const targetThumbTop = Math.min(
      maxThumbTop,
      Math.max(0, clickY - thumbHeight / 2)
    );
    const maxScrollTop = el.scrollHeight - el.clientHeight;
    const targetScrollTop = (targetThumbTop / maxThumbTop) * maxScrollTop;

    el.scrollTo({ top: targetScrollTop, behavior: "smooth" });
  };

  return (
    <div className="relative flex-1 min-h-0 w-full flex flex-col">
      <div
        ref={scrollRef}
        onScroll={updateMetrics}
        className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden no-native-scrollbar"
      >
        <div ref={contentRef} className="min-h-full flex flex-col">
          {children}
        </div>
      </div>

      {canScroll && (
        <aside
          aria-label="Barre de défilement"
          className="fixed right-1.5 sm:right-2.5 top-3 bottom-3 z-40 flex flex-col items-center gap-1.5 select-none"
        >
          <button
            type="button"
            aria-label="Défiler vers le haut"
            onPointerDown={(e) => handleArrowPointerDown(e, -1)}
            onPointerUp={stopHoldScroll}
            onPointerLeave={stopHoldScroll}
            onPointerCancel={stopHoldScroll}
            className="grid h-6 w-6 place-items-center rounded-full border border-gold/55 bg-night-deep/85 text-gold shadow-[0_2px_10px_rgba(5,6,26,0.8)] backdrop-blur-sm transition-colors hover:border-gold-bright hover:bg-gold/20 hover:text-gold-bright active:scale-95 cursor-pointer no-tap"
          >
            <ChevronUp className="h-4 w-4" />
          </button>

          <div
            ref={trackRef}
            role="scrollbar"
            aria-orientation="vertical"
            aria-valuenow={scrollPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            onPointerDown={handleTrackPointerDown}
            className="relative flex-1 w-3.5 sm:w-4 rounded-full border border-gold/35 bg-night-deep/75 backdrop-blur-sm shadow-[inset_0_0_10px_rgba(5,6,26,0.85),0_0_14px_rgba(5,6,26,0.6)] cursor-pointer"
          >
            <div
              onPointerDown={handleThumbPointerDown}
              onPointerMove={handleThumbPointerMove}
              onPointerUp={handleThumbPointerUp}
              onPointerCancel={handleThumbPointerUp}
              style={{
                height: `${thumbHeight}px`,
                transform: `translateY(${thumbTop}px)`,
              }}
              className={`absolute left-0.5 right-0.5 top-0 rounded-full transition-shadow touch-none ${
                isDragging
                  ? "cursor-grabbing bg-gradient-to-b from-[#fef0b8] via-[#f3d985] to-[#c9a24a] shadow-[0_0_14px_rgba(243,217,133,0.75)]"
                  : "cursor-grab bg-gradient-to-b from-[#f3d985] via-[#c9a24a] to-[#7a5b1c] hover:from-[#fef0b8] hover:via-[#f3d985] hover:to-[#c9a24a] shadow-[0_0_8px_rgba(201,162,74,0.45)]"
              }`}
            />
          </div>

          <button
            type="button"
            aria-label="Défiler vers le bas"
            onPointerDown={(e) => handleArrowPointerDown(e, 1)}
            onPointerUp={stopHoldScroll}
            onPointerLeave={stopHoldScroll}
            onPointerCancel={stopHoldScroll}
            className="grid h-6 w-6 place-items-center rounded-full border border-gold/55 bg-night-deep/85 text-gold shadow-[0_2px_10px_rgba(5,6,26,0.8)] backdrop-blur-sm transition-colors hover:border-gold-bright hover:bg-gold/20 hover:text-gold-bright active:scale-95 cursor-pointer no-tap"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </aside>
      )}
    </div>
  );
}
