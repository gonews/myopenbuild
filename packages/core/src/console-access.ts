export * as ConsoleAccess from "./console-access.js"

import { Effect, Option, type Schema } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse, type HttpMethod } from "effect/http"
import { Brand } from "@myopenbuild/brand"
import type { Credential } from "./credential.js"

export const defaultServer = Brand.consoleURL

/** The Console a credential signed in to. */
export function server(value: Credential.Value) {
  const server = typeof value.metadata?.server === "string" ? value.metadata.server : defaultServer
  // Credentials saved against the upstream Console hosts (the retired console.opencode.ai and the
  // opencode.ai/console path) map path-for-path onto this fork's Console, so the address change
  // reaches existing sign-ins without forcing them to reconnect.
  return server.replace(/^https:\/\/(?:console\.opencode\.ai|opencode\.ai\/console)(?=\/|$)/, defaultServer)
}

/** Authenticates a Console request as the credential's member, in the workspace the sign-in chose. */
export function headers(value: Credential.Key | Credential.OAuth): Record<string, string> {
  const orgID = value.metadata?.orgID
  return {
    authorization: `Bearer ${value.type === "oauth" ? value.access : value.key}`,
    ...(typeof orgID === "string" ? { "x-org-id": orgID } : {}),
  }
}

/**
 * Sends one request to Console, scoped so a response whose body is never read (404, errors) is released by the
 * caller's scope instead of a GC-time abort.
 */
export function request(
  http: HttpClient.HttpClient,
  input: {
    readonly url: string
    readonly headers: Record<string, string>
    readonly method?: HttpMethod.HttpMethod
    /** A `Uint8Array` uploads as bytes, anything else as JSON. */
    readonly body?: Uint8Array | object
  },
) {
  const base = HttpClientRequest.make(input.method ?? "GET")(input.url).pipe(
    HttpClientRequest.acceptJson,
    HttpClientRequest.setHeaders(input.headers),
  )
  const body = input.body
  return HttpClient.withScope(http).execute(
    body === undefined
      ? base
      : body instanceof Uint8Array
        ? HttpClientRequest.bodyUint8Array(base, body, "application/octet-stream")
        : HttpClientRequest.bodyJsonUnsafe(base, body),
  )
}

/** The refusal Console answered with, when it sent a readable one. */
export function problem<S extends Schema.Constraint>(response: HttpClientResponse.HttpClientResponse, schema: S) {
  return HttpClientResponse.schemaBodyJson(schema)(response).pipe(Effect.option, Effect.map(Option.getOrUndefined))
}
