export type SttItem = Record<string, unknown> & {
  language_code?: unknown;
  language_probability?: unknown;
  avg_word_logprob?: unknown;
  stages?: unknown[];
};

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
  if (typeof value !== "string") return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

export function enrichSttItem(item: Record<string, unknown>): SttItem {
  const payload = record(item.raw_response);
  const stages = Array.isArray(payload?.stages)
    ? payload.stages.filter((stage): stage is Record<string, unknown> => Boolean(record(stage)))
    : [];
  const selected = stages.find(
    (stage) => stage.selected === true || stage.name === payload?.selected_stage,
  );
  const selectedPayload = record(selected?.raw_response) ?? payload;
  const words = Array.isArray(selectedPayload?.words) ? selectedPayload.words : [];
  const logprobs = words
    .map(record)
    .filter((word): word is Record<string, unknown> => Boolean(word))
    .filter((word) => word.type === "word" && typeof word.logprob === "number")
    .map((word) => word.logprob as number);
  return {
    ...item,
    language_code: selectedPayload?.language_code,
    language_probability: selectedPayload?.language_probability,
    avg_word_logprob:
      logprobs.length > 0
        ? logprobs.reduce((sum, value) => sum + value, 0) / logprobs.length
        : undefined,
    stages,
  };
}

export type SttSort = "audio" | "correctness" | "wer" | "cer" | "latency" | "avg_logprob";

function numberValue(value: unknown, fallback: number): number {
  return typeof value === "number" ? value : fallback;
}

export function sortSttItems(
  items: SttItem[],
  sort: SttSort,
  direction: "asc" | "desc",
): SttItem[] {
  const multiplier = direction === "desc" ? -1 : 1;
  const audio = (item: SttItem) => (typeof item.audio_file === "string" ? item.audio_file : "");
  const compareNumber = (field: string, fallback: number) => (a: SttItem, b: SttItem) =>
    multiplier * (numberValue(a[field], fallback) - numberValue(b[field], fallback)) ||
    multiplier * audio(a).localeCompare(audio(b));
  const compare =
    sort === "correctness"
      ? (a: SttItem, b: SttItem) =>
          multiplier *
          ((a.status === "success" ? 0 : 1) - (b.status === "success" ? 0 : 1) ||
            numberValue(a.wer, 999) - numberValue(b.wer, 999) ||
            numberValue(a.cer, 999) - numberValue(b.cer, 999) ||
            numberValue(b.semantic_score, -1) - numberValue(a.semantic_score, -1) ||
            audio(a).localeCompare(audio(b)))
      : sort === "wer"
        ? compareNumber("wer", 999)
        : sort === "cer"
          ? compareNumber("cer", 999)
          : sort === "latency"
            ? compareNumber("latency_ms", 999999)
            : sort === "avg_logprob"
              ? compareNumber("avg_word_logprob", -999999)
              : (a: SttItem, b: SttItem) => multiplier * audio(a).localeCompare(audio(b));
  return [...items].sort(compare);
}
