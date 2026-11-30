// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/// Xeroth: a standard ERC-20 whose treasury is this contract.
/// Tokens leave the treasury only by payment of a commitment made for a researcher's task.
/// The owner is the company multi-signature wallet. The payer is an operational key that
/// can only commit within the owner's authorised amount, cancel and pay commitments.
contract XerothToken is ERC20, Ownable2Step {
    uint256 public constant UNIT = 1e8;
    uint256 public constant BLOCK_YEARS = 5;
    uint256 public constant SCHEDULE_DELAY = 7 days;

    struct Block {
        uint256[5] core; // core release allowance for each year of the block
        uint256 pool; // shared reserve, usable once across the block
        uint256 extraCap; // most a single year may draw from the pool
        uint256 poolUsed;
    }
    struct Commitment {
        uint128 units;
        uint64 period;
        uint8 state; // 0 none, 1 committed, 2 paid, 3 cancelled
    }
    struct Proposal {
        uint256[5] boundaries;
        uint256[5] core;
        uint256 pool;
        uint256 extraCap;
        uint256 eta;
    }

    address public payer;
    uint256 public authorised; // units the payer may still commit
    uint256 public mintedPeriods; // number of anniversary mints made
    uint256[] public boundaries; // boundaries[p] is the start of period p
    Block[] internal blocks; // blocks[k] covers periods 5k .. 5k+4
    mapping(uint256 => uint256) public committed; // live commitments charged to a period
    mapping(uint256 => uint256) public drawn; // pool drawn by a period; never refunded
    mapping(bytes32 => Commitment) public commitments;
    Proposal internal proposal;

    event PayerSet(address payer);
    event Authorised(uint256 units);
    event Committed(bytes32 indexed id, uint256 indexed period, uint256 units);
    event Cancelled(bytes32 indexed id, uint256 units);
    event Paid(bytes32 indexed id, address indexed destination, uint256 units);
    event Minted(uint256 indexed period, uint256 units);
    event BlockProposed(uint256 indexed blockIndex, uint256 eta);
    event BlockScheduled(uint256 indexed blockIndex);

    constructor(
        string memory name_,
        string memory symbol_,
        address owner_,
        uint256 chainId,
        uint256[6] memory firstBoundaries
    ) ERC20(name_, symbol_) Ownable(owner_) {
        require(block.chainid == chainId, "chain");
        require(
            firstBoundaries[0] <= block.timestamp && block.timestamp < firstBoundaries[0] + 1 days,
            "genesis"
        );
        for (uint256 i = 0; i < 6; ++i) {
            if (i > 0) _checkYear(firstBoundaries[i - 1], firstBoundaries[i]);
            boundaries.push(firstBoundaries[i]);
        }
        // Released allowances from "Xeroth Atlas and the Xeroth token": 95% of each original
        // envelope is that year's core, 5% (2,669,500) is pooled, at most 1,000,000 extra a year.
        Block storage b = blocks.push();
        b.core = [uint256(361_000) * UNIT, 1_064_000 * UNIT, 3_524_500 * UNIT, 10_564_000 * UNIT, 35_207_000 * UNIT];
        b.pool = 2_669_500 * UNIT;
        b.extraCap = 1_000_000 * UNIT;
        _mint(address(this), 100_000_000 * UNIT);
    }

    function decimals() public pure override returns (uint8) {
        return 8;
    }

    /// The period containing the current time. Reverts once the last scheduled period has ended.
    function currentPeriod() public view returns (uint256 p) {
        uint256 n = boundaries.length;
        require(block.timestamp < boundaries[n - 1], "no schedule");
        while (block.timestamp >= boundaries[p + 1]) ++p;
    }

    function blockOf(uint256 index) external view returns (uint256[5] memory core, uint256 pool, uint256 extraCap, uint256 poolUsed) {
        Block storage b = blocks[index];
        return (b.core, b.pool, b.extraCap, b.poolUsed);
    }

    function scheduledPeriods() external view returns (uint256) {
        return boundaries.length - 1;
    }

    // ----- owner -----

    function setPayer(address next) external onlyOwner {
        payer = next;
        emit PayerSet(next);
    }

    function authorise(uint256 units) external onlyOwner {
        authorised = units;
        emit Authorised(units);
    }

    /// Propose the next five-year block. It can be enacted after a public delay and only
    /// while the current schedule is still running, so blocks never overlap or borrow.
    function proposeBlock(uint256[5] calldata next, uint256[5] calldata core, uint256 pool, uint256 extraCap) external onlyOwner {
        uint256 last = boundaries[boundaries.length - 1];
        _checkYear(last, next[0]);
        for (uint256 i = 1; i < 5; ++i) _checkYear(next[i - 1], next[i]);
        proposal = Proposal(next, core, pool, extraCap, block.timestamp + SCHEDULE_DELAY);
        emit BlockProposed(blocks.length, proposal.eta);
    }

    function enactBlock() external onlyOwner {
        Proposal storage p = proposal;
        require(p.eta != 0 && block.timestamp >= p.eta, "delay");
        require(block.timestamp < boundaries[boundaries.length - 1], "schedule ended");
        for (uint256 i = 0; i < 5; ++i) boundaries.push(p.boundaries[i]);
        Block storage b = blocks.push();
        b.core = p.core;
        b.pool = p.pool;
        b.extraCap = p.extraCap;
        delete proposal;
        emit BlockScheduled(blocks.length - 1);
    }

    // ----- anyone -----

    /// Mint 2% of the opening supply of the next period into the treasury. Missed periods are
    /// applied one call at a time, so each uses its own opening supply.
    function mintYear() external {
        uint256 next = mintedPeriods + 1;
        require(next < boundaries.length && block.timestamp >= boundaries[next], "not due");
        mintedPeriods = next;
        uint256 amount = totalSupply() / 50;
        _mint(address(this), amount);
        emit Minted(next, amount);
    }

    // ----- payer -----

    /// Commit fees for researchers who have taken on tasks, charging one current or future period.
    function commitMany(bytes32[] calldata ids, uint256[] calldata units, uint256 period) external {
        require(msg.sender == payer, "payer");
        require(ids.length == units.length && ids.length > 0, "length");
        require(period >= currentPeriod() && period < boundaries.length - 1, "period");
        uint256 total;
        for (uint256 i = 0; i < ids.length; ++i) {
            require(units[i] > 0 && units[i] < type(uint128).max, "units");
            require(commitments[ids[i]].state == 0, "used id");
            commitments[ids[i]] = Commitment(uint128(units[i]), uint64(period), 1);
            total += units[i];
            emit Committed(ids[i], period, units[i]);
        }
        require(total <= authorised, "authorised");
        authorised -= total;
        _charge(period, total);
    }

    function cancelMany(bytes32[] calldata ids) external {
        require(msg.sender == payer || msg.sender == owner(), "payer");
        for (uint256 i = 0; i < ids.length; ++i) {
            Commitment storage c = commitments[ids[i]];
            require(c.state == 1, "not committed");
            c.state = 3;
            committed[c.period] -= c.units;
            authorised += c.units;
            emit Cancelled(ids[i], c.units);
        }
    }

    function payMany(bytes32[] calldata ids, address[] calldata destinations) external {
        require(msg.sender == payer || msg.sender == owner(), "payer");
        require(ids.length == destinations.length && ids.length > 0, "length");
        for (uint256 i = 0; i < ids.length; ++i) {
            Commitment storage c = commitments[ids[i]];
            address to = destinations[i];
            require(c.state == 1, "not committed");
            require(to != address(0) && to != address(this), "destination");
            c.state = 2;
            _transfer(address(this), to, c.units);
            emit Paid(ids[i], to, c.units);
        }
    }

    // ----- internal -----

    function _charge(uint256 period, uint256 amount) internal {
        Block storage b = blocks[period / BLOCK_YEARS];
        uint256 core = b.core[period % BLOCK_YEARS];
        uint256 need = committed[period] + amount;
        uint256 allowed = core + drawn[period];
        if (need > allowed) {
            uint256 draw = need - allowed;
            require(drawn[period] + draw <= b.extraCap, "year cap");
            require(b.poolUsed + draw <= b.pool, "pool");
            drawn[period] += draw;
            b.poolUsed += draw;
        }
        committed[period] = need;
    }

    function _checkYear(uint256 from, uint256 to) internal pure {
        uint256 span = to - from;
        require(span == 365 days || span == 366 days, "year");
    }
}
