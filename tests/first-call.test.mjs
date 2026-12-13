import { test } from "node:test"
import assert from "node:assert/strict"
import { lines, questions } from "@/lib/first-call"

test("lines drops blanks and bullets", () => {
  assert.deepEqual(lines("- one\n\n• two\n3. three\n  four  "), ["one", "two", "three", "four"])
  assert.deepEqual(lines(null), [])
})

test("questions split the reason after ' | '", () => {
  assert.deepEqual(questions("Who led it? | No investor named\nWhat is ARR?"), [
    { q: "Who led it?", why: "No investor named" },
    { q: "What is ARR?", why: null },
  ])
})
