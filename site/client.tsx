import { render } from "preact";

document.addEventListener("click", async (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>("button[data-copy]");
  if (!button?.dataset.copy || button.closest("#demo")) return;
  await navigator.clipboard.writeText(button.dataset.copy);
  const label = button.querySelector("span");
  if (!label || label.dataset.before) return;
  label.dataset.before = label.textContent ?? "";
  label.textContent = button.dataset.done ?? "";
  setTimeout(() => {
    label.textContent = label.dataset.before ?? "";
    delete label.dataset.before;
  }, 1600);
});

const demo = document.getElementById("demo");
if (demo) {
  const watcher = new IntersectionObserver(
    async ([entry]) => {
      if (!entry?.isIntersecting) return;
      watcher.disconnect();
      const { Demo } = await import("./demo.tsx");
      demo.replaceChildren();
      render(<Demo lang={document.documentElement.lang === "es" ? "es" : "en"} />, demo);
    },
    { rootMargin: "200px" },
  );
  watcher.observe(demo);
}
