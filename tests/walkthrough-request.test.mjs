import { test } from "node:test"
import assert from "node:assert/strict"
import { parseWalkthroughRequest } from "@/lib/walkthrough-request"

test("name and a valid email are required", () => {
  assert.equal(parseWalkthroughRequest({ email: "a@b.co" }).ok, false)
  assert.equal(parseWalkthroughRequest({ full_name: "A", email: "nope" }).ok, false)
  assert.equal(parseWalkthroughRequest(null).ok, false)
})

test("unknown options are dropped, text is trimmed and capped", () => {
  const r = parseWalkthroughRequest({
    full_name: "  Ana  ",
    email: "Ana@Fund.EU",
    host: "someone",
    firm_type: "Hedge fund",
    stages: ["Seed", "Seed", "Growth"],
    founder_qualification_interest: "Interesting, not sure",
    notes: "x".repeat(5000),
  })
  assert.equal(r.ok, true)
  assert.equal(r.value.full_name, "Ana")
  assert.equal(r.value.email, "ana@fund.eu")
  assert.equal(r.value.host, null)
  assert.equal(r.value.firm_type, null)
  assert.deepEqual(r.value.stages, ["Seed"])
  assert.equal(r.value.founder_qualification_interest, "Interesting, not sure")
  assert.equal(r.value.notes.length, 2000)
})
