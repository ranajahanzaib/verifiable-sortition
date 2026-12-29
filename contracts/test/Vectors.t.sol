// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;
import "forge-std/Test.sol";
import "../src/SortitionMath.sol";

contract VectorsTest is Test {
    function testSharedVector() public view {
        string memory json = vm.readFile("../fixtures/test-vectors/v1.json");
        address[] memory roster = new address[](4);
        for (uint160 i; i < 4; i++) roster[i] = address(i + 1);
        bytes32 rh = SortitionMath.rosterHash(roster);
        assertEq(rh, vm.parseJsonBytes32(json, ".rosterHash"));
        bytes32 cfg = keccak256(
            abi.encode(
                keccak256("SORTITION_CONFIG_V1"),
                uint256(31337),
                address(99),
                uint256(1),
                address(10),
                uint64(1000),
                bytes32(uint256(42)),
                rh,
                uint16(2),
                uint16(2),
                uint64(1060),
                uint64(1120)
            )
        );
        assertEq(cfg, vm.parseJsonBytes32(json, ".configHash"));
        assertEq(
            SortitionMath.commitment(31337, address(99), 1, address(1), cfg, bytes32(uint256(11))),
            vm.parseJsonBytes32(json, ".commitment")
        );
        bytes32 acc = keccak256(abi.encode(keccak256("SORTITION_INIT_V1"), cfg));
        assertEq(acc, vm.parseJsonBytes32(json, ".initial"));
        acc = keccak256(abi.encode(keccak256("SORTITION_REVEAL_V1"), acc, address(1), bytes32(uint256(11))));
        acc = keccak256(abi.encode(keccak256("SORTITION_REVEAL_V1"), acc, address(2), bytes32(uint256(22))));
        assertEq(acc, vm.parseJsonBytes32(json, ".accumulator"));
        bytes32 seed = keccak256(abi.encode(keccak256("SORTITION_SEED_V1"), acc, uint256(2)));
        assertEq(seed, vm.parseJsonBytes32(json, ".seed"));
        assertEq(
            keccak256(abi.encode(keccak256("SORTITION_DRAW_V1"), seed, uint256(0), uint256(0))),
            vm.parseJsonBytes32(json, ".draw0")
        );
        assertEq(
            keccak256(abi.encode(keccak256("SORTITION_DRAW_V1"), seed, uint256(1), uint256(0))),
            vm.parseJsonBytes32(json, ".draw1")
        );
        address[] memory panel = SortitionMath.select(roster, 2, seed);
        assertEq(panel, vm.parseJsonAddressArray(json, ".panel"));
    }
}
