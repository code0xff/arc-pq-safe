/* A browser wallet such as MetaMask, used for networks and keys this app
   does not hold itself: CCTP sources and a Vault's recovery address. */
import { BrowserProvider, type Eip1193Provider, type Signer } from "ethers";

export type Chain = {
  chainId: number;
  name: string;
  rpc: string;
  explorer: string;
  native: string;
  decimals?: number;
};

function ethereum(): Eip1193Provider {
  const eth = (window as unknown as { ethereum?: Eip1193Provider }).ethereum;
  if (!eth) throw Error("No browser wallet found");
  return eth;
}

/** The browser wallet's selected account, asking for access if needed. */
export async function browserAccount(): Promise<string> {
  const [a] = (await ethereum().request({
    method: "eth_requestAccounts",
  })) as string[];
  if (!a) throw Error("No browser wallet found");
  return a;
}

/** Connects the browser wallet and switches it to the given network. */
export async function connectChain(c: Chain): Promise<Signer> {
  const eth = ethereum();
  await eth.request({ method: "eth_requestAccounts" });
  const chainId = "0x" + c.chainId.toString(16);
  try {
    await eth.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId }],
    });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e;
    await eth.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId,
          chainName: c.name,
          rpcUrls: [c.rpc],
          blockExplorerUrls: [c.explorer],
          nativeCurrency: {
            name: c.native,
            symbol: c.native,
            decimals: c.decimals ?? 18,
          },
        },
      ],
    });
  }
  return new BrowserProvider(eth, c.chainId).getSigner();
}
