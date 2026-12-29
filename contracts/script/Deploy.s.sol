// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;
import "forge-std/Script.sol";
import "../src/VerifiableSortition.sol";

contract Deploy is Script {
    function run() external returns (VerifiableSortition registry) {
        require(block.chainid == 11155111 || block.chainid == 84532 || block.chainid == 31337, "Unsupported chain");
        uint256 key = vm.envOr("DEPLOYER_PRIVATE_KEY", uint256(0));
        if (key == 0) vm.startBroadcast();
        else vm.startBroadcast(key);
        registry = new VerifiableSortition();
        vm.stopBroadcast();
    }
}
