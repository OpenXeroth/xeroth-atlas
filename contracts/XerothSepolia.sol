// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20, SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// A single-asset settlement vault. Only the testnet operator can pay a ledger instruction.
contract SettlementVault {
    using SafeERC20 for IERC20;
    IERC20 public immutable asset;
    address public immutable operator;
    bool public immutable acceptsDeposits;
    mapping(bytes32 => bool) public used;
    event Deposited(bytes32 indexed id, address indexed payer, uint256 units);
    event Paid(bytes32 indexed id, address indexed destination, uint256 units);

    constructor(IERC20 token, address signer, bool deposits) {
        require(block.chainid == 84532 && signer != address(0));
        asset = token;
        operator = signer;
        acceptsDeposits = deposits;
    }
    function deposit(bytes32 intent, uint256 units) external {
        require(acceptsDeposits && units > 0);
        // Scope the intent to its payer. Another depositor cannot consume it.
        bytes32 id = keccak256(abi.encode(msg.sender, intent));
        require(!used[id]);
        used[id] = true;
        asset.safeTransferFrom(msg.sender, address(this), units);
        emit Deposited(intent, msg.sender, units);
    }
    function pay(bytes32 id, address destination, uint256 units) external {
        require(msg.sender == operator && !used[id] && destination != address(0) && units > 0);
        used[id] = true;
        asset.safeTransfer(destination, units);
        emit Paid(id, destination, units);
    }
}

contract XerothSepolia is ERC20 {
    address public constant USDC = 0x036CbD53842c5426634e7929541eC2318f3dCF7e;
    uint256 constant UNIT = 1e8;
    address public immutable operator;
    SettlementVault public immutable awards;
    SettlementVault public immutable cash;
    uint256[6] public boundaries;
    uint256[5] public released;
    uint256 public reserveUsed;
    uint256 public mintedYears;
    mapping(bytes32 => bool) public backed;
    event AwardBacked(bytes32 indexed batch, uint256 indexed year, uint256 units);

    constructor(uint256[6] memory schedule) ERC20("Xeroth (Base Sepolia)", "tXEROTH") {
        require(block.chainid == 84532 && USDC.code.length > 0);
        require(schedule[0] <= block.timestamp && block.timestamp < schedule[0] + 1 days);
        for (uint256 i = 1; i < 6; ++i) {
            uint256 span = schedule[i] - schedule[i-1];
            require(span == 365 days || span == 366 days);
        }
        boundaries = schedule;
        operator = msg.sender;
        awards = new SettlementVault(IERC20(address(this)), msg.sender, false);
        cash = new SettlementVault(IERC20(USDC), msg.sender, true);
        _mint(address(this), 100_000_000 * UNIT);
    }
    function decimals() public pure override returns (uint8) { return 8; }
    function mintYear() external {
        uint256 next = mintedYears + 1;
        require(next <= 5 && block.timestamp >= boundaries[next]);
        mintedYears = next;
        _mint(address(this), totalSupply() / 50);
    }
    function back(bytes32 batch, uint256 units) external {
        require(msg.sender == operator && units > 0 && !backed[batch] && block.timestamp < boundaries[5]);
        uint256 y;
        while (block.timestamp >= boundaries[y+1]) ++y;
        uint256[5] memory core = [uint256(361_000),1_064_000,3_524_500,10_564_000,35_207_000];
        uint256 limit = core[y] * UNIT;
        uint256 before = released[y];
        uint256 afterRelease = before + units;
        require(afterRelease <= limit + 1_000_000 * UNIT);
        if (afterRelease > limit) reserveUsed += afterRelease - (before > limit ? before : limit);
        require(reserveUsed <= 2_669_500 * UNIT);
        released[y] = afterRelease;
        backed[batch] = true;
        _transfer(address(this), address(awards), units);
        emit AwardBacked(batch, y + 1, units);
    }
}
