/** Typed view of the normalized catalog emitted by scripts/seed-sponsors/build-seed.mjs. */
import type { SponsorSeed } from "./normalization";

export interface CatalogFile {
  catalogVersion: string;
  generatedAt: string;
  sponsors: SponsorSeed[];
}
