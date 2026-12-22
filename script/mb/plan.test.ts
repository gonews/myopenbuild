import { describe, expect, test } from "bun:test"
import { planRelease } from "./plan"

describe("planRelease", () => {
  test("stable tag maps to npm latest with the upstream baseline kept", () => {
    expect(planRelease("v2.5.1-my.1")).toEqual({
      tag: "v2.5.1-my.1",
      version: "2.5.1-my.1",
      upstreamVersion: "2.5.1",
      channel: "stable",
      feed: "stable",
      npmTag: "latest",
      publishNpm: true,
    })
  })

  test("beta tag publishes under the beta dist-tag", () => {
    const plan = planRelease("v2.6.0-beta-my.3")
    expect(plan.channel).toBe("beta")
    expect(plan.npmTag).toBe("beta")
    expect(plan.upstreamVersion).toBe("2.6.0")
  })

  test("legacy practice tags land on dev without npm publishing", () => {
    const plan = planRelease("v2.5.1-mb3")
    expect(plan.channel).toBe("dev")
    expect(plan.publishNpm).toBe(false)
  })

  test("versions with two-digit parts parse", () => {
    expect(planRelease("v10.20.30-my.4").upstreamVersion).toBe("10.20.30")
  })

  test("upstream-shaped tags without a fork suffix are rejected", () => {
    expect(() => planRelease("v2.5.1")).toThrow(/Unsupported release tag/)
    expect(() => planRelease("2.5.1-my.1")).toThrow(/Unsupported release tag/)
    expect(() => planRelease("v2.5-my.1")).toThrow(/Unsupported release tag/)
    expect(() => planRelease("v2.5.1-my.x")).toThrow(/Unsupported release tag/)
  })
})
