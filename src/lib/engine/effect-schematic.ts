/** Desenho visual normalizado: não é PK, PD validada, nem previsão de duração individual. */
export type SchematicPoint = readonly [minute: number, relativeHeight: number];

/** Interpolação cúbica monotônica (PCHIP) que evita picos artificiais e quedas verticais.
 * Ordenadas são somente proporções do desenho solicitado, nunca intensidade clínica.
 */
export function schematicHeight(points: readonly SchematicPoint[], minute: number): number | null {
  if (!Number.isFinite(minute) || points.length < 2 || minute < points[0]![0] || minute > points.at(-1)![0]) return null;
  const n = points.length;
  const slopes: number[] = [];
  const spans: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const h = points[i+1]![0] - points[i]![0];
    if (!Number.isFinite(h) || h <= 0) return null;
    spans.push(h);
    slopes.push((points[i+1]![1] - points[i]![1]) / h);
  }
  const tangents: number[] = [slopes[0]!];
  for (let i = 1; i < n - 1; i++) {
    const a = slopes[i - 1]!, b = slopes[i]!;
    if (a === 0 || b === 0 || Math.sign(a) !== Math.sign(b)) {
      tangents.push(0);
    } else {
      const w1 = 2 * spans[i]! + spans[i-1]!, w2 = spans[i]! + 2 * spans[i-1]!;
      tangents.push((w1+w2)/(w1/a+w2/b));
    }
  }
  tangents.push(slopes.at(-1)!);
  if (minute === points.at(-1)![0]) return Math.max(0, Math.min(1, points.at(-1)![1]));
  const i = Math.max(0, points.findIndex((p, j) => j < n - 1 && minute >= p[0] && minute < points[j+1]![0]));
  const h = spans[i]!, u = (minute - points[i]![0]) / h, u2=u*u, u3=u2*u;
  const y = (2*u3-3*u2+1)*points[i]![1] + (u3-2*u2+u)*h*tangents[i]!
    + (-2*u3+3*u2)*points[i+1]![1] + (u3-u2)*h*tangents[i+1]!;
  return Math.max(0,Math.min(1,y));
}

export function schematicPeakMinute(points: readonly SchematicPoint[]): number {
  return points.reduce((best,p) => p[1] > best[1] ? p : best,points[0]!)[0];
}
