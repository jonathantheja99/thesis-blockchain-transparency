require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

// Optional Sepolia configuration. The local demo needs NONE of these — they are only
// read when you actually target the `sepolia` network to capture real-world metrics
// (gas cost, verification time) that match the thesis paper.
// SEPOLIA_RPC_URL defaults to a free public endpoint so you don't need an Alchemy/Infura
// key just to deploy; override it in system-b/.env if the public node is rate-limited.
const SEPOLIA_RPC_URL = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
const PRIVATE_KEY = process.env.PRIVATE_KEY || "";
const ETHERSCAN_API_KEY = process.env.ETHERSCAN_API_KEY || "";

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.20",
    settings: {
      optimizer: { enabled: true, runs: 200 },
    },
  },
  networks: {
    // The in-process Hardhat network (also used by `hardhat node`). When started for the
    // demo (DEMO_NODE=1, set by the `node` npm script and the launchers) we let reverting
    // transactions be MINED as failed transactions instead of throwing at send — so a
    // blocked tamper leaves a permanent failed-tx trace locally, exactly like on Sepolia.
    // During tests DEMO_NODE is unset, keeping the default (throw) that the revertedWith
    // assertions rely on.
    hardhat: {
      chainId: 31337,
      throwOnTransactionFailures: process.env.DEMO_NODE !== "1",
    },
    // The local development chain used for the live demo and repeatable experiments.
    // `hardhat node` serves this at http://127.0.0.1:8545 with 20 funded test accounts.
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
    // Public Ethereum test network — matches the paper exactly (real Etherscan links).
    // Only usable once SEPOLIA_RPC_URL and PRIVATE_KEY are set in system-b/.env.
    sepolia: {
      url: SEPOLIA_RPC_URL,
      accounts: PRIVATE_KEY ? [PRIVATE_KEY] : [],
      chainId: 11155111,
    },
  },
  etherscan: {
    apiKey: ETHERSCAN_API_KEY,
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    artifacts: "./artifacts",
  },
};
