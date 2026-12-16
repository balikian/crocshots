/**
 * Lower bound of the Wilson score interval (z = 1.96) for `croc` Croc votes out
 * of `total`. The database computes the same thing in wilson_lower().
 */
export function wilson(croc: number, total: number) {
  if (!total) return 0;
  const z = 1.96,
    p = croc / total;
  return (
    (p + (z * z) / (2 * total) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total)) /
    (1 + (z * z) / total)
  );
}
