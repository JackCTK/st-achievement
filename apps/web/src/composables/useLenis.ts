import { onMounted, onUnmounted } from "vue";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

type Options = ConstructorParameters<typeof Lenis>[0];

/** Smooth document scroll for a single view — destroys on leave. */
export function useLenis(options?: Options) {
  let lenis: Lenis | null = null;
  let rafId = 0;

  onMounted(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    lenis = new Lenis({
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
    cancelAnimationFrame(rafId);
    lenis?.destroy();
    lenis = null;
  });
}
