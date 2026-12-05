# Arc PQ Safe

Self-custodial hybrid-signature Vault and Wallet for native USDC on Arc Testnet (5042002). The gas payer submits a conventional EVM transaction. The account verifies both an EIP-712 ECDSA signature and a pure SLH-DSA-SHA2-128s signature over the same digest. Either signature alone fails.

## Run

Use Node 24, npm and curl. The included Anvil binary is for Linux x86-64. On another platform, install Foundry Anvil and set ANVIL to its executable path.

```sh
npm ci
npm test
npm run build
npm exec vite preview
```

Open the localhost URL printed by Vite. The production bundle is in dist/. Use HTTPS or localhost for WebCrypto. Configure a browser wallet for Arc Testnet (chain ID 5042002, RPC https://rpc.testnet.arc.io, currency USDC, 18 decimals).

1. Under Keys, enter a password and generate a key. It is stored encrypted in this browser (IndexedDB) and listed under Saved keys, marked "not backed up" until you click Download backup. Keep the downloaded file with the password, then unlock the saved key. A backup file can also be restored on another browser. Keep a separate backup of the ECDSA wallet.
2. Under Create, choose Wallet for immediate transfers or Vault for a fixed delay of zero, one hour or 24 hours. The connected EOA pays gas and becomes the ECDSA signer. Deployment checks the PQ key through the live precompile. After confirmation the app reads back the runtime, owner, PQ key and delay and stores an encrypted account-bound backup in the browser. Download it from Keys.
3. Under Account, select a saved account or inspect an address without connecting an EOA. Payments accepts native USDC. Deposit from the gas wallet, or send test USDC to the confirmed account address.
4. Enter a recipient and amount, sign the displayed EIP-712 intent and export its public bundle. Under Payments, select that bundle for the same account and click **Simulate and submit bundle**. Any connected, funded EOA may pay the submission fee. Review the decoded details before submitting.
5. For a Vault, copy the signed digest or the request ID from recent events. Read its time window, execute after the delay, or sign and submit a cancellation. A queued amount is unreserved. The transaction rolls back if the receiver rejects payment. Read the balance or recent events to verify settlement.

## Runtime architecture

The service is a static Vite app. There is no application server or database. Browser code connects directly to Arc Testnet RPC through ethers, uses the connected EIP-1193 wallet to submit transactions, and keeps encrypted backups in IndexedDB. The Web Worker handles local PQ key operations. Solidity contracts execute account policy and call the Arc precompile. Node.js runs build, test, and deployment scripts only.

## Code

- contracts/Accounts.sol contains immutable Wallet and Vault contracts, their shared authorization core, the account factory and the ERC-7913 verifier. The Wallet can transfer only native USDC. The Vault binds the recipient, amount and expiry when queueing a withdrawal.
- web/sdk.ts defines the ArcPQSafe version 1 domain and Transfer, QueueWithdrawal and CancelWithdrawal typed data. Nonces and amounts cross file boundaries as decimal strings.
- web/worker.ts generates keys, authenticates backup metadata, signs, and locks after five minutes without signer activity. web/store.ts persists only encrypted backups and public index data.
- scripts/compile.ts generates ABI, creation bytecode and runtime comparison templates. The frontend rejects unrecognized account bytecode. Direct constructor deployments work without a pre-existing factory. Set VITE_FACTORY_ADDRESS before building to create accounts through a deployed factory.
- contracts/Simulation.sol is a constructor-only test harness. It deploys a fresh account within a single eth_call and checks both balance deltas and the final nonce. It is excluded from the web build.

## Verification

```sh
npm run probe
python3 scripts/vector-check.py           # Independent OpenSSL 3.5+ verification
node scripts/simulate.ts                 # Full contracts on real Arc RPC, discarded state
npx playwright install --with-deps chromium
npm run build
node scripts/browser-test.ts             # Browser crypto, backup, lock and live RPC
node scripts/ui-accounts.ts              # Full browser journeys on isolated local Anvil
```

probe-result.json captures a public signature and the positive and three mutated RPC responses at one block, plus the gas estimate for that calldata. simulation-result.json records separate disposable-state Wallet and Vault executions. Unit tests install a digest-sensitive double at the precompile address in local Anvil. The UI integration first checks signatures with Noble and accepts exactly that verification input in the local EVM. Live conformance exercises the actual Arc implementation separately.

## Funded deployment and evidence

For a new run, set DEPLOYER_PRIVATE_KEY in a private local .env for a disposable, funded Arc Testnet EOA. Get test USDC from https://faucet.circle.com/. Run `npm run live`. This deploys a factory and ERC-7913 verifier, creates both account types and uses 0.000001 native USDC in each round trip to the gas payer. The Vault uses zero delay for this test. The script checks receipts and balances and writes block numbers, gas used, fees, hashes and addresses in deployments/. Retrying the whole script creates fresh accounts and spends more test gas. For an interrupted run, inspect the partial report and public signed bundles before retrying. Keep the disposable EOA key for this fixture. The automated fixture derives PQ seeds from that test key using HKDF and the unique factory address. Interactive accounts generate independent random PQ keys.

## GitHub Pages

The workflow tests pull requests and publishes main through the github-pages environment after tests pass. Select GitHub Actions as the Pages source. To reproduce first publication from an authenticated checkout:

```sh
gh repo create code0xff/arc-pq-safe --public --source=. --remote=origin
gh api --method POST repos/code0xff/arc-pq-safe/pages -f build_type=workflow
git push -u origin main
gh run list --workflow pages.yml
```

If the repository already exists, add its remote and use its existing main history. For an existing Pages site use PUT to update its configuration. Review the deployment job's output URL and load the Playground before announcing the service.

## Release scope

The implementation uses TypeScript ES modules, ethers, npm and pinned solc-js with Anvil. The static UI uses native HTML and CSS with Vite. Event history pages through 1,000-block windows, including account events and incoming native system transfers. One address can be inspected without a wallet. P1 work included a measured precompile gas estimate. Multisig, guardian recovery, ERC-20 support, offline desktop signing and ERC-4337 are future work.

Arc node reference: https://github.com/circlefin/arc-node/tree/6e764023ee6515fe70573e123ed2db912a7207b4/crates/pq-precompile . Arc roadmap: https://docs.arc.io/arc/concepts/post-quantum-security . See SECURITY.md for the trust model and key-loss policy. Apache License 2.0; dependency licenses are provided by the corresponding npm packages.
