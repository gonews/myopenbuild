import { Bus } from "@opencode/core/bus"
import { Config } from "@opencode/core/config"
import { Integration } from "@opencode/core/integration"
import { Model } from "@opencode/core/model"
import { Plugin } from "@opencode/core/plugin"
import { PluginHost } from "@opencode/core/plugin/host"
import { ProviderPlugins } from "@opencode/core/plugin/provider"
import { make, MyopenbuildKeyPlugin, MyopenbuildPlugin } from "@opencode/core/plugin/provider/myopenbuild"
import { Provider } from "@opencode/core/provider"
import { Document, Event, Info } from "@opencode/schema/config"
import { describe, expect } from "bun:test"
import { Duration, Effect, Layer, Schema } from "effect"
import { eventually } from "../lib/eventually"
import { testEffect } from "../lib/effect"
import { PluginTestLayer } from "./fixture"

const it = testEffect(Layer.merge(PluginTestLayer, Config.testLayer()))
const decode = Schema.decodeUnknownSync(Info)

const addPlugin = Effect.fn(function* (origin: string, interval: Duration.Input = "1 hour") {
  const plugin = yield* Plugin.Service
  const host = yield* PluginHost.make(plugin, "test")
  yield* make(origin, interval).effect(host)
  yield* MyopenbuildKeyPlugin.effect(host)
})

const remoteModel = (id: string) => ({
  id,
  object: "model",
  created: 1,
  owned_by: "myopenbuild",
  root: id,
  parent: null,
  permission: [],
})

const configuration = (settings: { baseURL?: string; apiKey?: string }) =>
  new Document({
    type: "document",
    info: decode({ providers: { myopenbuild: { settings } } }),
  })

describe("MyopenbuildPlugin", () => {
  it.live("discovers gateway models with bearer auth and keeps the key sign-in", () =>
    Effect.acquireUseRelease(
      Effect.sync(() => {
        const requests: Array<{ authorization: string | null; path: string }> = []
        return {
          requests,
          server: Bun.serve({
            port: 0,
            fetch: (request) => {
              const path = new URL(request.url).pathname
              requests.push({ authorization: request.headers.get("authorization"), path })
              return Response.json({ object: "list", data: [remoteModel("glm-5.3"), remoteModel("kimi-k3")] })
            },
          }),
        }
      }),
      ({ requests, server }) =>
        Effect.gen(function* () {
          const providers = yield* Provider.Service
          const modelState = yield* Model.Service
          const integrations = yield* Integration.Service
          const config = yield* Config.Test
          const providerID = Provider.ID.make("myopenbuild")
          const registered = ProviderPlugins.map((item) => item.id)
          expect(MyopenbuildPlugin.id).toBe("opencode.provider.myopenbuild")
          expect(MyopenbuildKeyPlugin.id).toBe("opencode.provider.myopenbuild.key")
          // The factory plugin must register before the key plugin: transforms apply in order,
          // so the key method survives the factory's no-credential integration removal.
          expect(registered.indexOf("opencode.provider.myopenbuild")).toBeLessThan(
            registered.indexOf("opencode.provider.myopenbuild.key"),
          )
          yield* config.setEntries([configuration({ apiKey: "secret" })])
          yield* addPlugin(server.url.origin, "5 millis")
          const model = yield* eventually(
            modelState.get(providerID, Model.ID.make("glm-5.3")),
            (item) => item !== undefined,
          )
          expect(model).toMatchObject({ capabilities: { tools: true, input: ["text"], output: ["text"] } })
          expect(requests).toContainEqual({ authorization: "Bearer secret", path: "/v1/models" })
          expect(yield* providers.get(providerID)).toEqual({
            id: providerID,
            name: "myopenbuild Console",
            package: "@opencode/ai/providers/openai-compatible",
            settings: { baseURL: `${server.url.origin}/v1`, provider: "myopenbuild", apiKey: "secret" },
            activation: "enabled",
          })
          const integration = yield* eventually(
            integrations.get(Integration.ID.make("myopenbuild")),
            (item) => item !== undefined,
          )
          expect(integration?.name).toBe("myopenbuild Console")
          expect(integration?.methods).toContainEqual({ type: "key", label: "myopenbuild API key" })
        }),
      ({ server }) => Effect.promise(() => server.stop(true)),
    ),
  )

  it.live("waits for a key before probing the gateway, keeping the key sign-in", () =>
    Effect.acquireUseRelease(
      Effect.sync(() => {
        const requests: string[] = []
        return {
          requests,
          server: Bun.serve({
            port: 0,
            fetch: (request) => {
              requests.push(new URL(request.url).pathname)
              return new Response("unauthorized", { status: 401 })
            },
          }),
        }
      }),
      ({ requests, server }) =>
        Effect.gen(function* () {
          const integrations = yield* Integration.Service
          yield* addPlugin(server.url.origin, "5 millis")
          yield* Effect.promise(() => Bun.sleep(30))
          // No config entry and no /connect connection: the gateway is not probed at all.
          expect(requests).toEqual([])
          const integration = yield* integrations.get(Integration.ID.make("myopenbuild"))
          expect(integration?.methods).toContainEqual({ type: "key", label: "myopenbuild API key" })
        }),
      ({ server }) => Effect.promise(() => server.stop(true)),
    ),
  )

  it.live("reloads a configured baseURL override with its own key", () =>
    Effect.acquireUseRelease(
      Effect.sync(() => {
        const initial = Bun.serve({
          port: 0,
          fetch: () => Response.json({ object: "list", data: [remoteModel("initial-model")] }),
        })
        const configured = Bun.serve({
          port: 0,
          fetch: (request) => {
            if (new URL(request.url).pathname !== "/v1/models") return new Response()
            if (request.headers.get("authorization") !== "Bearer secret") return new Response(null, { status: 401 })
            return Response.json({ object: "list", data: [remoteModel("configured-model")] })
          },
        })
        return { initial, configured }
      }),
      ({ initial, configured }) =>
        Effect.gen(function* () {
          const bus = yield* Bus.Service
          const modelState = yield* Model.Service
          const config = yield* Config.Test
          const providerID = Provider.ID.make("myopenbuild")
          // Discovery only starts once a key exists, so the default-origin phase carries one.
          yield* config.setEntries([configuration({ apiKey: "first" })])
          yield* addPlugin(initial.url.origin, "5 millis")
          yield* eventually(
            modelState.get(providerID, Model.ID.make("initial-model")),
            (item) => item !== undefined,
          )

          const baseURL = `${configured.url.origin}/v1`
          yield* config.setEntries([configuration({ baseURL, apiKey: "secret" })])
          yield* bus.publish(Event.Updated, {})
          yield* eventually(
            modelState.get(providerID, Model.ID.make("configured-model")),
            (item) => item !== undefined,
          )
          expect(yield* modelState.get(providerID, Model.ID.make("initial-model"))).toBeUndefined()
        }),
      ({ initial, configured }) => Effect.promise(() => Promise.all([initial.stop(true), configured.stop(true)])),
    ),
  )
})
