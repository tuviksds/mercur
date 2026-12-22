import { once } from "node:events"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { logger } from "@medusajs/framework/logger"
import { DashboardBase } from "../dashboard/dashboard-base"

class TestDashboard extends DashboardBase {
  protected readonly appName = "Test dashboard"
}

describe("DashboardBase static serving", () => {
  it.each(["/dashboard", "/seller"])(
    "serves nested routes under %s from a hidden build directory",
    async (route) => {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), "mercur-dashboard-"))
      const appDir = path.join(directory, ".medusa", "server", "dashboard")
      const dist = path.join(appDir, "dist")
      const index = "<html>dashboard</html>"
      const asset = "public asset"
      const secret = "private file contents"
      const originalEnvironment = process.env.NODE_ENV

      const dashboard = new TestDashboard(
        { logger },
        { name: "test", appDir, path: route }
      )

      try {
        fs.mkdirSync(dist, { recursive: true })
        fs.writeFileSync(path.join(dist, "index.html"), index)
        fs.writeFileSync(path.join(dist, "asset.txt"), asset)
        fs.writeFileSync(path.join(dist, ".private"), secret)
        process.env.NODE_ENV = "production"

        await dashboard.onApplicationStart()
        expect(dashboard.getServingMode()).toBe("static")

        const server = dashboard.getApp().listen(0, "127.0.0.1")
        try {
          await once(server, "listening")
          const address = server.address()
          if (!address || typeof address === "string") {
            throw new Error("Expected a TCP listener")
          }

          const base = `http://127.0.0.1:${address.port}${route}`
          const root = await fetch(`${base}/`)
          expect(root.status).toBe(200)
          expect(await root.text()).toBe(index)

          const nested = await fetch(`${base}/settings/profile`)
          expect(nested.status).toBe(200)
          expect(await nested.text()).toBe(index)

          const publicAsset = await fetch(`${base}/asset.txt`)
          expect(publicAsset.status).toBe(200)
          expect(await publicAsset.text()).toBe(asset)

          const privateFile = await fetch(`${base}/.private`)
          expect(await privateFile.text()).not.toContain(secret)
        } finally {
          server.closeAllConnections()
          await new Promise<void>((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve())
          })
        }
      } finally {
        dashboard.onApplicationShutdown()
        if (originalEnvironment === undefined) {
          delete process.env.NODE_ENV
        } else {
          process.env.NODE_ENV = originalEnvironment
        }
        fs.rmSync(directory, { recursive: true, force: true })
      }
    }
  )
})