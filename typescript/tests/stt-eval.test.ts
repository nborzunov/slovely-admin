import { describe, expect, it } from "vitest";

import { enrichSttItem, sortSttItems } from "../src/stt-eval.js";

describe("STT evaluation helpers", () => {
  it("sorts missing metrics after measured values and supports descending order", () => {
    const items = [
      { audio_file: "missing.wav" },
      { audio_file: "good.wav", wer: 0.1 },
      { audio_file: "bad.wav", wer: 0.4 },
    ];
    expect(sortSttItems(items, "wer", "asc").map((item) => item.audio_file)).toEqual([
      "good.wav",
      "bad.wav",
      "missing.wav",
    ]);
    expect(sortSttItems(items, "wer", "desc").map((item) => item.audio_file)).toEqual([
      "missing.wav",
      "bad.wav",
      "good.wav",
    ]);
  });

  it("extracts language metadata and average word log probability", () => {
    const item = enrichSttItem({
      raw_response: JSON.stringify({
        language_code: "sl",
        language_probability: 0.98,
        words: [
          { type: "word", logprob: -0.2 },
          { type: "word", logprob: -0.4 },
        ],
      }),
    });
    expect(item.language_code).toBe("sl");
    expect(item.language_probability).toBe(0.98);
    expect(item.avg_word_logprob).toBeCloseTo(-0.3);
  });
});
