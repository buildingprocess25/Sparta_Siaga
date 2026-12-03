import assert from "node:assert/strict";
import test from "node:test";
import { GET as storesGet } from "../app/api/stores/route";
import { GET as earthquakesGet } from "../app/api/disasters/earthquakes/route";
import { GET as floodsGet } from "../app/api/disasters/floods/route";
import { GET as weatherGet } from "../app/api/weather/route";
import { GET as radarGet } from "../app/api/weather/radar/route";

// The proxy only checks the refresh cookie's format, so a forged cookie reaches these routes.
// Each route must check the session itself before serving the store master or calling upstream APIs.
test("map data routes reject requests without a session", async () => {
  const cases: Array<[string, (req: Request) => Promise<Response>, string]> = [
    ["stores", storesGet, "http://localhost/api/stores"],
    ["earthquakes", earthquakesGet, "http://localhost/api/disasters/earthquakes"],
    ["floods", floodsGet, "http://localhost/api/disasters/floods"],
    ["weather", weatherGet, "http://localhost/api/weather?lat=-6.9&lon=107.6"],
    ["radar", radarGet, "http://localhost/api/weather/radar"],
  ];
  for (const [name, handler, url] of cases) {
    const res = await handler(new Request(url, { headers: { cookie: "" } }));
    assert.equal(res.status, 401, `${name} must return 401 without a session`);
  }
});

test("existing store photo routes reject requests without a session", async () => {
  const { GET: listGet } = await import("../app/api/incidents/[id]/existing-photos/route");
  const { GET: fileGet } = await import("../app/api/incidents/[id]/existing-photos/[fileId]/route");
  const listRes = await listGet(new Request("http://localhost/api/incidents/INC-1/existing-photos"), { params: Promise.resolve({ id: "INC-1" }) });
  const fileRes = await fileGet(new Request("http://localhost/api/incidents/INC-1/existing-photos/abcdefghijkl"), {
    params: Promise.resolve({ id: "INC-1", fileId: "abcdefghijkl" }),
  });
  assert.equal(listRes.status, 401);
  assert.equal(fileRes.status, 401);
});
