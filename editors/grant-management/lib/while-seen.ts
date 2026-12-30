/**
 * Does something on a clock for as long as the page is looked at. A hidden
 * page asks nothing; one that comes back is brought up to date at once, if its
 * turn passed meanwhile, also while the computer slept and no clock ran. So is
 * a page whose network is back.
 */
export function whileSeen(work: () => void, everyMs: number): () => void {
  const seen = () => document.visibilityState !== "hidden";
  let last = Date.now();
  const ask = () => {
    if (!seen()) return;
    last = Date.now();
    work();
  };
  const onChange = () => {
    if (Date.now() - last >= everyMs) ask();
  };
  const timer = setInterval(ask, everyMs);
  document.addEventListener("visibilitychange", onChange);
  window.addEventListener("online", ask);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
    window.removeEventListener("online", ask);
  };
}
