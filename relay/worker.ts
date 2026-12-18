/* Relayer for gasless CCTP deposits. It pays gas on the source network and
   takes RELAY_FEE out of the transfer. It can only submit what the holder
   signed: CCTPRelay checks the recipient, fee and amount against the
   signature, so the worst this service can do is refuse to relay. */
import { Contract, JsonRpcProvider, Wallet, getAddress } from "ethers";
import { SOURCES } from "../web/cctp.ts";
import { RELAY_ABI, RELAY_ADDRESS, RELAY_FEE } from "../web/relay.ts";

type Env = {
  RELAYER_KEY: string;
  ALLOWED_ORIGINS?: string;
  [rpcOverride: `RPC_${number}`]: string | undefined;
};

const ORIGINS = "https://code0xff.github.io,http://localhost:14600";

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get("origin") ?? "";
    const headers: Record<string, string> = (env.ALLOWED_ORIGINS ?? ORIGINS)
      .split(",")
      .includes(origin)
      ? {
          "access-control-allow-origin": origin,
          "access-control-allow-headers": "content-type",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          vary: "origin",
        }
      : {};
    if (req.method === "OPTIONS") return new Response(null, { headers });
    const json = (body: unknown, status = 200) =>
      Response.json(body, { status, headers });
    const path = new URL(req.url).pathname;
    try {
      if (path === "/quote" && req.method === "GET") {
        const address = new Wallet(env.RELAYER_KEY).address;
        // Ready: the contract is deployed and the relayer has gas there.
        const chains = await Promise.all(
          SOURCES.map(async (src) => {
            const p = new JsonRpcProvider(
              env[`RPC_${src.chainId}`] ?? src.rpc,
              src.chainId,
              { staticNetwork: true },
            );
            try {
              const [code, gas] = await Promise.all([
                p.getCode(RELAY_ADDRESS),
                p.getBalance(address),
              ]);
              return { chainId: src.chainId, ready: code !== "0x" && gas > 0n };
            } catch {
              return { chainId: src.chainId, ready: false };
            } finally {
              p.destroy();
            }
          }),
        );
        return json({
          relay: RELAY_ADDRESS,
          fee: RELAY_FEE.toString(),
          chains,
        });
      }
      if (path !== "/relay" || req.method !== "POST")
        return json({ error: "Not found" }, 404);

      const { chainId, order: o } = await req.json();
      const src = SOURCES.find((s) => s.chainId === chainId);
      if (!src) return json({ error: "Unsupported network" }, 400);
      if (getAddress(o.usdc) !== getAddress(src.usdc))
        return json({ error: "Not USDC on this network" }, 400);
      if (BigInt(o.relayFee) < RELAY_FEE)
        return json({ error: "Relayer fee too low" }, 400);
      const order = {
        ...o,
        value: BigInt(o.value),
        validBefore: BigInt(o.validBefore),
        relayFee: BigInt(o.relayFee),
        maxFee: BigInt(o.maxFee),
      };
      const provider = new JsonRpcProvider(
        env[`RPC_${chainId}`] ?? src.rpc,
        chainId,
        { staticNetwork: true },
      );
      try {
        const relay = new Contract(
          RELAY_ADDRESS,
          RELAY_ABI,
          new Wallet(env.RELAYER_KEY, provider),
        );
        try {
          await relay.relay.staticCall(order);
        } catch (e) {
          return json(
            {
              error: "The transfer would fail: " + (e.reason ?? e.shortMessage),
            },
            400,
          );
        }
        const tx = await relay.relay(order);
        const receipt = await tx.wait(1, 90_000);
        if (receipt?.status !== 1)
          return json(
            { error: "The relay transaction failed", tx: tx.hash },
            502,
          );
        return json({ tx: tx.hash });
      } finally {
        provider.destroy();
      }
    } catch (e) {
      return json({ error: e.shortMessage ?? e.message ?? String(e) }, 500);
    }
  },
};
