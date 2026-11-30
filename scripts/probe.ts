import { slh_dsa_sha2_128s as pq } from "@noble/post-quantum/slh-dsa.js";
import { Interface, hexlify, toBeHex, zeroPadValue, randomBytes } from "ethers";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const rpc = process.env.ARC_TESTNET_RPC_URL || "https://rpc.testnet.arc.io";
function call(method, params) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  const raw = execFileSync(
    "curl",
    [
      "-fsS",
      "--max-time",
      "30",
      "--retry",
      "2",
      "-H",
      "Content-Type: application/json",
      "--data-binary",
      "@-",
      rpc,
    ],
    { input: body, encoding: "utf8" },
  );
  const res = JSON.parse(raw);
  if (res.error) throw Error(JSON.stringify(res.error));
  return res.result;
}
const chain = Number(call("eth_chainId", []));
if (chain !== 5042002) throw Error("Wrong chain");
const block = call("eth_blockNumber", []),
  { secretKey, publicKey } = pq.keygen(),
  msg = randomBytes(32),
  sig = pq.sign(msg, secretKey);
secretKey.fill(0);
const abi = new Interface([
  "function verifySlhDsaSha2128s(bytes,bytes,bytes) view returns(bool)",
]);
function flip(b) {
  let v = b.slice();
  v[0] ^= 1;
  return v;
}
const results = [];
let validCallGasEstimate;
for (const [name, k, m, s, valid] of [
  ["valid", publicKey, msg, sig, true],
  ["changed message", publicKey, flip(msg), sig, false],
  ["changed key", flip(publicKey), msg, sig, false],
  ["changed signature", publicKey, msg, flip(sig), false],
]) {
  const data = abi.encodeFunctionData("verifySlhDsaSha2128s", [k, m, s]);
  const output = call("eth_call", [
    { to: "0x1800000000000000000000000000000000000004", data },
    block,
  ]);
  if (
    pq.verify(s, m, k) !== valid ||
    output !== zeroPadValue(toBeHex(Number(valid)), 32)
  )
    throw Error(name + " failed: " + output);
  if (valid)
    validCallGasEstimate = Number(
      call("eth_estimateGas", [
        { to: "0x1800000000000000000000000000000000000004", data },
        block,
      ]),
    );
  results.push({ name, output });
  console.log(name, output);
}
writeFileSync(
  "probe-result.json",
  JSON.stringify(
    {
      chain,
      block,
      validCallGasEstimate,
      publicKey: hexlify(publicKey),
      message: hexlify(msg),
      signature: hexlify(sig),
      results,
    },
    null,
    2,
  ),
);
