import fs from "fs"
import os from "os"
import path from "path"
import { runInNewContext } from "node:vm"
import { afterEach, expect, test } from "vitest"
import { build, createServer } from "vite"
import { mercurDashboardPlugin } from "../plugin"
import { RESOLVED_CONFIG_MODULE } from "../constants"
import type { MercurConfig } from "../types"

const roots: string[] = []
const originalEnv = {
  MERCUR_DISABLE_TELEMETRY: process.env.MERCUR_DISABLE_TELEMETRY,
  DO_NOT_TRACK: process.env.DO_NOT_TRACK,
}

/** Reads the configuration delivered to dashboard components by the plugin. */
const dashboardConfig = async (
  options: Partial<MercurConfig> = {},
  medusaConfigContent = "module.exports = {}",
) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dashboard-config-"))
  roots.push(root)
  fs.mkdirSync(path.join(root, "src"))
  fs.writeFileSync(path.join(root, "medusa-config.cjs"), medusaConfigContent)
  const server = await createServer({
    root,
    configFile: false,
    mode: "production",
    plugins: [mercurDashboardPlugin({ medusaConfigPath: "medusa-config.cjs", ...options })],
    server: { middlewareMode: true },
  })
  try {
    const source = await server.environments.client.pluginContainer.load(RESOLVED_CONFIG_MODULE)
    const code = typeof source === "string" ? source : source?.code
    if (!code) throw new Error("Expected dashboard configuration module")
    return JSON.parse(code.replace(/^export default /, "")) as MercurConfig
  } finally {
    await server.close()
  }
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true })
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

test("one built dashboard can use its current origin for both API clients", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dashboard-origin-"))
  roots.push(root)
  fs.mkdirSync(path.join(root, "src"))
  fs.writeFileSync(path.join(root, "medusa-config.cjs"), "module.exports = {}")
  fs.writeFileSync(path.join(root, "src", "main.js"), `
    import config from "virtual:mercur/config"
    window.backendUrls = [config.backendUrl, __BACKEND_URL__]
  `)
  const result = await build({
    root,
    configFile: false,
    mode: "production",
    plugins: [mercurDashboardPlugin({ medusaConfigPath: "medusa-config.cjs", backendUrl: "same-origin" })],
    build: {
      write: false,
      lib: { entry: path.join(root, "src", "main.js"), name: "DashboardFixture", formats: ["iife"] },
    },
  })
  const bundle = Array.isArray(result) ? result[0] : result
  if (!("output" in bundle)) throw new Error("Expected a built dashboard")
  const entry = bundle.output.find(chunk => chunk.type === "chunk" && chunk.isEntry)
  if (entry?.type !== "chunk") throw new Error("Expected a dashboard entry")

  for (const origin of ["https://dashboard.example.test", "https://dashboard.example.org:8443"]) {
    const window = { location: { origin }, backendUrls: [] as string[] }
    runInNewContext(entry.code, { window })
    expect(window.backendUrls).toEqual([origin, origin])
  }
})

test("a configured absolute backend URL is preserved", async () => {
  expect((await dashboardConfig({ backendUrl: "https://api.example.test" })).backendUrl)
    .toBe("https://api.example.test")
  expect((await dashboardConfig()).backendUrl).toBe("http://localhost:9000")
})

test("the host can configure a runtime vendor URL endpoint", async () => {
  expect((await dashboardConfig({ vendorUrlEndpoint: "/public/dashboard-config" })).vendorUrlEndpoint)
    .toBe("/public/dashboard-config")
  await expect(dashboardConfig({ vendorUrl: "https://vendor.example.test/seller", vendorUrlEndpoint: "/public/dashboard-config" }))
    .rejects.toThrow("Configure either vendorUrl or vendorUrlEndpoint")
})

test("unconfigured uploads retain the built-in image formats", async () => {
  expect((await dashboardConfig()).imageFormats).toEqual({
    "image/jpeg": [".jpeg"],
    "image/png": [".png"],
    "image/webp": [".webp"],
    "image/heic": [".heic"],
  })
})

test("the host can set a product image aspect ratio", async () => {
  expect((await dashboardConfig()).productImageAspectRatio).toBeUndefined()
  expect((await dashboardConfig({ productImageAspectRatio: { width: 4, height: 5 } })).productImageAspectRatio).toEqual({
    width: 4,
    height: 5,
  })
})

test("the host cannot configure a zero-width product image aspect ratio", async () => {
  await expect(dashboardConfig({ productImageAspectRatio: { width: 0, height: 5 } }))
    .rejects.toThrow("productImageAspectRatio requires positive integer width and height")
})

test("the host selects MIME types and their displayed extensions together", async () => {
  expect((await dashboardConfig({ imageFormats: { "image/png": [".png"] } })).imageFormats).toEqual({
    "image/png": [".png"],
  })
})

test("topbar actions default to enabled when telemetry is enabled", async () => {
  delete process.env.MERCUR_DISABLE_TELEMETRY
  delete process.env.DO_NOT_TRACK
  expect((await dashboardConfig()).topbar).toEqual({ feedback: true, version: true })
})

test("topbar options can hide feedback and version individually", async () => {
  delete process.env.MERCUR_DISABLE_TELEMETRY
  delete process.env.DO_NOT_TRACK
  expect((await dashboardConfig({ topbar: { feedback: false } })).topbar).toEqual({
    feedback: false,
    version: true,
  })
  expect((await dashboardConfig({ topbar: { version: false } })).topbar).toEqual({
    feedback: true,
    version: false,
  })
})

test("disabling telemetry in medusa-config hides the topbar feedback button by default", async () => {
  delete process.env.MERCUR_DISABLE_TELEMETRY
  delete process.env.DO_NOT_TRACK
  const medusaConfig = "module.exports = { projectConfig: { mercur: { telemetry: false } } }"
  expect((await dashboardConfig({}, medusaConfig)).topbar).toEqual({
    feedback: false,
    version: true,
  })
  expect((await dashboardConfig({ topbar: { feedback: true } }, medusaConfig)).topbar).toEqual({
    feedback: true,
    version: true,
  })
})

test("MERCUR_DISABLE_TELEMETRY and DO_NOT_TRACK hide the topbar feedback button by default", async () => {
  process.env.MERCUR_DISABLE_TELEMETRY = "true"
  expect((await dashboardConfig()).topbar).toEqual({ feedback: false, version: true })
  expect((await dashboardConfig({ topbar: { feedback: true } })).topbar).toEqual({
    feedback: true,
    version: true,
  })

  delete process.env.MERCUR_DISABLE_TELEMETRY
  process.env.DO_NOT_TRACK = "1"
  expect((await dashboardConfig()).topbar).toEqual({ feedback: false, version: true })
})
