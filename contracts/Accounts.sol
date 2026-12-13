// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.39;
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IPQ {
    function verifySlhDsaSha2128s(
        bytes calldata key,
        bytes calldata message,
        bytes calldata signature
    ) external view returns (bool);
}

library ArcPQVerifier {
    address constant PQ = 0x1800000000000000000000000000000000000004;
    function valid(
        bytes32 key,
        bytes32 digest,
        bytes calldata signature
    ) internal view returns (bool) {
        if (signature.length != 7856) return false;
        (bool ok, bytes memory result) = PQ.staticcall(
            abi.encodeCall(
                IPQ.verifySlhDsaSha2128s,
                (abi.encodePacked(key), abi.encodePacked(digest), signature)
            )
        );
        return ok && result.length == 32 && abi.decode(result, (uint256)) == 1;
    }
}

contract ArcSLHDSA7913Verifier {
    function verify(
        bytes calldata key,
        bytes32 digest,
        bytes calldata signature
    ) external view returns (bytes4) {
        if (
            key.length == 32 &&
            ArcPQVerifier.valid(bytes32(key), digest, signature)
        ) return this.verify.selector;
        return 0xffffffff;
    }
}

abstract contract PQAuthorization is EIP712, ReentrancyGuard {
    address public immutable ecdsaSigner;
    bytes32 public immutable pqPublicKey;
    uint256 public nonce;
    uint256 public constant keyEpoch = 0;
    struct Payment {
        address recipient;
        uint256 amount;
        uint256 nonce;
        uint256 deadline;
        uint256 keyEpoch;
    }
    constructor(address signer, bytes32 key) EIP712("ArcPQSafe", "1") {
        require(signer != address(0) && key != 0, "Invalid signer");
        ecdsaSigner = signer;
        pqPublicKey = key;
    }
    receive() external payable {}
    function authorize(
        bytes32 hash,
        uint256 n,
        uint256 epoch,
        uint256 deadline,
        bytes calldata ec,
        bytes calldata pq
    ) internal returns (bytes32 digest) {
        require(n == nonce, "Stale intent");
        digest = verifyIntent(hash, epoch, deadline, ec, pq);
        ++nonce;
    }
    function verifyIntent(
        bytes32 hash,
        uint256 epoch,
        uint256 deadline,
        bytes calldata ec,
        bytes calldata pq
    ) internal view returns (bytes32 digest) {
        require(
            epoch == keyEpoch && block.timestamp <= deadline,
            "Stale intent"
        );
        digest = _hashTypedDataV4(hash);
        require(
            ECDSA.recover(digest, ec) == ecdsaSigner &&
                ArcPQVerifier.valid(pqPublicKey, digest, pq),
            "Invalid authorization"
        );
    }
    function approvePayment(
        bytes32 action,
        Payment calldata p,
        bytes calldata ec,
        bytes calldata pq
    ) internal returns (bytes32) {
        require(
            p.recipient != address(0) &&
                p.recipient != address(this) &&
                p.amount > 0,
            "Invalid payment"
        );
        return
            authorize(
                keccak256(abi.encode(action, p)),
                p.nonce,
                p.keyEpoch,
                p.deadline,
                ec,
                pq
            );
    }
    function pay(address recipient, uint256 amount) internal {
        require(address(this).balance >= amount, "Insufficient balance");
        (bool ok, ) = recipient.call{value: amount}("");
        require(ok, "Transfer failed");
    }
}
contract PQWallet is PQAuthorization {
    bytes32 constant ACTION =
        keccak256(
            "Transfer(address recipient,uint256 amount,uint256 nonce,uint256 deadline,uint256 keyEpoch)"
        );
    event NativeTransferred(
        bytes32 indexed intentHash,
        address indexed recipient,
        uint256 amount,
        uint256 nonce
    );
    constructor(address signer, bytes32 key) PQAuthorization(signer, key) {}
    function transferNative(
        Payment calldata p,
        bytes calldata ec,
        bytes calldata pq
    ) external nonReentrant {
        bytes32 digest = approvePayment(ACTION, p, ec, pq);
        pay(p.recipient, p.amount);
        emit NativeTransferred(digest, p.recipient, p.amount, p.nonce);
    }
}
contract PQVault is PQAuthorization {
    bytes32 constant QUEUE =
        keccak256(
            "QueueWithdrawal(address recipient,uint256 amount,uint256 nonce,uint256 deadline,uint256 keyEpoch)"
        );
    bytes32 constant CANCEL =
        keccak256(
            "CancelWithdrawal(bytes32 requestId,uint256 nonce,uint256 deadline,uint256 keyEpoch)"
        );
    bytes32 constant CHANGE_RECOVERY =
        keccak256(
            "ChangeRecovery(address recoveryAddress,uint256 nonce,uint256 deadline,uint256 keyEpoch)"
        );
    bytes32 constant EVACUATE =
        keccak256(
            "Evacuate(address recoveryAddress,uint256 deadline,uint256 keyEpoch)"
        );
    uint256 public immutable withdrawalDelay;
    /// The only destination that skips the delay. Zero means not set.
    address public recoveryAddress;
    address public pendingRecovery;
    uint256 public recoveryChangeAfter;
    mapping(bytes32 => bool) public usedEvacuations;
    struct Request {
        address recipient;
        uint256 amount;
        uint256 executeAfter;
        uint256 expiresAt;
    }
    mapping(bytes32 => Request) public requests;
    event WithdrawalQueued(
        bytes32 indexed requestId,
        address indexed recipient,
        uint256 amount,
        uint256 executeAfter,
        uint256 expiresAt
    );
    event WithdrawalExecuted(
        bytes32 indexed requestId,
        address indexed recipient,
        uint256 amount
    );
    event WithdrawalCancelled(bytes32 indexed requestId);
    event RecoveryChangeQueued(
        address indexed recoveryAddress,
        uint256 applyAfter
    );
    event RecoveryChangeCancelled();
    event RecoveryChanged(address indexed recoveryAddress);
    event Evacuated(address indexed recoveryAddress, uint256 amount);
    constructor(
        address signer,
        bytes32 key,
        uint256 delay,
        address recovery
    ) PQAuthorization(signer, key) {
        require(delay == 1 hours || delay == 1 days, "Invalid delay");
        require(
            recovery != signer && recovery != address(this),
            "Invalid recovery"
        );
        withdrawalDelay = delay;
        recoveryAddress = recovery;
    }
    function queueWithdrawal(
        Payment calldata p,
        bytes calldata ec,
        bytes calldata pq
    ) external nonReentrant returns (bytes32 id) {
        id = approvePayment(QUEUE, p, ec, pq);
        uint256 start = block.timestamp + withdrawalDelay;
        requests[id] = Request(p.recipient, p.amount, start, start + 7 days);
        emit WithdrawalQueued(id, p.recipient, p.amount, start, start + 7 days);
    }
    function executeWithdrawal(bytes32 id) external nonReentrant {
        Request memory r = requests[id];
        require(
            r.amount > 0 &&
                block.timestamp >= r.executeAfter &&
                block.timestamp <= r.expiresAt,
            "Unavailable request"
        );
        delete requests[id];
        pay(r.recipient, r.amount);
        emit WithdrawalExecuted(id, r.recipient, r.amount);
    }
    function cancelWithdrawal(
        bytes32 id,
        uint256 n,
        uint256 epoch,
        uint256 deadline,
        bytes calldata ec,
        bytes calldata pq
    ) external nonReentrant {
        require(requests[id].amount > 0, "Unknown request");
        authorize(
            keccak256(abi.encode(CANCEL, id, n, deadline, epoch)),
            n,
            epoch,
            deadline,
            ec,
            pq
        );
        delete requests[id];
        emit WithdrawalCancelled(id);
    }
    /// Queue a new recovery address. It takes effect after the withdrawal delay,
    /// so stolen keys cannot redirect an evacuation at once. Naming the current
    /// address cancels a pending change.
    function changeRecovery(
        address next,
        uint256 n,
        uint256 epoch,
        uint256 deadline,
        bytes calldata ec,
        bytes calldata pq
    ) external nonReentrant {
        bool cancel = next == recoveryAddress;
        require(
            cancel
                ? pendingRecovery != address(0)
                : next != address(0) &&
                    next != ecdsaSigner &&
                    next != address(this),
            "Invalid recovery"
        );
        authorize(
            keccak256(abi.encode(CHANGE_RECOVERY, next, n, deadline, epoch)),
            n,
            epoch,
            deadline,
            ec,
            pq
        );
        if (cancel) {
            delete pendingRecovery;
            delete recoveryChangeAfter;
            emit RecoveryChangeCancelled();
        } else {
            pendingRecovery = next;
            recoveryChangeAfter = block.timestamp + withdrawalDelay;
            emit RecoveryChangeQueued(next, recoveryChangeAfter);
        }
    }
    function applyRecovery() external nonReentrant {
        address next = pendingRecovery;
        require(
            next != address(0) && block.timestamp >= recoveryChangeAfter,
            "Unavailable change"
        );
        recoveryAddress = next;
        delete pendingRecovery;
        delete recoveryChangeAfter;
        emit RecoveryChanged(next);
    }
    /// Send the whole balance to the recovery address without waiting. The
    /// intent has no sequential nonce: someone holding the same keys could
    /// otherwise block it by consuming nonces first.
    function evacuate(
        address recovery,
        uint256 epoch,
        uint256 deadline,
        bytes calldata ec,
        bytes calldata pq
    ) external nonReentrant {
        require(
            recovery != address(0) && recovery == recoveryAddress,
            "Invalid recovery"
        );
        uint256 amount = address(this).balance;
        require(amount > 0, "Insufficient balance");
        bytes32 digest = verifyIntent(
            keccak256(abi.encode(EVACUATE, recovery, deadline, epoch)),
            epoch,
            deadline,
            ec,
            pq
        );
        require(!usedEvacuations[digest], "Stale intent");
        usedEvacuations[digest] = true;
        pay(recovery, amount);
        emit Evacuated(recovery, amount);
    }
}
contract PQAccountFactory {
    event AccountCreated(
        address indexed account,
        uint8 accountType,
        address indexed ecdsaSigner,
        bytes32 pqKeyHash,
        uint256 delay,
        address recoveryAddress
    );
    function create(
        address signer,
        bytes32 key,
        bool vault,
        uint256 delay,
        address recovery
    ) external returns (address account) {
        if (vault) account = address(new PQVault(signer, key, delay, recovery));
        else {
            require(delay == 0 && recovery == address(0), "Wallet options");
            account = address(new PQWallet(signer, key));
        }
        emit AccountCreated(
            account,
            vault ? 1 : 0,
            signer,
            keccak256(abi.encodePacked(key)),
            delay,
            recovery
        );
    }
}
