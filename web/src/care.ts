// All inputs stay in memory. Reference data and units are also shown in Planner.tsx.
export const stages = {
  initial: ["Establishment", 0.45],
  growth: ["Canopy development", 0.75],
  mid: ["Full canopy / fruit set", 1.15],
  late: ["Late season", 0.80],
} as const;

export type Stage = keyof typeof stages;

export function value(text: string, min: number, max: number) {
  const n = Number(text);
  return text.trim() !== "" && Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export function waterBudget(area: string, plants: string, rain: string, irrigation: string,
                            stage: Stage, dailyET: string | null, kc: number | null = stages[stage][1]) {
  const m2 = value(area, 0.01, 1e6);
  const count = value(plants, 1, 1e6);
  const mm = value(rain, 0, 2000);
  const litres = value(irrigation, 0, 1e9);
  const et = dailyET === null ? null : value(dailyET, 0, 25);
  if (m2 === null || count === null || !Number.isInteger(count) || mm === null ||
      litres === null || (dailyET !== null && (et === null || !kc || kc <= 0 || kc > 3))) return null;
  // 1 mm across 1 m² is 1 litre. Rain and irrigation are net amounts at the bed.
  const target = et === null ? 25.4 : 7 * et * (kc ?? 0);
  const remaining = Math.max(0, (target - mm) * m2 - litres);
  return { target, remaining, perPlant: remaining / count };
}

export function nutrients(area: string, nitrogen: string, phosphate: string, potash: string) {
  const m2 = value(area, 0.01, 1e6);
  const n = value(nitrogen, 0, 1000);
  const p = value(phosphate, 0, 1000);
  const k = value(potash, 0, 1000);
  if (m2 === null || n === null || p === null || k === null) return null;
  const scale = m2 / 10; // kg/ha to grams across this bed
  return { n: n * scale, p: p * scale * 0.44, k: k * scale * 0.83,
           phosphate: p * scale, potash: k * scale };
}

// Maximum weight of one product before any one nutrient exceeds its remaining budget.
export function productBudget(totals: NonNullable<ReturnType<typeof nutrients>>, grade: string[]) {
  if (grade.length !== 3) return null;
  const numbers = grade.map(s => value(s, 0, 100));
  if (numbers.some(g => g === null)) return null;
  const fractions = numbers.map(g => Number(g) / 100);
  const sum = fractions.reduce((a,b) => a+b, 0);
  if (sum <= 0 || sum > 1 + 1e-10) return null;
  const needs = [totals.n, totals.phosphate, totals.potash];
  const limit = Math.min(...needs.map((g,i) => fractions[i] ? g / fractions[i] : Infinity));
  if (!Number.isFinite(limit * 100)) return null;
  const grams = Math.floor(limit * 100) / 100;
  return {grams, remaining:needs.map((g,i)=>Math.max(0,g-grams*fractions[i]))};
}

// University of Missouri Soil and Plant Testing Laboratory, tomato leaf tissue.
export const tissue = [
  ["N", "Nitrogen", 4, 6, "%"], ["P", "Phosphorus", 0.25, 0.8, "%"],
  ["K", "Potassium", 2.5, 5, "%"], ["Ca", "Calcium", 1, 3, "%"],
  ["Mg", "Magnesium", 0.4, 0.9, "%"], ["S", "Sulfur", 0.3, 1.2, "%"],
  ["Fe", "Iron", 40, 300, "ppm"], ["Mn", "Manganese", 40, 500, "ppm"],
  ["B", "Boron", 25, 75, "ppm"], ["Cu", "Copper", 5, 20, "ppm"],
  ["Zn", "Zinc", 20, 50, "ppm"], ["Mo", "Molybdenum", 0.6, 30, "ppm"],
] as const;

export function compare(text: string, low: number, high: number, unit: string) {
  if (text === "") return "Unknown";
  const n = value(text, 0, unit === "%" ? 100 : 1e6);
  if (n === null) return "Check value";
  return n < low ? "Below" : n > high ? "Above" : "In range";
}
