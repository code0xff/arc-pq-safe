# Security
Experimental Arc Testnet release. Each spend requires a canonical ECDSA signature and a pure SLH-DSA-SHA2-128s signature over the same account-bound EIP-712 digest. Submission is permissionless. The immutable contracts have no privileged withdrawal or upgrade entry point.

Native USDC uses 18 decimals. The ERC-20 view shares the native balance. The interface reads native balances once. Other ERC-20 assets sent to an account may be unrecoverable. Arc consensus and the USDC issuer remain external trust dependencies. A compromised browser, malicious extension or modified Pages deployment can capture a password or request a valid signature. Worker isolation and best-effort memory clearing do not protect an already compromised origin.

Encrypted backups use PBKDF2-SHA256 (600,000 iterations), a 16-byte salt, AES-256-GCM and a fresh 12-byte IV per encryption. A bootstrap backup binds the network, format and public key. Deployment creates a second authenticated backup binding the owner, account address and kind. The encrypted bound backup is stored in IndexedDB. Both the external ECDSA key and a decryptable PQ backup are required. No recovery mechanism exists in this release.

For an unpublished vulnerability, contact the repository owner privately using GitHub private vulnerability reporting when enabled. Keep keys and backups out of reports. Before mainnet use, obtain an independent audit, complete chain-specific validation and design a reviewed recovery policy.
