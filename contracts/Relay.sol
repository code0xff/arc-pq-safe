// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.39;

interface IUSDC {
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
    function transfer(address to, uint256 value) external returns (bool);
    function approve(address spender, uint256 value) external returns (bool);
}

interface ITokenMessengerV2 {
    function depositForBurn(
        uint256 amount,
        uint32 destinationDomain,
        bytes32 mintRecipient,
        address burnToken,
        bytes32 destinationCaller,
        uint256 maxFee,
        uint32 minFinalityThreshold
    ) external;
}

/// Sends USDC to Arc through CCTP for a holder who has no gas.
/// The holder signs one EIP-3009 ReceiveWithAuthorization to this contract.
/// Its nonce is the hash of the Arc recipient, the relayer's fee, the CCTP
/// fee limit and a salt, so whoever submits it cannot change any of them.
/// Pulling the USDC, paying the relayer and burning happen in one transaction.
contract CCTPRelay {
    // CCTP V2 uses the same address on every test network.
    ITokenMessengerV2 constant MESSENGER =
        ITokenMessengerV2(0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA);
    uint32 constant ARC_DOMAIN = 26;
    uint32 constant FAST = 1000;

    event Relayed(
        address indexed from,
        bytes32 indexed recipient,
        uint256 amount,
        uint256 relayFee
    );

    function nonceFor(
        bytes32 recipient,
        uint256 relayFee,
        uint256 maxFee,
        bytes32 salt
    ) public pure returns (bytes32) {
        return keccak256(abi.encode(recipient, relayFee, maxFee, salt));
    }

    struct Order {
        IUSDC usdc;
        address from;
        uint256 value;
        uint256 validBefore;
        bytes32 recipient;
        uint256 relayFee;
        uint256 maxFee;
        bytes32 salt;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

    function relay(Order calldata o) external {
        require(o.value > o.relayFee, "amount too small");
        o.usdc.receiveWithAuthorization(
            o.from,
            address(this),
            o.value,
            0,
            o.validBefore,
            nonceFor(o.recipient, o.relayFee, o.maxFee, o.salt),
            o.v,
            o.r,
            o.s
        );
        if (o.relayFee > 0) require(o.usdc.transfer(msg.sender, o.relayFee));
        uint256 amount = o.value - o.relayFee;
        require(o.usdc.approve(address(MESSENGER), amount));
        MESSENGER.depositForBurn(
            amount,
            ARC_DOMAIN,
            o.recipient,
            address(o.usdc),
            bytes32(0),
            o.maxFee,
            FAST
        );
        emit Relayed(o.from, o.recipient, amount, o.relayFee);
    }
}
