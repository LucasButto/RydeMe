/** Caché en memoria con TTL y tamaño máximo (vive mientras la instancia de la función esté caliente). */
export class MemoryCache<T> {
  private map = new Map<string, { value: T; expires: number }>();
  constructor(
    private maxEntries = 300,
    private ttlMs = 60 * 60 * 1000,
    private now: () => number = Date.now,
  ) {}

  get(key: string): T | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expires < this.now()) {
      this.map.delete(key);
      return undefined;
    }
    // LRU: lo vuelve a poner al final
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }

  set(key: string, value: T): void {
    this.map.delete(key);
    this.map.set(key, { value, expires: this.now() + this.ttlMs });
    while (this.map.size > this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  get size(): number {
    return this.map.size;
  }
}
