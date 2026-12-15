# ArQ Bunker

ArQ Bunker is a USDC wallet for Arc Testnet (5042002) that needs two keys, ECDSA and the post-quantum SLH-DSA. It was made so people can try a post-quantum wallet and see how it works: https://code0xff.github.io/arc-pq-safe/

USDC is held by a smart account. This contract sends a payment only if both signatures are valid. Both keys stay in your browser. Use test USDC only. The name comes from Arc + Quantum. The project is independent of Circle and Arc.

The repository, the signing domain (ArcPQSafe) and the local database keep the original project name, so existing accounts and backups still work.

## How it differs from an ordinary wallet

![An attacker with a forged ECDSA signature empties an ordinary address. A smart account also asks for an SLH-DSA signature, so the payment is blocked.](docs/smart-account.svg)

The account has a normal 20-byte contract address. The post-quantum part is the signature check in the contract.

| | Ordinary address | Smart account |
| --- | --- | --- |
| What the address is | The hash of an ECDSA public key | The location of a deployed contract |
| What moves the money | One ECDSA signature | ECDSA and SLH-DSA signatures, both checked by the contract |
| If ECDSA is broken | The money can be stolen | The ECDSA key alone moves nothing |

Not protected:

- Network fees are paid from an ordinary ECDSA address, called the fee address in the app. Its balance can be stolen if ECDSA is broken, so keep little there.
- An account contract cannot protect Arc itself, for example how the chain agrees on blocks.
- Both keys are in one backup under one password. Someone who has the backup and the password has both.

The home page has a door you can open with the two keys, or try to open with a forged ECDSA key. It is an illustration and signs nothing. The site is in English and Korean.

## Wallet or Vault

Both check the same two signatures. A Wallet sends right away and suits everyday amounts. A Vault waits before each withdrawal, which leaves time to react to a mistake or a stolen key:

- Every withdrawal waits for a period chosen at creation and fixed: 24 hours, 3 days, 7 days, or any value from 1 hour to 30 days. One hour is meant for trying the app. Until a withdrawal is executed, both keys can cancel it. An unexecuted request expires seven days after it becomes ready. Waiting requests are listed on chain, so a theft queued long ago still shows up.
- The emergency exit sends the whole balance to the recovery address with no delay. It needs both signatures and cannot pay anyone else. It does not use the account nonce, so a thief who holds the same keys cannot block it by submitting other requests first.
- Changing the recovery address takes the same delay as a withdrawal and can be cancelled. The old address keeps working until the change is applied.
- The recovery address is required and acts on its own, without the Vault's keys. From the Recovery wallet page (`#/rescue/<vault>`), its owner can cancel a waiting withdrawal, cancel a recovery address change, remove a trusted address and move the whole balance to itself. It cannot send money anywhere else. This matters because a thief who has the Vault's keys can also use them.
- Up to 10 trusted addresses receive payments without the delay. Adding one takes the delay, so stolen keys cannot add an address and pay it at once. The owner can remove one immediately.

If someone else has your keys, use the emergency exit within the delay, then stop using that Vault. The recovery address must have its own keys, stored separately, or one theft takes both. To use the Recovery wallet page it should be an ordinary wallet such as MetaMask or a hardware wallet, with a little USDC on Arc Testnet for fees.

The app does not send alerts. The delay only helps if you open the Vault and check it more often than the delay you chose.

## Run

Use Node 24, npm and curl. The included Anvil binary is for Linux x86-64. On another platform, install Foundry Anvil and set ANVIL to its executable path.

```sh
npm ci
npm test
npm run build
npm exec vite preview
```

Open the localhost URL printed by Vite. The production bundle is in dist/. Use HTTPS or localhost for WebCrypto. No browser extension is needed.

1. Under Wallet, choose a password of at least 12 characters. The app generates an SLH-DSA key and an ECDSA key in a Web Worker, encrypts both with the password and stores the backup in IndexedDB.
2. The ECDSA key's address is the fee address. It is an ordinary address that pays network fees. Send it test USDC from https://faucet.circle.com/ (Arc Testnet). The wizard polls the balance and continues once funds arrive.
3. Create the smart account. Choose Wallet for immediate transfers or Vault for a fixed delay and a required recovery address. Deployment checks the PQ key through the live precompile, then reads back the runtime, owner, PQ key, delay and recovery address and stores an account-bound backup.
4. Download the backup file. It and the password restore the wallet in any browser. Accounts that were never downloaded show a warning on the dashboard.
5. On the dashboard, Add funds moves USDC from the fee balance into the account, Receive shows the smart account address and Send signs the payment with both keys, simulates it and submits it. A Vault payment is queued: the pending list counts down the delay and offers Send now or Cancel. The Emergency exit card moves the whole balance to the recovery address and shows any pending change to it. Activity is read from account events and incoming system transfers and kept in local storage.

Advanced holds the saved backup list, file restore, offline signing (export a signed payment and submit it from another browser), lookup of any Vault request by ID and a precompile verification check.

## Runtime architecture

Each payment is an EIP-712 message signed with both keys. The fee address submits it in a conventional EVM transaction, and the smart account verifies the ECDSA signature and a pure SLH-DSA-SHA2-128s signature over the same digest.

The service is a static Vite app. There is no application server or database. Browser code connects directly to Arc Testnet RPC through ethers and keeps encrypted backups in IndexedDB. The Web Worker holds both decrypted keys and signs PQ digests, EIP-712 intents and transactions; web/signer.ts wraps it as an ethers signer. Solidity contracts execute account policy and call the Arc precompile. Node.js runs build, test, and deployment scripts only.

## Code

- contracts/Accounts.sol contains immutable Wallet and Vault contracts, their shared authorization core, the account factory and the ERC-7913 verifier. The Wallet can transfer only native USDC. The Vault binds the recipient, amount and expiry when queueing a withdrawal, and holds the recovery address.
- web/sdk.ts defines the ArcPQSafe version 1 domain and the Transfer, QueueWithdrawal, CancelWithdrawal, ChangeRecovery, Evacuate, TrustedTransfer, AddTrusted and RemoveTrusted typed data. Nonces and amounts cross file boundaries as decimal strings.
- web/worker.ts generates both keys, authenticates backup metadata, signs, and locks after five minutes without signer activity. web/store.ts persists only encrypted backups and public index data.
- web/door.ts is the door on the home page. The images in web/assets, for the door and the balance card, were generated with AI.
- web/story.ts is the animated comparison on the home page. docs/smart-account.svg is the version shown above.
- scripts/compile.ts generates ABI, creation bytecode and runtime comparison templates. The frontend rejects unrecognized account bytecode. The comparison leaves out the compiler's trailing metadata hash, which changes with any edit to the source file. web/legacy.json lists earlier account versions so they still open: PQVault had no recovery address or emergency exit, and PQVault2 has an emergency exit but no trusted addresses and no actions by the recovery address. Direct constructor deployments work without a pre-existing factory. Set VITE_FACTORY_ADDRESS before building to create accounts through a deployed factory.
- contracts/Simulation.sol is a constructor-only test harness. It deploys a fresh account within a single eth_call and checks both balance deltas and the final nonce. The Vault case runs an evacuation, the only Vault payout possible within one block. It is excluded from the web build.

## Verification

```sh
npm run probe
python3 scripts/vector-check.py           # Independent OpenSSL 3.5+ verification
node scripts/simulate.ts                 # Full contracts on real Arc RPC, discarded state
npx playwright install --with-deps chromium
npm run build
node scripts/browser-test.ts             # Browser crypto, backup, lock, translations and live RPC
node scripts/ui-accounts.ts              # Wizard, payments, Vault delay, recovery and unlock on local Anvil
```

probe-result.json captures a public signature and the positive and three mutated RPC responses at one block, plus the gas estimate for that calldata. simulation-result.json records separate disposable-state Wallet transfer and Vault evacuation executions. Unit tests install a digest-sensitive double at the precompile address in local Anvil. The UI integration first checks signatures with Noble and accepts exactly that verification input in the local EVM. Live conformance exercises the actual Arc implementation separately.

## Funded deployment and evidence

For a new run, set DEPLOYER_PRIVATE_KEY in a private local .env for a disposable, funded Arc Testnet EOA. Get test USDC from https://faucet.circle.com/. Run `npm run live`. This deploys a factory and ERC-7913 verifier, creates both account types and deposits 0.000001 native USDC in each. The Wallet pays it back to the gas payer. The Vault queues a withdrawal, cancels it and evacuates to the new Wallet, where that amount stays. The script checks receipts and balances and writes block numbers, gas used, fees, hashes and addresses in deployments/. Retrying the whole script creates fresh accounts and spends more test gas. For an interrupted run, inspect the partial report and public signed bundles before retrying. Keep the disposable EOA key for this fixture. The automated fixture derives PQ seeds from that test key using HKDF and the unique factory address. Interactive accounts generate independent random PQ keys.

## GitHub Pages

The workflow tests pull requests and publishes main through the github-pages environment after tests pass. Select GitHub Actions as the Pages source. To reproduce first publication from an authenticated checkout:

```sh
gh repo create code0xff/arc-pq-safe --public --source=. --remote=origin
gh api --method POST repos/code0xff/arc-pq-safe/pages -f build_type=workflow
git push -u origin main
gh run list --workflow pages.yml
```

If the repository already exists, add its remote and use its existing main history. For an existing Pages site use PUT to update its configuration. Review the deployment job's output URL and run the post-quantum check under Advanced before announcing the service.

## Release scope

The implementation uses TypeScript ES modules, ethers, npm and pinned solc-js with Anvil. The static UI uses native HTML and CSS with Vite. Event history pages through 1,000-block windows, including account events and incoming native system transfers. P1 work included a measured precompile gas estimate. Multisig, recovery from lost keys, Vault alerts, ERC-20 support, offline desktop signing and ERC-4337 are future work.

Arc node reference: https://github.com/circlefin/arc-node/tree/6e764023ee6515fe70573e123ed2db912a7207b4/crates/pq-precompile . Arc roadmap: https://docs.arc.io/arc/concepts/post-quantum-security . See SECURITY.md for the trust model and key-loss policy. Icons are from Lucide (ISC). Apache License 2.0; dependency licenses are provided by the corresponding npm packages.
