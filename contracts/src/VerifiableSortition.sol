// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;
import {SortitionMath as M} from "./SortitionMath.sol";

/// @notice Immutable permissionless registry. Commit reveal does not prevent withholding.
contract VerifiableSortition {
    uint256 public constant MAX_ROSTER = 128;
    uint256 public constant MAX_PANEL = 32;
    uint256 public constant MIN_DURATION = 60;
    uint256 public constant MAX_DURATION = 30 days;
    uint256 private immutable deploymentChainId = block.chainid;
    enum Phase {
        COMMIT,
        REVEAL,
        AWAITING_FINALIZATION,
        FINALIZED,
        FAILED
    }

    struct Round {
        address creator;
        uint64 createdAt;
        uint64 commitDeadline;
        uint64 revealDeadline;
        uint16 panelSize;
        uint16 minReveals;
        uint16 commits;
        uint16 reveals;
        bytes32 metadataHash;
        bytes32 rosterHash;
        bytes32 configHash;
        bytes32 seed;
        Phase terminal;
    }

    struct Participant {
        bytes32 commitment;
        bytes32 secret;
        bool eligible;
        bool committed;
        bool revealed;
    }
    mapping(uint256 => Round) private rounds;
    mapping(uint256 => string) private metadata;
    mapping(uint256 => address[]) private rosters;
    mapping(uint256 => address[]) private panels;
    mapping(uint256 => mapping(address => Participant)) private participants;
    uint256 private count;
    error UnknownRound();
    error InvalidRoster();
    error InvalidConfiguration();
    error WrongPhase();
    error Ineligible();
    error AlreadyCommitted();
    error NotCommitted();
    error AlreadyRevealed();
    error InvalidReveal();

    event RoundCreated(uint256 indexed id, address indexed creator, bytes32 configHash, bytes32 metadataHash);
    event MetadataPublished(uint256 indexed id, string metadata);
    event CommitmentSubmitted(uint256 indexed id, address indexed participant, bytes32 commitment);
    event SecretRevealed(uint256 indexed id, address indexed participant, bytes32 secret);
    event RoundFinalized(uint256 indexed id, bytes32 seed, address[] panel);
    event RoundFailed(uint256 indexed id, uint256 reveals);

    modifier exists(uint256 id) {
        if (id == 0 || id > count) revert UnknownRound();
        _;
    }

    /// @notice Freeze a numerically sorted roster. Durations are measured from creation.
    function createRound(
        address[] calldata roster,
        bytes32 metadataHash,
        uint16 panelSize,
        uint16 minReveals,
        uint64 commitDuration,
        uint64 revealDuration
    ) public returns (uint256 id) {
        uint256 n = roster.length;
        if (n < 2 || n > MAX_ROSTER) revert InvalidRoster();
        if (
            panelSize == 0 || panelSize > MAX_PANEL || panelSize > n || minReveals < 2 || minReveals > n
                || commitDuration < MIN_DURATION || commitDuration > MAX_DURATION || revealDuration < MIN_DURATION
                || revealDuration > MAX_DURATION
        ) revert InvalidConfiguration();
        id = ++count;
        address previous = address(0);
        for (uint256 i; i < n; ++i) {
            address a = roster[i];
            if (uint160(a) <= uint160(previous)) revert InvalidRoster();
            previous = a;
            rosters[id].push(a);
            participants[id][a].eligible = true;
        }
        Round storage r = rounds[id];
        r.creator = msg.sender;
        r.createdAt = uint64(block.timestamp);
        r.commitDeadline = uint64(block.timestamp + commitDuration);
        r.revealDeadline = r.commitDeadline + revealDuration;
        r.panelSize = panelSize;
        r.minReveals = minReveals;
        r.metadataHash = metadataHash;
        r.rosterHash = M.rosterHash(roster);
        r.configHash = keccak256(
            abi.encode(
                M.CONFIG,
                deploymentChainId,
                address(this),
                id,
                msg.sender,
                r.createdAt,
                metadataHash,
                r.rosterHash,
                panelSize,
                minReveals,
                r.commitDeadline,
                r.revealDeadline
            )
        );
        emit RoundCreated(id, msg.sender, r.configHash, metadataHash);
    }

    /// @notice Publish bounded UTF-8 metadata alongside its immutable hash.
    function createRoundWithMetadata(
        address[] calldata roster,
        string calldata content,
        uint16 panelSize,
        uint16 minReveals,
        uint64 commitDuration,
        uint64 revealDuration
    ) external returns (uint256 id) {
        if (bytes(content).length > 1024) revert InvalidConfiguration();
        id = createRound(roster, keccak256(bytes(content)), panelSize, minReveals, commitDuration, revealDuration);
        metadata[id] = content;
        emit MetadataPublished(id, content);
    }

    function getMetadata(uint256 id) external view exists(id) returns (string memory) {
        return metadata[id];
    }

    function commit(uint256 id, bytes32 value) external exists(id) {
        if (getPhase(id) != Phase.COMMIT) revert WrongPhase();
        Participant storage p = participants[id][msg.sender];
        if (!p.eligible) revert Ineligible();
        if (p.committed) revert AlreadyCommitted();
        p.committed = true;
        p.commitment = value;
        ++rounds[id].commits;
        emit CommitmentSubmitted(id, msg.sender, value);
    }

    function reveal(uint256 id, bytes32 secret) external exists(id) {
        if (getPhase(id) != Phase.REVEAL) revert WrongPhase();
        Participant storage p = participants[id][msg.sender];
        if (!p.committed) revert NotCommitted();
        if (p.revealed) revert AlreadyRevealed();
        if (
            M.commitment(deploymentChainId, address(this), id, msg.sender, rounds[id].configHash, secret)
                != p.commitment
        ) {
            revert InvalidReveal();
        }
        p.revealed = true;
        p.secret = secret;
        ++rounds[id].reveals;
        emit SecretRevealed(id, msg.sender, secret);
    }

    /// @notice Anyone may finalize after the reveal deadline. Insufficient reveals fail permanently.
    function finalize(uint256 id) external exists(id) {
        if (getPhase(id) != Phase.AWAITING_FINALIZATION) revert WrongPhase();
        Round storage r = rounds[id];
        if (r.reveals < r.minReveals) {
            r.terminal = Phase.FAILED;
            emit RoundFailed(id, r.reveals);
            return;
        }
        bytes32 acc = keccak256(abi.encode(M.INIT, r.configHash));
        address[] memory roster = rosters[id];
        for (uint256 i; i < roster.length; ++i) {
            Participant storage p = participants[id][roster[i]];
            if (p.revealed) acc = keccak256(abi.encode(M.REVEAL, acc, roster[i], p.secret));
        }
        r.seed = keccak256(abi.encode(M.SEED, acc, uint256(r.reveals)));
        address[] memory panel = M.select(roster, r.panelSize, r.seed);
        panels[id] = panel;
        r.terminal = Phase.FINALIZED;
        emit RoundFinalized(id, r.seed, panel);
    }

    function getPhase(uint256 id) public view exists(id) returns (Phase) {
        Round storage r = rounds[id];
        if (r.terminal == Phase.FINALIZED || r.terminal == Phase.FAILED) return r.terminal;
        if (block.timestamp < r.commitDeadline) return Phase.COMMIT;
        if (block.timestamp < r.revealDeadline) return Phase.REVEAL;
        return Phase.AWAITING_FINALIZATION;
    }

    function getRound(uint256 id) external view exists(id) returns (Round memory) {
        return rounds[id];
    }

    function getRoster(uint256 id) external view exists(id) returns (address[] memory) {
        return rosters[id];
    }

    function getParticipantState(uint256 id, address a) external view exists(id) returns (Participant memory) {
        return participants[id][a];
    }

    function getSelectedPanel(uint256 id) external view exists(id) returns (address[] memory) {
        return panels[id];
    }

    function getEntropySeed(uint256 id) external view exists(id) returns (bytes32) {
        return rounds[id].seed;
    }

    function getRoundCount() external view returns (uint256) {
        return count;
    }
}
