/**
 * Video imports are classified here, in the browser, with the API's own classifier, so a large
 * import does not cost the Worker its CPU budget (10 ms on the free plan). The API stores the
 * results after checking their labels and sizes, and classifies again itself if this build's
 * classifier version differs from its own. Loaded only when an import is submitted.
 */
import type { VideoInput } from "@kyn/shared";

export async function classifyForImport(rows: VideoInput[]) {
  const { classifyChannel, toStoredClassification, CLASSIFIER_VERSION } = await import("@kyn/intelligence");
  const profile = classifyChannel(rows.map((v) => ({ title: v.title, description: v.description, transcript: v.transcript, durationSeconds: v.durationSeconds })));
  return { classifierVersion: CLASSIFIER_VERSION, classifications: profile.items.map(toStoredClassification) };
}
