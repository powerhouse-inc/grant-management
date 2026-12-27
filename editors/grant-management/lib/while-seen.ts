/**
 * Does something on a clock for as long as the page is looked at. A hidden
 * page asks nothing; one that comes back is brought up to date at once, if its
 * turn passed meanwhile.
 */
export function whileSeen(work: () => void, everyMs: number): () => void {
  let due = false;
  const seen = () => document.visibilityState !== "hidden";
  const timer = setInterval(() => {
    if (seen()) work();
    else due = true;
  }, everyMs);
  const onChange = () => {
    if (!due || !seen()) return;
    due = false;
    work();
  };
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}
