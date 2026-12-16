import { afterEach, expect, test, vi } from "vitest"

import { clearAuthToken, getAuthToken, setAuthToken } from "./auth-token"
import { fetchQuery } from "./client"

vi.mock("virtual:mercur/config", () => ({ default: { backendUrl: "https://api.test" } }))

afterEach(() => {
  clearAuthToken()
  vi.unstubAllGlobals()
})

const request = (response: Response, cancel = false) => {
  const browser = Object.assign(new EventTarget(), { location: { href: "/products" } })
  const events: unknown[] = []
  browser.addEventListener("mercur:http-response", (event) => {
    events.push((event as CustomEvent).detail)
    if (cancel) event.preventDefault()
  })
  vi.stubGlobal("window", browser)
  vi.stubGlobal("fetch", async (url: string) => Object.defineProperty(response, "url", { value: url }))
  setAuthToken("token")
  const result = fetchQuery("/vendor/products", { method: "GET", query: { limit: 2 } })
  return { events, result, location: browser.location }
}

test.each([true, false])("пустой 401 очищает токен при отмене перехода %s", async (cancel) => {
  const { result, events, location } = request(new Response(null, {
    status: 401, statusText: "Unauthorized",
  }), cancel)
  if (cancel) {
    await expect(result).rejects.toMatchObject({ status: 401, message: "Unauthorized" })
    expect(location.href).toBe("/products")
  } else {
    await expect(result).resolves.toBeUndefined()
    expect(location.href).toBe("/login?reason=Unauthorized")
  }
  expect(getAuthToken()).toBeNull()
  expect(events).toEqual([{ path: "/vendor/products", method: "GET", status: 401 }])
})

test("при ответе HTML сохраняет статус и сообщает об ошибке без выхода", async () => {
  const { result, events } = request(new Response("<html/>", { status: 502, statusText: "Bad Gateway" }))
  await expect(result).rejects.toMatchObject({ status: 502, message: "Bad Gateway" })
  expect(getAuthToken()).toBe("token")
  expect(events).toEqual([{ path: "/vendor/products", method: "GET", status: 502 }])
})
