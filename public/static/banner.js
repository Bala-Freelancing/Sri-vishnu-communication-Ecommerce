// Launch videos play, muted, while they are on screen, unless the visitor prefers less motion.
// Without this file the video still works: it shows its first frame and a play button.
(() => {
  const videos = document.querySelectorAll(".banner-video video");
  if (!videos.length || matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
  const watcher = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const video = entry.target;
        if (entry.isIntersecting) video.play().catch(() => {});
        else video.pause();
      }
    },
    { threshold: 0.6 },
  );
  videos.forEach((video) => watcher.observe(video));
})();
