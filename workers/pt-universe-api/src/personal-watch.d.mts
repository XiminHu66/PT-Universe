export function samplePersonalWatch(
  previous: Record<string, unknown> | null | undefined,
  scheduled: number,
  options?: { now?: number; fetcher?: typeof fetch }
): Promise<Record<string, unknown> | null | undefined>;
