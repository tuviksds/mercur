type VendorInviteSettings = {
  origin: string;
  vendorUrl: string;
  vendorUrlEndpoint?: string;
};

const trimTrailingSlashes = (value: string) => {
  let end = value.length;

  while (end > 0 && value.charCodeAt(end - 1) === 47) {
    end -= 1;
  }

  return end === value.length ? value : value.slice(0, end);
};

const readRuntimeVendorUrl = async (vendorUrlEndpoint: string, origin: string) => {
  const endpoint = new URL(vendorUrlEndpoint, origin);
  if (!vendorUrlEndpoint.startsWith("/") || vendorUrlEndpoint.startsWith("//") ||
    endpoint.origin !== origin || endpoint.username || endpoint.password || endpoint.href.includes("?") || endpoint.href.includes("#")) {
    throw new Error("Invalid vendor URL endpoint");
  }

  const response = await fetch(endpoint, { credentials: "omit", redirect: "error", cache: "no-store" });
  if (!response.ok) throw new Error("Could not read vendor URL");
  const settings: unknown = await response.json();
  if (typeof settings !== "object" || settings === null || !("vendorUrl" in settings) || typeof settings.vendorUrl !== "string") {
    throw new Error("Invalid vendor URL configuration");
  }
  const vendor = new URL(settings.vendorUrl);
  if (vendor.protocol !== "https:" || vendor.username || vendor.password || vendor.href.includes("?") || vendor.href.includes("#")) {
    throw new Error("Invalid vendor URL configuration");
  }
  return vendor.href;
};

export const buildVendorInviteUrl = (
  token: string,
  { origin, vendorUrl, vendorUrlEndpoint }: VendorInviteSettings,
) => {
  const invite = (vendorBase: string) => {
    const url = new URL(`${trimTrailingSlashes(vendorBase)}/invite`, origin);
    url.searchParams.set("token", token);
    return url.toString();
  };

  return vendorUrlEndpoint === undefined
    ? invite(vendorUrl || "/seller")
    : readRuntimeVendorUrl(vendorUrlEndpoint, origin).then(invite);
};
