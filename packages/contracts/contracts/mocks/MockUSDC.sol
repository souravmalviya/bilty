// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Local stand-in for Circle testnet USDC (an HTS token on Hedera). Tests only.
contract MockUSDC is ERC20 {
    constructor() ERC20("Mock USDC", "USDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    /// @notice Mirrors the HIP-719 facade so associateUsdc() works locally. 22 is SUCCESS on Hedera.
    function associate() external pure returns (uint256) {
        return 22;
    }
}
