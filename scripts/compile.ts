import { keccak256 } from "ethers";
import solc from "solc";
import fs from "node:fs";
const input = {
  language: "Solidity",
  sources: {
    "Accounts.sol": {
      content: fs.readFileSync("contracts/Accounts.sol", "utf8"),
    },
    "Relay.sol": {
      content: fs.readFileSync("contracts/Relay.sol", "utf8"),
    },
  },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: "paris",
    outputSelection: {
      "*": {
        "*": [
          "abi",
          "evm.bytecode.object",
          "evm.deployedBytecode.object",
          "evm.deployedBytecode.immutableReferences",
        ],
      },
    },
  },
};
const result = JSON.parse(
  solc.compile(JSON.stringify(input), {
    import: (name) => ({
      contents: fs.readFileSync("node_modules/" + name, "utf8"),
    }),
  }),
);
for (const issue of result.errors ?? []) console.error(issue.formattedMessage);
if (result.errors?.some((x) => x.severity === "error")) process.exit(1);
fs.mkdirSync("generated", { recursive: true });
for (const [name, contract] of Object.entries(
  {
    ...result.contracts["Accounts.sol"],
    CCTPRelay: result.contracts["Relay.sol"].CCTPRelay,
  } as Record<
    string,
    {
      abi: import("ethers").InterfaceAbi;
      evm: {
        bytecode: { object: string };
        deployedBytecode: { object: string };
      };
    }
  >,
))
  fs.writeFileSync(
    "generated/" + name + ".json",
    JSON.stringify({
      abi: contract.abi,
      runtimeHash: keccak256("0x" + contract.evm.deployedBytecode.object),
      bytecode: "0x" + contract.evm.bytecode.object,
    }),
  );
const templates = {};
for (const name of ["PQWallet", "PQVault"]) {
  const runtime = result.contracts["Accounts.sol"][name].evm.deployedBytecode;
  templates[name] = {
    code: runtime.object,
    refs: Object.values(runtime.immutableReferences).flat(),
  };
}
fs.writeFileSync("generated/templates.json", JSON.stringify(templates));
