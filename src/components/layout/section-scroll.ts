import { getLenis } from "./SmoothScroll";

export function scrollToSection(sectionId: string): void {
  const target = document.getElementById(sectionId);

  if (!target) {
    return;
  }

  const lenis = getLenis();

  if (lenis) {
    lenis.scrollTo(target, { duration: 1.1 });
  } else {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    target.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  }

  window.history.replaceState(null, "", `#${sectionId}`);
}
