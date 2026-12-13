import { test } from "node:test"
import assert from "node:assert/strict"
import { rankSamples } from "@/lib/public-sample"

const c = (name, strongDate, latest) => ({
  id: name, slug: name, name, description: null,
  latestStrong: strongDate ? { date: strongDate, title: "t", type: "fundraising", strength: 4 } : null,
  latestSignalDate: latest,
})

test("the most recent strong signal wins", () => {
  const r = rankSamples([c("a", "2026-09-01", "2026-12-01"), c("b", "2026-11-20", "2026-11-20"), c("c", null, "2026-12-10")])
  assert.deepEqual(r.map((x) => x.name), ["b", "a", "c"])
})

test("without strong signals, the latest signal decides, then the name", () => {
  const r = rankSamples([c("z", null, "2026-01-01"), c("y", null, "2026-05-01"), c("x", null, "2026-05-01"), c("w", null, null)])
  assert.deepEqual(r.map((x) => x.name), ["x", "y", "z", "w"])
})
