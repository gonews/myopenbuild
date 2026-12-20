import { Effect, Schema } from "effect"
import { Brand } from "@myopenbuild/brand"
import { define } from "@opencode/plugin/effect/plugin"
import { createLocalProviderPlugin } from "./local.js"

const providerID = "myopenbuild"
// Read once at module load (registration time): changing MYBUILD_GATEWAY_URL afterwards has no effect.
const gatewayBaseURL = Brand.gatewayBaseURL

// new-api serves the OpenAI-compatible model listing; it reports no context length, which the
// model resolver fills from its own catalog when it knows the model.
const RemoteModel = Schema.Struct({
  id: Schema.String,
  // Decoded but unused; kept to document the listing shape new-api serves.
  owned_by: Schema.optional(Schema.NullOr(Schema.String)),
})

const Response = Schema.Struct({ data: Schema.Array(RemoteModel) })

export const make = createLocalProviderPlugin({
  id: "opencode.provider.myopenbuild",
  providerID,
  name: "myopenbuild Console",
  origin: gatewayBaseURL,
  // The gateway requires a bearer key on every route, so probing it before any key exists would
  // only collect a 401 (and phone home on every cold start, before the user opts in). Discovery
  // starts once a key is configured — from config settings or a /connect connection, both of
  // which `client.apiKey` reflects; a Credential.Event.Switched (key saved) re-runs discovery
  // immediately. Zero models keeps the integration itself visible for /connect.
  discover: (client) =>
    client.apiKey === undefined
      ? Effect.succeed([])
      : Effect.map(client.getJson("/v1/models", Response), (response) =>
          response.data
            .filter((model) => model.id.length > 0)
            .toSorted((a, b) => a.id.localeCompare(b.id)),
        ),
  // The gateway proxies chat models whose providers implement tool calling, which the OpenAI
  // listing does not report per model.
  model: (item) => ({
    id: item.id,
    tools: true,
  }),
})

// Unlike vllm's bare make(), passing an explicit origin keeps the remote gateway the default even
// in server environments, where createLocalProviderPlugin drops input.origin for local-only hosts.
export const MyopenbuildPlugin = make(gatewayBaseURL)

// The factory removes the integration while it holds models and no credential connection, so this
// plugin re-asserts the sign-in after it. Registration order in ProviderPlugins keeps this plugin
// after the factory plugin: state.ts applies transforms in registration order.
export const MyopenbuildKeyPlugin = define({
  id: "opencode.provider.myopenbuild.key",
  effect: Effect.fn(function* (ctx) {
    yield* ctx.integration.transform((editor) => {
      editor.update(providerID, (integration) => {
        integration.name = "myopenbuild Console"
      })
      editor.method.update({
        integrationID: providerID,
        method: { type: "key", label: "myopenbuild API key" },
      })
    })
  }),
})
