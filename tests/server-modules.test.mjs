import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";

// Vercel's runtime refuses require() of an ES module, which plain Node 22 allows.
// firebase-admin/auth needs the jose override in package.json to load there.
test("server packages load without require(esm)", () => {
  const packages = ["firebase-admin/app", "firebase-admin/auth", "firebase-admin/firestore", "razorpay", "unpdf", "resend", "svix", "@anthropic-ai/sdk"];
  const script = `for (const name of ${JSON.stringify(packages)}) await import(name);`;
  execFileSync(process.execPath, ["--no-experimental-require-module", "--input-type=module", "-e", script], { stdio: "pipe" });
});

test("jwks-rsa reads a signing key with the overridden jose", async () => {
  const { publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };
  const server = createServer((_, res) => res.end(JSON.stringify({ keys: [jwk] })));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const jwksClient = createRequire(import.meta.url)("jwks-rsa");
    const client = jwksClient({ jwksUri: `http://127.0.0.1:${server.address().port}/` });
    const key = await client.getSigningKey("k1");
    assert.equal(key.getPublicKey().trim(), publicKey.export({ type: "spki", format: "pem" }).trim());
  } finally {
    server.close();
  }
});
