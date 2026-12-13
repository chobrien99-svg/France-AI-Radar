import { test } from "node:test"
import assert from "node:assert/strict"
import { strengthLevel, readinessFor, STRENGTH_LEVELS } from "@/lib/signal-strength"

const now = new Date("2026-12-01T00:00:00Z")
const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10)

test("strength levels cover 1 to 5 in order", () => {
  assert.deepEqual(STRENGTH_LEVELS.map((l) => l.value), [1, 2, 3, 4, 5])
})

test("strengthLevel clamps and defaults", () => {
  assert.equal(strengthLevel(5).label, "Major")
  assert.equal(strengthLevel(9).label, "Major")
  assert.equal(strengthLevel(0).label, "Background")
  assert.equal(strengthLevel(null).label, "Notable")
  assert.equal(strengthLevel(3.6).value, 4)
})

test("no signals is an early file", () => {
  assert.equal(readinessFor({ signals: [], hasBrief: true, now }), "early")
})

test("a single weak, old signal stays early", () => {
  assert.equal(readinessFor({ signals: [{ signal_date: ago(500), strength: 4 }], hasBrief: true, now }), "early")
  assert.equal(readinessFor({ signals: [{ signal_date: ago(30), strength: 2 }], hasBrief: true, now }), "early")
})

test("two recent signals, or one notable, are building", () => {
  const two = [{ signal_date: ago(40), strength: 1 }, { signal_date: ago(200), strength: 2 }]
  assert.equal(readinessFor({ signals: two, hasBrief: false, now }), "building")
  assert.equal(readinessFor({ signals: [{ signal_date: ago(300), strength: 3 }], hasBrief: true, now }), "building")
})

test("a strong recent signal needs a brief to be first-call ready", () => {
  const strong = [{ signal_date: ago(60), strength: 4 }]
  assert.equal(readinessFor({ signals: strong, hasBrief: false, now }), "building")
  assert.equal(readinessFor({ signals: strong, hasBrief: true, now }), "first_call")
})

test("a strong signal older than six months is not first-call ready", () => {
  assert.equal(readinessFor({ signals: [{ signal_date: ago(200), strength: 5 }], hasBrief: true, now }), "building")
})
