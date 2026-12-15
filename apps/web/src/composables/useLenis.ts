import { onMounted, onUnmounted } from "vue";
import type Lenis from "lenis";

type Options = ConstructorParameters<typeof Lenis>[0];

/**
 * Smooth document scroll for a single view — destroys on leave.
 * Lenis is loaded on first use so it stays out of the main bundle.
 */
export function useLenis(options?: Options) {
  let lenis: Lenis | null = null;
  let rafId = 0;
  let active = true;

  onMounted(async () => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const [{ default: LenisCtor }] = await Promise.all([
      import("lenis"),
      import("lenis/dist/lenis.css"),
    ]);
    if (!active) return;

    lenis = new LenisCtor({
      lerp: 0.09,
      smoothWheel: true,
      syncTouch: false,
      ...options,
    });

    const raf = (time: number) => {
      lenis?.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);
  });

  onUnmounted(() => {
    active = false;
    cancelAnimationFrame(rafId);
    lenis?.destroy();
    lenis = null;
  });
}
