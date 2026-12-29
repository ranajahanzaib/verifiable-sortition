// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;
import "forge-std/Test.sol";
import "../src/VerifiableSortition.sol";
import "../src/SortitionMath.sol";

contract Handler is Test {
    VerifiableSortition public reg;
    uint256 public id;
    address[] public roster;
    bytes32 public initialConfig;
    bytes32 public initialRoster;
    bytes32 public terminalHash;
    bool public terminalRecorded;

    constructor() {
        reg = new VerifiableSortition();
        for (uint160 i = 1; i <= 8; i++) roster.push(address(i));
        id = reg.createRound(roster, 0, 3, 2, 60, 60);
        initialConfig = reg.getRound(id).configHash;
        initialRoster = keccak256(abi.encode(reg.getRoster(id)));
    }

    function act(uint256 who, uint256 delta) external {
        address a = roster[who % 8];
        VerifiableSortition.Phase p = reg.getPhase(id);
        if (p == VerifiableSortition.Phase.COMMIT) {
            bytes32 c = SortitionMath.commitment(
                block.chainid, address(reg), id, a, reg.getRound(id).configHash, bytes32(uint256(uint160(a)))
            );
            vm.prank(a);
            try reg.commit(id, c) {} catch {}
        } else if (p == VerifiableSortition.Phase.REVEAL) {
            vm.prank(a);
            try reg.reveal(id, bytes32(uint256(uint160(a)))) {} catch {}
        } else if (p == VerifiableSortition.Phase.AWAITING_FINALIZATION) {
            reg.finalize(id);
            terminalHash = keccak256(abi.encode(reg.getRound(id), reg.getSelectedPanel(id)));
            terminalRecorded = true;
        }
        if (delta % 5 == 0) vm.warp(block.timestamp + 30);
    }
}

contract RegistryInvariant is Test {
    Handler h;

    function setUp() public {
        h = new Handler();
        targetContract(address(h));
    }

    function invariantCountsAndSelection() public view {
        VerifiableSortition reg = h.reg();
        uint256 id = h.id();
        VerifiableSortition.Round memory r = reg.getRound(id);
        assertLe(r.reveals, r.commits);
        assertLe(r.commits, 8);
        address[] memory p = reg.getSelectedPanel(id);
        if (reg.getPhase(id) == VerifiableSortition.Phase.FINALIZED) assertEq(p.length, 3);
        else assertEq(p.length, 0);
        for (uint256 i; i < p.length; i++) {
            assertTrue(reg.getParticipantState(id, p[i]).eligible);
            for (uint256 j; j < i; j++) assertTrue(p[i] != p[j]);
        }
    }

    function invariantFrozenConfigurationAndTerminalState() public view {
        VerifiableSortition reg = h.reg();
        uint256 id = h.id();
        assertEq(reg.getRound(id).configHash, h.initialConfig());
        assertEq(keccak256(abi.encode(reg.getRoster(id))), h.initialRoster());
        if (h.terminalRecorded()) {
            assertEq(keccak256(abi.encode(reg.getRound(id), reg.getSelectedPanel(id))), h.terminalHash());
        }
    }
}
