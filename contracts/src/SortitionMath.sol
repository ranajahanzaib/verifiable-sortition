// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

library SortitionMath {
    bytes32 internal constant COMMIT = keccak256("SORTITION_COMMIT_V1");
    bytes32 internal constant CONFIG = keccak256("SORTITION_CONFIG_V1");
    bytes32 internal constant ROSTER = keccak256("SORTITION_ROSTER_V1");
    bytes32 internal constant INIT = keccak256("SORTITION_INIT_V1");
    bytes32 internal constant REVEAL = keccak256("SORTITION_REVEAL_V1");
    bytes32 internal constant SEED = keccak256("SORTITION_SEED_V1");
    bytes32 internal constant DRAW = keccak256("SORTITION_DRAW_V1");
    error RetryExhausted();

    function rosterHash(address[] memory roster) internal pure returns (bytes32) {
        return keccak256(abi.encode(ROSTER, roster));
    }

    function commitment(
        uint256 chain,
        address registry,
        uint256 id,
        address participant,
        bytes32 config,
        bytes32 secret
    ) internal pure returns (bytes32) {
        return keccak256(abi.encode(COMMIT, chain, registry, id, participant, config, secret));
    }

    function draw(bytes32 seed, uint256 counter, uint256 bound) internal pure returns (uint256) {
        // Reject the incomplete tail of the 256-bit range.
        uint256 remainder = addmod(type(uint256).max, 1, bound);
        for (uint256 retry; retry < 8; ++retry) {
            uint256 x = uint256(keccak256(abi.encode(DRAW, seed, counter, retry)));
            if (x <= type(uint256).max - remainder) return x % bound;
        }
        revert RetryExhausted();
    }

    function select(address[] memory roster, uint256 size, bytes32 seed)
        internal
        pure
        returns (address[] memory panel)
    {
        panel = new address[](size);
        for (uint256 i; i < size; ++i) {
            uint256 j = i + draw(seed, i, roster.length - i);
            (roster[i], roster[j]) = (roster[j], roster[i]);
            panel[i] = roster[i];
        }
    }
}
