// Deploys CCTPRelay at the same address on every CCTP source network through
// the standard CREATE2 factory, paid by RELAYER_PRIVATE_KEY.
// npx tsx --env-file=.env scripts/relay-deploy.ts
import { JsonRpcProvider, Wallet, ZeroHash, concat, formatEther } from "ethers";
import artifact from "../generated/CCTPRelay.json";
import { SOURCES } from "../web/cctp.ts";
import { CREATE2_FACTORY, RELAY_ADDRESS } from "../web/relay.ts";

const key = process.env.RELAYER_PRIVATE_KEY;
if (!key) throw Error("Set RELAYER_PRIVATE_KEY");
console.log("CCTPRelay address:", RELAY_ADDRESS);
await Promise.all(
  SOURCES.map(async (src) => {
    const provider = new JsonRpcProvider(src.rpc, src.chainId, {
      staticNetwork: true,
    });
    try {
      const wallet = new Wallet(key, provider);
      if ((await provider.getCode(RELAY_ADDRESS)) !== "0x")
        return console.log(`${src.name}: already deployed`);
      const gas = await provider.getBalance(wallet.address);
      if (gas === 0n)
        return console.log(
          `${src.name}: no ${src.native} on ${wallet.address}`,
        );
      const tx = await wallet.sendTransaction({
        to: CREATE2_FACTORY,
        data: concat([ZeroHash, artifact.bytecode]),
      });
      await tx.wait();
      if ((await provider.getCode(RELAY_ADDRESS)) === "0x")
        throw Error(`${src.name}: deployment failed (${tx.hash})`);
      console.log(
        `${src.name}: deployed in ${tx.hash}; relayer has ${formatEther(gas)} ${src.native}`,
      );
    } finally {
      provider.destroy();
    }
  }),
);
