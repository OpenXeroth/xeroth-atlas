// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

/// One token per accepted contribution. The proof record also covers unclaimed results.
contract AtlasCertificates is ERC721, AccessControl, EIP712 {
    bytes32 public constant RECORDER = keccak256("RECORDER");
    bytes32 public constant CLAIM_RELAYER = keccak256("CLAIM_RELAYER");
    bytes32 private constant CLAIM = keccak256(
        "Claim(bytes32 contribution,bytes32 revision,address wallet,uint256 deadline)"
    );

    mapping(bytes32 contribution => bytes32 revision) public latest;
    mapping(bytes32 revision => bytes32 contribution) public resultOf;

    mapping(uint256 tokenId => bytes32 revision) public mintedRevision;

    event Recorded(bytes32 indexed contribution, bytes32 indexed revision, bytes32 indexed previous);
    error InvalidRecord();
    error InvalidClaim();

    constructor(address admin)
        ERC721("Atlas Research Certificate", "ATLAS")
        EIP712("Atlas Research Certificate", "1")
    {
        if (admin == address(0)) revert InvalidRecord();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    /// revision is the SHA-256 of a public, canonical acceptance manifest.
    function record(bytes32 contribution, bytes32 revision, bytes32 previous) external onlyRole(RECORDER) {
        if (contribution == 0 || revision == 0 || resultOf[revision] != 0 || latest[contribution] != previous)
            revert InvalidRecord();
        resultOf[revision] = contribution;
        latest[contribution] = revision;
        emit Recorded(contribution, revision, previous);
    }

    /// The relayer verifies entitlement and screens the claimant and wallet before sending.
    function mintClaim(bytes32 contribution, bytes32 revision, address wallet, uint256 deadline, bytes calldata signature)
        external onlyRole(CLAIM_RELAYER)
    {
        if (revision == 0 || latest[contribution] != revision || wallet == address(0) || block.timestamp > deadline)
            revert InvalidClaim();
        bytes32 message = _hashTypedDataV4(keccak256(abi.encode(CLAIM, contribution, revision, wallet, deadline)));
        if (!SignatureChecker.isValidSignatureNow(wallet, message, signature)) revert InvalidClaim();
        mintedRevision[uint256(contribution)] = revision;
        _safeMint(wallet, uint256(contribution));
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, AccessControl) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
