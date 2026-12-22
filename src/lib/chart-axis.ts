export const BENCHMARK_MAX = 2;
export const BENCHMARK_AXIS_STEP = 0.5;

export function benchmarkAxisTicks(): string[] {
  const ticks: string[] = [];

  for (
    let value = 0;
    value <= BENCHMARK_MAX + Number.EPSILON;
    value += BENCHMARK_AXIS_STEP
  ) {
    ticks.push(value === 0 ? "0" : value.toFixed(1));
  }

  return ticks;
}
