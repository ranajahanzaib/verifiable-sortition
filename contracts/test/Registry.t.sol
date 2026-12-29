// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;
import "forge-std/Test.sol";
import "../src/VerifiableSortition.sol";
import "../src/SortitionMath.sol";

contract RegistryTest is Test {
    VerifiableSortition reg;
    address[] roster;

    function setUp() public {
        reg = new VerifiableSortition();
        for (uint160 i = 1; i <= 4; i++) roster.push(address(i));
    }

    function create() internal returns (uint256) {
        return reg.createRound(roster, bytes32(uint256(1)), 2, 2, 60, 60);
    }

    function submit(uint256 id, address a, bytes32 secret) internal {
        bytes32 cfg = reg.getRound(id).configHash;
        bytes32 c = SortitionMath.commitment(block.chainid, address(reg), id, a, cfg, secret);
        vm.prank(a);
        reg.commit(id, c);
    }

    function testInvalidRosterAndConfig() public {
        roster[1] = roster[0];
        vm.expectRevert(VerifiableSortition.InvalidRoster.selector);
        create();
        roster[1] = address(2);
        vm.expectRevert(VerifiableSortition.InvalidConfiguration.selector);
        reg.createRound(roster, 0, 5, 2, 60, 60);
    }

    function testLifecycle() public {
        uint256 id = create();
        submit(id, address(1), bytes32(uint256(10)));
        submit(id, address(2), bytes32(uint256(20)));
        vm.prank(address(1));
        vm.expectRevert(VerifiableSortition.AlreadyCommitted.selector);
        reg.commit(id, 0);
        vm.expectRevert(VerifiableSortition.WrongPhase.selector);
        reg.finalize(id);
        vm.warp(vm.getBlockTimestamp() + 60);
        vm.prank(address(1));
        vm.expectRevert(VerifiableSortition.InvalidReveal.selector);
        reg.reveal(id, 0);
        vm.prank(address(2));
        reg.reveal(id, bytes32(uint256(20)));
        vm.prank(address(1));
        reg.reveal(id, bytes32(uint256(10)));
        vm.prank(address(1));
        vm.expectRevert(VerifiableSortition.AlreadyRevealed.selector);
        reg.reveal(id, bytes32(uint256(10)));
        vm.warp(vm.getBlockTimestamp() + 60);
        reg.finalize(id);
        assertEq(uint256(reg.getPhase(id)), uint256(VerifiableSortition.Phase.FINALIZED));
        address[] memory panel = reg.getSelectedPanel(id);
        assertEq(panel.length, 2);
        assertTrue(panel[0] != panel[1]);
        vm.expectRevert(VerifiableSortition.WrongPhase.selector);
        reg.finalize(id);
    }

    function testInsufficientRevealsAndReplay() public {
        uint256 id = create();
        uint256 second = create();
        submit(id, address(1), bytes32(uint256(7)));
        bytes32 copied = SortitionMath.commitment(
            block.chainid, address(reg), id, address(1), reg.getRound(id).configHash, bytes32(uint256(7))
        );
        vm.prank(address(1));
        reg.commit(second, copied);
        vm.warp(vm.getBlockTimestamp() + 60);
        vm.prank(address(1));
        vm.expectRevert(VerifiableSortition.InvalidReveal.selector);
        reg.reveal(second, bytes32(uint256(7)));
        vm.warp(vm.getBlockTimestamp() + 60);
        reg.finalize(id);
        assertEq(uint256(reg.getPhase(id)), uint256(VerifiableSortition.Phase.FAILED));
        assertEq(reg.getSelectedPanel(id).length, 0);
    }

    function testFuzzOrderIndependent(bytes32 x, bytes32 y) public {
        uint256 a = create();
        uint256 b = create();
        submit(a, address(1), x);
        submit(a, address(2), y);
        // Configuration includes ID, so compare against independently reconstructed accumulator.
        vm.warp(vm.getBlockTimestamp() + 60);
        vm.prank(address(2));
        reg.reveal(a, y);
        vm.prank(address(1));
        reg.reveal(a, x);
        vm.warp(vm.getBlockTimestamp() + 60);
        reg.finalize(a);
        reg.finalize(b);
        bytes32 acc = keccak256(abi.encode(keccak256("SORTITION_INIT_V1"), reg.getRound(a).configHash));
        acc = keccak256(abi.encode(keccak256("SORTITION_REVEAL_V1"), acc, address(1), x));
        acc = keccak256(abi.encode(keccak256("SORTITION_REVEAL_V1"), acc, address(2), y));
        assertEq(reg.getEntropySeed(a), keccak256(abi.encode(keccak256("SORTITION_SEED_V1"), acc, uint256(2))));
    }

    function testMaximumGas() public {
        delete roster;
        for (uint160 i = 1; i <= 128; i++) roster.push(address(i));
        uint256 id = reg.createRound(roster, 0, 32, 128, 60, 60);
        for (uint160 i = 1; i <= 128; i++) submit(id, address(i), bytes32(uint256(i)));
        vm.warp(vm.getBlockTimestamp() + 60);
        for (uint160 i = 1; i <= 128; i++) {
            vm.prank(address(i));
            reg.reveal(id, bytes32(uint256(i)));
        }
        vm.warp(vm.getBlockTimestamp() + 60);
        uint256 start = gasleft();
        reg.finalize(id);
        emit log_named_uint("maximum finalize gas (test context)", start - gasleft());
        assertEq(reg.getSelectedPanel(id).length, 32);
    }

    function testPhaseBoundariesAndEligibility() public {
        uint256 id = create();
        vm.prank(address(99));
        vm.expectRevert(VerifiableSortition.Ineligible.selector);
        reg.commit(id, 0);
        vm.prank(address(1));
        vm.expectRevert(VerifiableSortition.WrongPhase.selector);
        reg.reveal(id, 0);
        submit(id, address(1), bytes32(uint256(1)));
        submit(id, address(2), bytes32(uint256(2)));
        vm.warp(60 + uint256(reg.getRound(id).createdAt));
        vm.prank(address(3));
        vm.expectRevert(VerifiableSortition.WrongPhase.selector);
        reg.commit(id, 0);
        vm.prank(address(3));
        vm.expectRevert(VerifiableSortition.NotCommitted.selector);
        reg.reveal(id, 0);
        vm.prank(address(1));
        reg.reveal(id, bytes32(uint256(1)));
        vm.prank(address(2));
        reg.reveal(id, bytes32(uint256(2)));
        vm.warp(reg.getRound(id).revealDeadline);
        vm.prank(address(1));
        vm.expectRevert(VerifiableSortition.WrongPhase.selector);
        reg.reveal(id, bytes32(uint256(1)));
        reg.finalize(id);
        assertEq(reg.getSelectedPanel(id).length, 2);
    }

    function testReplayAcrossDeploymentsAndParticipants() public {
        uint256 id = create();
        VerifiableSortition other = new VerifiableSortition();
        uint256 otherId = other.createRound(roster, bytes32(uint256(1)), 2, 2, 60, 60);
        bytes32 secret = bytes32(uint256(5));
        bytes32 value =
            SortitionMath.commitment(block.chainid, address(reg), id, address(1), reg.getRound(id).configHash, secret);
        vm.prank(address(2));
        reg.commit(id, value);
        vm.prank(address(1));
        other.commit(otherId, value);
        vm.warp(reg.getRound(id).commitDeadline);
        vm.prank(address(2));
        vm.expectRevert(VerifiableSortition.InvalidReveal.selector);
        reg.reveal(id, secret);
        vm.prank(address(1));
        vm.expectRevert(VerifiableSortition.InvalidReveal.selector);
        other.reveal(otherId, secret);
    }

    function testFuzzSelectionBounds(uint256 seed, uint8 size) public pure {
        address[] memory pool = new address[](32);
        for (uint160 i; i < 32; i++) pool[i] = address(i + 1);
        uint256 k = uint256(size) % 32 + 1;
        address[] memory panel = SortitionMath.select(pool, k, bytes32(seed));
        assertEq(panel.length, k);
        for (uint256 i; i < k; i++) {
            assertTrue(uint160(panel[i]) >= 1 && uint160(panel[i]) <= 32);
            for (uint256 j; j < i; j++) assertTrue(panel[i] != panel[j]);
        }
    }
}
