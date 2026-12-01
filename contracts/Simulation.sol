// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.39;
import "./Accounts.sol";

/// Test-only creation-call harness. The constructor returns results as ABI words.
/// The entire deployment and all transfers are discarded after eth_call.
contract Simulation {
    constructor(
        bool vault,
        address signer,
        bytes32 key,
        PQAuthorization.Payment memory p,
        bytes memory ec,
        bytes memory pq
    ) payable {
        PQAuthorization account;
        if (vault) account = new PQVault(signer, key, 0);
        else account = new PQWallet(signer, key);
        (bool ok, ) = address(account).call{value: msg.value}("");
        require(
            ok && msg.value == p.amount && address(account).balance == p.amount
        );
        uint256 beforeBalance = p.recipient.balance;
        if (vault) {
            PQVault v = PQVault(payable(address(account)));
            v.executeWithdrawal(v.queueWithdrawal(p, ec, pq));
        } else PQWallet(payable(address(account))).transferNative(p, ec, pq);
        require(
            p.recipient.balance == beforeBalance + p.amount &&
                address(account).balance == 0 &&
                account.nonce() == 1
        );
        bytes memory evidence = abi.encode(
            address(account),
            p.recipient.balance - beforeBalance,
            account.nonce()
        );
        assembly {
            return(add(evidence, 32), mload(evidence))
        }
    }
}
