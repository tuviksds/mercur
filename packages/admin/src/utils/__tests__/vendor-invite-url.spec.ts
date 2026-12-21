import { createServer, type Server } from "node:http";
import { afterEach, expect, test } from "vitest";
import { buildVendorInviteUrl } from "../vendor-invite-url";

let server: Server | undefined;

afterEach(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) =>
      server!.close((error) => error ? reject(error) : resolve()),
    );
    server = undefined;
  }
});

test("runtime invite links use the vendor URL supplied by the dashboard server", async () => {
  let vendorUrl = "https://vendor.example.test/seller";
  const paths: string[] = [];
  server = createServer((request, response) => {
    paths.push(request.url ?? "");
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ vendorUrl }));
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected HTTP address");
  const settings = {
    origin: `http://127.0.0.1:${address.port}`,
    vendorUrl: "",
    vendorUrlEndpoint: "/public/dashboard-config",
  };

  expect(await buildVendorInviteUrl("abc+/?", settings))
    .toBe("https://vendor.example.test/seller/invite?token=abc%2B%2F%3F");
  vendorUrl = "https://vendors.example.org/cabinet/";
  expect(await buildVendorInviteUrl("next", settings))
    .toBe("https://vendors.example.org/cabinet/invite?token=next");
  expect(paths).toEqual(["/public/dashboard-config", "/public/dashboard-config"]);
});

test("a configured absolute or relative vendor URL still produces an invitation immediately", () => {
  const origin = "https://admin.example.test";
  expect(buildVendorInviteUrl("first", { origin, vendorUrl: "https://vendor.example.test/seller" }))
    .toBe("https://vendor.example.test/seller/invite?token=first");
  expect(buildVendorInviteUrl("second", { origin, vendorUrl: "/seller" }))
    .toBe("https://admin.example.test/seller/invite?token=second");
});

test("runtime invite links reject external config endpoints, redirects and invalid vendor URLs", async () => {
  let vendorUrl = "http://vendor.example.test/seller";
  server = createServer((request, response) => {
    if (request.url === "/redirect") {
      response.writeHead(302, { Location: "https://external.example.test" });
      response.end();
      return;
    }
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ vendorUrl }));
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected HTTP address");
  const settings = { origin: `http://127.0.0.1:${address.port}`, vendorUrl: "" };

  await expect(buildVendorInviteUrl("secret", { ...settings, vendorUrlEndpoint: "//external.example.test/config" }))
    .rejects.toThrow("Invalid vendor URL endpoint");
  for (const endpoint of ["/config?", "/config#"]) {
    await expect(buildVendorInviteUrl("secret", { ...settings, vendorUrlEndpoint: endpoint }))
      .rejects.toThrow("Invalid vendor URL endpoint");
  }
  await expect(buildVendorInviteUrl("secret", { ...settings, vendorUrlEndpoint: "/redirect" })).rejects.toThrow();
  for (const invalid of [vendorUrl, "https://user@vendor.example.test/seller", "https://vendor.example.test/seller?next=evil",
    "https://vendor.example.test/seller?", "https://vendor.example.test/seller#", "/seller"]) {
    vendorUrl = invalid;
    await expect(buildVendorInviteUrl("secret", { ...settings, vendorUrlEndpoint: "/config" })).rejects.toThrow();
  }
});
